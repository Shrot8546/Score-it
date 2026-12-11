import { NextResponse } from 'next/server';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import {
  createPlayerWithPinOnServer,
  verifyAdminProfileId,
} from '@/lib/server/syncServerStore';
import { attachSessionCookie } from '@/lib/server/sessionCookie';
import type { BowlingAction, BowlingArm, PlayerCricketRole } from '@/types/cricket';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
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
      linkExistingPlayerId?: string;
      setSession?: boolean;
    };

    if (!body.setSession) {
      const sessionProfileId = await getVerifiedSessionProfileId();
      if (!sessionProfileId) {
        return unauthorizedResponse('Admin sign-in is required to create players.');
      }
      const isAdmin = await verifyAdminProfileId(sessionProfileId);
      if (!isAdmin) {
        return NextResponse.json(
          { ok: false, error: 'Only administrators can add players directly.' },
          { status: 403 }
        );
      }
    }

    const result = await createPlayerWithPinOnServer({
      fullName: body.fullName ?? '',
      phone: body.phone ?? '',
      email: body.email ?? null,
      pin: body.pin ?? '1234',
      battingStyle: body.battingStyle,
      bowlingStyle: body.bowlingStyle,
      playerRole: body.playerRole,
      bowlingArm: body.bowlingArm,
      bowlingAction: body.bowlingAction,
      isWicketkeeper: body.isWicketkeeper,
      linkExistingPlayerId: body.linkExistingPlayerId,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error ?? 'Failed to create player.',
          duplicatePlayer: result.duplicatePlayer ?? null,
          hasPin: Boolean(result.hasPin),
        },
        { status: result.status ?? 400 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      profile: result.profile,
      player: result.player,
      autoMergedGuestIds: result.autoMergedGuestIds ?? [],
    });
    if (body.setSession && result.profile?.id) {
      return attachSessionCookie(res, result.profile.id);
    }
    return res;
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to create player.' },
      { status: 500 }
    );
  }
}
