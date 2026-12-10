import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { Profile, RegisteredPlayer } from '@/types/cricket';
import { attachSessionCookie } from '@/lib/server/sessionCookie';
import { generateId, normalizePhone } from '@/lib/utils';

const DATA_DIR = path.join(process.cwd(), '.scoreit-data');
const PIN_FILE = path.join(DATA_DIR, 'pins.json');

interface PinRecord {
  profileId: string;
  username?: string | null;
  phone?: string | null;
  email?: string | null;
  fullName: string;
  role: Profile['role'];
  passcodeHash: string;
  playerId?: string | null;
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPinHash(pin: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(pin, salt, 32);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !url.startsWith('http')) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function readLocalPins(): Promise<PinRecord[]> {
  try {
    const raw = await fs.readFile(PIN_FILE, 'utf8');
    return JSON.parse(raw) as PinRecord[];
  } catch {
    return [];
  }
}

async function writeLocalPins(records: PinRecord[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(PIN_FILE, JSON.stringify(records, null, 2), 'utf8');
}

function toPublicProfile(row: {
  id: string;
  auth_user_id?: string | null;
  username?: string | null;
  phone?: string | null;
  full_name: string;
  email?: string | null;
  avatar_url?: string | null;
  role: Profile['role'];
  tour_completed?: boolean;
  created_at?: string;
}): Profile {
  return {
    id: row.id,
    authUserId: row.auth_user_id ?? null,
    username: row.username ?? null,
    phone: row.phone ?? '',
    fullName: row.full_name,
    email: row.email ?? null,
    avatarUrl: row.avatar_url ?? null,
    role: row.role,
    hasPin: true,
    tourCompleted: Boolean(row.tour_completed),
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action: 'admin_login' | 'player_login' | 'set_pin';
      username?: string;
      phone?: string;
      pin?: string;
      profileId?: string;
      email?: string | null;
      fullName?: string;
      role?: Profile['role'];
    };

    const pin = (body.pin ?? '').trim();
    if (!/^\d{4}$/.test(pin)) {
      return NextResponse.json(
        { ok: false, error: 'PIN must be exactly 4 digits.' },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();

    // 1. ADMIN LOGIN: name "Shrot", pass "8546"
    if (body.action === 'admin_login') {
      const cleanName = (body.username ?? '').trim();
      if (!cleanName) {
        return NextResponse.json(
          { ok: false, error: 'Enter admin name.' },
          { status: 400 }
        );
      }

      const isDefaultAdmin = cleanName.toLowerCase() === 'shrot' && pin === '8546';

      if (admin) {
        const { data: existingAdmin } = await admin
          .from('profiles')
          .select('*')
          .ilike('username', cleanName)
          .maybeSingle();

        if (existingAdmin) {
          if (
            existingAdmin.username?.toLowerCase() !== 'shrot' &&
            existingAdmin.role !== 'admin'
          ) {
            return NextResponse.json(
              { ok: false, error: 'This account does not have admin privileges.' },
              { status: 403 }
            );
          }
          if (
            existingAdmin.passcode_hash &&
            !verifyPinHash(pin, existingAdmin.passcode_hash)
          ) {
            return NextResponse.json(
              { ok: false, error: 'Invalid admin credentials.' },
              { status: 401 }
            );
          }
          if (existingAdmin.role !== 'admin') {
            await admin
              .from('profiles')
              .update({ role: 'admin' })
              .eq('id', existingAdmin.id);
            existingAdmin.role = 'admin';
          }
          const publicProfile = toPublicProfile(existingAdmin);
          return attachSessionCookie(
            NextResponse.json({
              ok: true,
              profile: publicProfile,
            }),
            publicProfile.id
          );
        }

        if (!isDefaultAdmin) {
          return NextResponse.json(
            { ok: false, error: 'Invalid admin name or 4-digit pass.' },
            { status: 401 }
          );
        }

        // Provision Shrot admin profile in Supabase PostgreSQL
        const newAdminId = generateId();
        const passcodeHash = hashPin('8546');
        const { data: inserted, error: insErr } = await admin
          .from('profiles')
          .insert({
            id: newAdminId,
            username: 'Shrot',
            phone: null,
            full_name: 'Shrot',
            email: null,
            role: 'admin',
            passcode_hash: passcodeHash,
            tour_completed: true,
          })
          .select()
          .single();

        if (insErr) {
          return NextResponse.json({ ok: false, error: insErr.message }, { status: 500 });
        }

        const publicProfile = toPublicProfile(inserted);
        return attachSessionCookie(
          NextResponse.json({
            ok: true,
            profile: publicProfile,
          }),
          publicProfile.id
        );
      }

      // Local fallback
      if (!isDefaultAdmin) {
        return NextResponse.json(
          { ok: false, error: 'Invalid admin name or 4-digit pass.' },
          { status: 401 }
        );
      }

      const localPins = await readLocalPins();
      let adminRec = localPins.find((r) => r.username?.toLowerCase() === 'shrot');
      if (!adminRec) {
        adminRec = {
          profileId: generateId(),
          username: 'Shrot',
          phone: '',
          email: null,
          fullName: 'Shrot',
          role: 'admin',
          passcodeHash: hashPin('8546'),
        };
        localPins.push(adminRec);
        await writeLocalPins(localPins);
      }

      return attachSessionCookie(
        NextResponse.json({
          ok: true,
          profile: {
            id: adminRec.profileId,
            authUserId: null,
            username: 'Shrot',
            phone: '',
            fullName: 'Shrot',
            email: null,
            avatarUrl: null,
            role: 'admin' as const,
            hasPin: true,
            tourCompleted: true,
            createdAt: new Date().toISOString(),
          },
        }),
        adminRec.profileId
      );
    }

    // 2. RETURNING PLAYER LOGIN: Phone Number + 4-digit PIN (no email OTP needed)
    if (body.action === 'player_login') {
      const phone = normalizePhone(body.phone ?? '');
      if (!phone || phone.length < 10) {
        return NextResponse.json(
          { ok: false, error: 'Enter a valid mobile number.' },
          { status: 400 }
        );
      }

      if (admin) {
        const { data: prof } = await admin
          .from('profiles')
          .select('*')
          .eq('phone', phone)
          .maybeSingle();

        if (prof) {
          if (!prof.passcode_hash) {
            return NextResponse.json(
              {
                ok: false,
                error:
                  'No 4-digit PIN set for this mobile number yet. Complete Sign Up to set your PIN.',
              },
              { status: 401 }
            );
          }
          if (!verifyPinHash(pin, prof.passcode_hash)) {
            return NextResponse.json(
              { ok: false, error: 'Incorrect 4-digit PIN for this mobile number.' },
              { status: 401 }
            );
          }

          const { data: pl } = await admin
            .from('players')
            .select('*')
            .eq('phone', phone)
            .maybeSingle();

          const player: RegisteredPlayer | null = pl
            ? {
                id: pl.id,
                playerUid: pl.player_uid,
                profileId: pl.profile_id,
                fullName: pl.full_name,
                phone: pl.phone,
                email: pl.email,
                avatarUrl: pl.avatar_url,
                battingStyle: pl.batting_style,
                bowlingStyle: pl.bowling_style,
                isActive: pl.is_active,
                isArchived: Boolean(pl.is_archived),
                createdAt: pl.created_at,
              }
            : null;

          const publicProfile = toPublicProfile(prof);
          return attachSessionCookie(
            NextResponse.json({
              ok: true,
              profile: publicProfile,
              player,
            }),
            publicProfile.id
          );
        }
      }

      // Check local pin store as well
      const localPins = await readLocalPins();
      const rec = localPins.find((r) => r.phone === phone);
      if (!rec || !verifyPinHash(pin, rec.passcodeHash)) {
        return NextResponse.json(
          {
            ok: false,
            error: rec
              ? 'Incorrect 4-digit PIN.'
              : 'Account not found for this mobile number. Please Sign Up first.',
          },
          { status: 401 }
        );
      }

      return attachSessionCookie(
        NextResponse.json({
          ok: true,
          profile: {
            id: rec.profileId,
            authUserId: null,
            username: rec.username ?? null,
            phone: rec.phone ?? phone,
            fullName: rec.fullName,
            email: rec.email ?? null,
            avatarUrl: null,
            role: rec.role,
            hasPin: true,
            tourCompleted: true,
            createdAt: new Date().toISOString(),
          },
        }),
        rec.profileId
      );
    }

    // 3. SET / UPDATE 4-DIGIT PIN (only updates existing profile or creates by unique phone)
    if (body.action === 'set_pin') {
      const phone = body.phone ? normalizePhone(body.phone) : null;
      const profileId = body.profileId || generateId();
      const passcodeHash = hashPin(pin);

      if (admin) {
        const { data: existingById } = await admin
          .from('profiles')
          .select('id')
          .eq('id', profileId)
          .maybeSingle();

        if (existingById) {
          const { error: updErr } = await admin
            .from('profiles')
            .update({ passcode_hash: passcodeHash })
            .eq('id', profileId);
          if (updErr) {
            return NextResponse.json({ ok: false, error: updErr.message }, { status: 500 });
          }
        } else {
          if (phone) {
            const { data: existingByPhone } = await admin
              .from('profiles')
              .select('id')
              .eq('phone', phone)
              .maybeSingle();
            if (existingByPhone) {
              const { error: updPhoneErr } = await admin
                .from('profiles')
                .update({ passcode_hash: passcodeHash })
                .eq('id', existingByPhone.id);
              if (updPhoneErr) {
                return NextResponse.json({ ok: false, error: updPhoneErr.message }, { status: 500 });
              }
            } else {
              await admin.from('profiles').insert({
                id: profileId,
                phone,
                email: body.email ?? null,
                full_name: body.fullName ?? 'ScoreIt Player',
                role: body.role ?? 'player',
                passcode_hash: passcodeHash,
              });
            }
          } else {
            await admin.from('profiles').upsert(
              {
                id: profileId,
                phone: null,
                email: body.email ?? null,
                full_name: body.fullName ?? 'ScoreIt Player',
                role: body.role ?? 'player',
                passcode_hash: passcodeHash,
              },
              { onConflict: 'id' }
            );
          }
        }
      }

      const localPins = await readLocalPins();
      const idx = localPins.findIndex(
        (r) => r.profileId === profileId || (phone && r.phone === phone)
      );
      const nextRec: PinRecord = {
        profileId,
        phone,
        email: body.email ?? null,
        fullName: body.fullName ?? 'ScoreIt Player',
        role: body.role ?? 'player',
        passcodeHash,
      };
      if (idx >= 0) localPins[idx] = nextRec;
      else localPins.push(nextRec);
      await writeLocalPins(localPins);

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Authentication error.' },
      { status: 500 }
    );
  }
}
