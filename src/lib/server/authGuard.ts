import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/server/sessionCookie';

export async function getVerifiedSessionProfileId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function unauthorizedResponse(message = 'Authentication required. Please sign in.') {
  return NextResponse.json({ ok: false, error: message }, { status: 401 });
}
