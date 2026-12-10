import { NextResponse } from 'next/server';
import type { BowlingAction, BowlingArm, PlayerCricketRole } from '@/types/cricket';
import { updatePlayerCricketProfileOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      actorProfileId?: string;
      playerId?: string;
      patch?: {
        battingStyle?: 'right_hand' | 'left_hand';
        playerRole?: PlayerCricketRole;
        bowlingArm?: BowlingArm | null;
        bowlingAction?: BowlingAction | null;
        bowlingStyle?: string;
        isWicketkeeper?: boolean;
      };
    };

    if (!body.actorProfileId || !body.playerId || !body.patch) {
      return NextResponse.json(
        { ok: false, error: 'actorProfileId, playerId, and patch are required.' },
        { status: 400 }
      );
    }

    const result = await updatePlayerCricketProfileOnServer({
      actorProfileId: body.actorProfileId,
      playerId: body.playerId,
      patch: body.patch,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to update player profile.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      player: result.player ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to update player.' },
      { status: 500 }
    );
  }
}
