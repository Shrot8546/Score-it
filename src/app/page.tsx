'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  Calendar,
  Eye,
  History,
  Play,
  Plus,
  Radio,
  Settings2,
  ShieldCheck,
  Star,
  Target,
  Trophy,
  UserCheck,
  UserCog,
} from 'lucide-react';
import { useAppStore, usePlayerCareerStats } from '@/components/providers/AppStoreProvider';
import {
  canManageMatches,
  canScoreMatch,
  getMatchScorerNames,
} from '@/lib/cricket/permissions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SyncStatusBadge } from '@/components/sync/SyncPanel';
import { formatOvers, formatShortDate } from '@/lib/utils';

export default function HomePage() {
  const { state, isReady, activeProfile, activePlayer } = useAppStore();
  const career = usePlayerCareerStats(activePlayer?.id);

  const liveMatch = useMemo(
    () => state.matches.find((m) => m.status === 'live') ?? null,
    [state.matches]
  );

  const setupMatch = useMemo(
    () =>
      state.matches.find((m) =>
        ['attendance', 'teams', 'toss', 'rules'].includes(m.status)
      ) ?? null,
    [state.matches]
  );

  const recentCompleted = useMemo(
    () => state.matches.filter((m) => m.status === 'completed').slice(0, 6),
    [state.matches]
  );

  const myMatches = useMemo(
    () => (career ? [...career.progression].reverse() : []),
    [career]
  );

  if (!isReady) {
    return (
      <div className="space-y-3 animate-pulse">
        <div className="h-16 rounded-2xl bg-zinc-100 border border-zinc-200" />
        <div className="h-44 rounded-2xl bg-zinc-100 border border-zinc-200" />
      </div>
    );
  }

  const isAdmin = canManageMatches(activeProfile);
  const canScoreLive = liveMatch ? canScoreMatch(liveMatch, activeProfile, activePlayer) : false;

  return (
    <div className="space-y-3.5">
      {/* Compact Profile / Role / Sync Bar */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white bg-dot-subtle px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`flex h-7 w-7 items-center justify-center rounded-lg border shrink-0 ${
              activeProfile?.role === 'admin'
                ? 'bg-indigo-50 border-indigo-200'
                : activeProfile?.role === 'scorer'
                  ? 'bg-emerald-50 border-emerald-200'
                  : 'bg-sky-50 border-sky-200'
            }`}
          >
            {activeProfile?.role === 'admin' ? (
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
            ) : activeProfile?.role === 'scorer' ? (
              <Radio className="h-4 w-4 text-emerald-600" />
            ) : (
              <UserCheck className="h-4 w-4 text-sky-600" />
            )}
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-bold text-black truncate">
              {activeProfile?.fullName ?? 'Guest'}
            </span>
            <Badge
              variant={
                activeProfile?.role === 'admin'
                  ? 'indigo'
                  : activeProfile?.role === 'scorer'
                    ? 'emerald'
                    : 'sky'
              }
              className="uppercase text-[9px] px-1.5 py-0"
            >
              {activeProfile?.role}
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link href="/profile#sync">
            <SyncStatusBadge />
          </Link>
          <Link
            href="/profile"
            aria-label="Account and Settings"
            title="Settings"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Match Action Row (Only shown when relevant action exists) */}
      {(isAdmin || liveMatch) && (
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Button asChild size="lg" className="flex-1 h-11" data-tour="cta-new-match">
              <Link href="/matches/new">
                <Plus className="h-4 w-4 text-emerald-400" />
                <span>New Match</span>
              </Link>
            </Button>
          )}

          {liveMatch ? (
            <Button
              asChild
              size="lg"
              variant={isAdmin ? 'secondary' : 'default'}
              className="flex-1 h-11"
            >
              <Link href={`/matches/${liveMatch.id}/score`}>
                {canScoreLive ? (
                  <>
                    <Play className="h-4 w-4 fill-current text-emerald-600" />
                    <span>Score Live</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-4 w-4 text-emerald-400" />
                    <span>Watch Live</span>
                  </>
                )}
              </Link>
            </Button>
          ) : setupMatch && isAdmin ? (
            <Button asChild size="lg" variant="outline" className="h-11 px-4">
              <Link href={`/matches/${setupMatch.id}`} title="Continue setup">
                <span>Draft</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          ) : null}
        </div>
      )}

      {/* Pinned Live Match Card */}
      {liveMatch && (
        <Link
          href={`/matches/${liveMatch.id}/score`}
          className="block rounded-xl border border-emerald-200 bg-emerald-50/30 p-3 hover:border-emerald-400 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-black">
              <Radio className="h-3.5 w-3.5 text-emerald-600 animate-pulse" />
              <span>{liveMatch.matchName || 'Live Match'}</span>
            </span>
            <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
              <UserCog className="h-3 w-3 text-indigo-600" />
              <span>{getMatchScorerNames(liveMatch).join(', ') || 'Admin'}</span>
              <span>•</span>
              <span className="font-semibold text-zinc-700">{liveMatch.oversPerInnings}ov</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {liveMatch.innings.map((inn) => {
              const team = liveMatch.teams.find((t) => t.id === inn.battingTeamId);
              return (
                <div
                  key={inn.id}
                  className="flex items-center justify-between rounded-lg bg-white border border-zinc-200 px-2.5 py-1.5"
                >
                  <span className="text-xs font-bold text-black truncate">
                    {team?.shortName ?? team?.name ?? 'Team'}
                  </span>
                  <span className="text-xs font-extrabold tabular-nums text-black">
                    {inn.totalRuns}/{inn.totalWickets}{' '}
                    <span className="font-medium text-zinc-500">({formatOvers(inn.legalBalls)})</span>
                  </span>
                </div>
              );
            })}
          </div>
        </Link>
      )}

      {/* Categorized Personal Home: My Stats | My Matches | Recent */}
      {activePlayer && career ? (
        <Tabs defaultValue="my_stats" className="space-y-3">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="my_stats">
              <BarChart3 className="h-3.5 w-3.5 text-emerald-600" />
              My Stats
            </TabsTrigger>
            <TabsTrigger value="played">
              <History className="h-3.5 w-3.5 text-sky-600" />
              Played ({career.matches})
            </TabsTrigger>
            <TabsTrigger value="recent">
              <Trophy className="h-3.5 w-3.5 text-amber-500" />
              Recent
            </TabsTrigger>
          </TabsList>

          {/* CATEGORY 1: SIGNED-IN PLAYER STATS */}
          <TabsContent value="my_stats" className="space-y-2.5">
            <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-black truncate">{activePlayer.fullName}</p>
                <p className="text-[10px] text-zinc-500 capitalize">
                  {activePlayer.playerUid} • {(activePlayer.playerRole ?? 'all_rounder').replace(/_/g, ' ')} • {career.matches} Mat
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {career.rating !== null && (
                  <Badge variant="indigo" className="gap-1">
                    <Star className="h-3 w-3 fill-current" />
                    {career.rating}/100
                  </Badge>
                )}
                <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
                  <Link href={`/players/${activePlayer.id}`}>
                    <Target className="h-3 w-3 text-emerald-600" /> Full
                  </Link>
                </Button>
              </div>
            </div>

            {/* Batting */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/25 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  Batting
                </span>
                <span className="text-[11px] font-semibold text-zinc-500 tabular-nums">
                  {career.inningsBatted} Inn • {career.fours}×4 • {career.sixes}×6
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="rounded-lg bg-white border border-emerald-100 py-1.5">
                  <p className="text-sm font-extrabold tabular-nums text-black">{career.runs}</p>
                  <p className="text-[9px] font-medium text-zinc-500">Runs</p>
                </div>
                <div className="rounded-lg bg-white border border-emerald-100 py-1.5">
                  <p className="text-sm font-extrabold tabular-nums text-black">{career.average}</p>
                  <p className="text-[9px] font-medium text-zinc-500">Avg</p>
                </div>
                <div className="rounded-lg bg-white border border-emerald-100 py-1.5">
                  <p className="text-sm font-extrabold tabular-nums text-black">{career.strikeRate}</p>
                  <p className="text-[9px] font-medium text-zinc-500">SR</p>
                </div>
                <div className="rounded-lg bg-white border border-emerald-100 py-1.5">
                  <p className="text-sm font-extrabold tabular-nums text-black">
                    {career.highestScore}
                    {career.highestScoreNotOut ? '*' : ''}
                  </p>
                  <p className="text-[9px] font-medium text-zinc-500">Best</p>
                </div>
              </div>
            </div>

            {/* Bowling & Fielding */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/25 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-800">
                    Bowling
                  </span>
                  <span className="text-[10px] font-semibold text-zinc-500 tabular-nums">
                    {career.oversBowledDisplay} ov
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-center">
                  <div className="rounded-lg bg-white border border-indigo-100 py-1.5">
                    <p className="text-sm font-extrabold tabular-nums text-black">{career.wickets}</p>
                    <p className="text-[9px] font-medium text-zinc-500">Wkts</p>
                  </div>
                  <div className="rounded-lg bg-white border border-indigo-100 py-1.5">
                    <p className="text-sm font-extrabold tabular-nums text-black">{career.economy}</p>
                    <p className="text-[9px] font-medium text-zinc-500">Econ</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-sky-200 bg-sky-50/25 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sky-800">
                    Fielding
                  </span>
                  <span className="text-[10px] font-semibold text-zinc-500 tabular-nums">
                    {career.totalDismissals} tot
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-center">
                  <div className="rounded-lg bg-white border border-sky-100 py-1.5">
                    <p className="text-sm font-extrabold tabular-nums text-black">{career.catches}</p>
                    <p className="text-[9px] font-medium text-zinc-500">Catch</p>
                  </div>
                  <div className="rounded-lg bg-white border border-sky-100 py-1.5">
                    <p className="text-sm font-extrabold tabular-nums text-black">{career.runOuts + career.stumpings}</p>
                    <p className="text-[9px] font-medium text-zinc-500">RO/St</p>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          {/* CATEGORY 2: MATCHES PLAYED BY THIS PLAYER */}
          <TabsContent value="played" className="space-y-2">
            {myMatches.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5 text-center text-xs text-zinc-500">
                No matches played yet.
              </div>
            ) : (
              myMatches.map((m) => (
                <Link
                  key={m.matchId}
                  href={`/matches/${m.matchId}`}
                  className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs hover:border-zinc-400 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-black truncate">{m.matchName}</p>
                    <p className="text-[10px] text-zinc-500">{formatShortDate(m.date)}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-2 text-[11px] tabular-nums">
                    <span className="rounded-md bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 font-bold text-emerald-900">
                      {m.runs} ({m.balls}b)
                    </span>
                    <span className="rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 font-bold text-indigo-900">
                      {m.wickets}/{m.runsConceded}
                    </span>
                    {m.catches > 0 && (
                      <span className="rounded-md bg-sky-50 border border-sky-200 px-1.5 py-0.5 font-bold text-sky-900">
                        {m.catches}c
                      </span>
                    )}
                  </div>
                </Link>
              ))
            )}
          </TabsContent>

          {/* CATEGORY 3: RECENT COLONY MATCHES */}
          <TabsContent value="recent" className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-700">Recent Results</span>
              <Link href="/matches" className="text-[11px] font-semibold text-emerald-700 hover:underline">
                All Matches →
              </Link>
            </div>
            <RecentMatchesList matches={recentCompleted} />
          </TabsContent>
        </Tabs>
      ) : (
        /* Admin or Unlinked Profile: Clean Recent Matches View */
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-700 flex items-center gap-1.5">
              <Trophy className="h-3.5 w-3.5 text-emerald-600" /> Recent Matches
            </span>
            <Link href="/matches" className="text-[11px] font-semibold text-emerald-700 hover:underline">
              All Matches →
            </Link>
          </div>
          <RecentMatchesList matches={recentCompleted} />
        </section>
      )}
    </div>
  );
}

