'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, ArrowLeftRight, Info, Shield, Trash2, Trophy } from 'lucide-react';
import { useAppStore, usePlayerCareerStats } from '@/components/providers/AppStoreProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
    return <div className="h-40 rounded-2xl bg-[#11151B] animate-pulse" />;
  }

  if (!player || !stats) {
    return (
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-zinc-200">Player profile not found</p>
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
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white"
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
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-lg font-extrabold text-emerald-300 shrink-0">
            {getInitials(player.fullName)}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="text-lg font-extrabold text-white truncate">{player.fullName}</h1>
              <Badge variant="outline">{player.playerUid}</Badge>
              {player.isWicketkeeper && <Badge variant="amber">WK</Badge>}
              {player.isArchived && <Badge variant="destructive">Archived</Badge>}
            </div>
            <p className="text-xs text-zinc-400 mt-0.5 capitalize">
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
              <p className="text-2xl font-extrabold tabular-nums text-emerald-400">
                {stats.rating}
                <span className="text-xs text-zinc-500">/100</span>
              </p>
              <Badge className="text-[10px]">{stats.ratingBreakdown?.roleLabel}</Badge>
            </>
          ) : (
            <Badge variant="secondary">No matches yet</Badge>
          )}
        </div>
      </div>

      {/* Player Cricket Profile / Role & Styles Editor */}
      {(isAdmin || activeProfile?.id === player.profileId) && (
        <CricketStyleEditor player={player} />
      )}

      {/* Transparent Rating Formula Card */}
      {stats.ratingBreakdown && (
        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
            <Info className="h-4 w-4" />
            <span>ScoreIt Player Rating Formula ({stats.ratingBreakdown.overall}/100)</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2.5">
              <p className="text-zinc-400">Batting (40 max)</p>
              <p className="text-sm font-bold tabular-nums text-white">
                {stats.ratingBreakdown.battingScore}
              </p>
            </div>
            <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2.5">
              <p className="text-zinc-400">Bowling (35 max)</p>
              <p className="text-sm font-bold tabular-nums text-white">
                {stats.ratingBreakdown.bowlingScore}
              </p>
            </div>
            <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2.5">
              <p className="text-zinc-400">Fielding (15 max)</p>
              <p className="text-sm font-bold tabular-nums text-white">
                {stats.ratingBreakdown.fieldingScore}
              </p>
            </div>
            <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2.5">
              <p className="text-zinc-400">Sample (10 max)</p>
              <p className="text-sm font-bold tabular-nums text-white">
                {stats.ratingBreakdown.experienceScore}
              </p>
            </div>
          </div>
          <p className="text-[11px] text-zinc-400">
            Computed purely from recorded deliveries: Batting weighs average, strike rate & runs/innings; Bowling weighs wickets/match, economy & bowling SR; Fielding counts dismissals/match; Sample scales up to 5+ matches.
          </p>
        </div>
      )}

      {/* Batting, Bowling & Fielding Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Batting */}
        <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-400">Batting</h2>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <span className="text-zinc-400">Matches / Inn</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.matches} / {stats.inningsBatted}
            </span>
            <span className="text-zinc-400">Total Runs</span>
            <span className="text-right font-bold tabular-nums text-emerald-400">{stats.runs}</span>
            <span className="text-zinc-400">Highest Score</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.highestScore}
              {stats.highestScoreNotOut ? '*' : ''}
            </span>
            <span className="text-zinc-400">Average</span>
            <span className="text-right font-semibold tabular-nums">{stats.average}</span>
            <span className="text-zinc-400">Strike Rate</span>
            <span className="text-right font-semibold tabular-nums">{stats.strikeRate}</span>
            <span className="text-zinc-400">Balls Faced</span>
            <span className="text-right font-semibold tabular-nums">{stats.ballsFaced}</span>
            <span className="text-zinc-400">4s / 6s</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.fours} / {stats.sixes}
            </span>
            <span className="text-zinc-400">Not Outs</span>
            <span className="text-right font-semibold tabular-nums">{stats.notOuts}</span>
            <span className="text-zinc-400">50s / 100s</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.fifties} / {stats.hundreds}
            </span>
          </div>
        </div>

        {/* Bowling */}
        <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">Bowling</h2>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <span className="text-zinc-400">Overs (Balls)</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.oversBowledDisplay} ({stats.legalBallsBowled}b)
            </span>
            <span className="text-zinc-400">Wickets</span>
            <span className="text-right font-bold tabular-nums text-amber-300">{stats.wickets}</span>
            <span className="text-zinc-400">Runs Conceded</span>
            <span className="text-right font-semibold tabular-nums">{stats.runsConceded}</span>
            <span className="text-zinc-400">Economy Rate</span>
            <span className="text-right font-semibold tabular-nums">{stats.economy}</span>
            <span className="text-zinc-400">Bowling Avg</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.bowlingAverage ?? '-'}
            </span>
            <span className="text-zinc-400">Bowling SR</span>
            <span className="text-right font-semibold tabular-nums">
              {stats.bowlingStrikeRate ?? '-'}
            </span>
            <span className="text-zinc-400">Best Figures</span>
            <span className="text-right font-semibold tabular-nums">{stats.bestBowling}</span>
            <span className="text-zinc-400">Maidens</span>
            <span className="text-right font-semibold tabular-nums">{stats.maidens}</span>
          </div>
        </div>

        {/* Fielding */}
        <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-sky-300">Fielding</h2>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <span className="text-zinc-400">Catches</span>
            <span className="text-right font-semibold tabular-nums">{stats.catches}</span>
            <span className="text-zinc-400">Run Outs</span>
            <span className="text-right font-semibold tabular-nums">{stats.runOuts}</span>
            <span className="text-zinc-400">Stumpings</span>
            <span className="text-right font-semibold tabular-nums">{stats.stumpings}</span>
            <span className="text-zinc-400">Total Dismissals</span>
            <span className="text-right font-bold tabular-nums text-sky-300">
              {stats.totalDismissals}
            </span>
          </div>
        </div>
      </div>

      {/* Career Progression Chart */}
      <CareerProgressionChart points={stats.progression} />

      {/* Career Wagon Wheel */}
      <WagonWheel deliveries={playerDeliveries} title={`${player.fullName} — Career Wagon Wheel`} />

      {/* Match History for Player */}
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Trophy className="h-4 w-4 text-emerald-400" />
          <span>Match History ({stats.progression.length})</span>
        </div>
        {stats.progression.length === 0 ? (
          <p className="text-xs text-zinc-500">No matches recorded yet.</p>
        ) : (
          <div className="space-y-1.5">
            {[...stats.progression].reverse().map((m) => (
              <Link
                key={m.matchId}
                href={`/matches/${m.matchId}`}
                className="flex items-center justify-between rounded-xl border border-[#1E242E] bg-[#0B0E12] px-3 py-2 text-xs hover:border-[#323C4D]"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-100 truncate">{m.matchName}</p>
                  <p className="text-[11px] text-zinc-400">{formatShortDate(m.date)}</p>
                </div>
                <div className="text-right tabular-nums shrink-0 ml-2">
                  <p className="font-bold text-emerald-400">
                    {m.runs} ({m.balls}b)
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {m.wickets}/{m.runsConceded} • {m.catches}c
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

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
