'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Calendar,
  Eye,
  Flame,
  Play,
  Plus,
  Star,
  Trophy,
  UserCheck,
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
import { Card, CardContent } from '@/components/ui/card';
import { SyncStatusBadge } from '@/components/sync/SyncPanel';
import { formatOvers, formatShortDate } from '@/lib/utils';

export default function HomePage() {
  const { state, isReady, activeProfile, activePlayer, mode, syncStatus } = useAppStore();
  const career = usePlayerCareerStats(activePlayer?.id);

  const liveMatch = useMemo(
    () => state.matches.find((m) => m.status === 'live') ?? null,
    [state.matches]
  );

  const setupMatch = useMemo(
    () =>
      state.matches.find((m) =>
        ['draft', 'attendance', 'teams', 'toss', 'rules'].includes(m.status)
      ) ?? null,
    [state.matches]
  );

  const recentCompleted = useMemo(
    () => state.matches.filter((m) => m.status === 'completed').slice(0, 3),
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

    const topBatter = [...rows]
      .filter((r) => r.stats.runs > 0)
      .sort((a, b) => b.stats.runs - a.stats.runs)[0] ?? null;

    const topBowler = [...rows]
      .filter((r) => r.stats.wickets > 0)
      .sort((a, b) => b.stats.wickets - a.stats.wickets || a.stats.economy - b.stats.economy)[0] ?? null;

    const topRated = [...rows]
      .filter((r) => r.stats.rating !== null)
      .sort((a, b) => (b.stats.rating ?? 0) - (a.stats.rating ?? 0))[0] ?? null;

    return { topBatter, topBowler, topRated };
  }, [state.players, state.guestPlayers, state.matches]);

  const latestRuleUpdates = useMemo(() => {
    return state.matches
      .flatMap((m) =>
        (m.ruleChanges ?? []).map((rc) => ({
          ...rc,
          matchName: m.matchName || 'Match',
        }))
      )
      .sort((a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime())
      .slice(0, 2);
  }, [state.matches]);

  if (!isReady) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-32 rounded-2xl bg-[#11151B]" />
        <div className="h-24 rounded-2xl bg-[#11151B]" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Hero Action Card */}
      <section className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant={mode === 'supabase' ? 'default' : 'amber'}>
                {mode === 'supabase' ? 'ScoreIt Cloud' : 'ScoreIt Local'}
              </Badge>
              {(liveMatch || syncStatus.pendingCount > 0 || syncStatus.failedCount > 0) && (
                <Link href={liveMatch ? `/matches/${liveMatch.id}/score` : '/profile#sync'}>
                  <SyncStatusBadge />
                </Link>
              )}
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-white mt-2">
              ScoreIt Match Center
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Offline-ready ball-by-ball scoring, wagon wheels, player ratings, and colony analytics.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          {canManageMatches(activeProfile) && (
            <Button asChild size="lg" className="flex-1" data-tour="cta-new-match">
              <Link href="/matches/new">
                <Plus className="h-4 w-4" /> New Match
              </Link>
            </Button>
          )}
          {liveMatch ? (
            <Button
              asChild
              size="lg"
              variant={
                canScoreMatch(liveMatch, activeProfile, activePlayer) ? 'secondary' : 'default'
              }
              className="flex-1"
            >
              <Link href={`/matches/${liveMatch.id}/score`}>
                {canScoreMatch(liveMatch, activeProfile, activePlayer) ? (
                  <>
                    <Play className="h-4 w-4 text-emerald-400 fill-current" /> Resume Live Scoring
                  </>
                ) : (
                  <>
                    <Eye className="h-4 w-4" /> Watch Live (Spectate)
                  </>
                )}
              </Link>
            </Button>
          ) : setupMatch && canManageMatches(activeProfile) ? (
            <Button asChild size="lg" variant="secondary" className="flex-1">
              <Link href={`/matches/${setupMatch.id}`}>
                Continue Match Setup <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          ) : (
            <Button asChild size="lg" variant="outline" className="flex-1">
              <Link href="/matches">
                <Trophy className="h-4 w-4" /> Match History
              </Link>
            </Button>
          )}
        </div>
      </section>

      {/* Live Match Card */}
      {liveMatch && (
        <section className="rounded-2xl border border-emerald-500/35 bg-emerald-500/8 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <Badge className="gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              LIVE NOW
            </Badge>
            <span className="text-xs text-zinc-400">
              {liveMatch.format} • {liveMatch.oversPerInnings} ov
            </span>
          </div>

          <div className="space-y-1.5">
            {liveMatch.innings.map((inn) => {
              const team = liveMatch.teams.find((t) => t.id === inn.battingTeamId);
              return (
                <div key={inn.id} className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">{team?.name ?? 'Team'}</span>
                  <span className="text-base font-extrabold tabular-nums text-emerald-300">
                    {inn.totalRuns}/{inn.totalWickets}{' '}
                    <span className="text-xs font-medium text-zinc-400">
                      ({formatOvers(inn.legalBalls)})
                    </span>
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              Scorer:{' '}
              <strong className="text-emerald-300">
                {getMatchScorerNames(liveMatch).join(', ') || 'Admin Only'}
              </strong>
            </span>
          </div>

          <Button
            asChild
            variant={canScoreMatch(liveMatch, activeProfile, activePlayer) ? 'default' : 'secondary'}
            className="w-full"
          >
            <Link href={`/matches/${liveMatch.id}/score`}>
              {canScoreMatch(liveMatch, activeProfile, activePlayer) ? (
                'Open Live Scorer'
              ) : (
                <>
                  <Eye className="h-4 w-4" /> Watch Live (Spectate)
                </>
              )}
            </Link>
          </Button>
        </section>
      )}

      {/* Signed-In Player Career Summary + Recent Form */}
      {activePlayer && career ? (
        <section className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-400" />
              <span className="text-sm font-bold text-white">{activePlayer.fullName}</span>
              <Badge variant="outline">{activePlayer.playerUid}</Badge>
              {career.rating !== null && (
                <Badge className="tabular-nums">{career.rating}/100</Badge>
              )}
            </div>
            <Link href={`/players/${activePlayer.id}`} className="text-xs font-semibold text-emerald-400">
              Full Profile →
            </Link>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2">
              <p className="text-sm font-bold tabular-nums text-white">{career.matches}</p>
              <p className="text-[10px] text-zinc-400">Matches</p>
            </div>
            <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2">
              <p className="text-sm font-bold tabular-nums text-emerald-400">{career.runs}</p>
              <p className="text-[10px] text-zinc-400">Runs</p>
            </div>
            <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2">
              <p className="text-sm font-bold tabular-nums text-amber-300">{career.wickets}</p>
              <p className="text-[10px] text-zinc-400">Wickets</p>
            </div>
            <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2">
              <p className="text-sm font-bold tabular-nums text-zinc-100">{career.strikeRate}</p>
              <p className="text-[10px] text-zinc-400">SR</p>
            </div>
          </div>

          {career.recentForm.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 shrink-0">
                Recent Form:
              </span>
              {career.recentForm.map((rf) => (
                <span
                  key={rf.matchId}
                  className="rounded-lg border border-[#222834] bg-[#0B0E12] px-2 py-1 text-[11px] tabular-nums text-zinc-200 shrink-0"
                >
                  {rf.runs}r{rf.wickets > 0 ? `/${rf.wickets}w` : ''}
                </span>
              ))}
            </div>
          )}
        </section>
      ) : activeProfile ? (
        <section className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-white">{activeProfile.fullName}</p>
              <Badge variant="outline" className="uppercase text-[10px]">
                {activeProfile.role}
              </Badge>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              {activeProfile.role === 'admin'
                ? 'Admin controls enabled — create matches, assign team scorers, and manage players.'
                : 'View live matches, scorecards, and leaderboards from your account.'}
            </p>
          </div>
          <Button asChild size="sm" variant="secondary">
            <Link href="/profile">Profile</Link>
          </Button>
        </section>
      ) : null}

      {/* Top Performers & Leaderboard Highlights */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-zinc-100">Top Performers</h2>
          <Link href="/leaderboards" className="text-xs font-semibold text-emerald-400">
            All Leaderboards →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {leaderboardHighlights.topBatter && (
            <Link href={`/players/${leaderboardHighlights.topBatter.player.id}`}>
              <Card className="hover:border-[#323C4D] transition-colors">
                <CardContent className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-emerald-400 font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <Flame className="h-3.5 w-3.5" /> Top Batter
                    </span>
                    <span className="tabular-nums">SR {leaderboardHighlights.topBatter.stats.strikeRate}</span>
                  </div>
                  <p className="text-sm font-bold text-white truncate">
                    {leaderboardHighlights.topBatter.player.fullName}
                  </p>
                  <p className="text-xs text-zinc-400 tabular-nums">
                    {leaderboardHighlights.topBatter.stats.runs} runs (HS{' '}
                    {leaderboardHighlights.topBatter.stats.highestScore})
                  </p>
                </CardContent>
              </Card>
            </Link>
          )}

          {leaderboardHighlights.topBowler && (
            <Link href={`/players/${leaderboardHighlights.topBowler.player.id}`}>
              <Card className="hover:border-[#323C4D] transition-colors">
                <CardContent className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-amber-300 font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <Award className="h-3.5 w-3.5" /> Top Bowler
                    </span>
                    <span className="tabular-nums">Econ {leaderboardHighlights.topBowler.stats.economy}</span>
                  </div>
                  <p className="text-sm font-bold text-white truncate">
                    {leaderboardHighlights.topBowler.player.fullName}
                  </p>
                  <p className="text-xs text-zinc-400 tabular-nums">
                    {leaderboardHighlights.topBowler.stats.wickets} wkts (Best{' '}
                    {leaderboardHighlights.topBowler.stats.bestBowling})
                  </p>
                </CardContent>
              </Card>
            </Link>
          )}

          {leaderboardHighlights.topRated && (
            <Link href={`/players/${leaderboardHighlights.topRated.player.id}`}>
              <Card className="hover:border-[#323C4D] transition-colors">
                <CardContent className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-sky-300 font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <Star className="h-3.5 w-3.5" /> MVP Rating
                    </span>
                    <span className="tabular-nums">{leaderboardHighlights.topRated.stats.rating}/100</span>
                  </div>
                  <p className="text-sm font-bold text-white truncate">
                    {leaderboardHighlights.topRated.player.fullName}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {leaderboardHighlights.topRated.stats.ratingBreakdown?.roleLabel ?? 'Player'} •{' '}
                    {leaderboardHighlights.topRated.stats.matches}m
                  </p>
                </CardContent>
              </Card>
            </Link>
          )}
        </div>
      </section>

      {/* Quick Community Summary */}
      <section className="grid grid-cols-3 gap-2.5">
        <Link href="/players">
          <Card className="hover:border-[#323C4D] transition-colors">
            <CardContent className="p-3 text-center">
              <Users className="h-4 w-4 text-emerald-400 mx-auto mb-1" />
              <p className="text-base font-extrabold tabular-nums text-white">
                {state.players.filter((p) => !p.isArchived).length}
              </p>
              <p className="text-[11px] text-zinc-400">Players</p>
            </CardContent>
          </Card>
        </Link>
        <Link href="/matches">
          <Card className="hover:border-[#323C4D] transition-colors">
            <CardContent className="p-3 text-center">
              <Trophy className="h-4 w-4 text-amber-400 mx-auto mb-1" />
              <p className="text-base font-extrabold tabular-nums text-white">
                {state.matches.length}
              </p>
              <p className="text-[11px] text-zinc-400">Matches</p>
            </CardContent>
          </Card>
        </Link>
        <Link href="/players/compare">
          <Card className="hover:border-[#323C4D] transition-colors">
            <CardContent className="p-3 text-center">
              <Star className="h-4 w-4 text-sky-400 mx-auto mb-1" />
              <p className="text-xs font-bold text-white mt-1">Compare</p>
              <p className="text-[11px] text-zinc-400">Players</p>
            </CardContent>
          </Card>
        </Link>
      </section>

      {/* Recent Match Updates / Rule Announcements */}
      {latestRuleUpdates.length > 0 && (
        <section className="rounded-2xl border border-[#222834] bg-[#11151B] p-3.5 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Recent Match Updates
          </p>
          {latestRuleUpdates.map((u) => (
            <div key={u.id} className="text-xs text-zinc-300">
              <span className="font-semibold text-white">{u.matchName}:</span>{' '}
              {u.changes.map((c) => `${c.label} (${c.previousValue} → ${c.newValue})`).join(', ')}
            </div>
          ))}
        </section>
      )}

      {/* Recent Completed Matches */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-zinc-100">Recent Match Results</h2>
          <Link href="/matches" className="text-xs font-semibold text-emerald-400">
            Match History →
          </Link>
        </div>

        {recentCompleted.length === 0 ? (
          <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-6 text-center text-xs text-zinc-400">
            No completed matches yet. Start a match in ScoreIt to record your first Sunday game.
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentCompleted.map((m) => (
              <Link
                key={m.id}
                href={`/matches/${m.id}`}
                className="block rounded-2xl border border-[#222834] bg-[#11151B] p-4 hover:border-[#323C4D] transition-colors space-y-2"
              >
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatShortDate(m.completedAt ?? m.createdAt)}
                  </span>
                  <Badge variant="secondary">{m.oversPerInnings} ov</Badge>
                </div>
                <p className="text-sm font-bold text-white">
                  {m.matchName || `${m.teams[0]?.name} vs ${m.teams[1]?.name}`}
                </p>
                <div className="space-y-1">
                  {m.innings.map((inn) => {
                    const t = m.teams.find((x) => x.id === inn.battingTeamId);
                    return (
                      <div key={inn.id} className="flex justify-between text-xs">
                        <span className="text-zinc-300">{t?.name}</span>
                        <span className="font-bold tabular-nums text-zinc-100">
                          {inn.totalRuns}/{inn.totalWickets} ({formatOvers(inn.legalBalls)})
                        </span>
                      </div>
                    );
                  })}
                </div>
                {m.result && (
                  <p className="text-xs font-semibold text-emerald-400 pt-1">
                    {m.result.resultSummary}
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
