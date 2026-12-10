import { NextResponse } from 'next/server';
import { requestPinResetOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { phone?: string };
    const result = await requestPinResetOnServer({ phone: body.phone ?? '' });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to request PIN reset.' },
        { status: result.status ?? 400 }
      );
    }
    return NextResponse.json({
      ok: true,
      message: result.message ?? 'PIN reset request sent to Admin.',
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to request PIN reset.' },
      { status: 500 }
    );
  }
}
