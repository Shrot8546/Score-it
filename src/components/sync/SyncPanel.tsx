'use client';

import React, { useState } from 'react';
import {
  Cloud,
  CloudOff,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  WifiOff,
  Clock,
  Lock,
  Radio,
  Trash2,
} from 'lucide-react';
import type { ScoringSyncMode, SyncFrequencyMode } from '@/types/cricket';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn, formatShortDate } from '@/lib/utils';

const FREQUENCY_OPTIONS: Array<{ id: SyncFrequencyMode; title: string; desc: string }> = [
  {
    id: 'over_or_5m',
    title: 'Every Over + Every 5m (Default)',
    desc: 'Also syncs on online restore & app resume',
  },
  {
    id: 'over_only',
    title: 'After Every Over Only',
    desc: 'Batches deliveries once per completed over',
  },
  {
    id: 'interval',
    title: 'Fixed Interval',
    desc: 'Choose 1m, 5m, or 10m background interval',
  },
  {
    id: 'manual',
    title: 'Manual Only',
    desc: 'Sync only when you tap Sync Now',
  },
];

const SCORING_MODE_OPTIONS: Array<{ id: ScoringSyncMode; title: string; desc: string }> = [
  {
    id: 'local_first',
    title: 'Local-First (Authoritative)',
    desc: 'One scoring device owns the match; offline-proof',
  },
  {
    id: 'live_sync',
    title: 'Live Sync Mode',
    desc: 'Multi-device live updates when connected',
  },
];

export function SyncStatusBadge({ onClick }: { onClick?: () => void }) {
  const { syncStatus } = useAppStore();

  const hasError = syncStatus.failedCount > 0 || Boolean(syncStatus.lastError);
  const label = !syncStatus.isOnline
    ? 'Offline'
    : syncStatus.isSyncing
      ? 'Syncing...'
      : syncStatus.failedCount > 0
        ? `${syncStatus.failedCount} Failed`
        : syncStatus.pendingCount > 0
          ? `${syncStatus.pendingCount} Pending`
          : syncStatus.lastError
            ? 'Sync Failed'
            : !syncStatus.lastSuccessfulSyncAt
              ? 'Not Synced'
              : 'Synced';

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer',
        !syncStatus.isOnline
          ? 'border-zinc-600 bg-zinc-200/70 text-zinc-700'
          : hasError
            ? 'border-red-500/40 bg-red-500/15 text-red-600'
            : syncStatus.pendingCount > 0 || !syncStatus.lastSuccessfulSyncAt
              ? 'border-zinc-400 bg-zinc-100 text-zinc-800'
              : 'border-zinc-200 bg-white text-zinc-700'
      )}
      title={syncStatus.lastError ?? 'Local-first sync status'}
    >
      {!syncStatus.isOnline ? (
        <WifiOff className="h-3 w-3" />
      ) : syncStatus.isSyncing ? (
        <RefreshCw className="h-3 w-3 animate-spin" />
      ) : hasError ? (
        <AlertTriangle className="h-3 w-3" />
      ) : syncStatus.pendingCount > 0 || !syncStatus.lastSuccessfulSyncAt ? (
        <Clock className="h-3 w-3" />
      ) : (
        <Cloud className="h-3 w-3" />
      )}
      <span>{label}</span>
    </button>
  );
}

