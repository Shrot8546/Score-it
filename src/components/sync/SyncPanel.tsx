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

const FREQUENCY_OPTIONS: Array<{ id: SyncFrequencyMode; title: string; tag: string }> = [
  { id: 'over_or_5m', title: 'Over + 5m', tag: 'Default' },
  { id: 'over_only', title: 'Per Over', tag: 'Batch' },
  { id: 'interval', title: 'Interval', tag: 'Timed' },
  { id: 'manual', title: 'Manual', tag: 'On tap' },
];

const SCORING_MODE_OPTIONS: Array<{ id: ScoringSyncMode; title: string; tag: string }> = [
  { id: 'local_first', title: 'Local-First', tag: '1 Device' },
  { id: 'live_sync', title: 'Live Sync', tag: 'Multi' },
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
          ? 'border-zinc-300 bg-zinc-100 text-zinc-700'
          : hasError
            ? 'border-red-300 bg-red-50 text-red-600'
            : syncStatus.pendingCount > 0 || !syncStatus.lastSuccessfulSyncAt
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
      )}
      title={syncStatus.lastError ?? 'Cloud sync status'}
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
    <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 border border-teal-200">
            {syncStatus.isOnline ? (
              <Cloud className="h-3.5 w-3.5 text-teal-600" />
            ) : (
              <CloudOff className="h-3.5 w-3.5 text-zinc-500" />
            )}
          </span>
          <span className="text-xs font-bold text-black">Live Sync</span>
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
                setFeedback('Queue cleared.');
              }}
              disabled={syncStatus.isSyncing}
              className="h-8 px-2.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => void handleManualSync()}
            disabled={syncStatus.isSyncing}
            className="h-8"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', syncStatus.isSyncing && 'animate-spin')} />
            Sync
          </Button>
        </div>
      </div>

      {/* Status Tiles */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-sky-50/60 border border-sky-200/80 py-2">
          <p className="text-sm font-extrabold tabular-nums text-black">{syncStatus.pendingCount}</p>
          <p className="text-[10px] text-zinc-600">Pending</p>
        </div>
        <div className="rounded-xl bg-red-50/50 border border-red-200/80 py-2">
          <p className="text-sm font-extrabold tabular-nums text-red-600">{syncStatus.failedCount}</p>
          <p className="text-[10px] text-zinc-600">Failed</p>
        </div>
        <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/80 py-2">
          <p className="text-xs font-bold text-black truncate mt-0.5">
            {syncStatus.lastSuccessfulSyncAt
              ? new Date(syncStatus.lastSuccessfulSyncAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Never'}
          </p>
          <p className="text-[10px] text-zinc-600">Synced</p>
        </div>
      </div>

      {completedUnsyncedMatches.length > 0 && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
          <span className="font-medium">
            {completedUnsyncedMatches.length} match pending server upload
          </span>
        </div>
      )}

      {syncStatus.conflictWarning && (
        <p className="rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-600">
          {syncStatus.conflictWarning}
        </p>
      )}
      {syncStatus.lastError && (
        <p className="text-[11px] font-medium text-red-600">{syncStatus.lastError}</p>
      )}
      {feedback && (
        <p className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5" /> {feedback}
        </p>
      )}

      {isAdmin ? (
        <div className="space-y-3 pt-1 border-t border-zinc-100">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold text-zinc-600">Schedule</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {FREQUENCY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void updateSyncSettings({ frequencyMode: opt.id })}
                  className={cn(
                    'rounded-lg border p-2 text-left transition-colors cursor-pointer',
                    syncSettings.frequencyMode === opt.id
                      ? 'border-black bg-black text-white'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:border-zinc-400'
                  )}
                >
                  <p className="text-xs font-bold">{opt.title}</p>
                  <p
                    className={cn(
                      'text-[10px]',
                      syncSettings.frequencyMode === opt.id ? 'text-zinc-300' : 'text-zinc-500'
                    )}
                  >
                    {opt.tag}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {syncSettings.frequencyMode === 'interval' && (
            <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5">
              <span className="text-xs text-zinc-600">Interval</span>
              <div className="flex gap-1">
                {([1, 5, 10] as const).map((min) => (
                  <button
                    key={min}
                    type="button"
                    onClick={() => void updateSyncSettings({ intervalMinutes: min })}
                    className={cn(
                      'h-7 px-2.5 rounded-md border text-xs font-bold cursor-pointer',
                      syncSettings.intervalMinutes === min
                        ? 'border-black bg-black text-white'
                        : 'border-zinc-200 bg-white text-zinc-600'
                    )}
                  >
                    {min}m
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold text-zinc-600">Authority</p>
              <span className="text-[10px] text-zinc-400 font-mono">{syncSettings.deviceId}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SCORING_MODE_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void updateSyncSettings({ scoringMode: m.id })}
                  className={cn(
                    'rounded-lg border px-3 py-2 flex items-center justify-between cursor-pointer',
                    syncSettings.scoringMode === m.id
                      ? 'border-indigo-300 bg-indigo-50 text-black'
                      : 'border-zinc-200 bg-white text-zinc-700'
                  )}
                >
                  <span className="text-xs font-bold">{m.title}</span>
                  <span className="text-[10px] font-medium text-zinc-500">{m.tag}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-black inline-flex items-center gap-1.5">
            <Radio className="h-3.5 w-3.5 text-emerald-600" />
            {activeScoringMode.title} • {activeFrequency.title}
          </span>
          <Lock className="h-3.5 w-3.5 text-zinc-400" />
        </div>
      )}

      {syncEvents.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Queue ({syncEvents.length})
          </p>
          <div className="max-h-32 overflow-y-auto space-y-1">
            {syncEvents
              .slice(-5)
              .reverse()
              .map((ev) => (
                <div
                  key={ev.eventId}
                  className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px]"
                >
                  <span className="text-zinc-700 truncate">
                    #{ev.eventSequence} {ev.eventType.replace('_', ' ')} •{' '}
                    {formatShortDate(ev.createdAt)}
                  </span>
                  <Badge
                    variant={
                      ev.status === 'synced'
                        ? 'emerald'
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
