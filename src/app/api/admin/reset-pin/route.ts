import { NextResponse } from 'next/server';
import { adminResetPlayerPinOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      actorProfileId?: string;
      targetProfileId?: string;
      requestId?: string | null;
      dismissOnly?: boolean;
    };

    if (!body.actorProfileId || !body.targetProfileId) {
      return NextResponse.json(
        { ok: false, error: 'actorProfileId and targetProfileId are required.' },
        { status: 400 }
      );
    }

    const result = await adminResetPlayerPinOnServer({
      actorProfileId: body.actorProfileId,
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
