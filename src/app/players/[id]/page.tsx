'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, ArrowLeftRight, BarChart3, History, Info, Shield, Target, Trash2, Trophy } from 'lucide-react';
import { useAppStore, usePlayerCareerStats } from '@/components/providers/AppStoreProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PinConfirmDeleteDialog } from '@/components/ui/PinConfirmDeleteDialog';
import { CricketStyleEditor } from '@/components/players/CricketStyleEditor';
import { WagonWheel } from '@/components/analytics/WagonWheel';
import { CareerProgressionChart } from '@/components/analytics/MatchCharts';
import { formatShortDate, getInitials, maskPhone } from '@/lib/utils';

export default function PlayerProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { state, isReady, activeProfile, archivePlayer, deletePlayer } = useAppStore();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const player = state.players.find((p) => p.id === params.id) ?? null;
  const stats = usePlayerCareerStats(player?.id);

  const playerDeliveries = useMemo(() => {
    if (!player) return [];
    const linkedGuests = new Set(
      state.guestPlayers.filter((g) => g.linkedPlayerId === player.id).map((g) => g.id)
    );
    return state.matches.flatMap((m) => {
      const tpIds = new Set(
        m.teamPlayers
          .filter(
            (tp) =>
              tp.playerId === player.id ||
              (tp.guestPlayerId !== null && linkedGuests.has(tp.guestPlayerId))
          )
          .map((tp) => tp.id)
      );
      return m.deliveries.filter((d) => tpIds.has(d.strikerId));
    });
  }, [player, state.guestPlayers, state.matches]);

  if (!isReady) {
    return <div className="h-40 rounded-2xl bg-white animate-pulse" />;
  }

  if (!player || !stats) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-zinc-800">Player profile not found</p>
        <Button asChild size="sm" variant="secondary">
          <Link href="/players">Back to Players</Link>
        </Button>
      </div>
    );
  }

  const isAdmin = activeProfile?.role === 'admin';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/players"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" /> Players
        </Link>
        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`/players/compare?p1=${player.id}`}>
              <ArrowLeftRight className="h-3.5 w-3.5" /> Compare
            </Link>
          </Button>
          {isAdmin && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void archivePlayer(player.id, !player.isArchived)}
              >
                <Shield className="h-3.5 w-3.5" />
                {player.isArchived ? 'Restore' : 'Archive'}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Player Header */}
      <div className="rounded-2xl border border-zinc-200 bg-dot-subtle bg-white p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-14 w-14 rounded-2xl bg-black text-white flex items-center justify-center text-lg font-extrabold shrink-0">
            {getInitials(player.fullName)}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="text-lg font-extrabold text-black truncate">{player.fullName}</h1>
              <Badge variant="sky">{player.playerUid}</Badge>
              {player.isWicketkeeper && <Badge variant="amber">WK</Badge>}
              {player.isArchived && <Badge variant="destructive">Archived</Badge>}
            </div>
            <p className="text-xs text-zinc-500 mt-0.5 capitalize">
              {maskPhone(player.phone)} • {(player.playerRole ?? 'all_rounder').replace(/_/g, ' ')} •{' '}
              {player.battingStyle.replace(/_/g, ' ')}
              {player.bowlingAction
                ? ` • ${player.bowlingArm ? `${player.bowlingArm.replace('_', ' ')} ` : ''}${player.bowlingAction.replace(/_/g, ' ')}`
                : ` • ${player.bowlingStyle.replace(/_/g, ' ')}`}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          {stats.rating !== null ? (
            <>
              <p className="text-2xl font-extrabold tabular-nums text-black">
                {stats.rating}
                <span className="text-xs text-zinc-500">/100</span>
              </p>
              <Badge variant="indigo" className="text-[10px]">
                {stats.ratingBreakdown?.roleLabel}
              </Badge>
            </>
          ) : (
            <Badge variant="secondary">No matches</Badge>
          )}
        </div>
      </div>

      {/* Player Cricket Profile / Role & Styles Editor */}
      {(isAdmin || activeProfile?.id === player.profileId) && (
        <CricketStyleEditor player={player} />
      )}

      <Tabs defaultValue="stats" className="space-y-3">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="stats">
            <BarChart3 className="h-3.5 w-3.5" />
            Stats
          </TabsTrigger>
          <TabsTrigger value="wheel">
            <Target className="h-3.5 w-3.5" />
            Wheel
          </TabsTrigger>
          <TabsTrigger value="matches">
            <History className="h-3.5 w-3.5" />
            Matches ({stats.progression.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="stats" className="space-y-4">
          {/* Rating Breakdown */}
          {stats.ratingBreakdown && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-black">
                <span className="inline-flex items-center gap-1.5">
                  <Info className="h-4 w-4 text-indigo-600" />
                  Rating Breakdown
                </span>
                <Badge variant="indigo">{stats.ratingBreakdown.overall}/100</Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5">
                  <p className="text-emerald-700 font-medium">Batting /40</p>
                  <p className="text-sm font-bold tabular-nums text-emerald-950">
                    {stats.ratingBreakdown.battingScore}
                  </p>
                </div>
                <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-2.5">
                  <p className="text-indigo-700 font-medium">Bowling /35</p>
                  <p className="text-sm font-bold tabular-nums text-indigo-950">
                    {stats.ratingBreakdown.bowlingScore}
                  </p>
                </div>
                <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-2.5">
                  <p className="text-sky-700 font-medium">Fielding /15</p>
                  <p className="text-sm font-bold tabular-nums text-sky-950">
                    {stats.ratingBreakdown.fieldingScore}
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-2.5">
                  <p className="text-amber-700 font-medium">Sample /10</p>
                  <p className="text-sm font-bold tabular-nums text-amber-950">
                    {stats.ratingBreakdown.experienceScore}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Batting, Bowling & Fielding Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Batting */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/20 p-4 space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-800">Batting</h2>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <span className="text-zinc-500">Matches / Inn</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.matches} / {stats.inningsBatted}
            </span>
            <span className="text-zinc-500">Total Runs</span>
            <span className="text-right font-bold tabular-nums text-black">{stats.runs}</span>
            <span className="text-zinc-500">Highest Score</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.highestScore}
              {stats.highestScoreNotOut ? '*' : ''}
            </span>
            <span className="text-zinc-500">Average</span>
            <span className="text-right font-semibold tabular-nums">{stats.average}</span>
            <span className="text-zinc-500">Strike Rate</span>
            <span className="text-right font-semibold tabular-nums">{stats.strikeRate}</span>
            <span className="text-zinc-500">Balls Faced</span>
            <span className="text-right font-semibold tabular-nums">{stats.ballsFaced}</span>
            <span className="text-zinc-500">4s / 6s</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.fours} / {stats.sixes}
            </span>
            <span className="text-zinc-500">Not Outs</span>
            <span className="text-right font-semibold tabular-nums">{stats.notOuts}</span>
            <span className="text-zinc-500">50s / 100s</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.fifties} / {stats.hundreds}
            </span>
          </div>
        </div>

        {/* Bowling */}
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/20 p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-800">Bowling</h2>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <span className="text-zinc-500">Overs (Balls)</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.oversBowledDisplay} ({stats.legalBallsBowled}b)
            </span>
            <span className="text-zinc-500">Wickets</span>
            <span className="text-right font-bold tabular-nums text-black">{stats.wickets}</span>
            <span className="text-zinc-500">Runs Conceded</span>
            <span className="text-right font-semibold tabular-nums">{stats.runsConceded}</span>
            <span className="text-zinc-500">Economy Rate</span>
            <span className="text-right font-semibold tabular-nums">{stats.economy}</span>
            <span className="text-zinc-500">Bowling Avg</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.bowlingAverage ?? '-'}
            </span>
            <span className="text-zinc-500">Bowling SR</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.bowlingStrikeRate ?? '-'}
            </span>
            <span className="text-zinc-500">Best Figures</span>
            <span className="text-right font-semibold tabular-nums">{stats.bestBowling}</span>
            <span className="text-zinc-500">Maidens</span>
            <span className="text-right font-semibold tabular-nums">{stats.maidens}</span>
          </div>
        </div>

        {/* Fielding */}
        <div className="rounded-2xl border border-sky-200 bg-sky-50/20 p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-sky-800">Fielding</h2>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <span className="text-zinc-500">Catches</span>
            <span className="text-right font-semibold tabular-nums">{stats.catches}</span>
            <span className="text-zinc-500">Run Outs</span>
            <span className="text-right font-semibold tabular-nums">{stats.runOuts}</span>
            <span className="text-zinc-500">Stumpings</span>
            <span className="text-right font-semibold tabular-nums">{stats.stumpings}</span>
            <span className="text-zinc-500">Total Dismissals</span>
            <span className="text-right font-bold tabular-nums text-black">
              {stats.totalDismissals}
            </span>
          </div>
        </div>
          </div>

          {/* Career Progression Chart */}
          <CareerProgressionChart points={stats.progression} />
        </TabsContent>

        <TabsContent value="wheel">
          <WagonWheel deliveries={playerDeliveries} title={`${player.fullName} — Wagon Wheel`} />
        </TabsContent>

        <TabsContent value="matches">
          {/* Match History for Player */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-black">
              <Trophy className="h-4 w-4 text-amber-500" />
              <span>Matches ({stats.progression.length})</span>
            </div>
            {stats.progression.length === 0 ? (
              <p className="text-xs text-zinc-500">No matches recorded yet.</p>
            ) : (
              <div className="space-y-1.5">
                {[...stats.progression].reverse().map((m) => (
                  <Link
                    key={m.matchId}
                    href={`/matches/${m.matchId}`}
                    className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs hover:border-zinc-300"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-zinc-900 truncate">{m.matchName}</p>
                      <p className="text-[11px] text-zinc-500">{formatShortDate(m.date)}</p>
                    </div>
                    <div className="text-right tabular-nums shrink-0 ml-2">
                      <p className="font-bold text-black">
                        {m.runs} ({m.balls}b)
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {m.wickets}/{m.runsConceded} • {m.catches}c
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Confirm Delete Player Dialog with Admin 4-Digit PIN */}
      <PinConfirmDeleteDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title={`Delete ${player.fullName}?`}
        description={`Removes ${player.playerUid} from the registered players roster. Past match scorecards remain intact. Enter your Admin 4-digit PIN to confirm.`}
        confirmLabel="Confirm Delete"
        onConfirm={async (pin) => {
          await deletePlayer(player.id, pin);
          setConfirmDeleteOpen(false);
          router.push('/players');
        }}
      />
    </div>
  );
}
