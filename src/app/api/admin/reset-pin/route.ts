import { NextResponse } from 'next/server';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import { adminResetPlayerPinOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse();
    }

    const body = (await req.json()) as {
      targetProfileId?: string;
      requestId?: string | null;
      dismissOnly?: boolean;
    };

    if (!body.targetProfileId) {
      return NextResponse.json(
        { ok: false, error: 'targetProfileId is required.' },
        { status: 400 }
      );
    }

    const result = await adminResetPlayerPinOnServer({
      actorProfileId: sessionProfileId,
      targetProfileId: body.targetProfileId,
      requestId: body.requestId ?? null,
      dismissOnly: Boolean(body.dismissOnly),
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to reset player PIN.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: result.message ?? 'PIN reset to default 1234.',
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to reset player PIN.' },
      { status: 500 }
    );
  }
}
