import { NextResponse } from 'next/server';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import { mutatePlayerMetaOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse();
    }

    const body = (await req.json()) as {
      action?: 'archive' | 'link_profile' | 'link_guest';
      playerId?: string;
      archived?: boolean;
      profileId?: string;
      guestPlayerId?: string;
      registeredPlayerId?: string;
    };

    if (!body.action) {
      return NextResponse.json(
        { ok: false, error: 'action is required.' },
        { status: 400 }
      );
    }

    const result = await mutatePlayerMetaOnServer({
      actorProfileId: sessionProfileId,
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
