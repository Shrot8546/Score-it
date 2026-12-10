import { NextResponse } from 'next/server';
import type { MatchAssignedScorer } from '@/types/cricket';
import { assignMatchScorersOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      profileId?: string;
      matchId?: string;
      scorers?: MatchAssignedScorer[];
    };

    if (!body.profileId || !body.matchId || !Array.isArray(body.scorers)) {
      return NextResponse.json(
        { ok: false, error: 'Admin profileId, matchId, and scorers[] are required.' },
        { status: 400 }
      );
    }

    const result = await assignMatchScorersOnServer({
      profileId: body.profileId,
      matchId: body.matchId,
      scorers: body.scorers,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Not authorized.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      assignedScorers: result.assignedScorers,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to assign match scorers.' },
      { status: 500 }
    );
  }
}
