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
    <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Cricket Playing Profile</h3>
        </div>
        <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
          {saving ? 'Saving...' : 'Save Styles'}
        </Button>
      </div>

      {/* Role: Batter / Bowler / All-Rounder */}
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-zinc-300">Primary Role</p>
        <div className="grid grid-cols-3 gap-1.5">
          {ROLE_OPTIONS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setPlayerRole(r.id)}
              className={cn(
                'h-9 rounded-xl border text-xs font-semibold cursor-pointer',
                playerRole === r.id
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                  : 'border-[#252C38] bg-[#0B0E12] text-zinc-300'
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Batting Style */}
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-zinc-300">Batting Style</p>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: 'right_hand', label: 'Right-Hand Bat' },
              { id: 'left_hand', label: 'Left-Hand Bat' },
            ] as const
          ).map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBattingStyle(b.id)}
              className={cn(
                'h-9 rounded-xl border text-xs font-semibold cursor-pointer',
                battingStyle === b.id
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                  : 'border-[#252C38] bg-[#0B0E12] text-zinc-300'
              )}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bowling Arm & Action (if Bowler or All-Rounder) */}
      {canBowl && (
        <div className="space-y-3 pt-1 border-t border-[#1E242E]">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-zinc-300">Bowling Arm</p>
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
                    'h-9 rounded-xl border text-xs font-semibold cursor-pointer',
                    bowlingArm === a.id
                      ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                      : 'border-[#252C38] bg-[#0B0E12] text-zinc-300'
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-zinc-300">Bowling Action / Type</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {ACTION_OPTIONS.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => setBowlingAction(act.id)}
                  className={cn(
                    'h-9 rounded-xl border px-2 text-xs font-semibold truncate cursor-pointer',
                    bowlingAction === act.id
                      ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                      : 'border-[#252C38] bg-[#0B0E12] text-zinc-300'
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
      <div className="flex items-center justify-between rounded-xl border border-[#1E242E] bg-[#0B0E12] px-3 py-2.5">
        <div>
          <p className="text-xs font-semibold text-white">Wicketkeeper</p>
          <p className="text-[11px] text-zinc-400">Can keep wickets behind the stumps</p>
        </div>
        <Switch checked={isWicketkeeper} onCheckedChange={setIsWicketkeeper} />
      </div>

      {savedMsg && (
        <p className="text-xs text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5" /> {savedMsg}
        </p>
      )}
      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
    </div>
  );
}
