'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowLeftRight } from 'lucide-react';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { computePlayerCareerStats } from '@/lib/cricket/engine';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export default function PlayerComparePage() {
  const { state, isReady } = useAppStore();
  const activePlayers = useMemo(
    () => state.players.filter((p) => !p.isArchived),
    [state.players]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const effectiveIds = useMemo(() => {
    if (selectedIds.length >= 2) return selectedIds;
    return activePlayers.slice(0, Math.min(2, activePlayers.length)).map((p) => p.id);
  }, [selectedIds, activePlayers]);

  const compared = useMemo(() => {
    return effectiveIds
      .map((id) => {
        const player = activePlayers.find((p) => p.id === id);
        if (!player) return null;
        const linkedGuests = new Set(
          state.guestPlayers.filter((g) => g.linkedPlayerId === id).map((g) => g.id)
        );
        return {
          player,
          stats: computePlayerCareerStats(id, state.matches, linkedGuests),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [effectiveIds, activePlayers, state.guestPlayers, state.matches]);

  const toggleSelect = (id: string) => {
    const base = effectiveIds;
    if (base.includes(id)) {
      if (base.length <= 2) return;
      setSelectedIds(base.filter((x) => x !== id));
    } else if (base.length < 3) {
      setSelectedIds([...base, id]);
    } else {
      setSelectedIds([base[1], base[2], id]);
    }
  };

  if (!isReady) {
    return <div className="h-40 rounded-2xl bg-white animate-pulse" />;
  }

  const metrics: Array<{
    label: string;
    getValue: (s: (typeof compared)[number]['stats']) => number;
    format: (s: (typeof compared)[number]['stats']) => string;
    lowerIsBetter?: boolean;
  }> = [
    { label: 'Overall Rating', getValue: (s) => s.rating ?? 0, format: (s) => (s.rating !== null ? `${s.rating}/100` : '-') },
    { label: 'Runs', getValue: (s) => s.runs, format: (s) => String(s.runs) },
    { label: 'Batting Average', getValue: (s) => s.average, format: (s) => String(s.average) },
    { label: 'Strike Rate', getValue: (s) => s.strikeRate, format: (s) => String(s.strikeRate) },
    { label: 'Boundaries (4s+6s)', getValue: (s) => s.fours + s.sixes, format: (s) => `${s.fours}×4, ${s.sixes}×6` },
    { label: 'Wickets', getValue: (s) => s.wickets, format: (s) => String(s.wickets) },
    { label: 'Economy', getValue: (s) => s.economy, format: (s) => (s.legalBallsBowled > 0 ? String(s.economy) : '-'), lowerIsBetter: true },
    { label: 'Bowling Average', getValue: (s) => s.bowlingAverage ?? 999, format: (s) => (s.bowlingAverage !== null ? String(s.bowlingAverage) : '-'), lowerIsBetter: true },
    { label: 'Fielding Dismissals', getValue: (s) => s.totalDismissals, format: (s) => String(s.totalDismissals) },
  ];

  const COLORS = ['bg-white', 'bg-zinc-400', 'bg-zinc-600'];
  const TEXT_COLORS = ['text-black', 'text-zinc-700', 'text-zinc-500'];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href="/players"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" /> Players
        </Link>
        <Badge variant="outline">Select 2–3 players</Badge>
      </div>

      <div>
        <h1 className="text-xl font-extrabold text-black flex items-center gap-2">
          <ArrowLeftRight className="h-5 w-5 text-black" />
          Player Comparison
        </h1>
        <p className="text-xs text-zinc-500">
          Compare batting, bowling, fielding, ratings, and recent form head-to-head
        </p>
      </div>

      {/* Player Selector Pills */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-zinc-200 bg-white p-3">
        {activePlayers.map((p) => {
          const idx = effectiveIds.indexOf(p.id);
          const selected = idx >= 0;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => toggleSelect(p.id)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                selected
                  ? 'border-black bg-black text-white'
                  : 'border-zinc-200 bg-white text-zinc-500 hover:text-zinc-800'
              )}
            >
              {p.fullName}
            </button>
          );
        })}
      </div>

      {/* Player Header Columns */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {compared.map((c, idx) => (
          <Link
            key={c.player.id}
            href={`/players/${c.player.id}`}
            className="rounded-2xl border border-zinc-200 bg-white p-3.5 space-y-1 hover:border-zinc-200"
          >
            <div className="flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-full ${COLORS[idx % COLORS.length]}`} />
              <p className="text-sm font-bold text-black truncate">{c.player.fullName}</p>
            </div>
            <p className="text-xs text-zinc-500">
              {c.stats.matches} matches • {c.stats.ratingBreakdown?.roleLabel ?? 'New'}
            </p>
            <p className={`text-lg font-extrabold tabular-nums ${TEXT_COLORS[idx % TEXT_COLORS.length]}`}>
              {c.stats.rating !== null ? `${c.stats.rating}/100` : 'Unrated'}
            </p>
          </Link>
        ))}
      </div>

      {/* Metric Comparison Bars */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-4">
        {metrics.map((m) => {
          const vals = compared.map((c) => m.getValue(c.stats));
          const maxVal = Math.max(1, ...vals.filter((v) => v < 999));

          return (
            <div key={m.label} className="space-y-1.5">
              <p className="text-xs font-semibold text-zinc-700">{m.label}</p>
              <div className="space-y-1.5">
                {compared.map((c, idx) => {
                  const raw = m.getValue(c.stats);
                  const widthPct =
                    raw >= 999
                      ? 0
                      : m.lowerIsBetter
                        ? raw > 0
                          ? Math.max(12, Math.min(100, (1 - raw / (maxVal * 1.3)) * 100))
                          : 0
                        : Math.max(raw > 0 ? 8 : 0, (raw / maxVal) * 100);

                  return (
                    <div key={c.player.id} className="flex items-center gap-2 text-xs">
                      <span className="w-24 truncate text-zinc-500">{c.player.fullName.split(' ')[0]}</span>
                      <div className="flex-1 h-2.5 rounded-full bg-[#191F28] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${COLORS[idx % COLORS.length]}`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      <span className="w-20 text-right font-bold tabular-nums text-zinc-900">
                        {m.format(c.stats)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Recent Performance Comparison */}
        <div className="pt-2 border-t border-zinc-200 space-y-2">
          <p className="text-xs font-semibold text-zinc-700">Recent Form (Last 3 Matches)</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {compared.map((c) => (
              <div key={c.player.id} className="rounded-xl bg-zinc-50 border border-zinc-200 p-2.5 space-y-1">
                <p className="text-xs font-bold text-black">{c.player.fullName}</p>
                {c.stats.recentForm.length === 0 ? (
                  <p className="text-[11px] text-zinc-9500">No matches yet</p>
                ) : (
                  c.stats.recentForm.slice(0, 3).map((rf) => (
                    <p key={rf.matchId} className="text-[11px] text-zinc-500 tabular-nums">
                      {rf.runs}({rf.balls}b) • {rf.wickets}w/{rf.runsConceded}r
                    </p>
                  ))
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
