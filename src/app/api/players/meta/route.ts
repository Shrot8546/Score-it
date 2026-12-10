import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/server/sessionCookie';
import { mutatePlayerMetaOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const cookieProfileId = verifySessionToken(token);

    const body = (await req.json()) as {
      actorProfileId?: string;
      action?: 'archive' | 'link_profile' | 'link_guest';
      playerId?: string;
      archived?: boolean;
      profileId?: string;
      guestPlayerId?: string;
      registeredPlayerId?: string;
    };

    const actorProfileId = cookieProfileId ?? body.actorProfileId;
    if (!actorProfileId || !body.action) {
      return NextResponse.json(
        { ok: false, error: 'actorProfileId and action are required.' },
        { status: 400 }
      );
    }

    const result = await mutatePlayerMetaOnServer({
      actorProfileId,
      action: body.action,
      playerId: body.playerId,
      archived: body.archived,
      profileId: body.profileId,
      guestPlayerId: body.guestPlayerId,
      registeredPlayerId: body.registeredPlayerId,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Failed to update player metadata.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to update player metadata.' },
      { status: 500 }
    );
  }
}
