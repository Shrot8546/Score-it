import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, clearSessionCookie, verifySessionToken } from '@/lib/server/sessionCookie';
import { getLiveStateSnapshotOnServer } from '@/lib/server/syncServerStore';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const verifiedProfileId = verifySessionToken(token);

    if (!verifiedProfileId) {
      return NextResponse.json({
        ok: true,
        authenticated: false,
        activeProfile: null,
        profiles: [],
        players: [],
        guestPlayers: [],
        matches: [],
        pinResetRequests: [],
        scorerConfig: null,
      });
    }

    const snap = await getLiveStateSnapshotOnServer(verifiedProfileId);
    if (!snap.activeProfile) {
      // Account was deleted by Admin -> immediately revoke cookie & sign out that device
      const res = NextResponse.json({
        ok: true,
        authenticated: false,
        activeProfile: null,
        profiles: [],
        players: [],
        guestPlayers: [],
        matches: [],
        pinResetRequests: [],
      });
      return clearSessionCookie(res);
    }

    return NextResponse.json({
      ...snap,
      authenticated: true,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to load live state.' },
      { status: 500 }
    );
  }
}
