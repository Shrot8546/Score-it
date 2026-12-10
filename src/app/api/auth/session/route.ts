import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { Profile } from '@/types/cricket';
import { getSupabaseServiceClient, readLocalPins } from '@/lib/server/pinStore';
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  verifySessionToken,
} from '@/lib/server/sessionCookie';
import { getServerProfilesSnapshot } from '@/lib/server/syncServerStore';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const verifiedProfileId = verifySessionToken(token);

    if (!verifiedProfileId) {
      return NextResponse.json({
        ok: true,
        activeProfile: null,
        profiles: [],
      });
    }

    const admin = getSupabaseServiceClient();
    let profiles: Profile[] = [];

    if (admin) {
      const { data, error } = await admin
        .from('profiles')
        .select('id, auth_user_id, username, phone, full_name, email, avatar_url, role, passcode_hash, tour_completed, created_at');
      if (!error && data) {
        profiles = data.map((r) => ({
          id: r.id,
          authUserId: r.auth_user_id ?? null,
          username: r.username ?? null,
          phone: r.phone ?? '',
          fullName: r.full_name,
          email: r.email ?? null,
          avatarUrl: r.avatar_url ?? null,
          role: r.role as Profile['role'],
          hasPin: Boolean(r.passcode_hash),
          tourCompleted: Boolean(r.tour_completed),
          createdAt: r.created_at ?? new Date().toISOString(),
        }));
      }
    }

    if (profiles.length === 0) {
      const [serverProfiles, localPins] = await Promise.all([
        getServerProfilesSnapshot(),
        readLocalPins(),
      ]);
      const byId = new Map<string, Profile>();
      for (const p of serverProfiles) byId.set(p.id, p);
      for (const rec of localPins) {
        if (!byId.has(rec.profileId)) {
          byId.set(rec.profileId, {
            id: rec.profileId,
            authUserId: null,
            username: rec.username ?? null,
            phone: rec.phone ?? '',
            fullName: rec.fullName,
            email: rec.email ?? null,
            avatarUrl: null,
            role: rec.role,
            hasPin: true,
            tourCompleted: true,
            createdAt: new Date().toISOString(),
          });
        }
      }
      profiles = Array.from(byId.values());
    }

    const activeProfile = profiles.find((p) => p.id === verifiedProfileId) ?? null;
    if (!activeProfile) {
      return NextResponse.json({
        ok: true,
        activeProfile: null,
        profiles: [],
      });
    }

    return NextResponse.json({
      ok: true,
      activeProfile,
      profiles,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Session lookup failed.' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  return clearSessionCookie(res);
}

export async function POST() {
  const res = NextResponse.json({ ok: true });
  return clearSessionCookie(res);
}
