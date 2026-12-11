import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { Profile, RegisteredPlayer } from '@/types/cricket';
import {
  getSupabaseServiceClient,
  hashPin,
  readLocalPins,
  verifyPinHash,
  writeLocalPins,
  type PinRecord,
} from '@/lib/server/pinStore';
import {
  SESSION_COOKIE_NAME,
  attachSessionCookie,
  verifySessionToken,
} from '@/lib/server/sessionCookie';
import { generateId, normalizePhone } from '@/lib/utils';

function toPublicProfile(row: {
  id: string;
  auth_user_id?: string | null;
  username?: string | null;
  phone?: string | null;
  full_name: string;
  email?: string | null;
  avatar_url?: string | null;
  role: Profile['role'];
  tour_completed?: boolean;
  created_at?: string;
}): Profile {
  return {
    id: row.id,
    authUserId: row.auth_user_id ?? null,
    username: row.username ?? null,
    phone: row.phone ?? '',
    fullName: row.full_name,
    email: row.email ?? null,
    avatarUrl: row.avatar_url ?? null,
    role: row.role,
    hasPin: true,
    tourCompleted: Boolean(row.tour_completed),
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action: 'admin_login' | 'player_login' | 'set_pin';
      username?: string;
      phone?: string;
      pin?: string;
      profileId?: string;
      email?: string | null;
      fullName?: string;
      role?: Profile['role'];
    };

    const pin = (body.pin ?? '').trim();
    if (!/^\d{4}$/.test(pin)) {
      return NextResponse.json(
        { ok: false, error: 'PIN must be exactly 4 digits.' },
        { status: 400 }
      );
    }

    const admin = getSupabaseServiceClient();

    // 1. ADMIN LOGIN: name "Shrot", pass "8546"
    if (body.action === 'admin_login') {
      const cleanName = (body.username ?? '').trim();
      if (!cleanName) {
        return NextResponse.json(
          { ok: false, error: 'Enter admin name.' },
          { status: 400 }
        );
      }

      const isDefaultAdmin = cleanName.toLowerCase() === 'shrot' && pin === '8546';

      if (admin) {
        const { data: existingAdmin } = await admin
          .from('profiles')
          .select('*')
          .ilike('username', cleanName)
          .maybeSingle();

        if (existingAdmin) {
          if (
            existingAdmin.username?.toLowerCase() !== 'shrot' &&
            existingAdmin.role !== 'admin'
          ) {
            return NextResponse.json(
              { ok: false, error: 'This account does not have admin privileges.' },
              { status: 403 }
            );
          }
          if (
            existingAdmin.passcode_hash &&
            !verifyPinHash(pin, existingAdmin.passcode_hash)
          ) {
            return NextResponse.json(
              { ok: false, error: 'Invalid admin credentials.' },
              { status: 401 }
            );
          }
          if (existingAdmin.role !== 'admin') {
            await admin
              .from('profiles')
              .update({ role: 'admin' })
              .eq('id', existingAdmin.id);
            existingAdmin.role = 'admin';
          }
          const publicProfile = toPublicProfile(existingAdmin);
          return attachSessionCookie(
            NextResponse.json({
              ok: true,
              profile: publicProfile,
            }),
            publicProfile.id
          );
        }

        if (!isDefaultAdmin) {
          return NextResponse.json(
            { ok: false, error: 'Invalid admin name or 4-digit pass.' },
            { status: 401 }
          );
        }

        // Provision Shrot admin profile in Supabase PostgreSQL
        const newAdminId = generateId();
        const passcodeHash = hashPin('8546');
        const { data: inserted, error: insErr } = await admin
          .from('profiles')
          .insert({
            id: newAdminId,
            username: 'Shrot',
            phone: null,
            full_name: 'Shrot',
            email: null,
            role: 'admin',
            passcode_hash: passcodeHash,
            tour_completed: true,
          })
          .select()
          .single();

        if (insErr) {
          return NextResponse.json({ ok: false, error: insErr.message }, { status: 500 });
        }

        const publicProfile = toPublicProfile(inserted);
        return attachSessionCookie(
          NextResponse.json({
            ok: true,
            profile: publicProfile,
          }),
          publicProfile.id
        );
      }

      // Local fallback
      if (!isDefaultAdmin) {
        return NextResponse.json(
          { ok: false, error: 'Invalid admin name or 4-digit pass.' },
          { status: 401 }
        );
      }

      const localPins = await readLocalPins();
      let adminRec = localPins.find((r) => r.username?.toLowerCase() === 'shrot');
      if (!adminRec) {
        adminRec = {
          profileId: generateId(),
          username: 'Shrot',
          phone: '',
          email: null,
          fullName: 'Shrot',
          role: 'admin',
          passcodeHash: hashPin('8546'),
        };
        localPins.push(adminRec);
        await writeLocalPins(localPins);
      }

      return attachSessionCookie(
        NextResponse.json({
          ok: true,
          profile: {
            id: adminRec.profileId,
            authUserId: null,
            username: 'Shrot',
            phone: '',
            fullName: 'Shrot',
            email: null,
            avatarUrl: null,
            role: 'admin' as const,
            hasPin: true,
            tourCompleted: true,
            createdAt: new Date().toISOString(),
          },
        }),
        adminRec.profileId
      );
    }

    // 2. RETURNING PLAYER LOGIN: Phone Number + 4-digit PIN (no email OTP needed)
    if (body.action === 'player_login') {
      const phone = normalizePhone(body.phone ?? '');
      if (!phone || phone.length < 10) {
        return NextResponse.json(
          { ok: false, error: 'Enter a valid mobile number.' },
          { status: 400 }
        );
      }

      if (admin) {
        const { data: prof } = await admin
          .from('profiles')
          .select('*')
          .eq('phone', phone)
          .maybeSingle();

        if (prof) {
          if (!prof.passcode_hash) {
            return NextResponse.json(
              {
                ok: false,
                error:
                  'No 4-digit PIN set for this mobile number yet. Complete Sign Up to set your PIN.',
              },
              { status: 401 }
            );
          }
          if (!verifyPinHash(pin, prof.passcode_hash)) {
            return NextResponse.json(
              { ok: false, error: 'Incorrect 4-digit PIN for this mobile number.' },
              { status: 401 }
            );
          }

          const { data: pl } = await admin
            .from('players')
            .select('*')
            .eq('phone', phone)
            .maybeSingle();

          const player: RegisteredPlayer | null = pl
            ? {
                id: pl.id,
                playerUid: pl.player_uid,
                profileId: pl.profile_id,
                fullName: pl.full_name,
                phone: pl.phone,
                email: pl.email,
                avatarUrl: pl.avatar_url,
                battingStyle: pl.batting_style,
                bowlingStyle: pl.bowling_style,
                isActive: pl.is_active,
                isArchived: Boolean(pl.is_archived),
                createdAt: pl.created_at,
              }
            : null;

          const publicProfile = toPublicProfile(prof);
          return attachSessionCookie(
            NextResponse.json({
              ok: true,
              profile: publicProfile,
              player,
            }),
            publicProfile.id
          );
        }
      }

      // Check local pin store as well
      const localPins = await readLocalPins();
      const rec = localPins.find((r) => r.phone === phone);
      if (!rec || !verifyPinHash(pin, rec.passcodeHash)) {
        return NextResponse.json(
          {
            ok: false,
            error: rec
              ? 'Incorrect 4-digit PIN.'
              : 'Account not found for this mobile number. Please Sign Up first.',
          },
          { status: 401 }
        );
      }

      return attachSessionCookie(
        NextResponse.json({
          ok: true,
          profile: {
            id: rec.profileId,
            authUserId: null,
            username: rec.username ?? null,
            phone: rec.phone ?? phone,
            fullName: rec.fullName,
            email: rec.email ?? null,
            avatarUrl: null,
            role: rec.role,
            hasPin: true,
            tourCompleted: true,
            createdAt: new Date().toISOString(),
          },
        }),
        rec.profileId
      );
    }

    // 3. SET / UPDATE 4-DIGIT PIN (only updates the signed-in user's own profile)
    if (body.action === 'set_pin') {
      const cookieStore = await cookies();
      const cookieProfileId = verifySessionToken(
        cookieStore.get(SESSION_COOKIE_NAME)?.value
      );
      if (!cookieProfileId) {
        return NextResponse.json(
          { ok: false, error: 'Sign in required to change your PIN.' },
          { status: 401 }
        );
      }
      if (body.profileId && body.profileId !== cookieProfileId) {
        return NextResponse.json(
          { ok: false, error: 'Cannot change another user’s PIN.' },
          { status: 403 }
        );
      }

      const phone = body.phone ? normalizePhone(body.phone) : null;
      const profileId = cookieProfileId;
      const passcodeHash = hashPin(pin);

      if (admin) {
        const { error: updErr } = await admin
          .from('profiles')
          .update({ passcode_hash: passcodeHash })
          .eq('id', profileId);
        if (updErr) {
          return NextResponse.json({ ok: false, error: updErr.message }, { status: 500 });
        }
        return NextResponse.json({ ok: true });
      }

      const localPins = await readLocalPins();
      const idx = localPins.findIndex(
        (r) => r.profileId === profileId || (phone && r.phone === phone)
      );
      const nextRec: PinRecord = {
        profileId,
        phone,
        email: body.email ?? null,
        fullName: body.fullName ?? 'ScoreIt Player',
        role: body.role ?? 'player',
        passcodeHash,
      };
      if (idx >= 0) localPins[idx] = nextRec;
      else localPins.push(nextRec);
      await writeLocalPins(localPins);

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Authentication error.' },
      { status: 500 }
    );
  }
}
