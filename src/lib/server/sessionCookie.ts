import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'scoreit_session';

function getSessionSecret(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SCOREIT_SESSION_SECRET ||
    'scoreit-local-dev-session-secret'
  );
}

export function signSessionToken(profileId: string): string {
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(profileId)
    .digest('hex');
  return `${profileId}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const profileId = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!profileId || !sigHex) return null;

  const expectedHex = crypto
    .createHmac('sha256', getSessionSecret())
    .update(profileId)
    .digest('hex');

  const sigBuf = Buffer.from(sigHex, 'hex');
  const expBuf = Buffer.from(expectedHex, 'hex');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return profileId;
}

export function attachSessionCookie(res: NextResponse, profileId: string): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, signSessionToken(profileId), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30, // 30 days
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}
