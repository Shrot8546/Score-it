import { NextResponse } from 'next/server';
import type { BowlingAction, BowlingArm, PlayerCricketRole } from '@/types/cricket';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import { promoteGuestToPlayerOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse();
    }

    const body = (await req.json()) as {
      guestId?: string;
      fullName?: string;
      phone?: string;
      email?: string | null;
      pin?: string;
      battingStyle?: 'right_hand' | 'left_hand';
      bowlingStyle?: string;
      playerRole?: PlayerCricketRole;
      bowlingArm?: BowlingArm | null;
      bowlingAction?: BowlingAction | null;
      isWicketkeeper?: boolean;
    };

    if (!body.guestId || !body.fullName || !body.phone) {
      return NextResponse.json(
        {
          ok: false,
          error: 'guestId, fullName, and phone number are required.',
        },
        { status: 400 }
      );
    }

    const result = await promoteGuestToPlayerOnServer({
      actorProfileId: sessionProfileId,
      guestId: body.guestId,
      fullName: body.fullName,
      phone: body.phone,
      email: body.email ?? null,
      pin: body.pin ?? '1234',
      battingStyle: body.battingStyle,
      bowlingStyle: body.bowlingStyle,
      playerRole: body.playerRole,
      bowlingArm: body.bowlingArm,
      bowlingAction: body.bowlingAction,
      isWicketkeeper: body.isWicketkeeper,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error ?? 'Failed to shift guest to permanent player.',
          duplicatePlayer: result.duplicatePlayer ?? null,
        },
        { status: result.status ?? 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      profile: result.profile,
      player: result.player,
      removedGuestId: result.removedGuestId ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to shift guest to permanent player.',
      },
      { status: 500 }
    );
  }
}
