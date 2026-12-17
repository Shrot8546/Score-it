'use client';

import React, { useState } from 'react';
import { Check } from 'lucide-react';
import type { TeamPlayer } from '@/types/cricket';
import { cn } from '@/lib/utils';

type LineupSlot = 'striker' | 'non_striker' | 'bowler';

interface OpeningLineupPickerProps {
  batSquad: TeamPlayer[];
  bowlSquad: TeamPlayer[];
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  onStrikerChange: (id: string) => void;
  onNonStrikerChange: (id: string) => void;
  onBowlerChange: (id: string) => void;
}

const SLOT_CONFIG: Record<
  LineupSlot,
  {
    label: string;
    short: string;
    cardActive: string;
    badge: string;
    rowSelected: string;
    checkBg: string;
  }
> = {
  striker: {
    label: 'Striker',
    short: 'ON STRIKE',
    cardActive: 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-500/20',
    badge: 'bg-emerald-600 text-white',
    rowSelected: 'border-emerald-500 bg-emerald-50/75 text-emerald-950',
    checkBg: 'bg-emerald-600 text-white',
  },
  non_striker: {
    label: 'Non-Striker',
    short: 'PARTNER',
    cardActive: 'border-sky-500 bg-sky-50/80 ring-2 ring-sky-500/20',
    badge: 'bg-sky-600 text-white',
    rowSelected: 'border-sky-500 bg-sky-50/75 text-sky-950',
    checkBg: 'bg-sky-600 text-white',
  },
  bowler: {
    label: 'Bowler',
    short: 'OPENING',
    cardActive: 'border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-500/20',
    badge: 'bg-indigo-600 text-white',
    rowSelected: 'border-indigo-500 bg-indigo-50/75 text-indigo-950',
    checkBg: 'bg-indigo-600 text-white',
  },
};

export function OpeningLineupPicker({
  batSquad,
  bowlSquad,
  strikerId,
  nonStrikerId,
  bowlerId,
  onStrikerChange,
  onNonStrikerChange,
  onBowlerChange,
}: OpeningLineupPickerProps) {
  const [activeSlot, setActiveSlot] = useState<LineupSlot>('striker');

  const strikerName = batSquad.find((p) => p.id === strikerId)?.displayName ?? 'Select';
  const nonStrikerName = batSquad.find((p) => p.id === nonStrikerId)?.displayName ?? 'Select';
  const bowlerName = bowlSquad.find((p) => p.id === bowlerId)?.displayName ?? 'Select';

  const slots: Array<{ id: LineupSlot; name: string }> = [
    { id: 'striker', name: strikerName },
    { id: 'non_striker', name: nonStrikerName },
    { id: 'bowler', name: bowlerName },
  ];

  const list = activeSlot === 'bowler' ? bowlSquad : batSquad;
  const activeStyle = SLOT_CONFIG[activeSlot];

  const handlePick = (playerId: string) => {
    if (activeSlot === 'striker') {
      if (playerId === nonStrikerId && strikerId) {
        onNonStrikerChange(strikerId);
      }
      onStrikerChange(playerId);
      setActiveSlot('non_striker');
      return;
    }
    if (activeSlot === 'non_striker') {
      if (playerId === strikerId) return;
      onNonStrikerChange(playerId);
      setActiveSlot('bowler');
      return;
    }
    onBowlerChange(playerId);
  };

  return (
    <div className="space-y-3">
      {/* 3 Role Summary Selector Boxes */}
      <div className="grid grid-cols-3 gap-1.5">
        {slots.map((slot) => {
          const cfg = SLOT_CONFIG[slot.id];
          const isEditing = activeSlot === slot.id;
          return (
            <button
              key={slot.id}
              type="button"
              onClick={() => setActiveSlot(slot.id)}
              className={cn(
                'rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer',
                isEditing
                  ? cfg.cardActive
                  : 'border-zinc-200 bg-zinc-50/70 hover:border-zinc-300'
              )}
            >
              <span
                className={cn(
                  'inline-block rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider',
                  isEditing ? cfg.badge : 'bg-zinc-200/80 text-zinc-700'
                )}
              >
                {cfg.label}
              </span>
              <p className="mt-1 text-xs font-bold text-black truncate">{slot.name}</p>
            </button>
          );
        })}
      </div>

      {/* Single Clean Squad Picker List for the Active Role */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-500 px-0.5">
          <span>Select {activeStyle.label}</span>
          <span className="text-[10px] uppercase tracking-wider">{activeStyle.short}</span>
        </div>

        <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
          {list.map((p) => {
            const isSelected =
              (activeSlot === 'striker' && p.id === strikerId) ||
              (activeSlot === 'non_striker' && p.id === nonStrikerId) ||
              (activeSlot === 'bowler' && p.id === bowlerId);
            const isTakenByOtherBatter =
              (activeSlot === 'non_striker' && p.id === strikerId) ||
              (activeSlot === 'striker' && p.id === nonStrikerId);

            return (
              <button
                key={p.id}
                type="button"
                disabled={activeSlot === 'non_striker' && p.id === strikerId}
                onClick={() => handlePick(p.id)}
                className={cn(
                  'w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                  isSelected
                    ? activeStyle.rowSelected
                    : 'border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50'
                )}
              >
                <span className="truncate">{p.displayName}</span>
                {isSelected ? (
                  <span
                    className={cn(
                      'inline-flex h-5 w-5 items-center justify-center rounded-full shrink-0',
                      activeStyle.checkBg
                    )}
                  >
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                ) : isTakenByOtherBatter ? (
                  <span className="text-[10px] font-semibold text-zinc-400 shrink-0">
                    {activeSlot === 'non_striker' ? 'Striker' : 'Non-Striker'}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
