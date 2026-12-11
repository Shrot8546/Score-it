import { NextResponse } from 'next/server';
import type { ScorerConfig } from '@/types/cricket';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import { getScorerConfig, updateScorerConfigOnServer } from '@/lib/server/syncServerStore';

export async function GET() {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse();
    }
    const scorerConfig = await getScorerConfig();
    return NextResponse.json({ ok: true, scorerConfig });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to load scorer config.' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse();
    }

    const body = (await req.json()) as Partial<ScorerConfig>;
    const result = await updateScorerConfigOnServer({
      profileId: sessionProfileId,
      scorerConfig: body,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to update scorer configuration.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({ ok: true, scorerConfig: result.scorerConfig });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to update scorer config.' },
      { status: 500 }
    );
  }
}
