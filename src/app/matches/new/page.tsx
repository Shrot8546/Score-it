'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Lock } from 'lucide-react';
import type { MatchFormat } from '@/types/cricket';
import { FORMAT_OVERS } from '@/lib/cricket/rules';
import { canManageMatches } from '@/lib/cricket/permissions';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export default function NewMatchPage() {
  const router = useRouter();
  const { activeProfile, createMatch } = useAppStore();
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

  if (!isAdmin) {
    return (
      <div className="space-y-4 max-w-xl mx-auto">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" /> Matches
        </Link>
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center space-y-3">
          <Lock className="h-8 w-8 text-zinc-500 mx-auto" />
          <h1 className="text-base font-bold text-black">Admin Only</h1>
          <p className="text-xs text-zinc-500">
            Only Admin can create matches, assign team scorers, and start play. Players can watch
            live matches and view scorecards.
          </p>
          <Button asChild size="sm" variant="secondary">
            <Link href="/matches">Back to Matches</Link>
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
    <div className="space-y-4 max-w-xl mx-auto">
      <div className="flex items-center gap-2">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" /> Matches
        </Link>
      </div>

      <div>
        <h1 className="text-xl font-extrabold text-black">Create Sunday Match</h1>
        <p className="text-xs text-zinc-500 mt-0.5">
          Quick setup — next you will select players, assign teams, and configure match rules.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-5"
      >
        <div>
          <Label htmlFor="match-name" className="block mb-1.5">
            Match Name (optional)
          </Label>
          <Input
            id="match-name"
            value={matchName}
            onChange={(e) => setMatchName(e.target.value)}
            placeholder="e.g. Sunday Morning Classic"
          />
        </div>

        <div>
          <Label className="block mb-2">Match Format</Label>
          <div className="grid grid-cols-5 gap-1.5">
            {(['T10', 'T12', 'T15', 'T20', 'CUSTOM'] as MatchFormat[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormat(fmt)}
                className={cn(
                  'h-11 rounded-xl border text-xs font-bold transition-colors cursor-pointer',
                  format === fmt
                    ? 'border-black bg-black text-white'
                    : 'border-zinc-200 bg-white text-zinc-700'
                )}
              >
                {fmt === 'CUSTOM' ? 'Custom' : fmt}
              </button>
            ))}
          </div>

          {format === 'CUSTOM' && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5">
              <span className="text-xs font-medium text-zinc-700">Overs per innings</span>
              <Input
                type="number"
                min={1}
                max={50}
                value={customOvers}
                onChange={(e) => setCustomOvers(Math.max(1, parseInt(e.target.value || '1', 10)))}
                className="w-20 h-9 text-center tabular-nums"
              />
            </div>
          )}
        </div>

        <div>
          <Label className="block mb-2">Players Per Team</Label>
          <div className="grid grid-cols-5 gap-1.5">
            {[5, 6, 7, 8, 11].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setPlayersPerTeam(count)}
                className={cn(
                  'h-10 rounded-xl border text-xs font-bold tabular-nums cursor-pointer',
                  playersPerTeam === count
                    ? 'border-black bg-black text-white'
                    : 'border-zinc-200 bg-white text-zinc-700'
                )}
              >
                {count}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-zinc-500">
            <span>Or custom count:</span>
            <Input
              type="number"
              min={2}
              max={15}
              value={playersPerTeam}
              onChange={(e) =>
                setPlayersPerTeam(Math.max(2, Math.min(15, parseInt(e.target.value || '2', 10))))
              }
              className="w-20 h-8 text-center tabular-nums"
            />
          </div>
        </div>

        <div>
          <Label className="block mb-2">Number of Innings</Label>
          <div className="grid grid-cols-2 gap-2">
            {([2, 1] as const).map((inn) => (
              <button
                key={inn}
                type="button"
                onClick={() => setTotalInnings(inn)}
                className={cn(
                  'h-11 rounded-xl border text-xs font-semibold cursor-pointer',
                  totalInnings === inn
                    ? 'border-black bg-black text-white'
                    : 'border-zinc-200 bg-white text-zinc-700'
                )}
              >
                {inn === 2 ? '2 Innings (Standard)' : '1 Inning (Quick)'}
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <p className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-600">
            {errorMsg}
          </p>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={creating}>
          {creating ? 'Creating Match...' : 'Next: Select Available Players'}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
