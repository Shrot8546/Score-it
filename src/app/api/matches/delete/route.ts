import { NextResponse } from 'next/server';
import { deleteMatchOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      profileId?: string;
      matchId?: string;
      pin?: string;
    };

    if (!body.profileId || !body.matchId || !body.pin) {
      return NextResponse.json(
        { ok: false, error: 'Admin profileId, matchId, and 4-digit PIN are required.' },
        { status: 400 }
      );
    }

    const result = await deleteMatchOnServer({
      profileId: body.profileId,
      matchId: body.matchId,
      pin: body.pin,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to delete match.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({ ok: true, deletedMatchId: body.matchId });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to delete match.' },
      { status: 500 }
    );
  }
}
