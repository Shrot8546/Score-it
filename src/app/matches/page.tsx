'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Calendar, Eye, Plus, Play, Trash2, Trophy, ArrowRight } from 'lucide-react';
import type { MatchRecord } from '@/types/cricket';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PinConfirmDeleteDialog } from '@/components/ui/PinConfirmDeleteDialog';
import {
  canManageMatches,
  canScoreMatch,
  getMatchScorerNames,
} from '@/lib/cricket/permissions';
import { cn, formatOvers, formatShortDate } from '@/lib/utils';

export default function MatchesPage() {
  const { state, activeProfile, activePlayer, deleteMatch, isReady } = useAppStore();
  const isAdmin = canManageMatches(activeProfile);
  const [filter, setFilter] = useState<'all' | 'live' | 'completed'>('all');
  const [deletingMatch, setDeletingMatch] = useState<MatchRecord | null>(null);

  const matches = useMemo(() => {
    const sorted = [...state.matches].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (filter === 'live') {
      return sorted.filter((m) => m.status !== 'completed' && m.status !== 'abandoned');
    }
    if (filter === 'completed') {
      return sorted.filter((m) => m.status === 'completed');
    }
    return sorted;
  }, [state.matches, filter]);

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="h-4.5 w-4.5 text-emerald-600" />
          <h1 className="text-base font-extrabold text-black">Matches</h1>
        </div>
        {isAdmin && (
          <Button asChild size="sm">
            <Link href="/matches/new">
              <Plus className="h-4 w-4 text-emerald-400" /> New
            </Link>
          </Button>
        )}
      </div>

      {/* Filter Pills */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-zinc-200 bg-white p-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'live', label: 'Live & Setup' },
            { id: 'completed', label: 'History' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={cn(
              'h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
              filter === tab.id
                ? 'bg-black text-white'
                : 'text-zinc-500 hover:text-zinc-800'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!isReady ? (
        <div className="h-32 rounded-2xl bg-white border border-zinc-200 animate-pulse" />
      ) : matches.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center space-y-3">
          <Trophy className="h-8 w-8 text-zinc-600 mx-auto" />
          <p className="text-sm font-semibold text-zinc-800">No matches in this view</p>
          {isAdmin && (
            <Button asChild size="sm">
              <Link href="/matches/new">Create Sunday Match</Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {matches.map((m) => {
            const guestCount = m.teamPlayers.filter((tp) => tp.isGuest).length;
            const scorerNames = getMatchScorerNames(m);
            const canScore = canScoreMatch(m, activeProfile, activePlayer);
            return (
              <div
                key={m.id}
                className={cn(
                  'rounded-2xl border bg-white p-3.5 space-y-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]',
                  m.status === 'live' ? 'border-emerald-300' : 'border-zinc-200/90'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                    <Calendar className="h-3 w-3" />
                    <span>{formatShortDate(m.completedAt ?? m.createdAt)}</span>
                    <span>•</span>
                    <span className="font-semibold text-zinc-700">
                      {m.format} ({m.oversPerInnings} ov)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge
                      variant={
                        m.status === 'live'
                          ? 'emerald'
                          : m.status === 'completed'
                            ? 'secondary'
                            : 'amber'
                      }
                    >
                      {m.status === 'live'
                        ? 'LIVE'
                        : m.status === 'completed'
                          ? 'DONE'
                          : 'SETUP'}
                    </Badge>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeletingMatch(m)}
                        className="h-7 w-7 rounded-lg flex items-center justify-center text-red-600 hover:bg-red-500/10 hover:text-red-600 cursor-pointer"
                        title="Delete Match"
                        aria-label={`Delete ${m.matchName || 'Match'}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <h2 className="text-sm font-bold text-black">
                    {m.matchName || `${m.teams[0]?.name} vs ${m.teams[1]?.name}`}
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {m.teams[0]?.name} vs {m.teams[1]?.name}
                    {guestCount > 0 ? ` • ${guestCount} guest` : ''}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-1">
                    Scorer: {scorerNames.length > 0 ? scorerNames.join(', ') : 'Admin Only'}
                  </p>
                </div>

                {m.innings.length > 0 && (
                  <div className="space-y-1 rounded-xl bg-white border border-zinc-200 p-2.5">
                    {m.innings.map((inn) => {
                      const t = m.teams.find((x) => x.id === inn.battingTeamId);
                      return (
                        <div key={inn.id} className="flex justify-between text-xs">
                          <span className="text-zinc-700 font-medium">{t?.name}</span>
                          <span className="font-bold tabular-nums text-zinc-900">
                            {inn.totalRuns}/{inn.totalWickets} ({formatOvers(inn.legalBalls)})
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {m.result && (
                  <p className="text-xs font-semibold text-black">
                    {m.result.resultSummary}
                  </p>
                )}

                <div className="flex gap-2">
                  {m.status === 'live' ? (
                    <>
                      <Button asChild size="sm" variant={canScore ? 'default' : 'secondary'} className="flex-1">
                        <Link href={`/matches/${m.id}/score`}>
                          {canScore ? (
                            <>
                              <Play className="h-3.5 w-3.5 fill-current" /> Score Live
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5 text-emerald-600" /> Watch
                            </>
                          )}
                        </Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/matches/${m.id}`}>Scorecard</Link>
                      </Button>
                    </>
                  ) : (
                    <Button asChild size="sm" variant="secondary" className="w-full">
                      <Link href={`/matches/${m.id}`}>
                        {m.status === 'completed'
                          ? 'Scorecard'
                          : isAdmin
                            ? 'Continue Setup'
                            : 'Details'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isAdmin && (
        <PinConfirmDeleteDialog
          open={Boolean(deletingMatch)}
          onOpenChange={(open) => !open && setDeletingMatch(null)}
          title="Delete Match?"
          description={
            deletingMatch
              ? `Permanently delete "${deletingMatch.matchName || `${deletingMatch.teams[0]?.name} vs ${deletingMatch.teams[1]?.name}`}" (${deletingMatch.status.toUpperCase()})? Enter your Admin 4-digit PIN to confirm.`
              : ''
          }
          confirmLabel="Delete Match"
          onConfirm={async (pin) => {
            if (!deletingMatch) return;
            await deleteMatch(deletingMatch.id, pin);
            setDeletingMatch(null);
          }}
        />
      )}
    </div>
  );
}
