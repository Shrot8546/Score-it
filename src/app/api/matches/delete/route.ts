import { NextResponse } from 'next/server';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import { deleteMatchOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse();
    }

    const body = (await req.json()) as {
      matchId?: string;
      pin?: string;
    };

    if (!body.matchId || !body.pin) {
      return NextResponse.json(
        { ok: false, error: 'matchId and 4-digit admin PIN are required.' },
        { status: 400 }
      );
    }

    const result = await deleteMatchOnServer({
      profileId: sessionProfileId,
      matchId: body.matchId,
      pin: body.pin,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to delete match.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      deletedMatchId: body.matchId,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to delete match.' },
      { status: 500 }
    );
  }
}
