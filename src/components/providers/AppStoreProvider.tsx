'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppDatabaseState,
  BatterChangeAudit,
  BowlingAction,
  BowlingArm,
  Delivery,
  DeliveryCorrectionAudit,
  DeliveryInput,
  GlobalSyncPolicy,
  GuestPlayer,
  Innings,
  MatchAssignedScorer,
  MatchFormat,
  MatchRecord,
  MatchRules,
  PinResetRequest,
  PlayerCricketRole,
  Profile,
  RegisteredPlayer,
  RuleChangeAudit,
  ScorerConfig,
  SuperOverConfig,
  SyncEvent,
  SyncEventType,
  SyncSettings,
  SyncStatusState,
  Team,
  TeamPlayer,
} from '@/types/cricket';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { fetchSupabaseState } from '@/lib/storage/supabaseSync';
import { createInitialSeedState } from '@/lib/storage/localSeed';
import { createDefaultMatchRules, diffMatchRules } from '@/lib/cricket/rules';
import {
  canPerformScoringAction,
  createDefaultScorerConfig,
  isProtectedAdminProfile,
  type ScoringActionKind,
} from '@/lib/cricket/permissions';
import {
  computeMatchResult,
  computePlayerCareerStats,
  evaluateDelivery,
  getBowlerEligibility,
  replayInnings,
} from '@/lib/cricket/engine';
import {
  enqueueSyncEvent,
  getAllSyncEvents,
  getPendingOrFailedSyncEvents,
  loadLocalSnapshot,
  loadSyncConfig,
  markSyncEventsAcked,
  markSyncEventsFailed,
  markSyncEventsSyncing,
  saveLocalSnapshot,
  saveSyncConfig,
  clearAllSyncEvents,
} from '@/lib/storage/dexieDb';
import { formatOvers, generateId, nextUidNumber, normalizePhone } from '@/lib/utils';

const LEGACY_LOCAL_STORAGE_KEY = 'colony_cricket_scorer_db_v1';
const SESSION_PROFILE_KEY = 'scoreit_active_profile_id';

