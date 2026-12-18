'use client';

import React, { useState } from 'react';
import type {
  Delivery,
  DeliveryInput,
  DismissalType,
  ExtraType,
  MatchRecord,
  ShotDirection,
} from '@/types/cricket';
import { DISMISSAL_OPTIONS, SHOT_DIRECTIONS } from '@/lib/cricket/engine';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface EditDeliveryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  match: MatchRecord;
  delivery: Delivery | null;
  onSave: (patch: Partial<DeliveryInput>, reason?: string) => Promise<void>;
}

export function EditDeliveryModal(props: EditDeliveryModalProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Edit Delivery {props.delivery ? `${props.delivery.overNumber}.${props.delivery.ballNumber}` : ''}
          </DialogTitle>
          <DialogDescription>
            Recalculates team score, strike rotation, overs, partnerships, player stats, and leaderboards, while logging an audit record.
          </DialogDescription>
        </DialogHeader>
        {props.open && props.delivery && (
          <EditDeliveryForm
            match={props.match}
            delivery={props.delivery}
            onClose={() => props.onOpenChange(false)}
            onSave={props.onSave}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditDeliveryForm({
  match,
  delivery,
  onClose,
  onSave,
}: {
  match: MatchRecord;
  delivery: Delivery;
  onClose: () => void;
  onSave: (patch: Partial<DeliveryInput>, reason?: string) => Promise<void>;
}) {
  const innings = match.innings.find((i) => i.id === delivery.inningsId);
  const battingSquad = match.teamPlayers.filter((tp) => tp.teamId === innings?.battingTeamId);
  const bowlingSquad = match.teamPlayers.filter((tp) => tp.teamId === innings?.bowlingTeamId);

  const [extraType, setExtraType] = useState<ExtraType | null>(delivery.extraType);
  const [batterRuns, setBatterRuns] = useState<number>(delivery.batterRuns);
  const [runningRuns, setRunningRuns] = useState<number>(
    delivery.extraType === 'no_ball'
      ? Math.max(0, delivery.runningRuns - delivery.batterRuns)
      : delivery.runningRuns
  );
  const [bowlerId, setBowlerId] = useState<string>(delivery.bowlerId);
  const [shotDirection, setShotDirection] = useState<ShotDirection | null>(delivery.shotDirection);

  const [isWicket, setIsWicket] = useState<boolean>(delivery.isWicket);
  const [dismissalType, setDismissalType] = useState<DismissalType>(
    delivery.wicket?.dismissalType ?? 'caught'
  );
  const [dismissedId, setDismissedId] = useState<string>(
    delivery.wicket?.dismissedTeamPlayerId ?? delivery.strikerId
  );
  const [fielderId, setFielderId] = useState<string>(
    delivery.wicket?.fielderTeamPlayerId ?? ''
  );
  const [newBatterId, setNewBatterId] = useState<string>(
    delivery.wicket?.newBatterTeamPlayerId ??
      battingSquad.find((p) => p.id !== delivery.strikerId && p.id !== delivery.nonStrikerId)?.id ??
      ''
  );
  const [crossed, setCrossed] = useState<boolean>(
    delivery.wicket?.crossedBeforeDismissal ?? false
  );
  const [reason, setReason] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(
        {
          bowlerId,
          extraType,
          batterRuns: extraType === 'wide' || extraType === 'bye' || extraType === 'leg_bye' || extraType === 'penalty' ? 0 : batterRuns,
          runningRuns,
          shotDirection: extraType === 'wide' || extraType === 'bye' || extraType === 'leg_bye' ? null : shotDirection,
          isWicket,
          wicket: isWicket
            ? {
                dismissedTeamPlayerId: dismissedId,
                dismissalType,
                fielderTeamPlayerId: fielderId || null,
                newBatterTeamPlayerId: newBatterId || null,
                crossedBeforeDismissal: crossed,
              }
            : null,
        },
        reason
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5 mt-2">
      {/* Delivery Type */}
      <div>
        <Label className="block mb-1.5">Delivery Type</Label>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: null, label: 'Normal' },
              { id: 'wide', label: 'Wide' },
              { id: 'no_ball', label: 'No-Ball' },
              { id: 'bye', label: 'Bye' },
              { id: 'leg_bye', label: 'Leg Bye' },
              { id: 'penalty', label: 'Penalty' },
            ] as Array<{ id: ExtraType | null; label: string }>
          ).map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setExtraType(opt.id)}
              className={cn(
                'h-9 rounded-xl border text-xs font-semibold cursor-pointer',
                extraType === opt.id
                  ? 'border-2 border-amber-500 bg-amber-50 text-amber-950 font-bold'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Batter Runs */}
      {(extraType === null || extraType === 'no_ball') && (
        <div>
          <Label className="block mb-1.5">Batter Runs (off bat)</Label>
          <div className="grid grid-cols-6 gap-1.5">
            {[0, 1, 2, 3, 4, 6].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setBatterRuns(r)}
                className={cn(
                  'h-9 rounded-xl border text-xs font-bold tabular-nums cursor-pointer',
                  batterRuns === r
                    ? r === 6
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : r === 4
                        ? 'border-2 border-sky-400 bg-sky-50 text-sky-950'
                        : 'border-2 border-emerald-500 bg-emerald-50 text-emerald-950'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                )}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Running / Extra Runs */}
      {extraType !== null && (
        <div>
          <Label className="block mb-1.5">
            {extraType === 'penalty' ? 'Penalty Runs' : 'Additional Running / Extra Runs'}
          </Label>
          <div className="grid grid-cols-6 gap-1.5">
            {[0, 1, 2, 3, 4, 5].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRunningRuns(r)}
                className={cn(
                  'h-9 rounded-xl border text-xs font-bold tabular-nums cursor-pointer',
                  runningRuns === r
                    ? 'border-2 border-amber-500 bg-amber-50 text-amber-950'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                )}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bowler */}
      <div>
        <Label htmlFor="edit-bowler" className="block mb-1.5">
          Bowler
        </Label>
        <select
          id="edit-bowler"
          value={bowlerId}
          onChange={(e) => setBowlerId(e.target.value)}
          className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-900"
        >
          {bowlingSquad.map((b) => (
            <option key={b.id} value={b.id}>
              {b.displayName}
            </option>
          ))}
        </select>
      </div>

      {/* Shot Direction */}
      {(extraType === null || extraType === 'no_ball') && (
        <div>
          <Label className="block mb-1.5">Shot Direction</Label>
          <div className="flex flex-wrap gap-1.5">
            {SHOT_DIRECTIONS.map((sd) => (
              <button
                key={sd.id}
                type="button"
                onClick={() => setShotDirection(sd.id)}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer',
                  shotDirection === sd.id
                    ? 'border-2 border-emerald-500 bg-emerald-50 text-emerald-950 font-bold'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                )}
              >
                {sd.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShotDirection('skip')}
              className={cn(
                'rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer',
                shotDirection === 'skip' || shotDirection === null
                  ? 'border-2 border-zinc-400 bg-zinc-100 text-zinc-900 font-bold'
                  : 'border-zinc-200 bg-white text-zinc-500'
              )}
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* Wicket Toggle & Details */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-800">Wicket fell on this ball</span>
          <Switch checked={isWicket} onCheckedChange={setIsWicket} />
        </div>

        {isWicket && (
          <div className="space-y-2 pt-1 border-t border-zinc-200">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="block mb-1 text-[11px]">Dismissal</Label>
                <select
                  value={dismissalType}
                  onChange={(e) => setDismissalType(e.target.value as DismissalType)}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-100 px-2 text-xs text-zinc-900"
                >
                  {DISMISSAL_OPTIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="block mb-1 text-[11px]">Dismissed Batter</Label>
                <select
                  value={dismissedId}
                  onChange={(e) => setDismissedId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-100 px-2 text-xs text-zinc-900"
                >
                  {battingSquad.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="block mb-1 text-[11px]">Fielder (optional)</Label>
                <select
                  value={fielderId}
                  onChange={(e) => setFielderId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-100 px-2 text-xs text-zinc-900"
                >
                  <option value="">None</option>
                  {bowlingSquad.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="block mb-1 text-[11px]">New Batter</Label>
                <select
                  value={newBatterId}
                  onChange={(e) => setNewBatterId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-100 px-2 text-xs text-zinc-900"
                >
                  <option value="">None / All out</option>
                  {battingSquad
                    .filter((p) => p.id !== dismissedId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayName}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {dismissalType === 'run_out' && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-zinc-700">Crossed before dismissal</span>
                <Switch checked={crossed} onCheckedChange={setCrossed} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Reason for correction */}
      <div>
        <Label htmlFor="edit-reason" className="block mb-1.5">
          Reason for Correction (optional, stored in audit log)
        </Label>
        <Input
          id="edit-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Umpire signalled leg-bye instead of bat run"
        />
      </div>

      <div className="flex gap-2 pt-1">
        <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" className="flex-1" disabled={saving}>
          {saving ? 'Recalculating...' : 'Save & Recalculate'}
        </Button>
      </div>
    </form>
  );
}
