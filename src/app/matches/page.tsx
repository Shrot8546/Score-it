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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-white">Matches</h1>
          <p className="text-xs text-zinc-400">Live games, setup drafts, and Sunday history</p>
        </div>
        {isAdmin && (
          <Button asChild size="sm">
            <Link href="/matches/new">
              <Plus className="h-4 w-4" /> New Match
            </Link>
          </Button>
        )}
      </div>

      {/* Filter Pills */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#222834] bg-[#11151B] p-1">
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
                ? 'bg-[#1D232E] text-emerald-400'
                : 'text-zinc-400 hover:text-zinc-200'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!isReady ? (
        <div className="h-32 rounded-2xl bg-[#11151B] animate-pulse" />
      ) : matches.length === 0 ? (
        <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-8 text-center space-y-3">
          <Trophy className="h-8 w-8 text-zinc-600 mx-auto" />
          <p className="text-sm font-semibold text-zinc-200">No matches in this view</p>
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
                className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>{formatShortDate(m.completedAt ?? m.createdAt)}</span>
                    <span>•</span>
                    <span>
                      {m.format} ({m.oversPerInnings} ov)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge
                      variant={
                        m.status === 'live'
                          ? 'default'
                          : m.status === 'completed'
                            ? 'secondary'
                            : 'amber'
                      }
                    >
                      {m.status === 'live'
                        ? 'LIVE'
                        : m.status === 'completed'
                          ? 'COMPLETED'
                          : 'SETUP'}
                    </Badge>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeletingMatch(m)}
                        className="h-7 w-7 rounded-lg flex items-center justify-center text-red-400 hover:bg-red-500/10 hover:text-red-300 cursor-pointer"
                        title="Delete Match"
                        aria-label={`Delete ${m.matchName || 'Match'}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <h2 className="text-sm font-bold text-white">
                    {m.matchName || `${m.teams[0]?.name} vs ${m.teams[1]?.name}`}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {m.teams[0]?.name} vs {m.teams[1]?.name}
                    {guestCount > 0 ? ` • ${guestCount} guest` : ''}
                  </p>
                  <p className="text-[11px] text-emerald-300/90 mt-1">
                    Scorer: {scorerNames.length > 0 ? scorerNames.join(', ') : 'Admin Only'}
                  </p>
                </div>

                {m.innings.length > 0 && (
                  <div className="space-y-1 rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2.5">
                    {m.innings.map((inn) => {
                      const t = m.teams.find((x) => x.id === inn.battingTeamId);
                      return (
                        <div key={inn.id} className="flex justify-between text-xs">
                          <span className="text-zinc-300 font-medium">{t?.name}</span>
                          <span className="font-bold tabular-nums text-zinc-100">
                            {inn.totalRuns}/{inn.totalWickets} ({formatOvers(inn.legalBalls)})
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {m.result && (
                  <p className="text-xs font-semibold text-emerald-400">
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
                              <Eye className="h-3.5 w-3.5" /> Spectate Live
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
                          ? 'View Scorecard & Stats'
                          : isAdmin
                            ? 'Continue Setup'
                            : 'View Match Setup'}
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
