'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Lock,
  ShieldAlert,
  Timer,
  Trophy,
  UserCog,
  Users,
} from 'lucide-react';
import type { MatchFormat } from '@/types/cricket';
import { FORMAT_OVERS } from '@/lib/cricket/rules';
import { canManageMatches, resolveConfiguredDefaultScorers } from '@/lib/cricket/permissions';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export default function NewMatchPage() {
  const router = useRouter();
  const { state, activeProfile, scorerConfig, createMatch } = useAppStore();
  const isAdmin = canManageMatches(activeProfile);

  const [matchName, setMatchName] = useState('');
  const [format, setFormat] = useState<MatchFormat>('T10');
  const [customOvers, setCustomOvers] = useState(8);
  const [playersPerTeam, setPlayersPerTeam] = useState(7);
  const [totalInnings, setTotalInnings] = useState<1 | 2>(2);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const oversPerInnings = format === 'CUSTOM' ? customOvers : FORMAT_OVERS[format];

  const resolvedScorers = useMemo(
    () =>
      resolveConfiguredDefaultScorers({
        scorerConfig,
        profiles: state.profiles,
        players: state.players,
      }),
    [scorerConfig, state.profiles, state.players]
  );

  if (!isAdmin) {
    return (
      <div className="space-y-3 max-w-xl mx-auto">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" /> Matches
        </Link>
        <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center space-y-2.5">
          <Lock className="h-6 w-6 text-zinc-500 mx-auto" />
          <p className="text-sm font-bold text-black">Admin Only</p>
          <Button asChild size="sm" variant="outline">
            <Link href="/matches">Back</Link>
          </Button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingRef.current) return;
    creatingRef.current = true;
    setErrorMsg(null);
    setCreating(true);
    try {
      const id = await createMatch({
        matchName: matchName.trim() || undefined,
        format,
        oversPerInnings: Math.max(1, oversPerInnings),
        playersPerTeam: Math.max(2, playersPerTeam),
        totalInnings,
      });
      router.push(`/matches/${id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create match.');
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  return (
    <div className="space-y-3.5 max-w-xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" /> Matches
        </Link>
        <h1 className="text-sm font-extrabold text-black flex items-center gap-1.5">
          <Trophy className="h-4 w-4 text-emerald-600" /> New Match
        </h1>
      </div>

      {/* Configured Scorer Banner (Read-Only, set in Admin Settings) */}
      {resolvedScorers.ok ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-zinc-600">
            <UserCog className="h-3.5 w-3.5 text-indigo-600" />
            <span>
              Scorer:{' '}
              <strong className="text-black">
                {resolvedScorers.assignedScorers.map((s) => s.name).join(', ')}
              </strong>
            </span>
          </span>
          <Link href="/profile#scorer-config" className="text-[11px] font-semibold text-zinc-500 hover:text-black">
            Config
          </Link>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-xs text-red-600">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{resolvedScorers.error}</span>
          </span>
          <Button asChild size="sm" variant="destructive" className="h-7 px-2.5 text-[11px] shrink-0">
            <Link href="/profile#scorer-config">Set Scorer</Link>
          </Button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-zinc-200 bg-white p-4 space-y-4"
      >
        <div>
          <Label htmlFor="match-name" className="block mb-1 text-[11px]">
            Title (Optional)
          </Label>
          <Input
            id="match-name"
            value={matchName}
            onChange={(e) => setMatchName(e.target.value)}
            placeholder="Sunday Match"
            className="h-9"
          />
        </div>

        <div>
          <Label className="mb-1.5 text-[11px] flex items-center gap-1">
            <Timer className="h-3.5 w-3.5 text-emerald-600" /> Format
          </Label>
          <div className="grid grid-cols-5 gap-1.5">
            {(['T10', 'T12', 'T15', 'T20', 'CUSTOM'] as MatchFormat[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormat(fmt)}
                className={cn(
                  'h-10 rounded-lg border text-xs font-bold transition-colors cursor-pointer',
                  format === fmt
                    ? 'border-black bg-black text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                )}
              >
                {fmt === 'CUSTOM' ? 'Custom' : fmt}
              </button>
            ))}
          </div>

          {format === 'CUSTOM' && (
            <div className="mt-2.5 flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
              <span className="text-xs font-medium text-zinc-700">Overs</span>
              <Input
                type="number"
                min={1}
                max={50}
                value={customOvers}
                onChange={(e) => setCustomOvers(Math.max(1, parseInt(e.target.value || '1', 10)))}
                className="w-20 h-8 text-center tabular-nums"
              />
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <Label className="text-[11px] flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-sky-600" /> Players / Team
            </Label>
            <Input
              type="number"
              min={2}
              max={15}
              aria-label="Custom players per team"
              value={playersPerTeam}
              onChange={(e) =>
                setPlayersPerTeam(Math.max(2, Math.min(15, parseInt(e.target.value || '2', 10))))
              }
              className="w-16 h-7 text-center text-xs tabular-nums"
            />
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[5, 6, 7, 8, 11].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setPlayersPerTeam(count)}
                className={cn(
                  'h-9 rounded-lg border text-xs font-bold tabular-nums cursor-pointer',
                  playersPerTeam === count
                    ? 'border-black bg-black text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                )}
              >
                {count}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {([2, 1] as const).map((inn) => (
            <button
              key={inn}
              type="button"
              onClick={() => setTotalInnings(inn)}
              className={cn(
                'h-9 rounded-lg border text-xs font-semibold cursor-pointer',
                totalInnings === inn
                  ? 'border-black bg-black text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
              )}
            >
              {inn === 2 ? '2 Innings' : '1 Inning'}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-600">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={creating || (!resolvedScorers.ok && scorerConfig.requireConfiguredScorer)}
        >
          {creating ? 'Creating...' : 'Next: Players'}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
