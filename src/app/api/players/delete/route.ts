import { NextResponse } from 'next/server';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import { deleteRegisteredPlayerOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse();
    }

    const body = (await req.json()) as {
      playerId?: string;
      pin?: string;
      playerName?: string;
    };

    if (!body.playerId || !body.pin) {
      return NextResponse.json(
        { ok: false, error: 'playerId and 4-digit admin PIN are required.' },
        { status: 400 }
      );
    }

    const result = await deleteRegisteredPlayerOnServer({
      profileId: sessionProfileId,
      playerId: body.playerId,
      pin: body.pin,
      playerName: body.playerName,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to delete player.' },
        { status: result.status ?? 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      deletedPlayerId: result.deletedPlayerId,
      preservedGuest: result.preservedGuest ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to delete player.' },
      { status: 500 }
    );
  }
}
