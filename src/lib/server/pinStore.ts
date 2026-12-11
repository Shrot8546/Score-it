import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { Profile } from '@/types/cricket';

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', '.scoreit-data')
  : path.join(process.cwd(), '.scoreit-data');
const PIN_FILE = path.join(DATA_DIR, 'pins.json');

export interface PinRecord {
  profileId: string;
  username?: string | null;
  phone?: string | null;
  email?: string | null;
  fullName: string;
  role: Profile['role'];
  passcodeHash: string;
  playerId?: string | null;
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPinHash(pin: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(pin, salt, 32);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function getSupabaseServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !url.startsWith('http')) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function readLocalPins(): Promise<PinRecord[]> {
  try {
    const raw = await fs.readFile(PIN_FILE, 'utf8');
    return JSON.parse(raw) as PinRecord[];
  } catch {
    return [];
  }
}

export async function writeLocalPins(records: PinRecord[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(PIN_FILE, JSON.stringify(records, null, 2), 'utf8');
}

export async function upsertLocalPinRecord(rec: PinRecord): Promise<void> {
  const localPins = await readLocalPins();
  const idx = localPins.findIndex(
    (r) => r.profileId === rec.profileId || (rec.phone && r.phone === rec.phone)
  );
  if (idx >= 0) localPins[idx] = rec;
  else localPins.push(rec);
  await writeLocalPins(localPins);
}
