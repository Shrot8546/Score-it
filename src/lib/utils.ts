import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Normalize a mobile phone number for deduplication and search.
 * Keeps leading '+' if provided, strips spaces/dashes/parens;
 * if 10 digits without country code, normalizes to +91XXXXXXXXXX for colony defaults
 * while preserving explicit country codes.
 */
export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return `+${digits}`;
}

/**
 * Partially mask a phone number for privacy in player selectors.
 * e.g. "+919876543210" -> "+91 ••••• 43210"
 */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return 'No phone';
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '••••';
  const lastFour = digits.slice(-4);
  if (digits.length > 10) {
    const cc = digits.slice(0, digits.length - 10);
    return `+${cc} ••••••${lastFour}`;
  }
  return `••••••${lastFour}`;
}

/**
 * Format legal balls into standard cricket overs notation (e.g. 14 -> "2.2").
 */
export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safe / 6);
  const ballsInOver = safe % 6;
  return `${completedOvers}.${ballsInOver}`;
}

/**
 * Calculate run rate (runs per over) from runs and legal balls.
 */
export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

/**
 * Calculate required run rate when chasing.
 */
export function calculateRequiredRunRate(
  targetRuns: number,
  currentRuns: number,
  legalBallsBowled: number,
  maxOvers: number
): number | null {
  const runsNeeded = targetRuns - currentRuns;
  if (runsNeeded <= 0) return 0;
  const totalBalls = maxOvers * 6;
  const ballsRemaining = totalBalls - legalBallsBowled;
  if (ballsRemaining <= 0) return null;
  return Number(((runsNeeded * 6) / ballsRemaining).toFixed(2));
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function nextUidNumber(existing: string[], prefix: string, start: number): string {
  let maxNum = start - 1;
  for (const uid of existing) {
    if (uid.startsWith(prefix)) {
      const n = parseInt(uid.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${maxNum + 1}`;
}
