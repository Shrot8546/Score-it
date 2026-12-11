import { NextResponse } from 'next/server';
import type {
  AppDatabaseState,
  ScoringSyncMode,
  SyncEvent,
  SyncFrequencyMode,
} from '@/types/cricket';
import { getVerifiedSessionProfileId, unauthorizedResponse } from '@/lib/server/authGuard';
import {
  getGlobalPolicies,
  getServerStoreSummary,
  processSyncBatch,
  updateGlobalSyncPolicy,
} from '@/lib/server/syncServerStore';

export async function GET() {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      const policies = await getGlobalPolicies();
      return NextResponse.json({
        ok: true,
        authenticated: false,
        syncPolicy: policies.syncPolicy,
        scorerConfig: policies.scorerConfig,
      });
    }
    const summary = await getServerStoreSummary();
    return NextResponse.json({
      ok: true,
      authenticated: true,
      ...summary,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to load sync summary.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const sessionProfileId = await getVerifiedSessionProfileId();
    if (!sessionProfileId) {
      return unauthorizedResponse('Sign in required to synchronize match data.');
    }

    const body = (await req.json()) as {
      deviceId?: string;
      scoringMode?: ScoringSyncMode;
      events?: SyncEvent[];
      snapshot?: Partial<AppDatabaseState>;
    };

    if (!body.deviceId || !Array.isArray(body.events)) {
      return NextResponse.json(
        { ok: false, error: 'Missing deviceId or events payload.' },
        { status: 400 }
      );
    }

    const result = await processSyncBatch({
      actorProfileId: sessionProfileId,
      deviceId: body.deviceId,
      scoringMode: body.scoringMode ?? 'local_first',
      events: body.events,
      snapshot: body.snapshot,
    });

    if (result.ok === false) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Unauthorized sync request.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Sync failed.' },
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

    const body = (await req.json()) as {
      frequencyMode?: SyncFrequencyMode;
      intervalMinutes?: 1 | 5 | 10;
      scoringMode?: ScoringSyncMode;
    };

    const result = await updateGlobalSyncPolicy({
      profileId: sessionProfileId,
      frequencyMode: body.frequencyMode,
      intervalMinutes: body.intervalMinutes,
      scoringMode: body.scoringMode,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? 'Not authorized.' },
        { status: result.status ?? 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      syncPolicy: result.syncPolicy,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to update sync policy.' },
      { status: 500 }
    );
  }
}