function RecentMatchesList({
  matches,
}: {
  matches: ReturnType<typeof useAppStore>['state']['matches'];
}) {
  if (matches.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5 text-center text-xs text-zinc-500">
        No completed matches yet.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {matches.map((m) => (
        <Link
          key={m.id}
          href={`/matches/${m.id}`}
          className="block rounded-xl border border-zinc-200 bg-white p-3 hover:border-zinc-400 transition-colors space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-black truncate">
              {m.matchName || `${m.teams[0]?.shortName} vs ${m.teams[1]?.shortName}`}
            </span>
            <span className="inline-flex items-center gap-1 text-zinc-500 shrink-0">
              <Calendar className="h-3 w-3" />
              {formatShortDate(m.completedAt ?? m.createdAt)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {m.innings.map((inn) => {
              const t = m.teams.find((x) => x.id === inn.battingTeamId);
              return (
                <div key={inn.id} className="flex justify-between items-center bg-zinc-50 rounded-md px-2 py-1">
                  <span className="text-zinc-600 truncate">{t?.shortName ?? t?.name}</span>
                  <span className="font-bold tabular-nums text-black ml-1">
                    {inn.totalRuns}/{inn.totalWickets} ({formatOvers(inn.legalBalls)})
                  </span>
                </div>
              );
            })}
          </div>
          {m.result && (
            <p className="text-[11px] font-semibold text-black flex items-center gap-1">
              <Trophy className="h-3 w-3 text-amber-500 shrink-0" />
              <span className="truncate">{m.result.resultSummary}</span>
            </p>
          )}
        </Link>
      ))}
    </div>
  );
}
