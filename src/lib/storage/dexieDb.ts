import Dexie, { type Table } from 'dexie';
import type {
  AppDatabaseState,
  GuestPlayer,
  MatchRecord,
  RegisteredPlayer,
  SyncEvent,
  SyncEventType,
  SyncSettings,
} from '@/types/cricket';
import { generateId } from '@/lib/utils';

export interface SnapshotRow {
  id: string;
  state: AppDatabaseState;
  updatedAt: string;
}

export interface SyncConfigRow {
  id: string;
  settings: SyncSettings;
  lastSuccessfulSyncAt: string | null;
  lastError: string | null;
}

export type MatchSetupStepId = 'players' | 'teams' | 'toss_rules' | 'confirm';

export interface MatchSetupDraftRow {
  matchId: string;
  step: MatchSetupStepId;
  cachedPlayers: RegisteredPlayer[];
  cachedGuestPlayers: GuestPlayer[];
  cachedRosterAt: string;
  draftMatch: MatchRecord;
  pendingGuests: GuestPlayer[];
  updatedAt: string;
}

class ScoreItDexieDB extends Dexie {
  snapshots!: Table<SnapshotRow, string>;
  syncEvents!: Table<SyncEvent, string>;
  syncConfig!: Table<SyncConfigRow, string>;
  matchSetupDrafts!: Table<MatchSetupDraftRow, string>;

  constructor() {
    super('ScoreItDB');
    this.version(1).stores({
      snapshots: 'id, updatedAt',
      syncEvents: 'eventId, matchId, status, eventSequence, createdAt',
      syncConfig: 'id',
    });
    this.version(2).stores({
      snapshots: 'id, updatedAt',
      syncEvents: 'eventId, matchId, status, eventSequence, createdAt',
      syncConfig: 'id',
      matchSetupDrafts: 'matchId, updatedAt',
    });
  }
}

let dbInstance: ScoreItDexieDB | null = null;

export function getScoreItDb(): ScoreItDexieDB | null {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return null;
  }
  if (!dbInstance) {
    dbInstance = new ScoreItDexieDB();
  }
  return dbInstance;
}

export function createDefaultSyncSettings(): SyncSettings {
  return {
    frequencyMode: 'over_or_5m',
    intervalMinutes: 5,
    scoringMode: 'local_first',
    deviceId: `dev-${generateId().slice(0, 8)}`,
  };
}

export async function loadLocalSnapshot(): Promise<AppDatabaseState | null> {
  const db = getScoreItDb();
  if (!db) return null;
  const row = await db.snapshots.get('main');
  return row?.state ?? null;
}

export async function saveLocalSnapshot(state: AppDatabaseState): Promise<void> {
  const db = getScoreItDb();
  if (!db) return;
  await db.snapshots.put({
    id: 'main',
    state,
    updatedAt: new Date().toISOString(),
  });
}

export async function loadSyncConfig(): Promise<SyncConfigRow> {
  const db = getScoreItDb();
  const fallback: SyncConfigRow = {
    id: 'default',
    settings: createDefaultSyncSettings(),
    lastSuccessfulSyncAt: null,
    lastError: null,
  };
  if (!db) return fallback;
  const existing = await db.syncConfig.get('default');
  if (existing) return existing;
  await db.syncConfig.put(fallback);
  return fallback;
}

export async function saveSyncConfig(patch: Partial<SyncConfigRow>): Promise<SyncConfigRow> {
  const current = await loadSyncConfig();
  const next: SyncConfigRow = {
    ...current,
    ...patch,
    id: 'default',
  };
  const db = getScoreItDb();
  if (db) {
    await db.syncConfig.put(next);
  }
  return next;
}

export async function enqueueSyncEvent(params: {
  matchId: string | null;
  eventType: SyncEventType;
  payload: unknown;
}): Promise<SyncEvent> {
  const db = getScoreItDb();
  let nextSeq = 1;

  if (db) {
    const existing = params.matchId
      ? await db.syncEvents.where('matchId').equals(params.matchId).toArray()
      : await db.syncEvents.toArray();
    if (existing.length > 0) {
      nextSeq = Math.max(...existing.map((e) => e.eventSequence)) + 1;
    }
  }

  const evt: SyncEvent = {
    eventId: generateId(),
    matchId: params.matchId,
    eventSequence: nextSeq,
    eventType: params.eventType,
    payload: params.payload,
    status: 'pending',
    retryCount: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
    syncedAt: null,
  };

  if (db) {
    await db.syncEvents.put(evt);
  }
  return evt;
}

export async function getAllSyncEvents(): Promise<SyncEvent[]> {
  const db = getScoreItDb();
  if (!db) return [];
  return db.syncEvents.orderBy('createdAt').toArray();
}

export async function getPendingOrFailedSyncEvents(): Promise<SyncEvent[]> {
  const db = getScoreItDb();
  if (!db) return [];
  return db.syncEvents
    .where('status')
    .anyOf(['pending', 'failed'])
    .sortBy('createdAt');
}

export async function markSyncEventsSyncing(eventIds: string[]): Promise<void> {
  const db = getScoreItDb();
  if (!db || eventIds.length === 0) return;
  await db.syncEvents.where('eventId').anyOf(eventIds).modify({ status: 'syncing' });
}

export async function markSyncEventsAcked(eventIds: string[], syncedAt: string): Promise<void> {
  const db = getScoreItDb();
  if (!db || eventIds.length === 0) return;
  await db.syncEvents.where('eventId').anyOf(eventIds).modify({
    status: 'synced',
    syncedAt,
    lastError: null,
  });
}

export async function markSyncEventsFailed(eventIds: string[], errorMsg: string): Promise<void> {
  const db = getScoreItDb();
  if (!db || eventIds.length === 0) return;
  const rows = await db.syncEvents.where('eventId').anyOf(eventIds).toArray();
  await db.syncEvents.bulkPut(
    rows.map((r) => ({
      ...r,
      status: 'failed' as const,
      retryCount: r.retryCount + 1,
      lastError: errorMsg,
    }))
  );
}

export async function clearAllSyncEvents(): Promise<void> {
  const db = getScoreItDb();
  if (!db) return;
  await db.syncEvents.clear();
}

export async function loadMatchSetupDraft(matchId: string): Promise<MatchSetupDraftRow | null> {
  const db = getScoreItDb();
  if (!db) return null;
  const row = await db.matchSetupDrafts.get(matchId);
  return row ?? null;
}

export async function saveMatchSetupDraft(draft: MatchSetupDraftRow): Promise<void> {
  const db = getScoreItDb();
  if (!db) return;
  await db.matchSetupDrafts.put({
    ...draft,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteMatchSetupDraft(matchId: string): Promise<void> {
  const db = getScoreItDb();
  if (!db) return;
  await db.matchSetupDrafts.delete(matchId);
}
