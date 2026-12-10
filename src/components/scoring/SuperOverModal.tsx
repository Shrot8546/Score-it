'use client';

import React, { useMemo, useState } from 'react';
import { Check, Flame } from 'lucide-react';
import type { MatchRecord, SuperOverConfig, TeamPlayer } from '@/types/cricket';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface SuperOverModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  match: MatchRecord;
  onConfirm: (config: SuperOverConfig) => Promise<void>;
}

export function SuperOverModal({
  open,
  onOpenChange,
  match,
  onConfirm,
}: SuperOverModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[88dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-400" />
            <span>Setup Super Over</span>
          </DialogTitle>
          <DialogDescription>
            Match tied! Choose number of batters per team, each team&apos;s batting lineup, and each team&apos;s bowler.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <SuperOverModalBody
            match={match}
            onCancel={() => onOpenChange(false)}
            onConfirm={onConfirm}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SuperOverModalBody({
  match,
  onCancel,
  onConfirm,
}: {
  match: MatchRecord;
  onCancel: () => void;
  onConfirm: (config: SuperOverConfig) => Promise<void>;
}) {
  const teamA = match.teams.find((t) => t.side === 'A')!;
  const teamB = match.teams.find((t) => t.side === 'B')!;

  const teamASquad = useMemo(
    () => match.teamPlayers.filter((tp) => tp.teamId === teamA.id),
    [match.teamPlayers, teamA.id]
  );
  const teamBSquad = useMemo(
    () => match.teamPlayers.filter((tp) => tp.teamId === teamB.id),
    [match.teamPlayers, teamB.id]
  );

  const inn2 = match.innings.find((i) => i.inningsNumber === 2);
  const defaultBatFirst = inn2?.battingTeamId ?? teamB.id;

  const maxAllowed = Math.max(2, Math.min(teamASquad.length, teamBSquad.length));
  const defaultBattersCount = Math.min(3, maxAllowed);

  const [battersPerTeam, setBattersPerTeam] = useState<number>(defaultBattersCount);
  const [oversPerSide, setOversPerSide] = useState<number>(1);
  const [batFirstTeamId, setBatFirstTeamId] = useState<string>(defaultBatFirst);

  const [teamABatterIds, setTeamABatterIds] = useState<string[]>(() =>
    teamASquad.slice(0, defaultBattersCount).map((p) => p.id)
  );
  const [teamABowlerId, setTeamABowlerId] = useState<string>(teamASquad[0]?.id ?? '');

  const [teamBBatterIds, setTeamBBatterIds] = useState<string[]>(() =>
    teamBSquad.slice(0, defaultBattersCount).map((p) => p.id)
  );
  const [teamBBowlerId, setTeamBBowlerId] = useState<string>(teamBSquad[0]?.id ?? '');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleBatter = (side: 'A' | 'B', tpId: string) => {
    const current = side === 'A' ? teamABatterIds : teamBBatterIds;
    const setter = side === 'A' ? setTeamABatterIds : setTeamBBatterIds;
    if (current.includes(tpId)) {
      setter(current.filter((id) => id !== tpId));
    } else if (current.length < battersPerTeam) {
      setter([...current, tpId]);
    } else {
      setter([...current.slice(1), tpId]);
    }
  };

  const handleCountChange = (count: number) => {
    setBattersPerTeam(count);
    setTeamABatterIds((prev) => {
      if (prev.length >= count) return prev.slice(0, count);
      const rest = teamASquad.map((p) => p.id).filter((id) => !prev.includes(id));
      return [...prev, ...rest].slice(0, count);
    });
    setTeamBBatterIds((prev) => {
      if (prev.length >= count) return prev.slice(0, count);
      const rest = teamBSquad.map((p) => p.id).filter((id) => !prev.includes(id));
      return [...prev, ...rest].slice(0, count);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (teamABatterIds.length < 2 || teamBBatterIds.length < 2) {
      setError('Select at least 2 batters for each team.');
      return;
    }
    if (!teamABowlerId || !teamBBowlerId) {
      setError('Select a Super Over bowler for both teams.');
      return;
    }
    setBusy(true);
    try {
      await onConfirm({
        batFirstTeamId,
        battersPerTeam,
        oversPerSide,
        teamABatterIds,
        teamABowlerId,
        teamBBatterIds,
        teamBBowlerId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Super Over.');
    } finally {
      setBusy(false);
    }
  };

  const renderTeamPicker = (
    side: 'A' | 'B',
    teamName: string,
    squad: TeamPlayer[],
    selectedBatters: string[],
    selectedBowler: string,
    onSelectBowler: (id: string) => void
  ) => (
    <div className="rounded-xl border border-[#222834] bg-[#0B0E12] p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-white">{teamName}</p>
        <span className="text-[11px] text-emerald-300 font-semibold">
          {selectedBatters.length}/{battersPerTeam} Batters
        </span>
      </div>

      <div>
        <p className="text-[11px] text-zinc-400 mb-1">
          Select Batters (first 2 open innings)
        </p>
        <div className="grid grid-cols-2 gap-1.5 max-h-32 overflow-y-auto">
          {squad.map((p) => {
            const idx = selectedBatters.indexOf(p.id);
            const active = idx >= 0;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleBatter(side, p.id)}
                className={cn(
                  'flex items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-left text-xs cursor-pointer',
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-100'
                    : 'border-[#252C38] bg-[#11151B] text-zinc-300'
                )}
              >
                <span className="truncate">
                  {active ? `${idx + 1}. ` : ''}
                  {p.displayName}
                </span>
                {active && <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-[11px] text-zinc-400 mb-1">Select Bowler</p>
        <div className="grid grid-cols-2 gap-1.5 max-h-28 overflow-y-auto">
          {squad.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectBowler(p.id)}
              className={cn(
                'rounded-lg border px-2.5 py-1.5 text-left text-xs truncate cursor-pointer',
                selectedBowler === p.id
                  ? 'border-amber-500 bg-amber-500/15 text-amber-200 font-semibold'
                  : 'border-[#252C38] bg-[#11151B] text-zinc-300'
              )}
            >
              {p.displayName}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 pt-1">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="block mb-1.5">Batters Per Team</Label>
          <div className="flex gap-1.5">
            {[2, 3, 4].filter((n) => n <= Math.max(3, maxAllowed)).map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => handleCountChange(count)}
                className={cn(
                  'flex-1 h-9 rounded-xl border text-xs font-bold cursor-pointer',
                  battersPerTeam === count
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-[#272E3B] bg-[#0B0E12] text-zinc-300'
                )}
              >
                {count}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label className="block mb-1.5">Overs Per Team</Label>
          <div className="flex gap-1.5">
            {[1, 2].map((ov) => (
              <button
                key={ov}
                type="button"
                onClick={() => setOversPerSide(ov)}
                className={cn(
                  'flex-1 h-9 rounded-xl border text-xs font-bold cursor-pointer',
                  oversPerSide === ov
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-[#272E3B] bg-[#0B0E12] text-zinc-300'
                )}
              >
                {ov} Ov
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <Label className="block mb-1.5">Who Bats First in Super Over?</Label>
        <div className="grid grid-cols-2 gap-1.5">
          {[teamA, teamB].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setBatFirstTeamId(t.id)}
              className={cn(
                'h-9 rounded-xl border px-3 text-xs font-semibold truncate cursor-pointer',
                batFirstTeamId === t.id
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                  : 'border-[#272E3B] bg-[#0B0E12] text-zinc-300'
              )}
            >
              {t.name}
            </button>
          ))}
        </div>
      </div>

      {renderTeamPicker(
        'A',
        teamA.name,
        teamASquad,
        teamABatterIds,
        teamABowlerId,
        setTeamABowlerId
      )}

      {renderTeamPicker(
        'B',
        teamB.name,
        teamBSquad,
        teamBBatterIds,
        teamBBowlerId,
        setTeamBBowlerId
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}

      <div className="flex gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button type="submit" className="flex-1" disabled={busy}>
          {busy ? 'Starting...' : 'Start Super Over'}
        </Button>
      </div>
    </form>
  );
}
