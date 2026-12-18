'use client';

import React, { useState } from 'react';
import { CheckCircle2, Shield } from 'lucide-react';
import type {
  BowlingAction,
  BowlingArm,
  PlayerCricketRole,
  RegisteredPlayer,
} from '@/types/cricket';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

const ROLE_OPTIONS: Array<{ id: PlayerCricketRole; label: string }> = [
  { id: 'batter', label: 'Batter' },
  { id: 'bowler', label: 'Bowler' },
  { id: 'all_rounder', label: 'All-Rounder' },
];

const ACTION_OPTIONS: Array<{ id: BowlingAction; label: string }> = [
  { id: 'fast', label: 'Fast' },
  { id: 'medium', label: 'Medium Pace' },
  { id: 'off_spin', label: 'Off Spin' },
  { id: 'leg_spin', label: 'Leg Spin' },
  { id: 'orthodox_spin', label: 'Orthodox Spin' },
  { id: 'chinaman', label: 'Wrist / Chinaman' },
];

function inferRole(p: RegisteredPlayer): PlayerCricketRole {
  if (p.playerRole) return p.playerRole;
  const s = (p.bowlingStyle || '').toLowerCase();
  if (s === 'none' || s === 'wicketkeeper') return 'batter';
  return 'all_rounder';
}

function inferArm(p: RegisteredPlayer): BowlingArm {
  if (p.bowlingArm) return p.bowlingArm;
  return (p.bowlingStyle || '').toLowerCase().includes('left') ? 'left_arm' : 'right_arm';
}

function inferAction(p: RegisteredPlayer): BowlingAction {
  if (p.bowlingAction && p.bowlingAction !== 'none') return p.bowlingAction;
  const s = (p.bowlingStyle || '').toLowerCase();
  if (s.includes('fast')) return 'fast';
  if (s.includes('off')) return 'off_spin';
  if (s.includes('leg')) return 'leg_spin';
  if (s.includes('orthodox')) return 'orthodox_spin';
  if (s.includes('chinaman')) return 'chinaman';
  if (s.includes('spin')) return 'off_spin';
  return 'medium';
}

export function CricketStyleEditor({ player }: { player: RegisteredPlayer }) {
  const { updatePlayerCricketProfile } = useAppStore();
  const [playerRole, setPlayerRole] = useState<PlayerCricketRole>(() => inferRole(player));
  const [battingStyle, setBattingStyle] = useState<'right_hand' | 'left_hand'>(
    player.battingStyle
  );
  const [bowlingArm, setBowlingArm] = useState<BowlingArm>(() => inferArm(player));
  const [bowlingAction, setBowlingAction] = useState<BowlingAction>(() => inferAction(player));
  const [isWicketkeeper, setIsWicketkeeper] = useState<boolean>(
    Boolean(player.isWicketkeeper || player.bowlingStyle === 'wicketkeeper')
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canBowl = playerRole === 'bowler' || playerRole === 'all_rounder';

  const handleSave = async () => {
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      await updatePlayerCricketProfile(player.id, {
        playerRole,
        battingStyle,
        bowlingArm: canBowl ? bowlingArm : null,
        bowlingAction: canBowl ? bowlingAction : 'none',
        isWicketkeeper,
      });
      setSavedMsg('Playing profile saved!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save playing profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200/90 bg-white p-3.5 space-y-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-sky-600" />
          <h3 className="text-xs font-bold text-black uppercase tracking-wider">Playing Profile</h3>
        </div>
        <Button size="sm" className="h-8 text-xs" disabled={saving} onClick={() => void handleSave()}>
          {saving ? 'Saving...' : 'Save'}
        </Button>
      </div>

      {/* Role: Batter (Emerald) / Bowler (Indigo) / All-Rounder (Sky) */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-zinc-500">Role</p>
        <div className="grid grid-cols-3 gap-1.5">
          {ROLE_OPTIONS.map((r) => {
            const active = playerRole === r.id;
            const roleStyle =
              r.id === 'batter'
                ? 'border-2 border-emerald-500 bg-emerald-50 text-emerald-950 font-bold'
                : r.id === 'bowler'
                  ? 'border-2 border-indigo-500 bg-indigo-50 text-indigo-950 font-bold'
                  : 'border-2 border-sky-500 bg-sky-50 text-sky-950 font-bold';
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setPlayerRole(r.id)}
                className={cn(
                  'h-9 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                  active ? roleStyle : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                )}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Batting Style */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-zinc-500">Batting</p>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: 'right_hand', label: 'Right-Hand' },
              { id: 'left_hand', label: 'Left-Hand' },
            ] as const
          ).map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBattingStyle(b.id)}
              className={cn(
                'h-9 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                battingStyle === b.id
                  ? 'border-2 border-emerald-500 bg-emerald-50 text-emerald-950 font-bold'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
              )}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bowling Arm & Action (if Bowler or All-Rounder) */}
      {canBowl && (
        <div className="space-y-3 pt-2 border-t border-zinc-100">
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-zinc-500">Bowling Arm</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'right_arm', label: 'Right Arm' },
                  { id: 'left_arm', label: 'Left Arm' },
                ] as const
              ).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setBowlingArm(a.id)}
                  className={cn(
                    'h-9 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                    bowlingArm === a.id
                      ? 'border-2 border-indigo-500 bg-indigo-50 text-indigo-950 font-bold'
                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-zinc-500">Action</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {ACTION_OPTIONS.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => setBowlingAction(act.id)}
                  className={cn(
                    'h-9 rounded-xl border px-2 text-xs font-semibold truncate transition-colors cursor-pointer',
                    bowlingAction === act.id
                      ? 'border-2 border-indigo-500 bg-indigo-50 text-indigo-950 font-bold'
                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                  )}
                >
                  {act.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Wicketkeeper Toggle */}
      <div className="flex items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/40 px-3 py-2">
        <span className="text-xs font-bold text-black">Wicketkeeper (WK)</span>
        <Switch checked={isWicketkeeper} onCheckedChange={setIsWicketkeeper} />
      </div>

      {savedMsg && (
        <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5" /> {savedMsg}
        </p>
      )}
      {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
    </div>
  );
}
