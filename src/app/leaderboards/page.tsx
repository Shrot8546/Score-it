'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { Award, BarChart3, Flame, Shield, Star } from 'lucide-react';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { computePlayerCareerStats } from '@/lib/cricket/engine';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

type TimeFilter = 'all' | 'year' | '30d' | 'last5' | 'last10';

type LeaderboardCategory =
  | 'runs'
  | 'bat_avg'
  | 'strike_rate'
  | 'sixes'
  | 'fours'
  | 'wickets'
  | 'economy'
  | 'bowl_avg'
  | 'catches'
  | 'run_outs'
  | 'rating';

const CATEGORIES: Array<{
  id: LeaderboardCategory;
  label: string;
  group: 'Batting' | 'Bowling' | 'Fielding' | 'MVP';
  qualificationNote: string;
}> = [
  { id: 'runs', label: 'Most Runs', group: 'Batting', qualificationNote: 'All batters with ≥ 1 run' },
  { id: 'bat_avg', label: 'Highest Average', group: 'Batting', qualificationNote: 'Min 10 balls faced' },
  { id: 'strike_rate', label: 'Best Strike Rate', group: 'Batting', qualificationNote: 'Min 10 balls faced' },
  { id: 'sixes', label: 'Most Sixes', group: 'Batting', qualificationNote: 'At least 1 six' },
  { id: 'fours', label: 'Most Fours', group: 'Batting', qualificationNote: 'At least 1 four' },
  { id: 'wickets', label: 'Most Wickets', group: 'Bowling', qualificationNote: 'At least 1 wicket' },
  { id: 'economy', label: 'Best Economy', group: 'Bowling', qualificationNote: 'Min 2 overs (12 legal balls)' },
  { id: 'bowl_avg', label: 'Best Bowling Avg', group: 'Bowling', qualificationNote: 'Min 2 wickets taken' },
  { id: 'catches', label: 'Most Catches', group: 'Fielding', qualificationNote: 'At least 1 catch' },
  { id: 'run_outs', label: 'Most Run Outs', group: 'Fielding', qualificationNote: 'At least 1 run out' },
  { id: 'rating', label: 'Player Rating', group: 'MVP', qualificationNote: 'Min 1 match played' },
];