function saveSessionProfileId(profileId: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (profileId) {
      window.localStorage.setItem(SESSION_PROFILE_KEY, profileId);
    } else {
      window.localStorage.removeItem(SESSION_PROFILE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function readSessionProfileId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(SESSION_PROFILE_KEY);
  } catch {
    return null;
  }
}

export type DataMode = 'supabase' | 'local_dev';

export interface RegisterPlayerInput {
  fullName: string;
  phone: string;
  email?: string;
  pin?: string;
  battingStyle?: 'right_hand' | 'left_hand';
  bowlingStyle?: string;
  playerRole?: PlayerCricketRole;
  bowlingArm?: BowlingArm | null;
  bowlingAction?: BowlingAction | null;
  isWicketkeeper?: boolean;
}

export interface RegisterPlayerResult {
  status: 'created' | 'duplicate_player';
  player: RegisteredPlayer;
  matchingGuest?: GuestPlayer | null;
}

interface AppStoreContextValue {
  mode: DataMode;
  isReady: boolean;
  isScoringBusy: boolean;
  syncError: string | null;
  state: AppDatabaseState;
  activeProfile: Profile | null;
  activePlayer: RegisteredPlayer | null;
  // Sync & Local-First Controls
  syncSettings: SyncSettings;
  syncStatus: SyncStatusState;
  syncEvents: SyncEvent[];
  scorerConfig: ScorerConfig;
  updateScorerConfig: (patch: Partial<ScorerConfig>) => Promise<{ ok: boolean; error?: string }>;
  updateSyncSettings: (patch: Partial<SyncSettings>) => Promise<void>;
  syncNow: (matchIdFilter?: string) => Promise<{ ok: boolean; message: string }>;
  clearSyncQueue: () => Promise<void>;
  // App Tour
  tourOpen: boolean;
  setTourOpen: (open: boolean) => void;
  completeTour: () => Promise<void>;
  // Auth & Permissions (No verification — Instant Sign-Up & Mobile + 4-Digit PIN Sign-In)
  signUpDirect: (params: {
    fullName: string;
    phone: string;
    email?: string;
    pin?: string;
    linkExistingPlayerId?: string;
  }) => Promise<{
    ok: boolean;
    message: string;
    existingPlayer?: RegisteredPlayer;
    hasPin?: boolean;
    matchingGuest?: GuestPlayer;
  }>;
  loginWithPhonePin: (phone: string, pin: string) => Promise<{ ok: boolean; message: string }>;
  loginWithAdminPin: (username: string, pin: string) => Promise<{ ok: boolean; message: string }>;
  setProfilePin: (pin: string) => Promise<{ ok: boolean; message: string }>;
  requestPinReset: (phone: string) => Promise<{ ok: boolean; message: string }>;
  adminResetPlayerPin: (
    targetProfileId: string,
    requestId?: string | null,
    dismissOnly?: boolean
  ) => Promise<{ ok: boolean; message: string }>;
  refreshLiveState: () => Promise<void>;
  signOut: () => Promise<void>;
  updateProfileRole: (profileId: string, role: Profile['role']) => Promise<void>;
  // Players & Guests
  registerPlayer: (input: RegisterPlayerInput) => Promise<RegisterPlayerResult>;
  updatePlayerCricketProfile: (
    playerId: string,
    patch: {
      battingStyle?: 'right_hand' | 'left_hand';
      playerRole?: PlayerCricketRole;
      bowlingArm?: BowlingArm | null;
      bowlingAction?: BowlingAction | null;
      bowlingStyle?: string;
      isWicketkeeper?: boolean;
    }
  ) => Promise<void>;
  archivePlayer: (playerId: string, archived?: boolean) => Promise<void>;
  deletePlayer: (playerId: string, pin: string) => Promise<void>;
  linkProfileToPlayer: (profileId: string, playerId: string) => Promise<void>;
  linkGuestToPlayer: (guestPlayerId: string, registeredPlayerId: string) => Promise<void>;
  promoteGuestToPermanent: (
    guestId: string,
    input: {
      fullName: string;
      phone: string;
      email?: string | null;
      pin?: string;
      battingStyle?: 'right_hand' | 'left_hand';
      playerRole?: PlayerCricketRole;
      bowlingArm?: BowlingArm | null;
      bowlingAction?: BowlingAction | null;
      isWicketkeeper?: boolean;
    }
  ) => Promise<RegisteredPlayer>;
  deleteGuestPlayer: (guestId: string, pin: string) => Promise<void>;
  // Matches
  createMatch: (params: {
    matchName?: string;
    format: MatchFormat;
    oversPerInnings: number;
    playersPerTeam: number;
    totalInnings: 1 | 2;
    shotDirectionEnabled?: boolean;
  }) => Promise<string>;
  deleteMatch: (matchId: string, pin: string) => Promise<void>;
  updateMatchMeta: (
    matchId: string,
    patch: Partial<Pick<MatchRecord, 'matchName' | 'format' | 'oversPerInnings' | 'playersPerTeam' | 'totalInnings' | 'status'>>
  ) => Promise<void>;
  toggleMatchAttendance: (
    matchId: string,
    target: { playerId?: string; guestPlayerId?: string }
  ) => Promise<void>;
  addGuestAndCheckIn: (
    matchId: string,
    input: { fullName: string; phone?: string; email?: string }
  ) => Promise<{ guest: GuestPlayer; deduplicated: boolean }>;
  assignTeams: (
    matchId: string,
    params: {
      teamAName: string;
      teamBName: string;
      teamAAttendanceIds: string[];
      teamBAttendanceIds: string[];
    }
  ) => Promise<void>;
  setTeamCaptain: (matchId: string, teamId: string, teamPlayerId: string) => Promise<void>;
  assignMatchScorers: (matchId: string, scorers: MatchAssignedScorer[]) => Promise<void>;
  fetchServerRoster: () => Promise<{
    players: RegisteredPlayer[];
    guestPlayers: GuestPlayer[];
  }>;
  commitMatchSetupStep: (params: {
    match: MatchRecord;
    newGuests?: GuestPlayer[];
  }) => Promise<{ match: MatchRecord; guests: GuestPlayer[] }>;
  setToss: (
    matchId: string,
    params: { tossWinnerTeamId: string; tossDecision: 'bat' | 'bowl' }
  ) => Promise<void>;
  updateMatchRules: (matchId: string, rules: MatchRules) => Promise<void>;
  updateMatchRulesMidMatch: (
    matchId: string,
    newRules: MatchRules,
    reason?: string
  ) => Promise<RuleChangeAudit | null>;
  startMatchAndInnings: (
    matchId: string,
    params: {
      openingStrikerId: string;
      openingNonStrikerId: string;
      openingBowlerId: string;
    }
  ) => Promise<void>;
  startSecondInnings: (
    matchId: string,
    params: {
      openingStrikerId: string;
      openingNonStrikerId: string;
      openingBowlerId: string;
    }
  ) => Promise<void>;
  setPlayerOfMatch: (matchId: string, teamPlayerId: string | null) => Promise<void>;
  // Ball-by-ball scoring
  recordBall: (
    matchId: string,
    inningsId: string,
    input: DeliveryInput
  ) => Promise<{ overJustCompleted: boolean; inningsCompleted: boolean }>;
  undoLastBall: (matchId: string, inningsId: string) => Promise<void>;
  editDelivery: (
    matchId: string,
    inningsId: string,
    deliveryId: string,
    patch: Partial<DeliveryInput>,
    reason?: string
  ) => Promise<void>;
  setCurrentBowler: (matchId: string, inningsId: string, bowlerId: string) => Promise<void>;
  swapStrike: (matchId: string, inningsId: string) => Promise<void>;
  changeBatter: (
    matchId: string,
    inningsId: string,
    params: { slot: 'striker' | 'non_striker'; inBatterId: string }
  ) => Promise<void>;
  startSuperOver: (matchId: string, config: SuperOverConfig) => Promise<void>;
  startNextSuperOverInnings: (
    matchId: string,
    params: { openingStrikerId: string; openingNonStrikerId: string; openingBowlerId: string }
  ) => Promise<void>;
  endInnings: (matchId: string, inningsId: string) => Promise<void>;
  resetLocalDemoData: () => Promise<void>;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

function assertCanScoreMatchForState(
  curState: AppDatabaseState,
  match: MatchRecord,
  scorerConfig?: ScorerConfig | null,
  action: ScoringActionKind = 'live'
): Profile | null {
  const actor = curState.profiles.find((p) => p.id === curState.activeProfileId) ?? null;
  const actorPlayer = actor
    ? curState.players.find((pl) => pl.profileId === actor.id) ??
      (actor.phone ? curState.players.find((pl) => pl.phone === actor.phone) : null) ??
      null
    : null;
  if (!canPerformScoringAction({ match, profile: actor, player: actorPlayer, scorerConfig, action })) {
    throw new Error(
      'Permission denied: only the assigned authorized scorer or an administrator can perform this action.'
    );
  }
  return actor;
}

function assertIsAdminForState(curState: AppDatabaseState): Profile {
  const actor = curState.profiles.find((p) => p.id === curState.activeProfileId);
  if (!actor || actor.role !== 'admin') {
    throw new Error('Only administrators can perform this action.');
  }
  return actor;
}

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const mode: DataMode = isSupabaseConfigured() ? 'supabase' : 'local_dev';
  const [state, setState] = useState<AppDatabaseState>(() => ({
    profiles: [],
    players: [],
    guestPlayers: [],
    matches: [],
    pinResetRequests: [],
    activeProfileId: null,
  }));
  const [isReady, setIsReady] = useState(false);
  const [isScoringBusy, setIsScoringBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);

  const [syncSettings, setSyncSettings] = useState<SyncSettings>({
    frequencyMode: 'over_or_5m',
    intervalMinutes: 5,
    scoringMode: 'local_first',
    deviceId: 'dev-local',
  });
  const [syncEvents, setSyncEvents] = useState<SyncEvent[]>([]);
  const [scorerConfig, setScorerConfig] = useState<ScorerConfig>(() => createDefaultScorerConfig());
  const scorerConfigRef = useRef<ScorerConfig>(scorerConfig);
  const applyRemoteScorerConfig = useCallback((cfg?: ScorerConfig | null) => {
    if (!cfg) return;
    setScorerConfig(cfg);
    scorerConfigRef.current = cfg;
  }, []);
  const [syncStatus, setSyncStatus] = useState<SyncStatusState>({
    isSyncing: false,
    isOnline: true,
    pendingCount: 0,
    failedCount: 0,
    lastSuccessfulSyncAt: null,
    lastError: null,
    conflictWarning: null,
  });

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const syncSettingsRef = useRef(syncSettings);
  useEffect(() => {
    syncSettingsRef.current = syncSettings;
  }, [syncSettings]);

  const liveChannelRef = useRef<ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowserClient>>['channel']> | null>(null);
  const lastLocalMutationAtRef = useRef<number>(0);
  const lastLiveRefreshAtRef = useRef<number>(0);
  const broadcastLiveSync = useCallback(() => {
    lastLocalMutationAtRef.current = Date.now();
    try {
      void liveChannelRef.current?.send({
        type: 'broadcast',
        event: 'live-update',
        payload: { ts: Date.now() },
      });
    } catch {
      // Ignore broadcast errors offline
    }
  }, []);

  const applyRemoteSyncPolicy = useCallback(async (policy?: GlobalSyncPolicy | null) => {
    if (!policy) return;
    const next: SyncSettings = {
      ...syncSettingsRef.current,
      frequencyMode: policy.frequencyMode,
      intervalMinutes: policy.intervalMinutes,
      scoringMode: policy.scoringMode,
    };
    setSyncSettings(next);
    syncSettingsRef.current = next;
    await saveSyncConfig({ settings: next });
  }, []);

  const scoringLockRef = useRef(false);
  const syncingLockRef = useRef(false);
  const recentMutationIdsRef = useRef<Set<string>>(new Set());

  const refreshSyncQueueStats = useCallback(async () => {
    const events = await getAllSyncEvents();
    const pendingCount = events.filter((e) => e.status === 'pending' || e.status === 'syncing').length;
    const failedCount = events.filter((e) => e.status === 'failed').length;
    setSyncEvents(events);
    setSyncStatus((prev) => ({
      ...prev,
      pendingCount,
      failedCount,
    }));
  }, []);

  const commitState = useCallback(
    (updater: (prev: AppDatabaseState) => AppDatabaseState) => {
      setState((prev) => {
        const next = updater(prev);
        stateRef.current = next;
        saveSessionProfileId(next.activeProfileId);
        void saveLocalSnapshot(next);
        return next;
      });
    },
    []
  );

  const recordSyncEvent = useCallback(
    async (matchId: string | null, eventType: SyncEventType, payload: unknown) => {
      await enqueueSyncEvent({ matchId, eventType, payload });
      await refreshSyncQueueStats();
    },
    [refreshSyncQueueStats]
  );

  const syncNow = useCallback(
    async (matchIdFilter?: string): Promise<{ ok: boolean; message: string }> => {
      if (syncingLockRef.current) {
        return { ok: false, message: 'Sync already in progress.' };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus((prev) => ({
          ...prev,
          isOnline: false,
          lastError: 'Offline — events safely queued in IndexedDB.',
        }));
        return { ok: false, message: 'Device is offline. Queued safely in IndexedDB.' };
      }

      syncingLockRef.current = true;
      setSyncStatus((prev) => ({ ...prev, isSyncing: true, lastError: null }));

      try {
        const pendingAll = await getPendingOrFailedSyncEvents();
        const toUpload = matchIdFilter
          ? pendingAll.filter((e) => e.matchId === matchIdFilter || e.matchId === null)
          : pendingAll;

        if (toUpload.length === 0) {
          let syncedAtServer: string | null = null;
          let syncFetchError: string | null = null;
          try {
            const policyRes = await fetch('/api/sync');
            if (policyRes.ok) {
              const policyJson = (await policyRes.json()) as {
                ok?: boolean;
                syncPolicy?: GlobalSyncPolicy;
                scorerConfig?: ScorerConfig;
              };
              if (policyJson.ok) {
                await applyRemoteSyncPolicy(policyJson.syncPolicy);
                applyRemoteScorerConfig(policyJson.scorerConfig);
                syncedAtServer = new Date().toISOString();
              } else {
                syncFetchError = 'Server did not confirm sync status.';
              }
            } else {
              syncFetchError = `Sync check failed (${policyRes.status})`;
            }
          } catch {
            syncFetchError = 'Unable to reach sync server.';
          }

          if (!syncedAtServer) {
            setSyncStatus((prev) => ({
              ...prev,
              isSyncing: false,
              lastError: syncFetchError,
            }));
            return { ok: false, message: syncFetchError ?? 'Unable to reach sync server.' };
          }

          await saveSyncConfig({ lastSuccessfulSyncAt: syncedAtServer, lastError: null });
          setSyncStatus((prev) => ({
            ...prev,
            isSyncing: false,
            lastSuccessfulSyncAt: syncedAtServer,
            lastError: null,
          }));
          return { ok: true, message: 'Already up to date.' };
        }

        const eventIds = toUpload.map((e) => e.eventId);
        await markSyncEventsSyncing(eventIds);
        await refreshSyncQueueStats();

        const referencedMatchIds = new Set(
          toUpload.map((e) => e.matchId).filter((id): id is string => Boolean(id))
        );
        const matchesToSync = stateRef.current.matches.filter((m) =>
          referencedMatchIds.has(m.id)
        );

        const res = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: syncSettingsRef.current.deviceId,
            scoringMode: syncSettingsRef.current.scoringMode,
            events: toUpload,
            snapshot: {
              matches: matchesToSync,
            },
          }),
        });

        const json = (await res.json()) as {
          ok: boolean;
          ackedEventIds?: string[];
          conflicts?: Array<{ matchId: string; message: string }>;
          serverTimestamp?: string;
          syncPolicy?: GlobalSyncPolicy;
          scorerConfig?: ScorerConfig;
          error?: string;
        };

        if (!res.ok || !json.ok) {
          const errMsg = json.error ?? `Sync failed (${res.status})`;
          await markSyncEventsFailed(eventIds, errMsg);
          await saveSyncConfig({ lastError: errMsg });
          await refreshSyncQueueStats();
          setSyncStatus((prev) => ({
            ...prev,
            isSyncing: false,
            lastError: errMsg,
          }));
          return { ok: false, message: errMsg };
        }

        const acked = json.ackedEventIds ?? [];
        const serverTs = json.serverTimestamp ?? new Date().toISOString();
        await markSyncEventsAcked(acked, serverTs);

        const ackedSet = new Set(acked);
        const unacked = eventIds.filter((id) => !ackedSet.has(id));
        if (unacked.length > 0 && json.conflicts && json.conflicts.length > 0) {
          await markSyncEventsFailed(unacked, json.conflicts[0].message);
        }

        // Update local match lastSyncedAt for synced matches
        if (matchesToSync.length > 0) {
          const syncedMatchIds = new Set(
            matchesToSync
              .filter((m) => !json.conflicts?.some((c) => c.matchId === m.id))
              .map((m) => m.id)
          );
          if (syncedMatchIds.size > 0) {
            commitState((prev) => ({
              ...prev,
              matches: prev.matches.map((m) =>
                syncedMatchIds.has(m.id) ? { ...m, lastSyncedAt: serverTs } : m
              ),
            }));
          }
        }

        await applyRemoteSyncPolicy(json.syncPolicy);
        applyRemoteScorerConfig(json.scorerConfig);
        await saveSyncConfig({ lastSuccessfulSyncAt: serverTs, lastError: null });
        await refreshSyncQueueStats();

        const conflictWarning =
          json.conflicts && json.conflicts.length > 0 ? json.conflicts[0].message : null;

        setSyncStatus((prev) => ({
          ...prev,
          isSyncing: false,
          lastSuccessfulSyncAt: serverTs,
          lastError: null,
          conflictWarning,
        }));

        return {
          ok: true,
          message: `Synced ${acked.length} event${acked.length === 1 ? '' : 's'}.`,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error during sync.';
        const pendingNow = await getPendingOrFailedSyncEvents();
        await markSyncEventsFailed(
          pendingNow.map((e) => e.eventId),
          msg
        );
        await saveSyncConfig({ lastError: msg });
        await refreshSyncQueueStats();
        setSyncStatus((prev) => ({
          ...prev,
          isSyncing: false,
          lastError: msg,
        }));
        return { ok: false, message: msg };
      } finally {
        syncingLockRef.current = false;
      }
    },
    [applyRemoteScorerConfig, applyRemoteSyncPolicy, commitState, refreshSyncQueueStats]
  );

  const clearSyncQueue = useCallback(async () => {
    await clearAllSyncEvents();
    await saveSyncConfig({ lastError: null });
    setSyncEvents([]);
    setSyncStatus((prev) => ({
      ...prev,
      pendingCount: 0,
      failedCount: 0,
      lastError: null,
      conflictWarning: null,
    }));
  }, []);

  const liveRefreshLockRef = useRef(false);
  const refreshLiveState = useCallback(async () => {
    if (liveRefreshLockRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    liveRefreshLockRef.current = true;
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as {
        ok?: boolean;
        authenticated?: boolean;
        activeProfile?: Profile | null;
        profiles?: Profile[];
        players?: RegisteredPlayer[];
        guestPlayers?: GuestPlayer[];
        matches?: MatchRecord[];
        pinResetRequests?: PinResetRequest[];
        syncPolicy?: GlobalSyncPolicy;
        scorerConfig?: ScorerConfig | null;
      };
      if (!json.ok) return;
      if (json.syncPolicy) void applyRemoteSyncPolicy(json.syncPolicy);
      if (json.scorerConfig) applyRemoteScorerConfig(json.scorerConfig);

      if (!json.authenticated || !json.activeProfile) {
        if (stateRef.current.activeProfileId) {
          saveSessionProfileId(null);
          commitState((prev) => ({
            ...prev,
            activeProfileId: null,
            profiles: [],
            players: [],
            guestPlayers: [],
            matches: [],
            pinResetRequests: [],
          }));
        }
        return;
      }

      const pending = await getPendingOrFailedSyncEvents();
      const pendingMatchIds = new Set(
        pending.map((e) => e.matchId).filter((id): id is string => Boolean(id))
      );

      commitState((prev) => ({
        ...prev,
        activeProfileId: json.activeProfile!.id,
        profiles: json.profiles ?? prev.profiles,
        players: json.players ?? prev.players,
        guestPlayers: json.guestPlayers ?? prev.guestPlayers,
        pinResetRequests: json.pinResetRequests ?? prev.pinResetRequests ?? [],
        matches:
          pendingMatchIds.size > 0
            ? (json.matches ?? prev.matches).map((serverMatch) => {
                if (!pendingMatchIds.has(serverMatch.id)) return serverMatch;
                return prev.matches.find((lm) => lm.id === serverMatch.id) ?? serverMatch;
              })
            : json.matches ?? prev.matches,
      }));
    } catch {
      // Ignore transient network errors during background live refresh
    } finally {
      liveRefreshLockRef.current = false;
    }
  }, [applyRemoteScorerConfig, applyRemoteSyncPolicy, commitState]);

  // Initial load from IndexedDB (Dexie) + legacy migration + optional Supabase sync
  useEffect(() => {
    let cancelled = false;

    async function init() {
      const cfg = await loadSyncConfig();
      if (!cancelled) {
        setSyncSettings(cfg.settings);
        setSyncStatus((prev) => ({
          ...prev,
          isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
          lastSuccessfulSyncAt: cfg.lastSuccessfulSyncAt,
          lastError: cfg.lastError,
        }));
      }

      type LiveSnapData = {
        ok?: boolean;
        authenticated?: boolean;
        activeProfile?: Profile | null;
        profiles?: Profile[];
        players?: RegisteredPlayer[];
        guestPlayers?: GuestPlayer[];
        matches?: MatchRecord[];
        pinResetRequests?: PinResetRequest[];
        syncPolicy?: GlobalSyncPolicy;
        scorerConfig?: ScorerConfig | null;
      };

      let sessionActiveProfile: Profile | null = null;
      let sessionProfiles: Profile[] = [];
      let liveSnap: LiveSnapData | null = null;

      if (typeof navigator === 'undefined' || navigator.onLine) {
        try {
          const [policyRes, stateRes] = await Promise.all([
            fetch('/api/sync'),
            fetch('/api/state', { cache: 'no-store' }),
          ]);
          if (policyRes.ok && !cancelled) {
            const policyJson = (await policyRes.json()) as {
              syncPolicy?: GlobalSyncPolicy;
              scorerConfig?: ScorerConfig;
            };
            await applyRemoteSyncPolicy(policyJson.syncPolicy);
            applyRemoteScorerConfig(policyJson.scorerConfig);
          }
          if (stateRes.ok && !cancelled) {
            const stateJson = (await stateRes.json()) as LiveSnapData;
            liveSnap = stateJson;
            if (stateJson.scorerConfig) applyRemoteScorerConfig(stateJson.scorerConfig);
            sessionActiveProfile = stateJson.activeProfile ?? null;
            sessionProfiles = Array.isArray(stateJson.profiles) ? stateJson.profiles : [];
            if (sessionActiveProfile?.id) {
              saveSessionProfileId(sessionActiveProfile.id);
            } else {
              saveSessionProfileId(null);
            }
          }
        } catch {
          // Offline or unreachable; keep cached policy & session
        }
      }

      if (mode === 'local_dev') {
        let loaded = await loadLocalSnapshot();

        // Migrate any existing Prompt 1 localStorage snapshot cleanly into IndexedDB
        if (!loaded && typeof window !== 'undefined') {
          try {
            const raw = window.localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
            if (raw) {
              const parsed = JSON.parse(raw) as AppDatabaseState;
              if (Array.isArray(parsed.players) && Array.isArray(parsed.matches)) {
                loaded = parsed;
                await saveLocalSnapshot(parsed);
              }
            }
          } catch {
            // Fall through to initial seed
          }
        }

        if (!loaded) {
          loaded = createInitialSeedState();
          await saveLocalSnapshot(loaded);
        }

        if (!cancelled) {
          const mergedProfilesMap = new Map(loaded.profiles.map((p) => [p.id, p]));
          for (const p of sessionProfiles) mergedProfilesMap.set(p.id, p);
          if (sessionActiveProfile) mergedProfilesMap.set(sessionActiveProfile.id, sessionActiveProfile);
          const mergedProfiles = Array.from(mergedProfilesMap.values());

          const savedSessionId = readSessionProfileId();
          const hydratedId =
            sessionActiveProfile?.id ??
            loaded.activeProfileId ??
            (savedSessionId && mergedProfiles.some((p) => p.id === savedSessionId)
              ? savedSessionId
              : null);
          const hydrated: AppDatabaseState = {
            ...loaded,
            profiles: mergedProfiles,
            activeProfileId: hydratedId,
          };
          setState(hydrated);
          stateRef.current = hydrated;
          await saveLocalSnapshot(hydrated);
          await refreshSyncQueueStats();
          setIsReady(true);
        }
        return;
      }

      // Supabase Cloud Mode + IndexedDB local cache
      const cached = await loadLocalSnapshot();
      const savedSessionId = readSessionProfileId();
      if (cached && !cancelled) {
        const cachedMap = new Map(cached.profiles.map((p) => [p.id, p]));
        for (const p of sessionProfiles) cachedMap.set(p.id, p);
        if (sessionActiveProfile) cachedMap.set(sessionActiveProfile.id, sessionActiveProfile);
        const cachedProfiles = Array.from(cachedMap.values());
        const cachedHydratedId =
          sessionActiveProfile?.id ??
          cached.activeProfileId ??
          (savedSessionId && cachedProfiles.some((p) => p.id === savedSessionId)
            ? savedSessionId
            : null);
        const nextCached: AppDatabaseState = {
          ...cached,
          profiles: cachedProfiles,
          activeProfileId: cachedHydratedId,
        };
        setState(nextCached);
        stateRef.current = nextCached;
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (!cancelled) setIsReady(true);
        return;
      }

      try {
        const [loaded, pendingQueue] = await Promise.all([
          liveSnap?.authenticated
            ? Promise.resolve({
                profiles: liveSnap.profiles ?? [],
                players: liveSnap.players ?? [],
                guestPlayers: liveSnap.guestPlayers ?? [],
                matches: liveSnap.matches ?? [],
              })
            : fetchSupabaseState(supabase),
          getPendingOrFailedSyncEvents(),
        ]);
        if (!cancelled) {
          const hasPendingOfflineEdits = pendingQueue.length > 0;

          if (liveSnap && !liveSnap.authenticated) {
            // Cookie absent or revoked (e.g. account deleted by Admin)
            saveSessionProfileId(null);
            const cleanOut: AppDatabaseState = {
              profiles: [],
              players: [],
              guestPlayers: [],
              matches: [],
              pinResetRequests: [],
              activeProfileId: null,
            };
            setState(cleanOut);
            stateRef.current = cleanOut;
            await saveLocalSnapshot(cleanOut);
            await refreshSyncQueueStats();
            setIsReady(true);
            return;
          }

          const profileMap = new Map<string, Profile>();
          if (hasPendingOfflineEdits) {
            for (const p of cached?.profiles ?? []) profileMap.set(p.id, p);
          }
          for (const p of loaded.profiles ?? []) profileMap.set(p.id, p);
          for (const p of sessionProfiles) profileMap.set(p.id, p);
          if (sessionActiveProfile) profileMap.set(sessionActiveProfile.id, sessionActiveProfile);
          const mergedProfiles = Array.from(profileMap.values());

          const authoritativePlayers = liveSnap?.players ?? loaded.players ?? [];
          const authoritativeGuests = liveSnap?.guestPlayers ?? loaded.guestPlayers ?? [];
          const authoritativeMatches = liveSnap?.matches ?? loaded.matches ?? [];
          const authoritativeRequests = liveSnap?.pinResetRequests ?? [];

          const baseState: AppDatabaseState = hasPendingOfflineEdits && cached
            ? {
                ...cached,
                profiles: mergedProfiles,
                players: authoritativePlayers,
                guestPlayers: authoritativeGuests,
                pinResetRequests: authoritativeRequests,
              }
            : {
                profiles: mergedProfiles,
                players: authoritativePlayers,
                guestPlayers: authoritativeGuests,
                matches: authoritativeMatches,
                pinResetRequests: authoritativeRequests,
                activeProfileId: sessionActiveProfile?.id ?? null,
              };

          const resolvedProfileId = sessionActiveProfile?.id ?? null;

          const nextState: AppDatabaseState = {
            ...baseState,
            activeProfileId: resolvedProfileId,
          };

          setState(nextState);
          stateRef.current = nextState;
          await saveLocalSnapshot(nextState);
          await refreshSyncQueueStats();
          setIsReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          const fallback = cached ?? createInitialSeedState();
          setState(fallback);
          stateRef.current = fallback;
          await saveLocalSnapshot(fallback);
          setSyncError(
            err instanceof Error
              ? `${err.message} (Using local IndexedDB cache; run supabase/ALL_IN_ONE_SETUP.sql in Supabase SQL Editor if tables are missing.)`
              : 'Offline — using local IndexedDB cache.'
          );
          await refreshSyncQueueStats();
          setIsReady(true);
        }
      }
    }

    void init();

    // Register PWA Service Worker
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    return () => {
      cancelled = true;
    };
  }, [mode, applyRemoteScorerConfig, applyRemoteSyncPolicy, refreshSyncQueueStats]);

  // Automatic background sync triggers: connectivity restore, app resume, and configurable timer
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setSyncStatus((prev) => ({ ...prev, isOnline: true }));
      if (syncSettingsRef.current.frequencyMode !== 'manual') {
        void syncNow();
      }
    };

    const handleOffline = () => {
      setSyncStatus((prev) => ({ ...prev, isOnline: false }));
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && syncSettingsRef.current.frequencyMode !== 'manual') {
        void syncNow();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    let timerId: number | null = null;
    if (syncSettings.frequencyMode !== 'manual') {
      timerId = window.setInterval(() => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        void getPendingOrFailedSyncEvents().then((pending) => {
          if (pending.length > 0) {
            void syncNow();
          }
        });
      }, 30 * 1000);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (timerId !== null) window.clearInterval(timerId);
    };
  }, [syncSettings.frequencyMode, syncSettings.intervalMinutes, syncNow]);

  // Multi-device live sync across all logged-in phones (Supabase Realtime + Broadcast + focus/poll)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let debounceTimer: number | null = null;
    const scheduleLiveRefresh = (fromRealtime = false) => {
      if (!stateRef.current.activeProfileId) return;
      const now = Date.now();
      // Ignore postgres_changes echoes from our own local mutations within 2.5s
      if (fromRealtime && now - lastLocalMutationAtRef.current < 2500) {
        return;
      }
      // Throttle repeated focus/visibility refreshes within 5s
      if (!fromRealtime && now - lastLiveRefreshAtRef.current < 5000) {
        return;
      }
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        lastLiveRefreshAtRef.current = Date.now();
        void refreshLiveState();
      }, 450);
    };

    const onFocus = () => scheduleLiveRefresh(false);
    const onVis = () => {
      if (document.visibilityState === 'visible') scheduleLiveRefresh(false);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);

    // Only use a gentle 30s fallback poll in local_dev mode; Supabase mode uses Realtime
    const livePollId =
      mode === 'local_dev'
        ? window.setInterval(() => {
            if (document.visibilityState === 'visible' && stateRef.current.activeProfileId) {
              void refreshLiveState();
            }
          }, 30000)
        : null;

    let cleanupChannel: (() => void) | undefined;
    if (mode === 'supabase') {
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        const channel = supabase
          .channel('scoreit-live-all')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'sync_policy' },
            (payload) => {
              const row = payload.new as
                | {
                    frequency_mode?: SyncSettings['frequencyMode'];
                    interval_minutes?: 1 | 5 | 10;
                    scoring_mode?: SyncSettings['scoringMode'];
                    updated_by?: string | null;
                    updated_at?: string;
                  }
                | undefined;
              if (row?.frequency_mode && row?.scoring_mode) {
                void applyRemoteSyncPolicy({
                  frequencyMode: row.frequency_mode,
                  intervalMinutes: row.interval_minutes ?? 5,
                  scoringMode: row.scoring_mode,
                  updatedBy: row.updated_by ?? null,
                  updatedAt: row.updated_at ?? new Date().toISOString(),
                });
              }
            }
          )
          .on('broadcast', { event: 'live-update' }, () => {
            scheduleLiveRefresh(true);
          });

        const watchedTables = [
          'players',
          'guest_players',
          'matches',
          'match_rules',
          'match_attendance',
          'teams',
          'team_players',
          'innings',
          'deliveries',
          'wickets',
          'match_results',
          'pin_reset_requests',
        ];
        for (const tbl of watchedTables) {
          channel.on('postgres_changes', { event: '*', schema: 'public', table: tbl }, () => {
            scheduleLiveRefresh(true);
          });
        }

        channel.subscribe();
        liveChannelRef.current = channel;
        cleanupChannel = () => {
          liveChannelRef.current = null;
          void supabase.removeChannel(channel);
        };
      }
    }

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
      if (livePollId !== null) window.clearInterval(livePollId);
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      cleanupChannel?.();
    };
  }, [mode, applyRemoteSyncPolicy, refreshLiveState]);

  const updateScorerConfig = useCallback(
    async (patch: Partial<ScorerConfig>): Promise<{ ok: boolean; error?: string }> => {
      try {
        const actor = assertIsAdminForState(stateRef.current);
        void actor;
        const res = await fetch('/api/admin/scorer-config', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          error?: string;
          scorerConfig?: ScorerConfig;
        };
        if (!res.ok || !json.ok || !json.scorerConfig) {
          return { ok: false, error: json.error ?? 'Failed to save scorer configuration.' };
        }
        applyRemoteScorerConfig(json.scorerConfig);
        broadcastLiveSync();
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to save scorer configuration.',
        };
      }
    },
    [applyRemoteScorerConfig, broadcastLiveSync]
  );

  const updateSyncSettings = useCallback(async (patch: Partial<SyncSettings>) => {
    const curState = stateRef.current;
    const active = curState.profiles.find((p) => p.id === curState.activeProfileId);
    if (!active || active.role !== 'admin') {
      return;
    }
    const next = { ...syncSettingsRef.current, ...patch };
    setSyncSettings(next);
    syncSettingsRef.current = next;
    await saveSyncConfig({ settings: next });
    try {
      await fetch('/api/sync', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileId: active.id,
          frequencyMode: next.frequencyMode,
          intervalMinutes: next.intervalMinutes,
          scoringMode: next.scoringMode,
        }),
      });
    } catch {
      // Saved locally in IndexedDB; will retry when online
    }
  }, []);

  const activeProfile = useMemo(
    () => state.profiles.find((p) => p.id === state.activeProfileId) ?? null,
    [state.profiles, state.activeProfileId]
  );

  const activePlayer = useMemo(() => {
    if (!activeProfile) return null;
    return (
      state.players.find((pl) => pl.profileId === activeProfile.id) ??
      state.players.find((pl) => pl.phone === activeProfile.phone) ??
      null
    );
  }, [activeProfile, state.players]);

  const completeTour = useCallback(async () => {
    setTourOpen(false);
    const profId = stateRef.current.activeProfileId;
    if (!profId) return;
    commitState((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === profId ? { ...p, tourCompleted: true } : p
      ),
    }));
  }, [commitState]);

  // --------------------------------------------------------------------------
  // Authentication (No Verification — Instant Sign-Up & Mobile + 4-Digit PIN)
  // --------------------------------------------------------------------------
  const signUpDirect = useCallback(
    async ({
      fullName: rawName,
      phone: rawPhone,
      email: rawEmail,
      pin: rawPin,
      linkExistingPlayerId,
    }: {
      fullName: string;
      phone: string;
      email?: string;
      pin?: string;
      linkExistingPlayerId?: string;
    }) => {
      const fullName = rawName.trim();
      const phone = normalizePhone(rawPhone);
      const email = rawEmail?.trim().toLowerCase() || null;
      const pin = (rawPin ?? '1234').trim();

      if (!phone || phone.length < 10) {
        return { ok: false, message: 'Enter a valid mobile number (at least 10 digits).' };
      }
      if (!/^\d{4}$/.test(pin)) {
        return { ok: false, message: 'Enter a 4-digit PIN (e.g. 1234).' };
      }

      const localExistingPlayer =
        stateRef.current.players.find((pl) => normalizePhone(pl.phone) === phone) ?? null;
      const matchingGuest =
        stateRef.current.guestPlayers.find(
          (g) => g.phone && normalizePhone(g.phone) === phone && !g.linkedPlayerId
        ) ?? undefined;

      if (!localExistingPlayer && !fullName && !linkExistingPlayerId) {
        return {
          ok: false,
          matchingGuest,
          message: 'Enter your full name to register.',
        };
      }

      try {
        const res = await fetch('/api/players/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: fullName || localExistingPlayer?.fullName || 'ScoreIt Player',
            phone,
            email,
            pin,
            linkExistingPlayerId,
            setSession: true,
          }),
        });
        const json = (await res.json()) as {
          ok: boolean;
          error?: string;
          duplicatePlayer?: RegisteredPlayer | null;
          hasPin?: boolean;
          profile?: Profile;
          player?: RegisteredPlayer;
          autoMergedGuestIds?: string[];
        };

        if (!res.ok || !json.ok || !json.profile || !json.player) {
          return {
            ok: false,
            message: json.error ?? 'Could not complete sign up.',
            existingPlayer: json.duplicatePlayer ?? localExistingPlayer ?? undefined,
            hasPin: Boolean(json.hasPin),
            matchingGuest,
          };
        }

        const prof = json.profile;
        const player = json.player;
        const mergedGuestSet = new Set(json.autoMergedGuestIds ?? []);
        saveSessionProfileId(prof.id);

        commitState((prev) => {
          const profiles = prev.profiles.some((p) => p.id === prof.id)
            ? prev.profiles.map((p) => (p.id === prof.id ? prof : p))
            : [...prev.profiles, prof];
          const players = prev.players.some((pl) => pl.id === player.id)
            ? prev.players.map((pl) => (pl.id === player.id ? player : pl))
            : [...prev.players, player];
          const guestPlayers = prev.guestPlayers
            .filter((g) => !mergedGuestSet.has(g.id))
            .map((g) =>
              g.phone && normalizePhone(g.phone) === phone && !g.linkedPlayerId
                ? { ...g, linkedPlayerId: player.id, linkedAt: new Date().toISOString() }
                : g
            );
          return {
            ...prev,
            profiles,
            players,
            guestPlayers,
            activeProfileId: prof.id,
          };
        });

        if (!prof.tourCompleted) setTourOpen(true);
        return {
          ok: true,
          message: `Welcome, ${player.fullName}! Account ready (${player.playerUid}).`,
        };
      } catch (err) {
        if (mode === 'supabase') {
          return {
            ok: false,
            message: err instanceof Error ? err.message : 'Network error during sign up.',
          };
        }
        // Offline local_dev fallback
        const existingProf = stateRef.current.profiles.find((p) => p.phone === phone);
        const profId = existingProf?.id ?? generateId();
        const finalName = fullName || localExistingPlayer?.fullName || 'ScoreIt Player';
        const nextProf: Profile = existingProf
          ? { ...existingProf, email: email ?? existingProf.email, hasPin: true }
          : {
              id: profId,
              authUserId: null,
              phone,
              fullName: finalName,
              email,
              avatarUrl: null,
              role: stateRef.current.profiles.length === 0 ? 'admin' : 'player',
              hasPin: true,
              tourCompleted: false,
              createdAt: new Date().toISOString(),
            };
        const targetPlayer =
          localExistingPlayer ??
          ({
            id: generateId(),
            playerUid: nextUidNumber(
              stateRef.current.players.map((p) => p.playerUid),
              'PLY-',
              1001
            ),
            profileId: profId,
            fullName: finalName,
            phone,
            email,
            avatarUrl: null,
            battingStyle: 'right_hand',
            bowlingStyle: 'right_arm_medium',
            isActive: true,
            createdAt: new Date().toISOString(),
          } satisfies RegisteredPlayer);

        commitState((prev) => ({
          ...prev,
          profiles: existingProf
            ? prev.profiles.map((p) => (p.id === profId ? nextProf : p))
            : [...prev.profiles, nextProf],
          players: localExistingPlayer
            ? prev.players.map((pl) =>
                pl.id === targetPlayer.id ? { ...pl, profileId: profId } : pl
              )
            : [...prev.players, targetPlayer],
          activeProfileId: profId,
        }));
        if (!nextProf.tourCompleted) setTourOpen(true);
        return {
          ok: true,
          message: `Welcome, ${targetPlayer.fullName}! Account saved locally.`,
        };
      }
    },
    [commitState, mode]
  );

  const loginWithPhonePin = useCallback(
    async (rawPhone: string, rawPin: string) => {
      const phone = normalizePhone(rawPhone);
      const pin = rawPin.trim();
      if (!phone || phone.length < 10) {
        return { ok: false, message: 'Enter a valid mobile number.' };
      }
      if (!/^\d{4}$/.test(pin)) {
        return { ok: false, message: 'Enter your 4-digit PIN.' };
      }

      const res = await fetch('/api/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'player_login', phone, pin }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        profile?: Profile;
        player?: RegisteredPlayer | null;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.profile) {
        return { ok: false, message: json.error ?? 'Invalid mobile number or 4-digit PIN.' };
      }

      const prof = json.profile;
      const returnedPlayer = json.player ?? null;
      saveSessionProfileId(prof.id);

      commitState((prev) => {
        const hasProf = prev.profiles.some((p) => p.id === prof.id);
        const profiles = hasProf
          ? prev.profiles.map((p) => (p.id === prof.id ? prof : p))
          : [...prev.profiles, prof];
        const players =
          returnedPlayer && !prev.players.some((pl) => pl.id === returnedPlayer.id)
            ? [...prev.players, returnedPlayer]
            : prev.players;
        return {
          ...prev,
          profiles,
          players,
          activeProfileId: prof.id,
        };
      });
      void refreshLiveState();

      return { ok: true, message: `Signed in as ${prof.fullName}.` };
    },
    [commitState, refreshLiveState]
  );

  const loginWithAdminPin = useCallback(
    async (username: string, rawPin: string) => {
      const cleanName = username.trim();
      const pin = rawPin.trim();
      if (!cleanName) {
        return { ok: false, message: 'Enter admin name.' };
      }
      if (!/^\d{4}$/.test(pin)) {
        return { ok: false, message: 'Enter 4-digit admin pass.' };
      }

      const res = await fetch('/api/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'admin_login', username: cleanName, pin }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        profile?: Profile;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.profile) {
        return { ok: false, message: json.error ?? 'Invalid admin credentials.' };
      }

      const adminProf = json.profile;
      saveSessionProfileId(adminProf.id);
      commitState((prev) => {
        const exists = prev.profiles.some((p) => p.id === adminProf.id);
        return {
          ...prev,
          profiles: exists
            ? prev.profiles.map((p) => (p.id === adminProf.id ? adminProf : p))
            : [...prev.profiles, adminProf],
          activeProfileId: adminProf.id,
        };
      });
      void refreshLiveState();

      return { ok: true, message: `Signed in as Admin (${adminProf.fullName}).` };
    },
    [commitState, refreshLiveState]
  );

  const setProfilePin = useCallback(
    async (rawPin: string) => {
      const pin = rawPin.trim();
      if (!/^\d{4}$/.test(pin)) {
        return { ok: false, message: 'PIN must be exactly 4 digits.' };
      }
      const prof = stateRef.current.profiles.find((p) => p.id === stateRef.current.activeProfileId);
      if (!prof) return { ok: false, message: 'Sign in first.' };

      const res = await fetch('/api/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_pin',
          profileId: prof.id,
          phone: prof.phone || null,
          email: prof.email,
          fullName: prof.fullName,
          role: prof.role,
          pin,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        return { ok: false, message: json.error ?? 'Failed to save PIN.' };
      }

      commitState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === prof.id ? { ...p, hasPin: true } : p
        ),
      }));
      return { ok: true, message: '4-digit PIN updated!' };
    },
    [commitState]
  );

  const requestPinReset = useCallback(async (rawPhone: string) => {
    const phone = normalizePhone(rawPhone);
    if (!phone || phone.length < 10) {
      return { ok: false, message: 'Enter your registered 10-digit mobile number.' };
    }
    try {
      const res = await fetch('/api/auth/forgot-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const json = (await res.json()) as { ok: boolean; message?: string; error?: string };
      if (!res.ok || !json.ok) {
        return { ok: false, message: json.error ?? 'Failed to send PIN reset request.' };
      }
      broadcastLiveSync();
      return {
        ok: true,
        message:
          json.message ??
          'PIN reset request sent to Admin! Once reset to 1234, sign in and change your PIN.',
      };
    } catch {
      return { ok: false, message: 'Network error while sending reset request.' };
    }
  }, [broadcastLiveSync]);

  const adminResetPlayerPin = useCallback(
    async (targetProfileId: string, requestId?: string | null, dismissOnly?: boolean) => {
      const actor = assertIsAdminForState(stateRef.current);
      const res = await fetch('/api/admin/reset-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorProfileId: actor.id,
          targetProfileId,
          requestId: requestId ?? null,
          dismissOnly: Boolean(dismissOnly),
        }),
      });
      const json = (await res.json()) as { ok: boolean; message?: string; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? 'Failed to reset player PIN.');
      }

      commitState((prev) => ({
        ...prev,
        pinResetRequests: (prev.pinResetRequests ?? []).filter(
          (req) =>
            req.id !== requestId &&
            (Boolean(dismissOnly) || req.profileId !== targetProfileId)
        ),
      }));
      broadcastLiveSync();
      return { ok: true, message: json.message ?? 'PIN reset to 1234.' };
    },
    [commitState, broadcastLiveSync]
  );

  const signOut = useCallback(async () => {
    saveSessionProfileId(null);
    await fetch('/api/auth/session', { method: 'DELETE' }).catch(() => undefined);
    if (mode === 'supabase') {
      const supabase = getSupabaseBrowserClient();
      if (supabase) await supabase.auth.signOut();
    }
    commitState((prev) => ({ ...prev, activeProfileId: null }));
  }, [commitState, mode]);

  const updateProfileRole = useCallback(
    async (profileId: string, role: Profile['role']) => {
      const curState = stateRef.current;
      const actor = curState.profiles.find((p) => p.id === curState.activeProfileId);
      if (!actor || actor.role !== 'admin') {
        throw new Error('Only administrators can change user permissions.');
      }
      const target = curState.profiles.find((p) => p.id === profileId);
      if (target && isProtectedAdminProfile(target) && role !== 'admin') {
        throw new Error('Protected admin Shrot cannot be changed from admin role.');
      }

      const res = await fetch('/api/admin/profile-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorProfileId: actor.id,
          targetProfileId: profileId,
          role,
        }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? 'Failed to update user role.');
      }

      commitState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === profileId
            ? { ...p, role: isProtectedAdminProfile(p) ? 'admin' : role }
            : p
        ),
      }));
      broadcastLiveSync();
    },
    [commitState, broadcastLiveSync]
  );

  const registerPlayer = useCallback(
    async (input: RegisterPlayerInput): Promise<RegisterPlayerResult> => {
      assertIsAdminForState(stateRef.current);
      const phone = normalizePhone(input.phone);
      const email = input.email?.trim() || null;

      const duplicate = stateRef.current.players.find(
        (p) =>
          normalizePhone(p.phone) === phone ||
          (email && p.email && p.email.toLowerCase() === email.toLowerCase())
      );
      const matchingGuest =
        stateRef.current.guestPlayers.find(
          (g) => g.phone && normalizePhone(g.phone) === phone && !g.linkedPlayerId
        ) ?? null;

      if (mode === 'local_dev' && duplicate) {
        return { status: 'duplicate_player', player: duplicate, matchingGuest };
      }

      const pin = (input.pin ?? '1234').trim();

      try {
        const res = await fetch('/api/players/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: input.fullName.trim(),
            phone,
            email,
            pin,
            battingStyle: input.battingStyle ?? 'right_hand',
            bowlingStyle: input.bowlingStyle ?? 'right_arm_medium',
            playerRole: input.playerRole ?? 'all_rounder',
            bowlingArm: input.bowlingArm ?? 'right_arm',
            bowlingAction: input.bowlingAction ?? 'medium',
            isWicketkeeper: Boolean(input.isWicketkeeper),
          }),
        });
        const json = (await res.json()) as {
          ok: boolean;
          error?: string;
          duplicatePlayer?: RegisteredPlayer | null;
          profile?: Profile;
          player?: RegisteredPlayer;
          autoMergedGuestIds?: string[];
        };

        if (res.status === 409 && json.duplicatePlayer) {
          return { status: 'duplicate_player', player: json.duplicatePlayer, matchingGuest };
        }
        if (!res.ok || !json.ok || !json.player || !json.profile) {
          throw new Error(json.error ?? 'Failed to register player on server.');
        }

        const createdPlayer = json.player;
        const createdProfile = json.profile;
        const mergedGuestSet = new Set(json.autoMergedGuestIds ?? []);
        commitState((prev) => ({
          ...prev,
          profiles: prev.profiles.some((p) => p.id === createdProfile.id)
            ? prev.profiles.map((p) => (p.id === createdProfile.id ? createdProfile : p))
            : [...prev.profiles, createdProfile],
          players: prev.players.some((p) => p.id === createdPlayer.id)
            ? prev.players.map((p) => (p.id === createdPlayer.id ? createdPlayer : p))
            : [...prev.players, createdPlayer],
          guestPlayers:
            mergedGuestSet.size > 0
              ? prev.guestPlayers.filter((g) => !mergedGuestSet.has(g.id))
              : prev.guestPlayers,
        }));
        return { status: 'created', player: createdPlayer, matchingGuest };
      } catch (err) {
        if (mode === 'supabase') {
          throw err instanceof Error ? err : new Error('Failed to register player.');
        }
      }

      const profileId = generateId();
      const newProfile: Profile = {
        id: profileId,
        authUserId: null,
        phone,
        fullName: input.fullName.trim(),
        email,
        avatarUrl: null,
        role: 'player',
        hasPin: true,
        tourCompleted: false,
        createdAt: new Date().toISOString(),
      };

      const uid = nextUidNumber(
        stateRef.current.players.map((p) => p.playerUid),
        'PLY-',
        1001
      );
      const newPlayer: RegisteredPlayer = {
        id: generateId(),
        playerUid: uid,
        profileId,
        fullName: input.fullName.trim(),
        phone,
        email,
        avatarUrl: null,
        battingStyle: input.battingStyle ?? 'right_hand',
        bowlingStyle: input.bowlingStyle ?? 'right_arm_medium',
        playerRole: input.playerRole ?? 'all_rounder',
        bowlingArm: input.bowlingArm ?? 'right_arm',
        bowlingAction: input.bowlingAction ?? 'medium',
        isWicketkeeper: Boolean(input.isWicketkeeper),
        isActive: true,
        createdAt: new Date().toISOString(),
      };

      commitState((prev) => ({
        ...prev,
        profiles: [...prev.profiles, newProfile],
        players: [...prev.players, newPlayer],
      }));

      return { status: 'created', player: newPlayer, matchingGuest };
    },
    [commitState, mode]
  );

  const updatePlayerCricketProfile = useCallback(
    async (
      playerId: string,
      patch: {
        battingStyle?: 'right_hand' | 'left_hand';
        playerRole?: PlayerCricketRole;
        bowlingArm?: BowlingArm | null;
        bowlingAction?: BowlingAction | null;
        bowlingStyle?: string;
        isWicketkeeper?: boolean;
      }
    ) => {
      const actor = stateRef.current.profiles.find((p) => p.id === stateRef.current.activeProfileId);
      const targetPlayer = stateRef.current.players.find((pl) => pl.id === playerId);
      if (!actor) throw new Error('Sign in required.');
      if (actor.role !== 'admin' && targetPlayer?.profileId !== actor.id) {
        throw new Error('You can only edit your own cricket profile.');
      }

      const derivedBowlingStyle =
        patch.bowlingStyle ??
        (patch.playerRole === 'batter'
          ? patch.isWicketkeeper
            ? 'wicketkeeper'
            : 'none'
          : `${patch.bowlingArm ?? targetPlayer?.bowlingArm ?? 'right_arm'}_${patch.bowlingAction ?? targetPlayer?.bowlingAction ?? 'medium'}`);

      try {
        const res = await fetch('/api/players/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actorProfileId: actor.id,
            playerId,
            patch: { ...patch, bowlingStyle: derivedBowlingStyle },
          }),
        });
        const json = (await res.json()) as { ok: boolean; error?: string };
        if (!res.ok || !json.ok) {
          throw new Error(json.error ?? 'Failed to update player profile.');
        }
      } catch (err) {
        if (mode === 'supabase') {
          throw err instanceof Error ? err : new Error('Failed to update player profile.');
        }
      }

      commitState((prev) => ({
        ...prev,
        players: prev.players.map((pl) =>
          pl.id === playerId ? { ...pl, ...patch, bowlingStyle: derivedBowlingStyle } : pl
        ),
      }));
    },
    [commitState, mode]
  );

  const archivePlayer = useCallback(
    async (playerId: string, archived: boolean = true) => {
      const actor = assertIsAdminForState(stateRef.current);
      const res = await fetch('/api/players/meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorProfileId: actor.id,
          action: 'archive',
          playerId,
          archived,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? 'Failed to update player archive status.');
      }
      commitState((prev) => ({
        ...prev,
        players: prev.players.map((p) =>
          p.id === playerId ? { ...p, isActive: !archived, isArchived: archived } : p
        ),
      }));
      broadcastLiveSync();
    },
    [commitState, broadcastLiveSync]
  );

  const deletePlayer = useCallback(
    async (playerId: string, pin: string) => {
      const actor = assertIsAdminForState(stateRef.current);
      if (!/^\d{4}$/.test(pin.trim())) {
        throw new Error('Enter your 4-digit PIN to confirm deletion.');
      }

      const targetPlayer = stateRef.current.players.find((p) => p.id === playerId);
      let preservedGuest: GuestPlayer | null = null;

      try {
        const res = await fetch('/api/players/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profileId: actor.id,
            playerId,
            pin: pin.trim(),
            playerName: targetPlayer?.fullName,
          }),
        });
        const json = (await res.json()) as {
          ok: boolean;
          error?: string;
          preservedGuest?: GuestPlayer | null;
        };
        if (!res.ok || !json.ok) {
          throw new Error(json.error ?? 'Failed to delete player.');
        }
        preservedGuest = json.preservedGuest ?? null;
      } catch (err) {
        throw err instanceof Error ? err : new Error('Failed to delete player from server.');
      }

      commitState((prev) => {
        const fallbackGuest: GuestPlayer | null = preservedGuest ?? null;

        return {
          ...prev,
          players: prev.players.filter((p) => p.id !== playerId),
          profiles: prev.profiles.filter(
            (prof) =>
              prof.id !== targetPlayer?.profileId ||
              prof.role === 'admin' ||
              isProtectedAdminProfile(prof)
          ),
          pinResetRequests: (prev.pinResetRequests ?? []).filter(
            (req) =>
              req.playerId !== playerId &&
              (!targetPlayer?.profileId || req.profileId !== targetPlayer.profileId)
          ),
          guestPlayers: fallbackGuest
            ? [
                ...prev.guestPlayers.map((g) =>
                  g.linkedPlayerId === playerId ? { ...g, linkedPlayerId: null } : g
                ),
                fallbackGuest,
              ]
            : prev.guestPlayers.map((g) =>
                g.linkedPlayerId === playerId ? { ...g, linkedPlayerId: null } : g
              ),
          matches: prev.matches.map((m) => ({
            ...m,
            assignedScorers: (m.assignedScorers ?? []).filter(
              (s) =>
                s.playerId !== playerId &&
                (!targetPlayer?.profileId || s.profileId !== targetPlayer.profileId)
            ),
            attendance: fallbackGuest
              ? m.attendance.map((a) =>
                  a.playerId === playerId
                    ? { ...a, playerId: null, guestPlayerId: fallbackGuest.id }
                    : a
                )
              : m.attendance.filter((a) => a.playerId !== playerId),
            teamPlayers: fallbackGuest
              ? m.teamPlayers.map((tp) =>
                  tp.playerId === playerId
                    ? { ...tp, playerId: null, guestPlayerId: fallbackGuest.id }
                    : tp
                )
              : m.teamPlayers.filter((tp) => tp.playerId !== playerId),
          })),
        };
      });
      broadcastLiveSync();
    },
    [commitState, broadcastLiveSync]
  );

  const linkProfileToPlayer = useCallback(
    async (profileId: string, playerId: string) => {
      const actor = assertIsAdminForState(stateRef.current);
      const res = await fetch('/api/players/meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorProfileId: actor.id,
          action: 'link_profile',
          playerId,
          profileId,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? 'Failed to link profile to player.');
      }
      commitState((prev) => ({
        ...prev,
        players: prev.players.map((p) => (p.id === playerId ? { ...p, profileId } : p)),
      }));
      broadcastLiveSync();
    },
    [commitState, broadcastLiveSync]
  );

  const linkGuestToPlayer = useCallback(
    async (guestPlayerId: string, registeredPlayerId: string) => {
      const actor = assertIsAdminForState(stateRef.current);
      const now = new Date().toISOString();
      const res = await fetch('/api/players/meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorProfileId: actor.id,
          action: 'link_guest',
          guestPlayerId,
          registeredPlayerId,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? 'Failed to link guest to player.');
      }
      commitState((prev) => ({
        ...prev,
        guestPlayers: prev.guestPlayers.map((g) =>
          g.id === guestPlayerId ? { ...g, linkedPlayerId: registeredPlayerId, linkedAt: now } : g
        ),
      }));
      broadcastLiveSync();
    },
    [commitState, broadcastLiveSync]
  );

  const promoteGuestToPermanent = useCallback(
    async (
      guestId: string,
      input: {
        fullName: string;
        phone: string;
        email?: string | null;
        pin?: string;
        battingStyle?: 'right_hand' | 'left_hand';
        playerRole?: PlayerCricketRole;
        bowlingArm?: BowlingArm | null;
        bowlingAction?: BowlingAction | null;
        isWicketkeeper?: boolean;
      }
    ): Promise<RegisteredPlayer> => {
      const actor = assertIsAdminForState(stateRef.current);
      const res = await fetch('/api/guests/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorProfileId: actor.id,
          guestId,
          fullName: input.fullName.trim(),
          phone: input.phone.trim(),
          email: input.email?.trim() || null,
          pin: input.pin?.trim() || '1234',
          battingStyle: input.battingStyle,
          playerRole: input.playerRole,
          bowlingArm: input.bowlingArm,
          bowlingAction: input.bowlingAction,
          isWicketkeeper: input.isWicketkeeper,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        profile?: Profile;
        player?: RegisteredPlayer;
        removedGuestId?: string | null;
      };
      if (!res.ok || !json.ok || !json.player || !json.profile) {
        throw new Error(json.error ?? 'Failed to shift guest to permanent player.');
      }

      const newPlayer = json.player;
      const newProfile = json.profile;
      const removedGuestId = json.removedGuestId;
      const now = new Date().toISOString();

      commitState((prev) => ({
        ...prev,
        profiles: prev.profiles.some((p) => p.id === newProfile.id)
          ? prev.profiles.map((p) => (p.id === newProfile.id ? newProfile : p))
          : [...prev.profiles, newProfile],
        players: prev.players.some((p) => p.id === newPlayer.id)
          ? prev.players.map((p) => (p.id === newPlayer.id ? newPlayer : p))
          : [...prev.players, newPlayer],
        guestPlayers: removedGuestId
          ? prev.guestPlayers.filter((g) => g.id !== removedGuestId)
          : prev.guestPlayers.map((g) =>
              g.id === guestId ? { ...g, linkedPlayerId: newPlayer.id, linkedAt: now } : g
            ),
        matches: removedGuestId
          ? prev.matches.map((m) => ({
              ...m,
              attendance: m.attendance.map((a) =>
                a.guestPlayerId === removedGuestId
                  ? { ...a, playerId: newPlayer.id, guestPlayerId: null }
                  : a
              ),
              teamPlayers: m.teamPlayers.map((tp) =>
                tp.guestPlayerId === removedGuestId
                  ? {
                      ...tp,
                      playerId: newPlayer.id,
                      guestPlayerId: null,
                      isGuest: false,
                      uidLabel: newPlayer.playerUid,
                      displayName: newPlayer.fullName,
                    }
                  : tp
              ),
            }))
          : prev.matches,
      }));

      return newPlayer;
    },
    [commitState]
  );

  const deleteGuestPlayer = useCallback(
    async (guestId: string, pin: string) => {
      const actor = assertIsAdminForState(stateRef.current);
      if (!/^\d{4}$/.test(pin.trim())) {
        throw new Error('Enter your 4-digit PIN to confirm deletion.');
      }
      const res = await fetch('/api/guests/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileId: actor.id,
          guestId,
          pin: pin.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        deletedGuestId?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? 'Failed to delete guest player.');
      }

      commitState((prev) => ({
        ...prev,
        guestPlayers: prev.guestPlayers.filter((g) => g.id !== guestId),
        matches: prev.matches.map((m) => ({
          ...m,
          attendance: m.attendance.filter((a) => a.guestPlayerId !== guestId),
          teamPlayers: m.teamPlayers.filter((tp) => tp.guestPlayerId !== guestId),
        })),
      }));
    },
    [commitState]
  );

  // --------------------------------------------------------------------------
  // Match Creation & Setup
  // --------------------------------------------------------------------------
  const createMatch = useCallback(
    async (params: {
      matchName?: string;
      format: MatchFormat;
      oversPerInnings: number;
      playersPerTeam: number;
      totalInnings: 1 | 2;
      shotDirectionEnabled?: boolean;
    }) => {
      const actor = assertIsAdminForState(stateRef.current);
      const matchId = generateId();
      const now = new Date().toISOString();
      const rules = createDefaultMatchRules(
        matchId,
        params.oversPerInnings,
        params.playersPerTeam,
        false,
        params.shotDirectionEnabled ?? true
      );
      const teamA: Team = {
        id: generateId(),
        matchId,
        side: 'A',
        name: 'Team A',
        shortName: 'TMA',
        captainTeamPlayerId: null,
      };
      const teamB: Team = {
        id: generateId(),
        matchId,
        side: 'B',
        name: 'Team B',
        shortName: 'TMB',
        captainTeamPlayerId: null,
      };

      const match: MatchRecord = {
        id: matchId,
        matchName: params.matchName?.trim() || 'Sunday Match',
        format: params.format,
        oversPerInnings: params.oversPerInnings,
        playersPerTeam: params.playersPerTeam,
        totalInnings: params.totalInnings,
        status: 'attendance',
        tossWinnerTeamId: null,
        tossDecision: null,
        currentInningsNumber: 1,
        startedAt: null,
        completedAt: null,
        createdAt: now,
        rules,
        attendance: [],
        teams: [teamA, teamB],
        teamPlayers: [],
        innings: [],
        deliveries: [],
        result: null,
        ruleChanges: [],
        corrections: [],
        authoritativeDeviceId: syncSettingsRef.current.deviceId,
        lastSyncedAt: null,
      };

      const res = await fetch('/api/matches/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorProfileId: actor.id, match }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string; match?: MatchRecord };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? 'Failed to create match on server.');
      }

      const confirmedMatch = json.match ?? match;
      commitState((prev) => ({
        ...prev,
        matches: [confirmedMatch, ...prev.matches],
      }));
      broadcastLiveSync();

      return matchId;
    },
    [commitState, broadcastLiveSync]
  );

  const deleteMatch = useCallback(
    async (matchId: string, pin: string) => {
      const actor = assertIsAdminForState(stateRef.current);
      if (!/^\d{4}$/.test(pin.trim())) {
        throw new Error('Enter your 4-digit PIN to confirm deletion.');
      }

      const res = await fetch('/api/matches/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileId: actor.id,
          matchId,
          pin: pin.trim(),
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? 'Failed to delete match.');
      }

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.filter((m) => m.id !== matchId),
      }));
    },
    [commitState]
  );

  const persistMatchOnServer = useCallback(
    async (actorProfileId: string, updatedMatch: MatchRecord, newGuest?: GuestPlayer | null) => {
      const res = await fetch('/api/matches/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorProfileId,
          match: updatedMatch,
          newGuest: newGuest ?? null,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        match?: MatchRecord;
        guest?: GuestPlayer | null;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? 'Failed to save match changes on server.');
      }
      return json;
    },
    []
  );

  const fetchServerRoster = useCallback(async () => {
    const res = await fetch('/api/state', { cache: 'no-store' });
    const json = (await res.json()) as {
      ok?: boolean;
      players?: RegisteredPlayer[];
      guestPlayers?: GuestPlayer[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(json.error ?? 'Failed to load player roster from server.');
    }
    const players = json.players ?? [];
    const guestPlayers = json.guestPlayers ?? [];
    commitState((prev) => ({
      ...prev,
      players,
      guestPlayers,
    }));
    return { players, guestPlayers };
  }, [commitState]);

  const commitMatchSetupStep = useCallback(
    async (params: { match: MatchRecord; newGuests?: GuestPlayer[] }) => {
      const actor = assertIsAdminForState(stateRef.current);
      const res = await fetch('/api/matches/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorProfileId: actor.id,
          match: params.match,
          newGuests: params.newGuests ?? [],
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        match?: MatchRecord;
        guest?: GuestPlayer | null;
        guests?: GuestPlayer[];
      };
      if (!res.ok || !json.ok || !json.match) {
        throw new Error(json.error ?? 'Failed to save match step on server.');
      }

      const confirmedMatch = json.match;
      const confirmedGuests =
        json.guests && json.guests.length > 0
          ? json.guests
          : json.guest
            ? [json.guest]
            : [];

      commitState((prev) => {
        const nextGuests = [...prev.guestPlayers];
        for (const g of confirmedGuests) {
          const idx = nextGuests.findIndex((x) => x.id === g.id);
          if (idx >= 0) nextGuests[idx] = g;
          else nextGuests.unshift(g);
        }
        return {
          ...prev,
          guestPlayers: nextGuests,
          matches: prev.matches.some((m) => m.id === confirmedMatch.id)
            ? prev.matches.map((m) => (m.id === confirmedMatch.id ? confirmedMatch : m))
            : [confirmedMatch, ...prev.matches],
        };
      });
      broadcastLiveSync();

      return { match: confirmedMatch, guests: confirmedGuests };
    },
    [commitState, broadcastLiveSync]
  );

  const updateMatchMeta = useCallback(
    async (
      matchId: string,
      patch: Partial<Pick<MatchRecord, 'matchName' | 'format' | 'oversPerInnings' | 'playersPerTeam' | 'totalInnings' | 'status'>>
    ) => {
      const actor = assertIsAdminForState(stateRef.current);
      const curMatch = stateRef.current.matches.find((m) => m.id === matchId);
      if (!curMatch) return;
      const updatedMatch: MatchRecord = { ...curMatch, ...patch };
      const savedRes = await persistMatchOnServer(actor.id, updatedMatch);
      const confirmedMatch = savedRes.match ?? updatedMatch;

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === matchId ? confirmedMatch : m)),
      }));
      broadcastLiveSync();
    },
    [commitState, persistMatchOnServer, broadcastLiveSync]
  );

  const toggleMatchAttendance = useCallback(
    async (matchId: string, target: { playerId?: string; guestPlayerId?: string }) => {
      const actor = assertIsAdminForState(stateRef.current);
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;

      const existing = match.attendance.find(
        (a) =>
          (target.playerId && a.playerId === target.playerId) ||
          (target.guestPlayerId && a.guestPlayerId === target.guestPlayerId)
      );

      let updatedMatch: MatchRecord;
      if (existing) {
        updatedMatch = {
          ...match,
          attendance: match.attendance.filter((a) => a.id !== existing.id),
          teamPlayers: match.teamPlayers.filter((tp) => tp.attendanceId !== existing.id),
        };
      } else {
        const newAtt = {
          id: generateId(),
          matchId,
          playerId: target.playerId ?? null,
          guestPlayerId: target.guestPlayerId ?? null,
          isAvailable: true,
          checkedInAt: new Date().toISOString(),
        };
        updatedMatch = {
          ...match,
          attendance: [...match.attendance, newAtt],
        };
      }

      await persistMatchOnServer(actor.id, updatedMatch);
      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === matchId ? updatedMatch : m)),
      }));
      broadcastLiveSync();
    },
    [commitState, persistMatchOnServer, broadcastLiveSync]
  );

  const addGuestAndCheckIn = useCallback(
    async (
      matchId: string,
      input: { fullName: string; phone?: string; email?: string }
    ): Promise<{ guest: GuestPlayer; deduplicated: boolean }> => {
      const actor = assertIsAdminForState(stateRef.current);
      const cleanName = input.fullName.trim();
      const normPhone = input.phone?.trim() ? normalizePhone(input.phone) : null;
      const cleanEmail = input.email?.trim() || null;

      if (normPhone) {
        const existingReg = stateRef.current.players.find(
          (p) => normalizePhone(p.phone) === normPhone
        );
        if (existingReg) {
          throw new Error(
            `${existingReg.fullName} (${existingReg.playerUid}) is already registered with this mobile number. Select them from Registered Players.`
          );
        }
      }

      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) throw new Error('Match not found.');

      const existingGuest = stateRef.current.guestPlayers.find(
        (g) =>
          !g.linkedPlayerId &&
          ((normPhone && g.phone && normalizePhone(g.phone) === normPhone) ||
            (g.createdForMatchId === matchId &&
              g.fullName.toLowerCase() === cleanName.toLowerCase()))
      );

      if (existingGuest) {
        const alreadyCheckedIn = match.attendance.some(
          (a) => a.guestPlayerId === existingGuest.id
        );
        if (!alreadyCheckedIn) {
          await toggleMatchAttendance(matchId, { guestPlayerId: existingGuest.id });
        }
        return { guest: existingGuest, deduplicated: true };
      }

      const guestUid = nextUidNumber(
        stateRef.current.guestPlayers.map((g) => g.guestUid),
        'GST-',
        101
      );
      const guest: GuestPlayer = {
        id: generateId(),
        guestUid,
        fullName: cleanName,
        phone: normPhone,
        email: cleanEmail,
        createdForMatchId: matchId,
        linkedPlayerId: null,
        linkedAt: null,
        createdAt: new Date().toISOString(),
      };

      const att = {
        id: generateId(),
        matchId,
        playerId: null,
        guestPlayerId: guest.id,
        isAvailable: true,
        checkedInAt: new Date().toISOString(),
      };

      const updatedMatch: MatchRecord = {
        ...match,
        attendance: [...match.attendance, att],
      };

      const saved = await persistMatchOnServer(actor.id, updatedMatch, guest);
      const savedGuest = saved.guest ?? guest;

      commitState((prev) => ({
        ...prev,
        guestPlayers: [savedGuest, ...prev.guestPlayers],
        matches: prev.matches.map((m) => (m.id === matchId ? updatedMatch : m)),
      }));
      broadcastLiveSync();

      return { guest: savedGuest, deduplicated: false };
    },
    [commitState, persistMatchOnServer, toggleMatchAttendance, broadcastLiveSync]
  );

  const assignTeams = useCallback(
    async (
      matchId: string,
      params: {
        teamAName: string;
        teamBName: string;
        teamAAttendanceIds: string[];
        teamBAttendanceIds: string[];
      }
    ) => {
      const actor = assertIsAdminForState(stateRef.current);
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;

      const teamA = match.teams.find((t) => t.side === 'A')!;
      const teamB = match.teams.find((t) => t.side === 'B')!;

      const playerById = new Map(stateRef.current.players.map((p) => [p.id, p]));
      const guestById = new Map(stateRef.current.guestPlayers.map((g) => [g.id, g]));
      const attById = new Map(match.attendance.map((a) => [a.id, a]));
      const prevTpByAttId = new Map(match.teamPlayers.map((tp) => [tp.attendanceId, tp]));

      const buildTp = (attId: string, teamId: string, idx: number): TeamPlayer | null => {
        const att = attById.get(attId);
        if (!att) return null;
        const prevTp = prevTpByAttId.get(attId);
        const reg = att.playerId ? playerById.get(att.playerId) : undefined;
        const guest = att.guestPlayerId ? guestById.get(att.guestPlayerId) : undefined;
        const displayName = reg?.fullName ?? guest?.fullName ?? 'Player';
        const uidLabel = reg?.playerUid ?? guest?.guestUid ?? 'PLY';
        const keepCaptain = Boolean(prevTp && prevTp.teamId === teamId && prevTp.isCaptain);

        return {
          id: prevTp?.id ?? generateId(),
          matchId,
          teamId,
          attendanceId: attId,
          playerId: att.playerId,
          guestPlayerId: att.guestPlayerId,
          isGuest: Boolean(att.guestPlayerId),
          uidLabel,
          displayName,
          isCaptain: keepCaptain,
          battingOrder: idx + 1,
        };
      };

      const tpA = params.teamAAttendanceIds
        .map((id, idx) => buildTp(id, teamA.id, idx))
        .filter((x): x is TeamPlayer => x !== null);
      const tpB = params.teamBAttendanceIds
        .map((id, idx) => buildTp(id, teamB.id, idx))
        .filter((x): x is TeamPlayer => x !== null);
      const nextTeamPlayers = [...tpA, ...tpB];

      const capA = tpA.find((tp) => tp.isCaptain)?.id ?? null;
      const capB = tpB.find((tp) => tp.isCaptain)?.id ?? null;

      const nextTeams: Team[] = match.teams.map((t) => {
        if (t.id === teamA.id) {
          return {
            ...t,
            name: params.teamAName.trim() || 'Team A',
            shortName: (params.teamAName.trim() || 'TMA').slice(0, 4).toUpperCase(),
            captainTeamPlayerId: capA,
          };
        }
        return {
          ...t,
          name: params.teamBName.trim() || 'Team B',
          shortName: (params.teamBName.trim() || 'TMB').slice(0, 4).toUpperCase(),
          captainTeamPlayerId: capB,
        };
      });

      const updatedMatch: MatchRecord = {
        ...match,
        teams: nextTeams,
        teamPlayers: nextTeamPlayers,
      };
      const savedRes = await persistMatchOnServer(actor.id, updatedMatch);
      const confirmedMatch = savedRes.match ?? updatedMatch;

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === matchId ? confirmedMatch : m)),
      }));
      broadcastLiveSync();
    },
    [commitState, persistMatchOnServer, broadcastLiveSync]
  );

  const setTeamCaptain = useCallback(
    async (matchId: string, teamId: string, teamPlayerId: string) => {
      const actor = assertIsAdminForState(stateRef.current);
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      const member = match.teamPlayers.find(
        (tp) => tp.id === teamPlayerId && tp.teamId === teamId
      );
      if (!member) {
        throw new Error('Captain must belong to the selected team.');
      }

      const updatedMatch: MatchRecord = {
        ...match,
        teams: match.teams.map((t) =>
          t.id === teamId ? { ...t, captainTeamPlayerId: teamPlayerId } : t
        ),
        teamPlayers: match.teamPlayers.map((tp) =>
          tp.teamId === teamId ? { ...tp, isCaptain: tp.id === teamPlayerId } : tp
        ),
      };
      const savedRes = await persistMatchOnServer(actor.id, updatedMatch);
      const confirmedMatch = savedRes.match ?? updatedMatch;

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === matchId ? confirmedMatch : m)),
      }));
      broadcastLiveSync();
    },
    [commitState, persistMatchOnServer, broadcastLiveSync]
  );

  const setToss = useCallback(
    async (
      matchId: string,
      params: { tossWinnerTeamId: string; tossDecision: 'bat' | 'bowl' }
    ) => {
      const actor = assertIsAdminForState(stateRef.current);
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;

      const updatedMatch: MatchRecord = {
        ...match,
        tossWinnerTeamId: params.tossWinnerTeamId,
        tossDecision: params.tossDecision,
      };
      const savedRes = await persistMatchOnServer(actor.id, updatedMatch);
      const confirmedMatch = savedRes.match ?? updatedMatch;

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === matchId ? confirmedMatch : m)),
      }));
      broadcastLiveSync();
    },
    [commitState, persistMatchOnServer, broadcastLiveSync]
  );

  const assignMatchScorers = useCallback(
    async (matchId: string, scorers: MatchAssignedScorer[]) => {
      const curState = stateRef.current;
      const actor = curState.profiles.find((p) => p.id === curState.activeProfileId);
      if (!actor || actor.role !== 'admin') {
        throw new Error('Only administrators can assign match scorers.');
      }

      const cleanScorers: MatchAssignedScorer[] = scorers.map((s) => ({
        id: s.id,
        teamSide: s.teamSide ?? null,
        profileId: s.profileId ?? null,
        playerId: s.playerId ?? null,
        name: s.name.trim(),
      }));

      try {
        const res = await fetch('/api/matches/scorers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profileId: actor.id,
            matchId,
            scorers: cleanScorers,
          }),
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error ?? 'Failed to assign match scorers.');
        }
      } catch (err) {
        if (mode === 'supabase') {
          throw err instanceof Error ? err : new Error('Failed to assign match scorers.');
        }
      }

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === matchId ? { ...m, assignedScorers: cleanScorers } : m
        ),
      }));
    },
    [commitState, mode]
  );

  const updateMatchRules = useCallback(
    async (matchId: string, rules: MatchRules) => {
      const existingMatch = stateRef.current.matches.find((m) => m.id === matchId);
      if (!existingMatch) return;
      const isLiveMatch = existingMatch.status === 'live';
      const actor = isLiveMatch
        ? assertCanScoreMatchForState(stateRef.current, existingMatch, scorerConfigRef.current, 'change_rules')
        : assertIsAdminForState(stateRef.current);

      const updatedMatch: MatchRecord = {
        ...existingMatch,
        oversPerInnings: rules.maxOvers,
        rules,
      };

      if (!isLiveMatch && actor) {
        await persistMatchOnServer(actor.id, updatedMatch);
      }

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === matchId ? updatedMatch : m)),
      }));

      if (isLiveMatch) {
        await recordSyncEvent(matchId, 'rule_changed', { rules });
        if (syncSettingsRef.current.scoringMode === 'live_sync') {
          void syncNow(matchId);
        }
      } else {
        broadcastLiveSync();
      }
    },
    [commitState, persistMatchOnServer, recordSyncEvent, syncNow, broadcastLiveSync]
  );

  const updateMatchRulesMidMatch = useCallback(
    async (
      matchId: string,
      newRules: MatchRules,
      reason?: string
    ): Promise<RuleChangeAudit | null> => {
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return null;

      const diffs = diffMatchRules(match.rules, newRules);
      if (diffs.length === 0) return null;

      const actor = assertCanScoreMatchForState(
        stateRef.current,
        match,
        scorerConfigRef.current,
        'change_rules'
      );

      const activeInn =
        match.innings.find((i) => i.inningsNumber === match.currentInningsNumber) ??
        match.innings[match.innings.length - 1];

      const effectiveFromSequenceByInnings: Record<string, number> = {};
      for (const inn of match.innings) {
        const innDels = match.deliveries.filter((d) => d.inningsId === inn.id);
        const maxSeq = innDels.length > 0 ? Math.max(...innDels.map((d) => d.sequenceNumber)) : 0;
        effectiveFromSequenceByInnings[inn.id] = maxSeq + 1;
      }

      const audit: RuleChangeAudit = {
        id: generateId(),
        matchId,
        changedByProfileId: actor?.id ?? null,
        changedByName: actor?.fullName ?? 'Authorized Scorer',
        changedAt: new Date().toISOString(),
        effectiveInningsNumber: activeInn?.inningsNumber ?? match.currentInningsNumber,
        effectiveLegalBalls: activeInn?.legalBalls ?? 0,
        effectiveOversDisplay: formatOvers(activeInn?.legalBalls ?? 0),
        effectiveFromSequenceByInnings,
        changes: diffs,
        previousRules: match.rules,
        newRules,
        reason: reason?.trim() || undefined,
      };

      await updateMatchRules(matchId, newRules);

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === matchId
            ? {
                ...m,
                oversPerInnings: newRules.maxOvers,
                rules: newRules,
                ruleChanges: [...(m.ruleChanges ?? []), audit],
              }
            : m
        ),
      }));
      await recordSyncEvent(matchId, 'rule_changed', audit);
      return audit;
    },
    [commitState, recordSyncEvent, updateMatchRules]
  );

  const startMatchAndInnings = useCallback(
    async (
      matchId: string,
      params: {
        openingStrikerId: string;
        openingNonStrikerId: string;
        openingBowlerId: string;
      }
    ) => {
      const actor = assertIsAdminForState(stateRef.current);
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      const teamA = match.teams.find((t) => t.side === 'A')!;
      const teamB = match.teams.find((t) => t.side === 'B')!;

      let battingTeamId = teamA.id;
      let bowlingTeamId = teamB.id;
      if (match.tossWinnerTeamId && match.tossDecision) {
        const winner = match.tossWinnerTeamId;
        const other = winner === teamA.id ? teamB.id : teamA.id;
        if (match.tossDecision === 'bat') {
          battingTeamId = winner;
          bowlingTeamId = other;
        } else {
          battingTeamId = other;
          bowlingTeamId = winner;
        }
      }

      const now = new Date().toISOString();
      const inn1: Innings = {
        id: generateId(),
        matchId,
        inningsNumber: 1,
        battingTeamId,
        bowlingTeamId,
        targetRuns: null,
        status: 'in_progress',
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
        extrasTotal: 0,
        openingStrikerId: params.openingStrikerId,
        openingNonStrikerId: params.openingNonStrikerId,
        openingBowlerId: params.openingBowlerId,
        currentStrikerId: params.openingStrikerId,
        currentNonStrikerId: params.openingNonStrikerId,
        currentBowlerId: params.openingBowlerId,
        freeHitActive: false,
        consecutiveWides: 0,
        startedAt: now,
        completedAt: null,
      };

      const updatedMatch: MatchRecord = {
        ...match,
        status: 'live',
        currentInningsNumber: 1,
        startedAt: now,
        authoritativeDeviceId: syncSettingsRef.current.deviceId,
        rules: { ...match.rules, rulesConfirmed: true },
        innings: [inn1],
      };

      const savedRes = await persistMatchOnServer(actor.id, updatedMatch);
      const confirmedMatch = savedRes.match ?? updatedMatch;

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === matchId ? confirmedMatch : m)),
      }));
      broadcastLiveSync();
    },
    [commitState, persistMatchOnServer, broadcastLiveSync]
  );

  const startSecondInnings = useCallback(
    async (
      matchId: string,
      params: {
        openingStrikerId: string;
        openingNonStrikerId: string;
        openingBowlerId: string;
      }
    ) => {
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      assertCanScoreMatchForState(stateRef.current, match, scorerConfigRef.current);
      const inn1 = match.innings.find((i) => i.inningsNumber === 1);
      if (!inn1) return;

      const now = new Date().toISOString();
      const inn2: Innings = {
        id: generateId(),
        matchId,
        inningsNumber: 2,
        battingTeamId: inn1.bowlingTeamId,
        bowlingTeamId: inn1.battingTeamId,
        targetRuns: inn1.totalRuns + 1,
        status: 'in_progress',
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
        extrasTotal: 0,
        openingStrikerId: params.openingStrikerId,
        openingNonStrikerId: params.openingNonStrikerId,
        openingBowlerId: params.openingBowlerId,
        currentStrikerId: params.openingStrikerId,
        currentNonStrikerId: params.openingNonStrikerId,
        currentBowlerId: params.openingBowlerId,
        freeHitActive: false,
        consecutiveWides: 0,
        startedAt: now,
        completedAt: null,
      };

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === matchId
            ? {
                ...m,
                currentInningsNumber: 2,
                innings: [...m.innings.filter((i) => i.inningsNumber !== 2), inn2],
              }
            : m
        ),
      }));
      await recordSyncEvent(matchId, 'innings_updated', inn2);
      if (syncSettingsRef.current.scoringMode === 'live_sync') {
        void syncNow(matchId);
      }
      broadcastLiveSync();
    },
    [commitState, recordSyncEvent, syncNow, broadcastLiveSync]
  );

  const setPlayerOfMatch = useCallback(
    async (matchId: string, teamPlayerId: string | null) => {
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      assertCanScoreMatchForState(stateRef.current, match, scorerConfigRef.current);
      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === matchId && m.result
            ? { ...m, result: { ...m.result, playerOfMatchTeamPlayerId: teamPlayerId } }
            : m
        ),
      }));
      await recordSyncEvent(matchId, 'match_upserted', { playerOfMatchTeamPlayerId: teamPlayerId });
    },
    [commitState, recordSyncEvent]
  );

  // --------------------------------------------------------------------------
  // Local-First Scoring + Event Queue + Batched Sync
  // --------------------------------------------------------------------------
  const syncMatchCompletionIfNeeded = useCallback(
    async (updatedMatch: MatchRecord): Promise<MatchRecord> => {
      const result = computeMatchResult(updatedMatch);
      if (!result) return updatedMatch;

      const completedAt = updatedMatch.completedAt ?? new Date().toISOString();

      return {
        ...updatedMatch,
        status: 'completed',
        completedAt,
        result,
      };
    },
    []
  );

  const recordBall = useCallback(
    async (matchId: string, inningsId: string, input: DeliveryInput) => {
      if (scoringLockRef.current) {
        throw new Error('Scoring update in progress. Please wait.');
      }
      const mutationId = input.clientMutationId || generateId();
      if (recentMutationIdsRef.current.has(mutationId)) {
        return { overJustCompleted: false, inningsCompleted: false };
      }

      scoringLockRef.current = true;
      setIsScoringBusy(true);
      recentMutationIdsRef.current.add(mutationId);

      try {
        const match = stateRef.current.matches.find((m) => m.id === matchId);
        if (!match) throw new Error('Match not found.');
        assertCanScoreMatchForState(stateRef.current, match, scorerConfigRef.current);
        const innings = match.innings.find((i) => i.id === inningsId);
        if (!innings) throw new Error('Innings not found.');
        if (innings.status === 'completed') throw new Error('Innings is already completed.');

        const innDeliveries = match.deliveries.filter((d) => d.inningsId === inningsId);
        const bowlingSquadCount = match.teamPlayers.filter(
          (tp) => tp.teamId === innings.bowlingTeamId
        ).length;
        const activeBowlerId = input.bowlerId || innings.currentBowlerId;
        if (activeBowlerId) {
          const bowlerElig = getBowlerEligibility({
            bowlerId: activeBowlerId,
            innings,
            innDeliveries,
            rules: match.rules,
            bowlingSquadCount,
          });
          if (!bowlerElig.allowed) {
            throw new Error(bowlerElig.reason ?? 'Bowler is not eligible for this over.');
          }
        }
        const seqNum =
          innDeliveries.length > 0
            ? Math.max(...innDeliveries.map((d) => d.sequenceNumber)) + 1
            : 1;

        const battingTeamSide =
          match.teams.find((t) => t.id === innings.battingTeamId)?.side ?? null;
        const battingSquadCount = match.teamPlayers.filter(
          (tp) => tp.teamId === innings.battingTeamId
        ).length;

        const { delivery, nextInnings, overJustCompleted } = evaluateDelivery(
          innings,
          { ...input, clientMutationId: mutationId },
          match.rules,
          seqNum,
          battingTeamSide,
          battingSquadCount
        );

        // Save immediately to local state + IndexedDB (never blocks on server)
        const draftUpdatedMatch: MatchRecord = {
          ...match,
          innings: match.innings.map((i) => (i.id === inningsId ? nextInnings : i)),
          deliveries: [...match.deliveries, delivery],
        };
        const finalizedMatch = await syncMatchCompletionIfNeeded(draftUpdatedMatch);

        commitState((prev) => ({
          ...prev,
          matches: prev.matches.map((m) => (m.id === matchId ? finalizedMatch : m)),
        }));

        await recordSyncEvent(matchId, 'delivery_recorded', {
          inningsId,
          delivery,
          nextInnings,
        });

        // Trigger batched sync after completed over, match/innings completion, or live_sync mode
        const freq = syncSettingsRef.current.frequencyMode;
        const shouldAutoSyncLive = syncSettingsRef.current.scoringMode === 'live_sync';
        const shouldAutoSyncOnOver =
          overJustCompleted && (freq === 'over_or_5m' || freq === 'over_only');
        const shouldAutoSyncOnComplete =
          (nextInnings.status === 'completed' || finalizedMatch.status === 'completed') &&
          freq !== 'manual';

        if (shouldAutoSyncLive || shouldAutoSyncOnOver || shouldAutoSyncOnComplete) {
          void syncNow(matchId).then(() => broadcastLiveSync());
        }

        return {
          overJustCompleted,
          inningsCompleted: nextInnings.status === 'completed',
        };
      } finally {
        scoringLockRef.current = false;
        setIsScoringBusy(false);
      }
    },
    [commitState, recordSyncEvent, syncMatchCompletionIfNeeded, syncNow, broadcastLiveSync]
  );

  const persistReplayedInnings = useCallback(
    async (
      match: MatchRecord,
      inningsId: string,
      targetDeliveries: Delivery[],
      extraPatch?: Partial<MatchRecord>,
      _deletedDeliveryId?: string
    ) => {
      void _deletedDeliveryId;
      const baseInnings = match.innings.find((i) => i.id === inningsId);
      if (!baseInnings) return;

      const battingTeamSide =
        match.teams.find((t) => t.id === baseInnings.battingTeamId)?.side ?? null;
      const battingSquadCount = match.teamPlayers.filter(
        (tp) => tp.teamId === baseInnings.battingTeamId
      ).length;

      const replayed = replayInnings(
        baseInnings,
        targetDeliveries,
        match.rules,
        match.ruleChanges ?? [],
        battingTeamSide,
        battingSquadCount
      );
      const otherDeliveries = match.deliveries.filter((d) => d.inningsId !== inningsId);

      const nextMatch: MatchRecord = {
        ...match,
        ...extraPatch,
        status: replayed.innings.status === 'completed' ? match.status : 'live',
        completedAt: replayed.innings.status === 'completed' ? match.completedAt : null,
        result: replayed.innings.status === 'completed' ? match.result : null,
        innings: match.innings.map((i) => (i.id === inningsId ? replayed.innings : i)),
        deliveries: [...otherDeliveries, ...replayed.deliveries],
      };

      const finalized = await syncMatchCompletionIfNeeded(nextMatch);
      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === match.id ? finalized : m)),
      }));
    },
    [commitState, syncMatchCompletionIfNeeded]
  );

  const undoLastBall = useCallback(
    async (matchId: string, inningsId: string) => {
      if (scoringLockRef.current) return;
      scoringLockRef.current = true;
      setIsScoringBusy(true);
      try {
        const match = stateRef.current.matches.find((m) => m.id === matchId);
        if (!match) return;
        assertCanScoreMatchForState(stateRef.current, match, scorerConfigRef.current);
        const innDeliveries = match.deliveries
          .filter((d) => d.inningsId === inningsId)
          .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
        if (innDeliveries.length === 0) return;

        const removed = innDeliveries[innDeliveries.length - 1];
        await persistReplayedInnings(
          match,
          inningsId,
          innDeliveries.slice(0, -1),
          undefined,
          removed.id
        );
        await recordSyncEvent(matchId, 'delivery_undone', {
          inningsId,
          undoneDeliveryId: removed.id,
        });
      } finally {
        scoringLockRef.current = false;
        setIsScoringBusy(false);
      }
    },
    [persistReplayedInnings, recordSyncEvent]
  );

  const editDelivery = useCallback(
    async (
      matchId: string,
      inningsId: string,
      deliveryId: string,
      patch: Partial<DeliveryInput>,
      reason?: string
    ) => {
      if (scoringLockRef.current) return;
      scoringLockRef.current = true;
      setIsScoringBusy(true);
      try {
        const match = stateRef.current.matches.find((m) => m.id === matchId);
        if (!match) return;
        const actor = assertCanScoreMatchForState(
          stateRef.current,
          match,
          scorerConfigRef.current,
          'edit_delivery'
        );

        const existingTarget = match.deliveries.find(
          (d) => d.id === deliveryId && d.inningsId === inningsId
        );
        if (!existingTarget) return;

        const ordered = match.deliveries
          .filter((d) => d.inningsId === inningsId)
          .sort((a, b) => a.sequenceNumber - b.sequenceNumber)
          .map((d) => {
            if (d.id !== deliveryId) return d;
            const nextExtraType = patch.extraType !== undefined ? patch.extraType : d.extraType;
            const nextBatterRuns =
              patch.batterRuns !== undefined ? patch.batterRuns : d.batterRuns;
            const nextRunningRuns =
              patch.runningRuns !== undefined
                ? patch.runningRuns
                : nextExtraType === 'no_ball'
                  ? Math.max(0, d.runningRuns - d.batterRuns)
                  : nextExtraType === 'wide' ||
                      nextExtraType === 'bye' ||
                      nextExtraType === 'leg_bye'
                    ? d.runningRuns
                    : 0;
            const nextShot =
              patch.shotDirection !== undefined ? patch.shotDirection : d.shotDirection;
            const nextIsWicket =
              patch.isWicket !== undefined ? patch.isWicket : d.isWicket;
            const nextWicket =
              patch.wicket !== undefined
                ? patch.wicket
                  ? {
                      id: d.wicket?.id ?? generateId(),
                      matchId: d.matchId,
                      inningsId: d.inningsId,
                      deliveryId: d.id,
                      dismissedTeamPlayerId: patch.wicket.dismissedTeamPlayerId,
                      bowlerTeamPlayerId: patch.bowlerId ?? d.bowlerId,
                      fielderTeamPlayerId: patch.wicket.fielderTeamPlayerId,
                      newBatterTeamPlayerId: patch.wicket.newBatterTeamPlayerId,
                      dismissalType: patch.wicket.dismissalType,
                      countsAsTeamWicket: true,
                      countsForBowler: true,
                      crossedBeforeDismissal: Boolean(patch.wicket.crossedBeforeDismissal),
                      wicketNumber: d.wicket?.wicketNumber ?? 1,
                      teamScoreAtFall: d.wicket?.teamScoreAtFall ?? d.totalRuns,
                      oversAtFall: d.wicket?.oversAtFall ?? '0.0',
                    }
                  : null
                : d.wicket;

            return {
              ...d,
              bowlerId: patch.bowlerId ?? d.bowlerId,
              extraType: nextExtraType,
              batterRuns: nextBatterRuns,
              runningRuns:
                nextExtraType === 'no_ball'
                  ? nextBatterRuns + nextRunningRuns
                  : nextRunningRuns,
              shotDirection: nextShot,
              isWicket: nextIsWicket,
              dismissalType: nextIsWicket ? nextWicket?.dismissalType ?? null : null,
              wicket: nextIsWicket ? nextWicket : null,
              notes: patch.notes !== undefined ? patch.notes : d.notes,
            };
          });

        const baseInnings = match.innings.find((i) => i.id === inningsId);
        if (!baseInnings) return;
        const battingTeamSide =
          match.teams.find((t) => t.id === baseInnings.battingTeamId)?.side ?? null;
        const battingSquadCount = match.teamPlayers.filter(
          (tp) => tp.teamId === baseInnings.battingTeamId
        ).length;
        const previewReplay = replayInnings(
          baseInnings,
          ordered,
          match.rules,
          match.ruleChanges ?? [],
          battingTeamSide,
          battingSquadCount
        );
        const correctedDelivery = previewReplay.deliveries.find((d) => d.id === deliveryId);

        const audit: DeliveryCorrectionAudit = {
          id: generateId(),
          matchId,
          inningsId,
          deliveryId,
          sequenceNumber: existingTarget.sequenceNumber,
          originalValues: {
            extraType: existingTarget.extraType,
            batterRuns: existingTarget.batterRuns,
            extras: existingTarget.extras,
            totalRuns: existingTarget.totalRuns,
            bowlerId: existingTarget.bowlerId,
            shotDirection: existingTarget.shotDirection,
            isWicket: existingTarget.isWicket,
            dismissalType: existingTarget.dismissalType,
          },
          correctedValues: {
            extraType: correctedDelivery?.extraType ?? existingTarget.extraType,
            batterRuns: correctedDelivery?.batterRuns ?? existingTarget.batterRuns,
            extras: correctedDelivery?.extras ?? existingTarget.extras,
            totalRuns: correctedDelivery?.totalRuns ?? existingTarget.totalRuns,
            bowlerId: correctedDelivery?.bowlerId ?? existingTarget.bowlerId,
            shotDirection: correctedDelivery?.shotDirection ?? existingTarget.shotDirection,
            isWicket: correctedDelivery?.isWicket ?? existingTarget.isWicket,
            dismissalType: correctedDelivery?.dismissalType ?? existingTarget.dismissalType,
          },
          correctedByProfileId: actor?.id ?? null,
          correctedByName: actor?.fullName ?? 'Authorized Scorer',
          correctedAt: new Date().toISOString(),
          reason: reason?.trim() || undefined,
        };

        await persistReplayedInnings(match, inningsId, ordered, {
          corrections: [...(match.corrections ?? []), audit],
        });
        await recordSyncEvent(matchId, 'delivery_edited', audit);
      } finally {
        scoringLockRef.current = false;
        setIsScoringBusy(false);
      }
    },
    [persistReplayedInnings, recordSyncEvent]
  );

  const setCurrentBowler = useCallback(
    async (matchId: string, inningsId: string, bowlerId: string) => {
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      assertCanScoreMatchForState(stateRef.current, match, scorerConfigRef.current);
      const inn = match.innings.find((i) => i.id === inningsId);
      if (!inn) return;
      const innDeliveries = match.deliveries.filter((d) => d.inningsId === inningsId);
      const bowlingSquadCount = match.teamPlayers.filter(
        (tp) => tp.teamId === inn.bowlingTeamId
      ).length;
      const eligibility = getBowlerEligibility({
        bowlerId,
        innings: inn,
        innDeliveries,
        rules: match.rules,
        bowlingSquadCount,
      });
      if (!eligibility.allowed) {
        throw new Error(eligibility.reason ?? 'Bowler is not eligible for this over.');
      }
      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === matchId
            ? {
                ...m,
                innings: m.innings.map((i) =>
                  i.id === inningsId ? { ...i, currentBowlerId: bowlerId } : i
                ),
              }
            : m
        ),
      }));
      await recordSyncEvent(matchId, 'innings_updated', { inningsId, currentBowlerId: bowlerId });
      if (syncSettingsRef.current.scoringMode === 'live_sync') {
        void syncNow(matchId).then(() => broadcastLiveSync());
      }
    },
    [commitState, recordSyncEvent, syncNow, broadcastLiveSync]
  );

  const swapStrike = useCallback(
    async (matchId: string, inningsId: string) => {
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      assertCanScoreMatchForState(
        stateRef.current,
        match,
        scorerConfigRef.current,
        'end_innings'
      );
      const inn = match.innings.find((i) => i.id === inningsId);
      if (!inn || !inn.currentNonStrikerId) return;

      const nextStriker = inn.currentNonStrikerId;
      const nextNonStriker = inn.currentStrikerId;

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === matchId
            ? {
                ...m,
                innings: m.innings.map((i) =>
                  i.id === inningsId
                    ? {
                        ...i,
                        currentStrikerId: nextStriker,
                        currentNonStrikerId: nextNonStriker,
                      }
                    : i
                ),
              }
            : m
        ),
      }));
      await recordSyncEvent(matchId, 'innings_updated', { inningsId, nextStriker, nextNonStriker });
      if (syncSettingsRef.current.scoringMode === 'live_sync') {
        void syncNow(matchId).then(() => broadcastLiveSync());
      }
    },
    [commitState, recordSyncEvent, syncNow, broadcastLiveSync]
  );

  const endInnings = useCallback(
    async (matchId: string, inningsId: string) => {
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      assertCanScoreMatchForState(
        stateRef.current,
        match,
        scorerConfigRef.current,
        'end_innings'
      );
      const inn = match.innings.find((i) => i.id === inningsId);
      if (!inn || inn.status === 'completed') return;

      const completedAt = new Date().toISOString();
      const updatedMatch: MatchRecord = {
        ...match,
        innings: match.innings.map((i) =>
          i.id === inningsId
            ? {
                ...i,
                status: 'completed',
                freeHitActive: false,
                completedAt,
              }
            : i
        ),
      };
      const finalized = await syncMatchCompletionIfNeeded(updatedMatch);
      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === matchId ? finalized : m)),
      }));
      await recordSyncEvent(matchId, 'innings_updated', { inningsId, status: 'completed' });
      if (syncSettingsRef.current.frequencyMode !== 'manual') {
        void syncNow(matchId).then(() => broadcastLiveSync());
      }
    },
    [commitState, recordSyncEvent, syncMatchCompletionIfNeeded, syncNow, broadcastLiveSync]
  );

  const changeBatter = useCallback(
    async (
      matchId: string,
      inningsId: string,
      params: { slot: 'striker' | 'non_striker'; inBatterId: string }
    ) => {
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      assertCanScoreMatchForState(
        stateRef.current,
        match,
        scorerConfigRef.current,
        'end_innings'
      );
      const inn = match.innings.find((i) => i.id === inningsId);
      if (!inn || inn.status !== 'in_progress') return;

      const outBatterId =
        params.slot === 'striker' ? inn.currentStrikerId : inn.currentNonStrikerId;
      if (!outBatterId || outBatterId === params.inBatterId) return;

      const innDeliveries = match.deliveries.filter((d) => d.inningsId === inningsId);
      const lastSeq =
        innDeliveries.length > 0
          ? Math.max(...innDeliveries.map((d) => d.sequenceNumber))
          : 0;

      const auditEntry: BatterChangeAudit = {
        id: generateId(),
        afterSequenceNumber: lastSeq,
        slot: params.slot,
        outBatterId,
        inBatterId: params.inBatterId,
        changedAt: new Date().toISOString(),
      };
      const nextChanges = [...(inn.batterChanges ?? []), auditEntry];
      const nextStrikerId =
        params.slot === 'striker' ? params.inBatterId : inn.currentStrikerId;
      const nextNonStrikerId =
        params.slot === 'non_striker' ? params.inBatterId : inn.currentNonStrikerId;

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === matchId
            ? {
                ...m,
                innings: m.innings.map((i) =>
                  i.id === inningsId
                    ? {
                        ...i,
                        currentStrikerId: nextStrikerId,
                        currentNonStrikerId: nextNonStrikerId,
                        batterChanges: nextChanges,
                      }
                    : i
                ),
              }
            : m
        ),
      }));
      await recordSyncEvent(matchId, 'innings_updated', {
        inningsId,
        batterChange: auditEntry,
      });
      if (syncSettingsRef.current.scoringMode === 'live_sync') {
        void syncNow(matchId).then(() => broadcastLiveSync());
      }
    },
    [commitState, recordSyncEvent, syncNow, broadcastLiveSync]
  );

  const startSuperOver = useCallback(
    async (matchId: string, config: SuperOverConfig) => {
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      assertCanScoreMatchForState(stateRef.current, match, scorerConfigRef.current);

      const teamA = match.teams.find((t) => t.side === 'A');
      const teamB = match.teams.find((t) => t.side === 'B');
      if (!teamA || !teamB) return;

      const batFirstSide = config.batFirstTeamId === teamA.id ? 'A' : 'B';
      const bowlFirstTeamId = batFirstSide === 'A' ? teamB.id : teamA.id;
      const batFirstBatters =
        batFirstSide === 'A' ? config.teamABatterIds : config.teamBBatterIds;
      const bowlFirstBowlerId =
        batFirstSide === 'A' ? config.teamBBowlerId : config.teamABowlerId;

      if (batFirstBatters.length < 2 || !bowlFirstBowlerId) {
        throw new Error('Select at least 2 batters and 1 bowler for each team.');
      }

      const maxExistingNum =
        match.innings.length > 0
          ? Math.max(...match.innings.map((i) => i.inningsNumber))
          : 2;
      const nextNum = Math.max(3, maxExistingNum + 1);
      const now = new Date().toISOString();

      const soInnings: Innings = {
        id: generateId(),
        matchId,
        inningsNumber: nextNum,
        battingTeamId: config.batFirstTeamId,
        bowlingTeamId: bowlFirstTeamId,
        targetRuns: null,
        status: 'in_progress',
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
        extrasTotal: 0,
        openingStrikerId: batFirstBatters[0],
        openingNonStrikerId: batFirstBatters[1],
        openingBowlerId: bowlFirstBowlerId,
        currentStrikerId: batFirstBatters[0],
        currentNonStrikerId: batFirstBatters[1],
        currentBowlerId: bowlFirstBowlerId,
        freeHitActive: false,
        consecutiveWides: 0,
        startedAt: now,
        completedAt: null,
        isSuperOver: true,
        superOverOvers: config.oversPerSide,
        superOverMaxWickets: Math.max(1, config.battersPerTeam - 1),
        allowedBatterIds: batFirstBatters,
        batterChanges: [],
      };

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === matchId
            ? {
                ...m,
                status: 'live',
                completedAt: null,
                result: null,
                superOverConfig: config,
                currentInningsNumber: nextNum,
                innings: [...m.innings, soInnings],
              }
            : m
        ),
      }));
      await recordSyncEvent(matchId, 'innings_updated', soInnings);
      void syncNow(matchId).then(() => broadcastLiveSync());
    },
    [commitState, recordSyncEvent, syncNow, broadcastLiveSync]
  );

  const startNextSuperOverInnings = useCallback(
    async (
      matchId: string,
      params: { openingStrikerId: string; openingNonStrikerId: string; openingBowlerId: string }
    ) => {
      const match = stateRef.current.matches.find((m) => m.id === matchId);
      if (!match) return;
      assertCanScoreMatchForState(stateRef.current, match, scorerConfigRef.current);

      const orderedSo = [...match.innings]
        .filter((i) => i.isSuperOver || i.inningsNumber >= 3)
        .sort((a, b) => a.inningsNumber - b.inningsNumber);
      const prevSo = orderedSo[orderedSo.length - 1];
      if (!prevSo || prevSo.status !== 'completed') return;

      const teamA = match.teams.find((t) => t.side === 'A');
      const nextNum = prevSo.inningsNumber + 1;
      const chasingTeamId = prevSo.bowlingTeamId;
      const bowlingTeamId = prevSo.battingTeamId;
      const cfg = match.superOverConfig;
      const allowedBatters =
        cfg && teamA
          ? chasingTeamId === teamA.id
            ? cfg.teamABatterIds
            : cfg.teamBBatterIds
          : [params.openingStrikerId, params.openingNonStrikerId];
      const now = new Date().toISOString();

      const soChase: Innings = {
        id: generateId(),
        matchId,
        inningsNumber: nextNum,
        battingTeamId: chasingTeamId,
        bowlingTeamId,
        targetRuns: prevSo.totalRuns + 1,
        status: 'in_progress',
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
        extrasTotal: 0,
        openingStrikerId: params.openingStrikerId,
        openingNonStrikerId: params.openingNonStrikerId,
        openingBowlerId: params.openingBowlerId,
        currentStrikerId: params.openingStrikerId,
        currentNonStrikerId: params.openingNonStrikerId,
        currentBowlerId: params.openingBowlerId,
        freeHitActive: false,
        consecutiveWides: 0,
        startedAt: now,
        completedAt: null,
        isSuperOver: true,
        superOverOvers: prevSo.superOverOvers ?? cfg?.oversPerSide ?? 1,
        superOverMaxWickets: prevSo.superOverMaxWickets ?? Math.max(1, (cfg?.battersPerTeam ?? 3) - 1),
        allowedBatterIds: allowedBatters,
        batterChanges: [],
      };

      commitState((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === matchId
            ? {
                ...m,
                currentInningsNumber: nextNum,
                innings: [...m.innings.filter((i) => i.inningsNumber !== nextNum), soChase],
              }
            : m
        ),
      }));
      await recordSyncEvent(matchId, 'innings_updated', soChase);
      void syncNow(matchId).then(() => broadcastLiveSync());
    },
    [commitState, recordSyncEvent, syncNow, broadcastLiveSync]
  );

  const resetLocalDemoData = useCallback(async () => {
    assertIsAdminForState(stateRef.current);
    const seed = createInitialSeedState();
    setState(seed);
    stateRef.current = seed;
    await saveLocalSnapshot(seed);
    await clearAllSyncEvents();
    await refreshSyncQueueStats();
  }, [refreshSyncQueueStats]);

  const value: AppStoreContextValue = {
    mode,
    isReady,
    isScoringBusy,
    syncError,
    state,
    activeProfile,
    activePlayer,
    syncSettings,
    syncStatus,
    syncEvents,
    scorerConfig,
    updateScorerConfig,
    updateSyncSettings,
    syncNow,
    clearSyncQueue,
    tourOpen,
    setTourOpen,
    completeTour,
    signUpDirect,
    loginWithPhonePin,
    loginWithAdminPin,
    setProfilePin,
    requestPinReset,
    adminResetPlayerPin,
    refreshLiveState,
    signOut,
    updateProfileRole,
    registerPlayer,
    updatePlayerCricketProfile,
    archivePlayer,
    deletePlayer,
    linkProfileToPlayer,
    linkGuestToPlayer,
    promoteGuestToPermanent,
    deleteGuestPlayer,
    createMatch,
    deleteMatch,
    updateMatchMeta,
    toggleMatchAttendance,
    addGuestAndCheckIn,
    assignTeams,
    setTeamCaptain,
    assignMatchScorers,
    fetchServerRoster,
    commitMatchSetupStep,
    setToss,
    updateMatchRules,
    updateMatchRulesMidMatch,
    startMatchAndInnings,
    startSecondInnings,
    setPlayerOfMatch,
    recordBall,
    undoLastBall,
    editDelivery,
    setCurrentBowler,
    swapStrike,
    changeBatter,
    startSuperOver,
    startNextSuperOverInnings,
    endInnings,
    resetLocalDemoData,
  };

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore() {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppStoreProvider.');
  return ctx;
}

export function usePlayerCareerStats(playerId: string | null | undefined) {
  const { state } = useAppStore();
  return useMemo(() => {
    if (!playerId) return null;
    const linkedGuests = new Set(
      state.guestPlayers
        .filter((g) => g.linkedPlayerId === playerId)
        .map((g) => g.id)
    );
    return computePlayerCareerStats(playerId, state.matches, linkedGuests);
  }, [playerId, state.guestPlayers, state.matches]);
}
