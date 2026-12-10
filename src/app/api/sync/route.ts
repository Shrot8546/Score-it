import { NextResponse } from 'next/server';
import {
  getServerStoreSummary,
  processSyncBatch,
  updateGlobalSyncPolicy,
} from '@/lib/server/syncServerStore';
import type {
  AppDatabaseState,
  ScoringSyncMode,
  SyncEvent,
  SyncFrequencyMode,
} from '@/types/cricket';

export async function GET() {
  try {
    const summary = await getServerStoreSummary();
    return NextResponse.json({
      ok: true,
      ...summary,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to read sync store.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      deviceId?: string;
      scoringMode?: ScoringSyncMode;
      events?: SyncEvent[];
      snapshot?: Partial<AppDatabaseState>;
    };

    if (!body.deviceId || !Array.isArray(body.events)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid sync payload: deviceId and events[] are required.' },
        { status: 400 }
      );
    }

    const result = await processSyncBatch({
      deviceId: body.deviceId,
      scoringMode: body.scoringMode ?? 'local_first',
      events: body.events,
      snapshot: body.snapshot,
    });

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
    const body = (await req.json()) as {
      profileId?: string;
      frequencyMode?: SyncFrequencyMode;
      intervalMinutes?: 1 | 5 | 10;
      scoringMode?: ScoringSyncMode;
    };

    if (!body.profileId) {
      return NextResponse.json(
        { ok: false, error: 'Admin sign-in required to change sync settings.' },
        { status: 403 }
      );
    }

    const result = await updateGlobalSyncPolicy({
      profileId: body.profileId,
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
