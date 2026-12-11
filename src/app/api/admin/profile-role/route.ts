import { NextResponse } from 'next/server';
import type { Profile } from '@/types/cricket';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import { updateProfileRoleOnServer } from '@/lib/server/syncServerStore';

export async function POST(req: Request) {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse();
    }

    const body = (await req.json()) as {
      targetProfileId?: string;
      role?: Profile['role'];
    };

    if (
      !body.targetProfileId ||
      !body.role ||
      !['admin', 'scorer', 'player'].includes(body.role)
    ) {
      return NextResponse.json(
        { ok: false, error: 'Valid targetProfileId and role are required.' },
        { status: 400 }
      );
    }

    const result = await updateProfileRoleOnServer({
      actorProfileId: sessionProfileId,
      targetProfileId: body.targetProfileId,
      role: body.role,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Not authorized.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to update profile role.' },
      { status: 500 }
    );
  }
}
