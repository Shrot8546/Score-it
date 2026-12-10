import { NextResponse } from 'next/server';
import { deleteGuestOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      profileId?: string;
      guestId?: string;
      pin?: string;
    };

    if (!body.profileId || !body.guestId || !body.pin) {
      return NextResponse.json(
        { ok: false, error: 'Admin profileId, guestId, and 4-digit PIN are required.' },
        { status: 400 }
      );
    }

    const result = await deleteGuestOnServer({
      profileId: body.profileId,
      guestId: body.guestId,
      pin: body.pin,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to delete guest player.' },
        { status: result.status ?? 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      deletedGuestId: result.deletedGuestId,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to delete guest player.' },
      { status: 500 }
    );
  }
}
