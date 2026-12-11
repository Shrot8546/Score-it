'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Calendar,
  Eye,
  Flame,
  GitCompare,
  History,
  Play,
  Plus,
  Radio,
  Settings2,
  ShieldCheck,
  Star,
  Trophy,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { useAppStore, usePlayerCareerStats } from '@/components/providers/AppStoreProvider';
import { computePlayerCareerStats } from '@/lib/cricket/engine';
import {
  canManageMatches,
  canScoreMatch,
  getMatchScorerNames,
} from '@/lib/cricket/permissions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
    () => state.matches.filter((m) => m.status === 'completed').slice(0, 4),
    [state.matches]
  );

  const leaderboardHighlights = useMemo(() => {
    const rows = state.players
      .filter((p) => !p.isArchived)
      .map((p) => {
        const linkedGuests = new Set(
          state.guestPlayers.filter((g) => g.linkedPlayerId === p.id).map((g) => g.id)
        );
        return {
          player: p,
          stats: computePlayerCareerStats(p.id, state.matches, linkedGuests),
        };
      });

    const topBatter =
      [...rows].filter((r) => r.stats.runs > 0).sort((a, b) => b.stats.runs - a.stats.runs)[0] ??
      null;

    const topBowler =
      [...rows]
        .filter((r) => r.stats.wickets > 0)
        .sort((a, b) => b.stats.wickets - a.stats.wickets || a.stats.economy - b.stats.economy)[0] ??
      null;

    const topRated =
      [...rows]
        .filter((r) => r.stats.rating !== null)
        .sort((a, b) => (b.stats.rating ?? 0) - (a.stats.rating ?? 0))[0] ?? null;

    return { topBatter, topBowler, topRated };
  }, [state.players, state.guestPlayers, state.matches]);

  if (!isReady) {
    return (
      <div className="space-y-3 animate-pulse">
        <div className="h-20 rounded-2xl bg-zinc-100 border border-zinc-200" />
        <div className="h-16 rounded-2xl bg-zinc-100 border border-zinc-200" />
      </div>
    );
  }

  const isAdmin = canManageMatches(activeProfile);
  const canScoreLive = liveMatch ? canScoreMatch(liveMatch, activeProfile, activePlayer) : false;

  return (
    <div className="space-y-3.5">
      {/* Compact Role/Profile Strip + Sync + Settings */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white border border-zinc-200 shrink-0">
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
            <Badge variant="outline" className="uppercase text-[9px] px-1.5 py-0">
              {activeProfile?.role}
            </Badge>
            {activePlayer && (
              <span className="text-[10px] font-medium text-zinc-500 hidden sm:inline">
                {activePlayer.playerUid}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link href="/profile#sync">
            <SyncStatusBadge />
          </Link>
          <Link
            href="/profile"
            aria-label="Account and Settings"
            title="Account & Settings"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-black transition-colors"
          >
            <Settings2 className="h-3.5 w-3.5 text-indigo-600" />
          </Link>
        </div>
      </div>

      {/* Primary CTA Row */}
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
          <Button asChild size="lg" variant="outline" className="h-11 px-3.5">
            <Link href={`/matches/${setupMatch.id}`} title="Continue match setup">
              <span>Draft</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        ) : null}

        <Button
          asChild
          size={isAdmin ? 'lg' : 'lg'}
          variant="outline"
          className={isAdmin ? 'h-11 px-3.5 shrink-0' : 'flex-1 h-11'}
        >
          <Link href="/matches" title="Match History">
            <History className="h-4 w-4 text-emerald-600" />
            <span className={isAdmin ? 'hidden sm:inline' : ''}>History</span>
          </Link>
        </Button>
      </div>

      {/* Compact Quick Directory Strip */}
      <div className="grid grid-cols-3 gap-2">
        <Link
          href="/players"
          className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white p-2.5 hover:border-zinc-400 transition-colors"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 shrink-0">
            <Users className="h-4 w-4 text-sky-600" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tabular-nums leading-none text-black">
              {state.players.filter((p) => !p.isArchived).length}
            </p>
            <p className="text-[10px] font-medium text-zinc-500 mt-0.5 truncate">Players</p>
          </div>
        </Link>

        <Link
          href="/matches"
          className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white p-2.5 hover:border-zinc-400 transition-colors"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 shrink-0">
            <Trophy className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tabular-nums leading-none text-black">
              {state.matches.length}
            </p>
            <p className="text-[10px] font-medium text-zinc-500 mt-0.5 truncate">Matches</p>
          </div>
        </Link>

        <Link
          href="/players/compare"
          className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white p-2.5 hover:border-zinc-400 transition-colors"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 shrink-0">
            <GitCompare className="h-4 w-4 text-violet-600" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold leading-none text-black">H2H</p>
            <p className="text-[10px] font-medium text-zinc-500 mt-1 truncate">Compare</p>
          </div>
        </Link>
      </div>

      {/* Live Match Compact Banner */}
      {liveMatch && (
        <Link
          href={`/matches/${liveMatch.id}/score`}
          className="block rounded-xl border border-zinc-300 bg-zinc-50 p-3 hover:border-black transition-colors space-y-2"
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

      {/* Signed-In Player Compact Career Strip */}
      {activePlayer && career && career.matches > 0 && (
        <Link
          href={`/players/${activePlayer.id}`}
          className="block rounded-xl border border-zinc-200 bg-white p-3 hover:border-zinc-400 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-black flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5 text-sky-600" />
              My Stats
            </span>
            {career.rating !== null && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums text-zinc-700">
                <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
                {career.rating}
              </span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1.5 text-center">
            <div className="rounded-lg bg-zinc-50 border border-zinc-200 py-1.5">
              <p className="text-xs font-extrabold tabular-nums text-black">{career.matches}</p>
              <p className="text-[9px] font-medium text-zinc-500">Mat</p>
            </div>
            <div className="rounded-lg bg-zinc-50 border border-zinc-200 py-1.5">
              <p className="text-xs font-extrabold tabular-nums text-black">{career.runs}</p>
              <p className="text-[9px] font-medium text-zinc-500">Runs</p>
            </div>
            <div className="rounded-lg bg-zinc-50 border border-zinc-200 py-1.5">
              <p className="text-xs font-extrabold tabular-nums text-black">{career.wickets}</p>
              <p className="text-[9px] font-medium text-zinc-500">Wkts</p>
            </div>
            <div className="rounded-lg bg-zinc-50 border border-zinc-200 py-1.5">
              <p className="text-xs font-extrabold tabular-nums text-black">{career.strikeRate}</p>
              <p className="text-[9px] font-medium text-zinc-500">SR</p>
            </div>
          </div>
        </Link>
      )}

      {/* Top Performers */}
      {(leaderboardHighlights.topBatter ||
        leaderboardHighlights.topBowler ||
        leaderboardHighlights.topRated) && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-700 flex items-center gap-1.5">
              <Star className="h-3.5 w-3.5 text-amber-500" /> Leaders
            </span>
            <Link href="/leaderboards" className="text-[11px] font-semibold text-zinc-500 hover:text-black">
              View All →
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {leaderboardHighlights.topBatter && (
              <Link
                href={`/players/${leaderboardHighlights.topBatter.player.id}`}
                className="rounded-xl border border-zinc-200 bg-white p-2.5 hover:border-zinc-400 transition-colors space-y-1"
              >
                <div className="flex items-center justify-between">
                  <Flame className="h-3.5 w-3.5 text-orange-600" />
                  <span className="text-[10px] font-semibold tabular-nums text-zinc-500">
                    {leaderboardHighlights.topBatter.stats.runs}r
                  </span>
                </div>
                <p className="text-xs font-bold text-black truncate">
                  {leaderboardHighlights.topBatter.player.fullName.split(' ')[0]}
                </p>
              </Link>
            )}

            {leaderboardHighlights.topBowler && (
              <Link
                href={`/players/${leaderboardHighlights.topBowler.player.id}`}
                className="rounded-xl border border-zinc-200 bg-white p-2.5 hover:border-zinc-400 transition-colors space-y-1"
              >
                <div className="flex items-center justify-between">
                  <Award className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-[10px] font-semibold tabular-nums text-zinc-500">
                    {leaderboardHighlights.topBowler.stats.wickets}w
                  </span>
                </div>
                <p className="text-xs font-bold text-black truncate">
                  {leaderboardHighlights.topBowler.player.fullName.split(' ')[0]}
                </p>
              </Link>
            )}

            {leaderboardHighlights.topRated && (
              <Link
                href={`/players/${leaderboardHighlights.topRated.player.id}`}
                className="rounded-xl border border-zinc-200 bg-white p-2.5 hover:border-zinc-400 transition-colors space-y-1"
              >
                <div className="flex items-center justify-between">
                  <Star className="h-3.5 w-3.5 text-amber-500" />
                  <span className="text-[10px] font-semibold tabular-nums text-zinc-500">
                    {leaderboardHighlights.topRated.stats.rating}
                  </span>
                </div>
                <p className="text-xs font-bold text-black truncate">
                  {leaderboardHighlights.topRated.player.fullName.split(' ')[0]}
                </p>
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Compact Recent Results */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-zinc-700 flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-emerald-600" /> Results
          </span>
          <Link href="/matches" className="text-[11px] font-semibold text-zinc-500 hover:text-black">
            All →
          </Link>
        </div>

        {recentCompleted.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-center text-xs text-zinc-500">
            No completed matches yet.
          </div>
        ) : (
          <div className="space-y-2">
            {recentCompleted.map((m) => (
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
        )}
      </section>
    </div>
  );
}
