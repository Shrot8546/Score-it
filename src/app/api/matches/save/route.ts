import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { GuestPlayer, MatchRecord } from '@/types/cricket';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/server/sessionCookie';
import { saveMatchStateOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const cookieProfileId = verifySessionToken(token);

    const body = (await req.json()) as {
      actorProfileId?: string;
      match?: MatchRecord;
      newGuest?: GuestPlayer | null;
      newGuests?: GuestPlayer[];
    };

    const actorProfileId = cookieProfileId ?? body.actorProfileId;
    if (!actorProfileId || !body.match) {
      return NextResponse.json(
        { ok: false, error: 'Authenticated profile and match payload are required.' },
        { status: 400 }
      );
    }

    const result = await saveMatchStateOnServer({
      actorProfileId,
      match: body.match,
      newGuest: body.newGuest ?? null,
      newGuests: body.newGuests ?? [],
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to save match state.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      match: result.match,
      guest: result.guest ?? null,
      guests: result.guests ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to save match state.' },
      { status: 500 }
    );
  }
}
