import { NextResponse } from 'next/server';
import { deleteRegisteredPlayerOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      profileId?: string;
      playerId?: string;
      pin?: string;
      playerName?: string;
    };

    if (!body.profileId || !body.playerId || !body.pin) {
      return NextResponse.json(
        { ok: false, error: 'Admin profileId, playerId, and 4-digit PIN are required.' },
        { status: 400 }
      );
    }

    const result = await deleteRegisteredPlayerOnServer({
      profileId: body.profileId,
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
