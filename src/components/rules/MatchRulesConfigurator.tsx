'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  ShieldCheck,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import type { MatchRules, WideRuleMode } from '@/types/cricket';
import { buildRulesSummary, previewWideSequence } from '@/lib/cricket/rules';
import { cn, generateId } from '@/lib/utils';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface MatchRulesConfiguratorProps {
  rules: MatchRules;
  playersPerTeam: number;
  onChange: (next: MatchRules) => void;
}

function RuleSwitchRow({
  label,
  hint,
  checked,
  onCheckedChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onCheckedChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[#1B2029] last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-zinc-100">{label}</p>
        {hint && <p className="text-[11px] text-zinc-400 mt-0.5">{hint}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

export function MatchRulesConfigurator({
  rules,
  playersPerTeam,
  onChange,
}: MatchRulesConfiguratorProps) {
  const [openSection, setOpenSection] = useState<'no_ball' | 'wide' | 'other' | null>('wide');
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleDesc, setNewRuleDesc] = useState('');

  const update = (patch: Partial<MatchRules>) => {
    onChange({ ...rules, ...patch });
  };

  const toggleSection = (sec: 'no_ball' | 'wide' | 'other') => {
    setOpenSection((prev) => (prev === sec ? null : sec));
  };

  const widePreview = previewWideSequence(rules, 6);

  const handleSequenceValue = (idx: number, val: number) => {
    const nextSeq = [...rules.wideConsecutiveSequence];
    nextSeq[idx] = Math.max(0, Math.min(10, val));
    update({ wideConsecutiveSequence: nextSeq });
  };

  const addSequenceStep = () => {
    update({
      wideConsecutiveSequence: [...rules.wideConsecutiveSequence, 1],
    });
  };

  const removeSequenceStep = (idx: number) => {
    if (rules.wideConsecutiveSequence.length <= 1) return;
    update({
      wideConsecutiveSequence: rules.wideConsecutiveSequence.filter((_, i) => i !== idx),
    });
  };

  const addCustomRule = () => {
    if (!newRuleTitle.trim()) return;
    update({
      customRules: [
        ...rules.customRules,
        {
          id: generateId(),
          title: newRuleTitle.trim(),
          description: newRuleDesc.trim(),
          enabled: true,
        },
      ],
    });
    setNewRuleTitle('');
    setNewRuleDesc('');
  };

  return (
    <div className="space-y-3">
      {/* A. No-Ball Rules */}
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('no_ball')}
          className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-[#161B23] transition-colors cursor-pointer"
        >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Section A
              </span>
              <Badge variant="secondary">+{rules.noBallPenaltyRuns} NB</Badge>
              {rules.noBallFreeHitAwarded && <Badge>Free Hit</Badge>}
            </div>
            <h3 className="text-sm font-semibold text-zinc-100 mt-0.5">No-Ball Rules</h3>
          </div>
          {openSection === 'no_ball' ? (
            <ChevronUp className="h-4 w-4 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-400" />
          )}
        </button>

        {openSection === 'no_ball' && (
          <div className="px-4 pb-4 pt-1 border-t border-[#1D222B] space-y-3">
            <div>
              <Label className="block mb-2">No-ball penalty runs</Label>
              <div className="grid grid-cols-3 gap-2">
                {[1, 2].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => update({ noBallPenaltyRuns: val })}
                    className={cn(
                      'h-10 rounded-xl border text-sm font-semibold transition-colors cursor-pointer',
                      rules.noBallPenaltyRuns === val
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-[#272E3B] bg-[#0B0E12] text-zinc-300'
                    )}
                  >
                    +{val} Run{val > 1 ? 's' : ''}
                  </button>
                ))}
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    min={0}
                    max={10}
                    value={rules.noBallPenaltyRuns}
                    onChange={(e) =>
                      update({ noBallPenaltyRuns: Math.max(0, parseInt(e.target.value || '0', 10)) })
                    }
                    className="h-10 text-center tabular-nums"
                    aria-label="Custom no-ball penalty"
                  />
                </div>
              </div>
            </div>

            <div className="pt-1">
              <RuleSwitchRow
                label="Batter can score additional runs off bat"
                hint="Allow 1, 2, 3, 4, 6 off the bat on a no-ball"
                checked={rules.noBallBatterCanScoreOffBat}
                onCheckedChange={(v) => update({ noBallBatterCanScoreOffBat: v })}
              />
              <RuleSwitchRow
                label="Additional running runs allowed"
                hint="Allow running byes/overthrows on a no-ball"
                checked={rules.noBallAdditionalRunningAllowed}
                onCheckedChange={(v) => update({ noBallAdditionalRunningAllowed: v })}
              />
              <RuleSwitchRow
                label="Batter runs count in batting stats"
                hint="Off-bat runs add to batter's personal score (default: Yes)"
                checked={rules.noBallBatterRunsCountInStats}
                onCheckedChange={(v) => update({ noBallBatterRunsCountInStats: v })}
              />
              <RuleSwitchRow
                label="Free hit awarded after a no-ball"
                hint="Next legal delivery gives free-hit protection"
                checked={rules.noBallFreeHitAwarded}
                onCheckedChange={(v) => update({ noBallFreeHitAwarded: v })}
              />
              <RuleSwitchRow
                label="Counts as a legal delivery"
                hint="Default: No (no-ball must be re-bowled)"
                checked={rules.noBallCountsAsLegal}
                onCheckedChange={(v) => update({ noBallCountsAsLegal: v })}
              />
            </div>
          </div>
        )}
      </div>

      {/* B. Wide Rules */}
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('wide')}
          className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-[#161B23] transition-colors cursor-pointer"
        >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Section B
              </span>
              <Badge variant="amber">
                {rules.wideRuleMode === 'fixed_1'
                  ? '+1 Wide'
                  : rules.wideRuleMode === 'fixed_custom'
                    ? `+${rules.wideCustomPenaltyRuns} Wide`
                    : rules.wideRuleMode === 'every_2_consecutive_1'
                      ? '2nd Wide = +1'
                      : `Seq: ${rules.wideConsecutiveSequence.join('-')}`}
              </Badge>
            </div>
            <h3 className="text-sm font-semibold text-zinc-100 mt-0.5">
              Wide & Consecutive-Wide Rules
            </h3>
          </div>
          {openSection === 'wide' ? (
            <ChevronUp className="h-4 w-4 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-400" />
          )}
        </button>

        {openSection === 'wide' && (
          <div className="px-4 pb-4 pt-2 border-t border-[#1D222B] space-y-4">
            <div className="space-y-2">
              <Label className="block">Wide penalty pattern</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    { id: 'fixed_1', title: 'Standard (+1 each)', desc: 'Every wide gives +1 run' },
                    { id: 'fixed_custom', title: 'Custom fixed penalty', desc: 'Every wide gives N runs' },
                    {
                      id: 'every_2_consecutive_1',
                      title: 'Every 2 consecutive = +1',
                      desc: '1st wide 0, 2nd consecutive +1',
                    },
                    {
                      id: 'custom_sequence',
                      title: 'Custom wide sequence',
                      desc: 'Configure 1st, 2nd, 3rd, 4th... wides',
                    },
                  ] as Array<{ id: WideRuleMode; title: string; desc: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update({ wideRuleMode: opt.id })}
                    className={cn(
                      'rounded-xl border p-3 text-left transition-colors cursor-pointer',
                      rules.wideRuleMode === opt.id
                        ? 'border-emerald-500 bg-emerald-500/12'
                        : 'border-[#252C38] bg-[#0B0E12] hover:border-[#343E4F]'
                    )}
                  >
                    <p
                      className={cn(
                        'text-xs font-semibold',
                        rules.wideRuleMode === opt.id ? 'text-emerald-300' : 'text-zinc-100'
                      )}
                    >
                      {opt.title}
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {rules.wideRuleMode === 'fixed_custom' && (
              <div className="rounded-xl border border-[#232A36] bg-[#0B0E12] p-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-zinc-200">Custom runs per wide</p>
                  <p className="text-[11px] text-zinc-400">Applied to every wide bowled</p>
                </div>
                <Input
                  type="number"
                  min={0}
                  max={10}
                  value={rules.wideCustomPenaltyRuns}
                  onChange={(e) =>
                    update({
                      wideCustomPenaltyRuns: Math.max(0, parseInt(e.target.value || '0', 10)),
                    })
                  }
                  className="w-20 text-center tabular-nums"
                />
              </div>
            )}

            {rules.wideRuleMode === 'custom_sequence' && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-amber-200">
                      Consecutive Wide Sequence
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Resets to 1st wide once a legal ball or non-wide is bowled.
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="secondary" onClick={addSequenceStep}>
                    <Plus className="h-3.5 w-3.5" /> Add Step
                  </Button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {rules.wideConsecutiveSequence.map((val, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[#2A313E] bg-[#0B0E12] p-2 flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-zinc-400">
                          {idx + 1}
                          {idx === 0 ? 'st' : idx === 1 ? 'nd' : idx === 2 ? 'rd' : 'th'} wide
                        </span>
                        {rules.wideConsecutiveSequence.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSequenceStep(idx)}
                            className="text-zinc-500 hover:text-red-400 cursor-pointer"
                            aria-label={`Remove wide step ${idx + 1}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSequenceValue(idx, val - 1)}
                          className="h-8 w-8 rounded-lg bg-[#181D26] text-zinc-200 font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <span className="flex-1 text-center text-sm font-bold tabular-nums text-emerald-300">
                          +{val}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSequenceValue(idx, val + 1)}
                          className="h-8 w-8 rounded-lg bg-[#181D26] text-zinc-200 font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-zinc-300">After last configured wide:</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => update({ wideSequenceOverflow: 'repeat' })}
                      className={cn(
                        'px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer',
                        rules.wideSequenceOverflow === 'repeat'
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                          : 'border-[#2A313E] bg-[#0B0E12] text-zinc-400'
                      )}
                    >
                      Repeat Pattern
                    </button>
                    <button
                      type="button"
                      onClick={() => update({ wideSequenceOverflow: 'continue_last' })}
                      className={cn(
                        'px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer',
                        rules.wideSequenceOverflow === 'continue_last'
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                          : 'border-[#2A313E] bg-[#0B0E12] text-zinc-400'
                      )}
                    >
                      Continue Last
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Live consecutive wide preview */}
            <div className="rounded-xl border border-[#212733] bg-[#0B0E12] p-2.5">
              <p className="text-[11px] font-medium text-zinc-400 mb-1.5">
                Live preview (consecutive wides):
              </p>
              <div className="grid grid-cols-6 gap-1.5">
                {widePreview.map((runs, i) => (
                  <div
                    key={i}
                    className="rounded-lg bg-[#151A22] px-1.5 py-1 text-center border border-[#242B37]"
                  >
                    <span className="block text-[10px] text-zinc-500">W{i + 1}</span>
                    <span className="block text-xs font-bold tabular-nums text-amber-300">
                      +{runs}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <RuleSwitchRow
                label="Batters can run additional runs on a wide"
                checked={rules.wideBattersCanRunAdditional}
                onCheckedChange={(v) => update({ wideBattersCanRunAdditional: v })}
              />
              <RuleSwitchRow
                label="Additional runs added to team score"
                checked={rules.wideAdditionalRunsAddedToTeam}
                onCheckedChange={(v) => update({ wideAdditionalRunsAddedToTeam: v })}
              />
              <RuleSwitchRow
                label="Additional runs count as batter runs"
                hint="Default: No (counted under extras)"
                checked={rules.wideAdditionalRunsCountAsBatterRuns}
                onCheckedChange={(v) => update({ wideAdditionalRunsCountAsBatterRuns: v })}
              />
              <RuleSwitchRow
                label="Wide counts as a legal delivery"
                hint="Default: No"
                checked={rules.wideCountsAsLegal}
                onCheckedChange={(v) => update({ wideCountsAsLegal: v })}
              />
            </div>
          </div>
        )}
      </div>

      {/* C. Other Rules */}
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('other')}
          className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-[#161B23] transition-colors cursor-pointer"
        >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
                Section C
              </span>
              <Badge variant="secondary">{rules.maxOvers} ov</Badge>
              <Badge variant="secondary">{rules.maxWickets} wkts</Badge>
              {rules.lastManBatting && <Badge>Last Man</Badge>}
              {rules.oneTipOneHandCatch && <Badge variant="amber">1-Tip-1-Hand</Badge>}
            </div>
            <h3 className="text-sm font-semibold text-zinc-100 mt-0.5">
              Extras, Wickets & Colony Rules
            </h3>
          </div>
          {openSection === 'other' ? (
            <ChevronUp className="h-4 w-4 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-400" />
          )}
        </button>

        {openSection === 'other' && (
          <div className="px-4 pb-4 pt-2 border-t border-[#1D222B] space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <Label className="block mb-1.5">Max Overs</Label>
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={rules.maxOvers}
                  onChange={(e) =>
                    update({ maxOvers: Math.max(1, parseInt(e.target.value || '1', 10)) })
                  }
                  className="tabular-nums text-center"
                />
              </div>
              <div>
                <Label className="block mb-1.5">Max Wickets</Label>
                <Input
                  type="number"
                  min={1}
                  max={15}
                  value={rules.maxWickets}
                  onChange={(e) =>
                    update({ maxWickets: Math.max(1, parseInt(e.target.value || '1', 10)) })
                  }
                  className="tabular-nums text-center"
                />
              </div>
              <div>
                <Label className="block mb-1.5">Ov / Bowler</Label>
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={rules.maxOversPerBowler ?? ''}
                  placeholder="Any"
                  onChange={(e) =>
                    update({
                      maxOversPerBowler: e.target.value
                        ? Math.max(1, parseInt(e.target.value, 10))
                        : null,
                    })
                  }
                  className="tabular-nums text-center"
                />
              </div>
              <div>
                <Label className="block mb-1.5">Powerplay Ov</Label>
                <Input
                  type="number"
                  min={0}
                  max={20}
                  value={rules.powerplayOvers ?? ''}
                  placeholder="Off"
                  onChange={(e) =>
                    update({
                      powerplayOvers: e.target.value
                        ? Math.max(0, parseInt(e.target.value, 10))
                        : null,
                    })
                  }
                  className="tabular-nums text-center"
                />
              </div>
            </div>

            <div>
              <Label className="block mb-1.5">Run-out Rule</Label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'standard', label: 'Standard' },
                    { id: 'strict_crease', label: 'Strict Crease' },
                    { id: 'non_striker_warning', label: 'Mankad Warn' },
                  ] as const
                ).map((ro) => (
                  <button
                    key={ro.id}
                    type="button"
                    onClick={() => update({ runOutRule: ro.id })}
                    className={cn(
                      'h-9 rounded-xl border text-xs font-semibold cursor-pointer',
                      rules.runOutRule === ro.id
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-[#272E3B] bg-[#0B0E12] text-zinc-400'
                    )}
                  >
                    {ro.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <RuleSwitchRow
                label="Last man batting enabled"
                hint={`Allows the final batter to bat solo (sets max wickets to ${playersPerTeam})`}
                checked={rules.lastManBatting}
                onCheckedChange={(v) =>
                  update({
                    lastManBatting: v,
                    maxWickets: v ? playersPerTeam : Math.max(1, playersPerTeam - 1),
                  })
                }
              />
              <RuleSwitchRow
                label="One-tip one-hand catch"
                hint="Classic colony rule: one bounce caught cleanly in one hand is out"
                checked={rules.oneTipOneHandCatch}
                onCheckedChange={(v) => update({ oneTipOneHandCatch: v })}
              />
              <RuleSwitchRow
                label="Byes enabled"
                checked={rules.byesEnabled}
                onCheckedChange={(v) => update({ byesEnabled: v })}
              />
              <RuleSwitchRow
                label="Leg byes enabled"
                checked={rules.legByesEnabled}
                onCheckedChange={(v) => update({ legByesEnabled: v })}
              />
              <RuleSwitchRow
                label="Free hit carries over on wide / no-ball"
                checked={rules.freeHitCarriesOverOnExtras}
                onCheckedChange={(v) => update({ freeHitCarriesOverOnExtras: v })}
              />
              <RuleSwitchRow
                label="Overthrow runs allowed"
                checked={rules.overthrowRunsAllowed}
                onCheckedChange={(v) => update({ overthrowRunsAllowed: v })}
              />
              <RuleSwitchRow
                label="Penalty runs allowed"
                checked={rules.penaltyRunsAllowed}
                onCheckedChange={(v) => update({ penaltyRunsAllowed: v })}
              />
              <RuleSwitchRow
                label="Retired hurt allowed"
                checked={rules.retiredHurtAllowed}
                onCheckedChange={(v) => update({ retiredHurtAllowed: v })}
              />
              <RuleSwitchRow
                label="Retired out allowed"
                checked={rules.retiredOutAllowed}
                onCheckedChange={(v) => update({ retiredOutAllowed: v })}
              />
            </div>

            {/* Custom Colony Rules */}
            <div className="rounded-xl border border-[#222834] bg-[#0B0E12] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                Custom Colony Rules
              </div>
              {rules.customRules.map((cr) => (
                <div
                  key={cr.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-[#1E242E] bg-[#12161D] p-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-100">{cr.title}</p>
                    {cr.description && (
                      <p className="text-[11px] text-zinc-400 mt-0.5">{cr.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Switch
                      checked={cr.enabled}
                      onCheckedChange={(v) =>
                        update({
                          customRules: rules.customRules.map((x) =>
                            x.id === cr.id ? { ...x, enabled: v } : x
                          ),
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        update({
                          customRules: rules.customRules.filter((x) => x.id !== cr.id),
                        })
                      }
                      className="text-zinc-500 hover:text-red-400 cursor-pointer"
                      aria-label="Delete custom rule"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <Input
                  placeholder="Rule title (e.g. Wall = 4 runs)"
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value)}
                />
                <div className="flex gap-2">
                  <Input
                    placeholder="Details (optional)"
                    value={newRuleDesc}
                    onChange={(e) => setNewRuleDesc(e.target.value)}
                  />
                  <Button type="button" size="sm" variant="secondary" onClick={addCustomRule}>
                    Add
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function MatchRulesSummaryCard({ rules }: { rules: MatchRules }) {
  const sections = buildRulesSummary(rules);
  return (
    <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <h4 className="text-sm font-semibold text-zinc-100">Match Rules Summary</h4>
        </div>
        {!rules.rulesConfirmed && (
          <Badge variant="amber" className="gap-1">
            <AlertCircle className="h-3 w-3" /> Review before start
          </Badge>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {sections.map((sec) => (
          <div key={sec.category} className="rounded-xl border border-[#1E242E] bg-[#0B0E12] p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 mb-1.5">
              {sec.category}
            </p>
            <ul className="space-y-1 text-xs text-zinc-300">
              {sec.items.map((item, idx) => (
                <li key={idx} className="leading-snug">
                  • {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
