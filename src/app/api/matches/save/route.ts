import { NextResponse } from 'next/server';
import type { GuestPlayer, MatchRecord } from '@/types/cricket';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import { saveMatchStateOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse('Authenticated session is required to save match state.');
    }

    const body = (await req.json()) as {
      match?: MatchRecord;
      newGuest?: GuestPlayer | null;
      newGuests?: GuestPlayer[];
    };

    if (!body.match) {
      return NextResponse.json(
        { ok: false, error: 'Match payload is required.' },
        { status: 400 }
      );
    }

    const result = await saveMatchStateOnServer({
      actorProfileId: sessionProfileId,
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
