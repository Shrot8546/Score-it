'use client';

import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  ShieldCheck,
  AlertCircle,
  Sparkles,
  Zap,
  RefreshCw,
} from 'lucide-react';
import type { LastManMode, MatchRules, WideRuleMode } from '@/types/cricket';
import { buildRulesSummary, getLastManMode, previewWideSequence } from '@/lib/cricket/rules';
import { cn, generateId } from '@/lib/utils';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface MatchRulesConfiguratorProps {
  rules: MatchRules;
  playersPerTeam: number;
  teamAName?: string;
  teamBName?: string;
  onChange: (next: MatchRules) => void;
}

function RuleSwitchRow({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-zinc-100 last:border-b-0">
      <p className="text-xs font-medium text-zinc-900">{label}</p>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

export function MatchRulesConfigurator({
  rules,
  playersPerTeam,
  teamAName,
  teamBName,
  onChange,
}: MatchRulesConfiguratorProps) {
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleDesc, setNewRuleDesc] = useState('');

  const lmMode = getLastManMode(rules);
  const lmTeamALabel = teamAName?.trim() || 'Team A';
  const lmTeamBLabel = teamBName?.trim() || 'Team B';

  const setLastManStanding = (mode: LastManMode) => {
    onChange({
      ...rules,
      lastManMode: mode,
      lastManBatting: mode !== 'off',
      maxWickets:
        mode === 'both' ? Math.max(1, playersPerTeam) : Math.max(1, playersPerTeam - 1),
    });
  };

  const update = (patch: Partial<MatchRules>) => {
    onChange({ ...rules, ...patch });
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
    <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 space-y-3">
      {/* Compact Active Rule Summary Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="amber">+{rules.noBallPenaltyRuns} NB</Badge>
        {rules.noBallFreeHitAwarded && <Badge variant="indigo">Free Hit</Badge>}
        <Badge variant="sky">
          {rules.wideRuleMode === 'fixed_1'
            ? '+1 Wd'
            : rules.wideRuleMode === 'fixed_custom'
              ? `+${rules.wideCustomPenaltyRuns} Wd`
              : rules.wideRuleMode === 'every_2_consecutive_1'
                ? '2nd Wd +1'
                : `Wd ${rules.wideConsecutiveSequence.join('-')}`}
        </Badge>
        {lmMode !== 'off' && (
          <Badge variant="emerald">
            Last Man:{' '}
            {lmMode === 'both' ? 'Both' : lmMode === 'team_a' ? lmTeamALabel : lmTeamBLabel}
          </Badge>
        )}
        {rules.oneTipOneHandCatch && <Badge variant="violet">1-Tip-1-Hand</Badge>}
      </div>

      {/* Categorized Rule Tabs */}
      <Tabs defaultValue="wide">
        <TabsList>
          <TabsTrigger value="no_ball">
            <Zap className="h-3.5 w-3.5 text-amber-500" />
            <span>No-Ball</span>
          </TabsTrigger>
          <TabsTrigger value="wide">
            <RefreshCw className="h-3.5 w-3.5 text-sky-500" />
            <span>Wide</span>
          </TabsTrigger>
          <TabsTrigger value="other">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Colony</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: NO-BALL */}
        <TabsContent value="no_ball" className="space-y-3">
          <div>
            <Label className="block mb-1.5 text-[11px]">Penalty Runs</Label>
            <div className="grid grid-cols-3 gap-2">
              {[1, 2].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => update({ noBallPenaltyRuns: val })}
                  className={cn(
                    'h-9 rounded-xl border text-xs font-bold transition-colors cursor-pointer',
                    rules.noBallPenaltyRuns === val
                      ? 'border-black bg-black text-white'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700'
                  )}
                >
                  +{val} Run{val > 1 ? 's' : ''}
                </button>
              ))}
              <Input
                type="number"
                min={0}
                max={10}
                value={rules.noBallPenaltyRuns}
                onChange={(e) =>
                  update({ noBallPenaltyRuns: Math.max(0, parseInt(e.target.value || '0', 10)) })
                }
                className="h-9 text-center tabular-nums"
                aria-label="Custom no-ball penalty"
              />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-1">
            <RuleSwitchRow
              label="Runs off bat allowed"
              checked={rules.noBallBatterCanScoreOffBat}
              onCheckedChange={(v) => update({ noBallBatterCanScoreOffBat: v })}
            />
            <RuleSwitchRow
              label="Additional running runs"
              checked={rules.noBallAdditionalRunningAllowed}
              onCheckedChange={(v) => update({ noBallAdditionalRunningAllowed: v })}
            />
            <RuleSwitchRow
              label="Count in batter stats"
              checked={rules.noBallBatterRunsCountInStats}
              onCheckedChange={(v) => update({ noBallBatterRunsCountInStats: v })}
            />
            <RuleSwitchRow
              label="Free Hit next ball"
              checked={rules.noBallFreeHitAwarded}
              onCheckedChange={(v) => update({ noBallFreeHitAwarded: v })}
            />
            <RuleSwitchRow
              label="Counts as legal ball"
              checked={rules.noBallCountsAsLegal}
              onCheckedChange={(v) => update({ noBallCountsAsLegal: v })}
            />
          </div>
        </TabsContent>

        {/* TAB 2: WIDE */}
        <TabsContent value="wide" className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'fixed_1', title: '+1 Each' },
                { id: 'fixed_custom', title: 'Custom +N' },
                { id: 'every_2_consecutive_1', title: '2nd Consec +1' },
                { id: 'custom_sequence', title: 'Custom Pattern' },
              ] as Array<{ id: WideRuleMode; title: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => update({ wideRuleMode: opt.id })}
                className={cn(
                  'h-9 rounded-xl border px-3 text-xs font-bold transition-colors cursor-pointer',
                  rules.wideRuleMode === opt.id
                    ? 'border-black bg-black text-white'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300'
                )}
              >
                {opt.title}
              </button>
            ))}
          </div>

          {rules.wideRuleMode === 'fixed_custom' && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-800">Runs / Wide</span>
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
                className="w-20 h-8 text-center tabular-nums"
              />
            </div>
          )}

          {rules.wideRuleMode === 'custom_sequence' && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-black">Consecutive Sequence</span>
                <Button type="button" size="sm" variant="outline" onClick={addSequenceStep} className="h-7">
                  <Plus className="h-3 w-3" /> Step
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {rules.wideConsecutiveSequence.map((val, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-zinc-200 bg-white p-1.5 flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-500">
                      <span>W#{idx + 1}</span>
                      {rules.wideConsecutiveSequence.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSequenceStep(idx)}
                          className="text-zinc-400 hover:text-red-600 cursor-pointer"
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
                        className="h-6 w-6 rounded bg-zinc-100 text-xs font-bold cursor-pointer"
                      >
                        -
                      </button>
                      <span className="flex-1 text-center text-xs font-bold tabular-nums">
                        +{val}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSequenceValue(idx, val + 1)}
                        className="h-6 w-6 rounded bg-zinc-100 text-xs font-bold cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => update({ wideSequenceOverflow: 'repeat' })}
                  className={cn(
                    'h-7 rounded-lg border text-[11px] font-semibold cursor-pointer',
                    rules.wideSequenceOverflow === 'repeat'
                      ? 'border-black bg-black text-white'
                      : 'border-zinc-200 bg-white text-zinc-600'
                  )}
                >
                  Repeat Pattern
                </button>
                <button
                  type="button"
                  onClick={() => update({ wideSequenceOverflow: 'continue_last' })}
                  className={cn(
                    'h-7 rounded-lg border text-[11px] font-semibold cursor-pointer',
                    rules.wideSequenceOverflow === 'continue_last'
                      ? 'border-black bg-black text-white'
                      : 'border-zinc-200 bg-white text-zinc-600'
                  )}
                >
                  Hold Last
                </button>
              </div>
            </div>
          )}

          {/* Compact Preview Strip */}
          <div className="grid grid-cols-6 gap-1">
            {widePreview.map((runs, i) => (
              <div
                key={i}
                className="rounded-lg bg-amber-50/70 py-1 text-center border border-amber-200/80"
              >
                <span className="block text-[9px] text-amber-800/80">W{i + 1}</span>
                <span className="block text-[11px] font-bold tabular-nums text-black">+{runs}</span>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-1">
            <RuleSwitchRow
              label="Extra running on wide"
              checked={rules.wideBattersCanRunAdditional}
              onCheckedChange={(v) => update({ wideBattersCanRunAdditional: v })}
            />
            <RuleSwitchRow
              label="Add extras to team score"
              checked={rules.wideAdditionalRunsAddedToTeam}
              onCheckedChange={(v) => update({ wideAdditionalRunsAddedToTeam: v })}
            />
            <RuleSwitchRow
              label="Count extras as batter runs"
              checked={rules.wideAdditionalRunsCountAsBatterRuns}
              onCheckedChange={(v) => update({ wideAdditionalRunsCountAsBatterRuns: v })}
            />
            <RuleSwitchRow
              label="Counts as legal ball"
              checked={rules.wideCountsAsLegal}
              onCheckedChange={(v) => update({ wideCountsAsLegal: v })}
            />
          </div>
        </TabsContent>

        {/* TAB 3: COLONY & LIMITS */}
        <TabsContent value="other" className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="block mb-1 text-[11px]">Ov / Bowler</Label>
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
                className="h-9 tabular-nums text-center"
              />
            </div>
            <div>
              <Label className="block mb-1 text-[11px]">Powerplay Ov</Label>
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
                className="h-9 tabular-nums text-center"
              />
            </div>
          </div>

          <div>
            <Label className="block mb-1 text-[11px]">Last Man Standing</Label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'off', label: 'Off' },
                  { id: 'both', label: 'Both Teams' },
                  { id: 'single', label: 'Single Team' },
                ] as const
              ).map((opt) => {
                const selected =
                  opt.id === 'single'
                    ? lmMode === 'team_a' || lmMode === 'team_b'
                    : lmMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setLastManStanding(
                        opt.id === 'single'
                          ? lmMode === 'team_b'
                            ? 'team_b'
                            : 'team_a'
                          : opt.id
                      )
                    }
                    className={cn(
                      'h-8 rounded-lg border text-xs font-semibold cursor-pointer',
                      selected
                        ? 'border-black bg-black text-white'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700'
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {(lmMode === 'team_a' || lmMode === 'team_b') && (
              <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                {(
                  [
                    { id: 'team_a', label: lmTeamALabel },
                    { id: 'team_b', label: lmTeamBLabel },
                  ] as const
                ).map((sideOpt) => (
                  <button
                    key={sideOpt.id}
                    type="button"
                    onClick={() => setLastManStanding(sideOpt.id)}
                    className={cn(
                      'h-8 rounded-lg border text-xs font-semibold truncate px-2 cursor-pointer',
                      lmMode === sideOpt.id
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-zinc-200 bg-white text-zinc-600'
                    )}
                  >
                    {sideOpt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <Label className="block mb-1 text-[11px]">Run-Out</Label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'standard', label: 'Standard' },
                  { id: 'strict_crease', label: 'Strict' },
                  { id: 'non_striker_warning', label: 'Mankad Warn' },
                ] as const
              ).map((ro) => (
                <button
                  key={ro.id}
                  type="button"
                  onClick={() => update({ runOutRule: ro.id })}
                  className={cn(
                    'h-8 rounded-lg border text-xs font-semibold cursor-pointer',
                    rules.runOutRule === ro.id
                      ? 'border-black bg-black text-white'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                  )}
                >
                  {ro.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-1">
            <RuleSwitchRow
              label="Shot direction tracking"
              checked={rules.shotDirectionEnabled !== false}
              onCheckedChange={(v) => update({ shotDirectionEnabled: v })}
            />
            <RuleSwitchRow
              label="1-Tip 1-Hand Catch"
              checked={rules.oneTipOneHandCatch}
              onCheckedChange={(v) => update({ oneTipOneHandCatch: v })}
            />
            <RuleSwitchRow
              label="Byes"
              checked={rules.byesEnabled}
              onCheckedChange={(v) => update({ byesEnabled: v })}
            />
            <RuleSwitchRow
              label="Leg Byes"
              checked={rules.legByesEnabled}
              onCheckedChange={(v) => update({ legByesEnabled: v })}
            />
            <RuleSwitchRow
              label="Free Hit carries on extra"
              checked={rules.freeHitCarriesOverOnExtras}
              onCheckedChange={(v) => update({ freeHitCarriesOverOnExtras: v })}
            />
            <RuleSwitchRow
              label="Overthrows"
              checked={rules.overthrowRunsAllowed}
              onCheckedChange={(v) => update({ overthrowRunsAllowed: v })}
            />
            <RuleSwitchRow
              label="Penalty runs"
              checked={rules.penaltyRunsAllowed}
              onCheckedChange={(v) => update({ penaltyRunsAllowed: v })}
            />
            <RuleSwitchRow
              label="Retired hurt"
              checked={rules.retiredHurtAllowed}
              onCheckedChange={(v) => update({ retiredHurtAllowed: v })}
            />
            <RuleSwitchRow
              label="Retired out"
              checked={rules.retiredOutAllowed}
              onCheckedChange={(v) => update({ retiredOutAllowed: v })}
            />
          </div>

          {/* Custom Rules */}
          <div className="rounded-xl border border-violet-200/80 bg-violet-50/40 p-2.5 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-black">
              <Sparkles className="h-3.5 w-3.5 text-violet-600" />
              <span>Custom Rules</span>
            </div>
            {rules.customRules.map((cr) => (
              <div
                key={cr.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5"
              >
                <span className="text-xs font-medium text-zinc-900 truncate">
                  {cr.title}
                  {cr.description ? ` — ${cr.description}` : ''}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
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
                    className="text-zinc-400 hover:text-red-600 cursor-pointer"
                    aria-label="Delete custom rule"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
            <div className="flex gap-1.5">
              <Input
                placeholder="e.g. Wall = 4"
                value={newRuleTitle}
                onChange={(e) => setNewRuleTitle(e.target.value)}
                className="h-8 text-xs bg-white"
              />
              <Button type="button" size="sm" variant="secondary" onClick={addCustomRule} className="h-8">
                Add
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function MatchRulesSummaryCard({ rules }: { rules: MatchRules }) {
  const sections = buildRulesSummary(rules);
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <h4 className="text-xs font-bold text-black">Rules Summary</h4>
        </div>
        {!rules.rulesConfirmed && (
          <Badge variant="amber" className="gap-1 text-[10px]">
            <AlertCircle className="h-3 w-3" /> Unconfirmed
          </Badge>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {sections.map((sec, idx) => (
          <div
            key={sec.category}
            className={cn(
              'rounded-lg border p-2.5',
              idx === 0
                ? 'border-amber-200/80 bg-amber-50/40'
                : idx === 1
                  ? 'border-sky-200/80 bg-sky-50/40'
                  : 'border-emerald-200/80 bg-emerald-50/40'
            )}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-700 mb-1">
              {sec.category}
            </p>
            <ul className="space-y-0.5 text-[11px] text-zinc-700">
              {sec.items.map((item, i) => (
                <li key={i} className="leading-snug">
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
