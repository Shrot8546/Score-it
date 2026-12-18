'use client';

import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { DismissalType, MatchRules, TeamPlayer } from '@/types/cricket';
import { DISMISSAL_OPTIONS } from '@/lib/cricket/engine';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface WicketModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rules: MatchRules;
  isFreeHit: boolean;
  striker: TeamPlayer | null;
  nonStriker: TeamPlayer | null;
  availableNextBatters: TeamPlayer[];
  bowlingTeamPlayers: TeamPlayer[];
  currentWickets: number;
  onConfirm: (payload: {
    dismissedTeamPlayerId: string;
    dismissalType: DismissalType;
    fielderTeamPlayerId: string | null;
    newBatterTeamPlayerId: string | null;
    crossedBeforeDismissal: boolean;
    runsCompleted: number;
  }) => void;
}

export function WicketModal(props: WicketModalProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span>Record Wicket</span>
            {props.isFreeHit && <Badge variant="amber">FREE HIT</Badge>}
          </DialogTitle>
          <DialogDescription>
            {props.isFreeHit
              ? 'Run Out or Retired only on Free Hit.'
              : 'Select out batter, dismissal, and replacement.'}
          </DialogDescription>
        </DialogHeader>
        {props.open && <WicketModalBody {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function WicketModalBody({
  onOpenChange,
  rules,
  isFreeHit,
  striker,
  nonStriker,
  availableNextBatters,
  bowlingTeamPlayers,
  currentWickets,
  onConfirm,
}: WicketModalProps) {
  const [dismissedId, setDismissedId] = useState<string>(striker?.id ?? '');
  const [dismissalType, setDismissalType] = useState<DismissalType>(
    isFreeHit ? 'run_out' : 'caught'
  );
  const [fielderId, setFielderId] = useState<string>('');
  const [newBatterId, setNewBatterId] = useState<string>(availableNextBatters[0]?.id ?? '');
  const [crossed, setCrossed] = useState(false);
  const [runsCompleted, setRunsCompleted] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const filteredDismissals = useMemo(() => {
    return DISMISSAL_OPTIONS.filter((opt) => {
      if (opt.id === 'one_tip_one_hand' && !rules.oneTipOneHandCatch) return false;
      if (opt.id === 'retired_hurt' && !rules.retiredHurtAllowed) return false;
      if (opt.id === 'retired_out' && !rules.retiredOutAllowed) return false;
      return true;
    });
  }, [rules]);

  const selectedMeta = filteredDismissals.find((d) => d.id === dismissalType);
  const willTeamAllOut = Boolean(
    selectedMeta?.countsAsTeamWicket &&
      (currentWickets + 1 >= rules.maxWickets ||
        (!rules.lastManBatting && availableNextBatters.length === 0) ||
        (rules.lastManBatting && availableNextBatters.length === 0 && !nonStriker))
  );
  const isLastManRemaining = Boolean(
    rules.lastManBatting &&
      selectedMeta?.countsAsTeamWicket &&
      availableNextBatters.length === 0 &&
      nonStriker
  );

  const needsNewBatter = !willTeamAllOut && !isLastManRemaining && availableNextBatters.length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!dismissedId) {
      setError('Select the dismissed batter.');
      return;
    }
    if (isFreeHit && selectedMeta && !selectedMeta.allowedOnFreeHit) {
      setError('Free Hit active: batter can only be Run Out or Retired.');
      return;
    }
    if (needsNewBatter && !newBatterId) {
      setError('Select the incoming batter.');
      return;
    }
    onConfirm({
      dismissedTeamPlayerId: dismissedId,
      dismissalType,
      fielderTeamPlayerId: selectedMeta?.needsFielder && fielderId ? fielderId : null,
      newBatterTeamPlayerId: needsNewBatter ? newBatterId : null,
      crossedBeforeDismissal: dismissalType === 'run_out' ? crossed : false,
      runsCompleted: dismissalType === 'run_out' ? runsCompleted : 0,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          {/* Dismissed Batter */}
          <div>
            <Label className="block mb-1.5 text-[11px] uppercase tracking-wider text-zinc-500">
              Out Batter
            </Label>
            <div className="grid grid-cols-2 gap-2">
              {[striker, nonStriker]
                .filter((b): b is TeamPlayer => b !== null)
                .map((b) => {
                  const selected = dismissedId === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setDismissedId(b.id)}
                      className={cn(
                        'rounded-xl border p-2.5 text-left text-xs font-semibold transition-colors cursor-pointer',
                        selected
                          ? 'border-2 border-red-500 bg-red-50 text-red-950'
                          : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-bold">{b.displayName}</span>
                        {selected && (
                          <span className="rounded bg-red-600 px-1 py-0.5 text-[9px] font-bold uppercase text-white shrink-0">
                            OUT
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-zinc-500">
                        {b.id === striker?.id ? 'Striker' : 'Non-striker'}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Dismissal Type */}
          <div>
            <Label className="block mb-1.5 text-[11px] uppercase tracking-wider text-zinc-500">
              Dismissal
            </Label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {filteredDismissals.map((opt) => {
                const blocked = isFreeHit && !opt.allowedOnFreeHit;
                const selected = dismissalType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={blocked}
                    onClick={() => setDismissalType(opt.id)}
                    className={cn(
                      'h-9 rounded-xl border px-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed',
                      selected
                        ? 'border-2 border-red-500 bg-red-50 text-red-950 font-bold'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fielder involved */}
          {selectedMeta?.needsFielder && (
            <div>
              <Label className="block mb-1.5 text-[11px] uppercase tracking-wider text-zinc-500">
                {selectedMeta.fielderLabel ?? 'Fielder'} (optional)
              </Label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {bowlingTeamPlayers.map((fp) => (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => setFielderId((prev) => (prev === fp.id ? '' : fp.id))}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                      fielderId === fp.id
                        ? 'border-2 border-sky-500 bg-sky-50 text-sky-950'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    )}
                  >
                    {fp.displayName}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Run out extras: completed runs + crossed */}
          {dismissalType === 'run_out' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2.5">
              <div>
                <Label className="block mb-1.5 text-[11px] text-amber-900">
                  Completed runs
                </Label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0, 1, 2, 3].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRunsCompleted(r)}
                      className={cn(
                        'h-8 rounded-lg border text-xs font-bold tabular-nums cursor-pointer',
                        runsCompleted === r
                          ? 'border-2 border-amber-500 bg-amber-100 text-amber-950'
                          : 'border-zinc-200 bg-white text-zinc-700'
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700">Batters crossed</span>
                <Switch checked={crossed} onCheckedChange={setCrossed} />
              </div>
            </div>
          )}

          {/* Incoming Batter */}
          {needsNewBatter ? (
            <div>
              <Label className="block mb-1.5 text-[11px] uppercase tracking-wider text-zinc-500">
                New Batter
              </Label>
              <div className="grid grid-cols-2 gap-1.5 max-h-32 overflow-y-auto">
                {availableNextBatters.map((nb) => {
                  const selected = newBatterId === nb.id;
                  return (
                    <button
                      key={nb.id}
                      type="button"
                      onClick={() => setNewBatterId(nb.id)}
                      className={cn(
                        'rounded-xl border px-3 py-2 text-left text-xs font-semibold flex items-center justify-between gap-1.5 cursor-pointer',
                        selected
                          ? 'border-2 border-emerald-500 bg-emerald-50 text-emerald-950 font-bold'
                          : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                      )}
                    >
                      <span className="truncate">{nb.displayName}</span>
                      {selected && (
                        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white shrink-0">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs text-amber-950 font-medium">
              {willTeamAllOut
                ? 'Final wicket — innings completes.'
                : 'Last Man continues solo.'}
            </div>
          )}

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" className="flex-1">
              Confirm Wicket
            </Button>
          </div>
        </form>
  );
}