export default function LeaderboardsPage() {
  const { state } = useAppStore();
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [group, setGroup] = useState<'Batting' | 'Bowling' | 'Fielding' | 'MVP'>('Batting');
  const [category, setCategory] = useState<LeaderboardCategory>('runs');

  const groupCategories = useMemo(
    () => CATEGORIES.filter((c) => c.group === group),
    [group]
  );

  const handleGroupChange = (nextGroup: 'Batting' | 'Bowling' | 'Fielding' | 'MVP') => {
    setGroup(nextGroup);
    const first = CATEGORIES.find((c) => c.group === nextGroup);
    if (first) setCategory(first.id);
  };

  const filteredMatches = useMemo(() => {
    const sorted = [...state.matches].sort(
      (a, b) =>
        new Date(b.completedAt ?? b.createdAt).getTime() -
        new Date(a.completedAt ?? a.createdAt).getTime()
    );
    const now = new Date();
    if (timeFilter === 'year') {
      return sorted.filter(
        (m) => new Date(m.completedAt ?? m.createdAt).getFullYear() === now.getFullYear()
      );
    }
    if (timeFilter === '30d') {
      const cutoff = now.getTime() - 30 * 24 * 60 * 60 * 1000;
      return sorted.filter((m) => new Date(m.completedAt ?? m.createdAt).getTime() >= cutoff);
    }
    if (timeFilter === 'last5') return sorted.slice(0, 5);
    if (timeFilter === 'last10') return sorted.slice(0, 10);
    return sorted;
  }, [state.matches, timeFilter]);

  const playerRows = useMemo(() => {
    return state.players
      .filter((p) => !p.isArchived)
      .map((player) => {
        const linkedGuests = new Set(
          state.guestPlayers.filter((g) => g.linkedPlayerId === player.id).map((g) => g.id)
        );
        return {
          player,
          stats: computePlayerCareerStats(player.id, filteredMatches, linkedGuests),
        };
      });
  }, [state.players, state.guestPlayers, filteredMatches]);

  const activeCatMeta = CATEGORIES.find((c) => c.id === category)!;

  const ranked = useMemo(() => {
    const list = [...playerRows];
    switch (category) {
      case 'runs':
        return list
          .filter((r) => r.stats.runs > 0)
          .sort((a, b) => b.stats.runs - a.stats.runs || b.stats.strikeRate - a.stats.strikeRate)
          .map((r) => ({ ...r, primary: String(r.stats.runs), secondary: `${r.stats.inningsBatted} inn • SR ${r.stats.strikeRate}` }));
      case 'bat_avg':
        return list
          .filter((r) => r.stats.ballsFaced >= 10)
          .sort((a, b) => b.stats.average - a.stats.average)
          .map((r) => ({ ...r, primary: String(r.stats.average), secondary: `${r.stats.runs} runs (${r.stats.notOuts} NO)` }));
      case 'strike_rate':
        return list
          .filter((r) => r.stats.ballsFaced >= 10)
          .sort((a, b) => b.stats.strikeRate - a.stats.strikeRate)
          .map((r) => ({ ...r, primary: String(r.stats.strikeRate), secondary: `${r.stats.runs} off ${r.stats.ballsFaced}b` }));
      case 'sixes':
        return list
          .filter((r) => r.stats.sixes > 0)
          .sort((a, b) => b.stats.sixes - a.stats.sixes)
          .map((r) => ({ ...r, primary: String(r.stats.sixes), secondary: `${r.stats.runs} total runs` }));
      case 'fours':
        return list
          .filter((r) => r.stats.fours > 0)
          .sort((a, b) => b.stats.fours - a.stats.fours)
          .map((r) => ({ ...r, primary: String(r.stats.fours), secondary: `${r.stats.runs} total runs` }));
      case 'wickets':
        return list
          .filter((r) => r.stats.wickets > 0)
          .sort((a, b) => b.stats.wickets - a.stats.wickets || a.stats.economy - b.stats.economy)
          .map((r) => ({ ...r, primary: String(r.stats.wickets), secondary: `${r.stats.oversBowledDisplay} ov • Best ${r.stats.bestBowling}` }));
      case 'economy':
        return list
          .filter((r) => r.stats.legalBallsBowled >= 12)
          .sort((a, b) => a.stats.economy - b.stats.economy)
          .map((r) => ({ ...r, primary: String(r.stats.economy), secondary: `${r.stats.oversBowledDisplay} ov • ${r.stats.wickets} wkts` }));
      case 'bowl_avg':
        return list
          .filter((r) => r.stats.wickets >= 2 && r.stats.bowlingAverage !== null)
          .sort((a, b) => (a.stats.bowlingAverage ?? 999) - (b.stats.bowlingAverage ?? 999))
          .map((r) => ({ ...r, primary: String(r.stats.bowlingAverage), secondary: `${r.stats.wickets} wkts for ${r.stats.runsConceded}r` }));
      case 'catches':
        return list
          .filter((r) => r.stats.catches > 0)
          .sort((a, b) => b.stats.catches - a.stats.catches)
          .map((r) => ({ ...r, primary: String(r.stats.catches), secondary: `${r.stats.matches} matches` }));
      case 'run_outs':
        return list
          .filter((r) => r.stats.runOuts > 0)
          .sort((a, b) => b.stats.runOuts - a.stats.runOuts)
          .map((r) => ({ ...r, primary: String(r.stats.runOuts), secondary: `${r.stats.matches} matches` }));
      case 'rating':
        return list
          .filter((r) => r.stats.rating !== null)
          .sort((a, b) => (b.stats.rating ?? 0) - (a.stats.rating ?? 0))
          .map((r) => ({
            ...r,
            primary: `${r.stats.rating}/100`,
            secondary: `${r.stats.ratingBreakdown?.roleLabel ?? ''} • ${r.stats.matches}m`,
          }));
    }
  }, [playerRows, category]);

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4.5 w-4.5 text-amber-500" />
          <h1 className="text-base font-extrabold text-black">Leaderboards</h1>
        </div>
        <Badge variant="outline" className="text-[10px]">
          {filteredMatches.length} {filteredMatches.length === 1 ? 'Match' : 'Matches'}
        </Badge>
      </div>

      {/* Categorized Group Tabs */}
      <Tabs value={group} onValueChange={(v) => handleGroupChange(v as typeof group)}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="Batting">
            <Flame className="h-3.5 w-3.5 text-orange-500" />
            Bat
          </TabsTrigger>
          <TabsTrigger value="Bowling">
            <Award className="h-3.5 w-3.5 text-emerald-600" />
            Bowl
          </TabsTrigger>
          <TabsTrigger value="Fielding">
            <Shield className="h-3.5 w-3.5 text-sky-600" />
            Field
          </TabsTrigger>
          <TabsTrigger value="MVP">
            <Star className="h-3.5 w-3.5 text-amber-500" />
            MVP
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Time Scope Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {(
          [
            { id: 'all', label: 'All-time' },
            { id: 'year', label: 'Year' },
            { id: '30d', label: '30d' },
            { id: 'last5', label: 'Last 5' },
            { id: 'last10', label: 'Last 10' },
          ] as Array<{ id: TimeFilter; label: string }>
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setTimeFilter(f.id)}
            className={cn(
              'rounded-full border px-3 py-1 text-[11px] font-semibold shrink-0 transition-colors cursor-pointer',
              timeFilter === f.id
                ? 'border-black bg-black text-white'
                : 'border-zinc-200 bg-white text-zinc-500 hover:text-zinc-800'
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Sub-category Pills (Hidden when group has 1 stat) */}
      {groupCategories.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {groupCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={cn(
                'rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                category === c.id
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:text-black'
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      {/* Compact Metric Header */}
      <div className="flex items-center justify-between px-1 text-[11px]">
        <span className="font-bold text-black">{activeCatMeta.label}</span>
        <span className="text-zinc-500">{activeCatMeta.qualificationNote}</span>
      </div>

      {/* Ranked Table */}
      <div className="rounded-2xl border border-zinc-200/90 bg-white divide-y divide-zinc-100 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        {ranked.length === 0 ? (
          <p className="p-8 text-center text-xs text-zinc-500">
            No qualifiers yet ({activeCatMeta.qualificationNote}).
          </p>
        ) : (
          ranked.map((r, idx) => (
            <Link
              key={r.player.id}
              href={`/players/${r.player.id}`}
              className="flex items-center justify-between px-3.5 py-3 hover:bg-zinc-50 active:bg-zinc-100 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={cn(
                    'inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums shrink-0',
                    idx === 0
                      ? 'bg-amber-100 text-amber-800 border border-amber-200'
                      : idx === 1
                        ? 'bg-sky-100 text-sky-800 border border-sky-200'
                        : idx === 2
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : 'bg-zinc-100 text-zinc-500'
                  )}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-bold text-black truncate">
                      {r.player.fullName}
                    </p>
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                      {r.player.playerUid}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-zinc-500 tabular-nums">{r.secondary}</p>
                </div>
              </div>
              <span className="text-base font-extrabold tabular-nums text-black shrink-0 ml-2">
                {r.primary}
              </span>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