export function SyncSettingsPanel() {
  const {
    state,
    activeProfile,
    syncSettings,
    syncStatus,
    syncEvents,
    updateSyncSettings,
    syncNow,
    clearSyncQueue,
  } = useAppStore();
  const [feedback, setFeedback] = useState<string | null>(null);
  const isAdmin = activeProfile?.role === 'admin';

  const activeFrequency =
    FREQUENCY_OPTIONS.find((o) => o.id === syncSettings.frequencyMode) ?? FREQUENCY_OPTIONS[0];
  const activeScoringMode =
    SCORING_MODE_OPTIONS.find((m) => m.id === syncSettings.scoringMode) ?? SCORING_MODE_OPTIONS[0];

  const completedUnsyncedMatches = state.matches.filter(
    (m) =>
      m.status === 'completed' &&
      (!m.lastSyncedAt ||
        syncEvents.some((e) => e.matchId === m.id && e.status !== 'synced'))
  );

  const handleManualSync = async () => {
    const res = await syncNow();
    setFeedback(res.message);
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {syncStatus.isOnline ? (
              <Cloud className="h-4 w-4 text-black" />
            ) : (
              <CloudOff className="h-4 w-4 text-zinc-500" />
            )}
            <h3 className="text-sm font-bold text-black">Live Scoring Sync &amp; Storage</h3>
          </div>
          <p className="text-xs text-zinc-500 mt-0.5">
            Applies only during live ball-by-ball scoring (saved in IndexedDB &amp; uploaded in batches). Normal player, profile &amp; match setup actions save immediately to the server.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {(syncEvents.length > 0 ||
            syncStatus.pendingCount > 0 ||
            syncStatus.failedCount > 0 ||
            Boolean(syncStatus.lastError)) && (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={async () => {
                await clearSyncQueue();
                setFeedback('Sync queue cleared and reset to 0.');
              }}
              disabled={syncStatus.isSyncing}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => void handleManualSync()}
            disabled={syncStatus.isSyncing}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', syncStatus.isSyncing && 'animate-spin')} />
            Sync Now
          </Button>
        </div>
      </div>

      {/* Status Row */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-white border border-zinc-200 p-2.5">
          <p className="text-base font-bold tabular-nums text-black">
            {syncStatus.pendingCount}
          </p>
          <p className="text-[10px] text-zinc-500">Unsynced Events</p>
        </div>
        <div className="rounded-xl bg-white border border-zinc-200 p-2.5">
          <p className="text-base font-bold tabular-nums text-red-600">
            {syncStatus.failedCount}
          </p>
          <p className="text-[10px] text-zinc-500">Failed / Retry</p>
        </div>
        <div className="rounded-xl bg-white border border-zinc-200 p-2.5">
          <p className="text-xs font-bold text-zinc-800 truncate mt-1">
            {syncStatus.lastSuccessfulSyncAt
              ? new Date(syncStatus.lastSuccessfulSyncAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Not yet'}
          </p>
          <p className="text-[10px] text-zinc-500">Last Synced</p>
        </div>
      </div>

      {/* Warning if match completed locally but unsynced */}
      {completedUnsyncedMatches.length > 0 && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              {completedUnsyncedMatches.length} completed match
              {completedUnsyncedMatches.length === 1 ? '' : 'es'} not yet synced to server
            </p>
            <p className="text-red-700/80 mt-0.5">
              Tap &ldquo;Sync Now&rdquo; when connected so career stats and leaderboards back up to the server.
            </p>
          </div>
        </div>
      )}

      {syncStatus.conflictWarning && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700">
          <strong>Sync Conflict:</strong> {syncStatus.conflictWarning}
        </div>
      )}

      {syncStatus.lastError && (
        <p className="text-xs text-red-600">{syncStatus.lastError}</p>
      )}
      {feedback && (
        <p className="text-xs text-zinc-800 flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5" /> {feedback}
        </p>
      )}

      {isAdmin ? (
        <>
          {/* Frequency Options (Admin Only) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-zinc-700">Automatic Sync Schedule</p>
              <Badge variant="outline" className="text-[10px]">
                Admin Control
              </Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {FREQUENCY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void updateSyncSettings({ frequencyMode: opt.id })}
                  className={cn(
                    'rounded-xl border p-2.5 text-left transition-colors cursor-pointer',
                    syncSettings.frequencyMode === opt.id
                      ? 'border-black bg-zinc-100'
                      : 'border-zinc-200 bg-white'
                  )}
                >
                  <p className="text-xs font-semibold text-zinc-900">{opt.title}</p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {syncSettings.frequencyMode === 'interval' && (
            <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-3 py-2">
              <span className="text-xs text-zinc-700">Interval duration</span>
              <div className="flex gap-1.5">
                {([1, 5, 10] as const).map((min) => (
                  <button
                    key={min}
                    type="button"
                    onClick={() => void updateSyncSettings({ intervalMinutes: min })}
                    className={cn(
                      'h-8 px-3 rounded-lg border text-xs font-bold cursor-pointer',
                      syncSettings.intervalMinutes === min
                        ? 'border-black bg-black text-white'
                        : 'border-zinc-200 bg-white text-zinc-500'
                    )}
                  >
                    {min}m
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Scoring Authority Mode (Admin Only) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-zinc-700">Device Scoring Mode</p>
              <Badge variant="outline" className="text-[10px]">
                Device: {syncSettings.deviceId}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {SCORING_MODE_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void updateSyncSettings({ scoringMode: m.id })}
                  className={cn(
                    'rounded-xl border p-2.5 text-left cursor-pointer',
                    syncSettings.scoringMode === m.id
                      ? 'border-black bg-zinc-100'
                      : 'border-zinc-200 bg-white'
                  )}
                >
                  <p className="text-xs font-semibold text-zinc-900">{m.title}</p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">{m.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-800 flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-black" />
              Live Option (Set by Admin)
            </span>
            <Badge
              variant={syncSettings.scoringMode === 'live_sync' ? 'default' : 'outline'}
              className="text-[10px]"
            >
              {syncSettings.scoringMode === 'live_sync' ? 'Live Sync Active' : 'Local-First Active'}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-semibold text-black">{activeScoringMode.title}</p>
              <p className="text-[11px] text-zinc-500">
                Schedule: {activeFrequency.title}
                {syncSettings.frequencyMode === 'interval' ? ` (${syncSettings.intervalMinutes}m)` : ''}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
              <Lock className="h-3 w-3" /> Admin managed
            </span>
          </div>
        </div>
      )}

      {/* Recent Queue Events */}
      {syncEvents.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            Recent Sync Queue ({syncEvents.length})
          </p>
          <div className="max-h-36 overflow-y-auto space-y-1">
            {syncEvents
              .slice(-6)
              .reverse()
              .map((ev) => (
                <div
                  key={ev.eventId}
                  className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="text-zinc-700 truncate">
                    #{ev.eventSequence} {ev.eventType.replace('_', ' ')} •{' '}
                    {formatShortDate(ev.createdAt)}
                  </span>
                  <Badge
                    variant={
                      ev.status === 'synced'
                        ? 'default'
                        : ev.status === 'failed'
                          ? 'destructive'
                          : 'amber'
                    }
                    className="text-[9px] px-1.5 py-0"
                  >
                    {ev.status}
                  </Badge>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
