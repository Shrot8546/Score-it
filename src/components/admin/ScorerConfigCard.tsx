'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Sliders,
  UserCog,
} from 'lucide-react';
import type { ScorerConfig, ScorerPermissionsConfig } from '@/types/cricket';
import { isAuthorizedScorerRole } from '@/lib/cricket/permissions';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const PERM_ITEMS: Array<{
  key: keyof ScorerPermissionsConfig;
  label: string;
}> = [
  { key: 'canScoreLive', label: 'Score Deliveries' },
  { key: 'canEditDeliveries', label: 'Edit / Undo Balls' },
  { key: 'canChangeRulesMidMatch', label: 'Mid-Match Rules' },
  { key: 'canEndInnings', label: 'End Innings / SO' },
];

export function ScorerConfigCard() {
  const { state, scorerConfig, updateScorerConfig } = useAppStore();
  const [draftOverride, setDraftOverride] = useState<ScorerConfig | null>(null);
  const draft = draftOverride ?? scorerConfig;
  const [teamSlotsExpanded, setTeamSlotsExpanded] = useState<boolean | null>(null);
  const showTeamSlots =
    teamSlotsExpanded ??
    Boolean(draft.defaultTeamAScorerProfileId || draft.defaultTeamBScorerProfileId);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const updateDraft = (updater: (prev: ScorerConfig) => ScorerConfig) => {
    setDraftOverride((prev) => updater(prev ?? scorerConfig));
  };

  const authorizedProfiles = useMemo(
    () =>
      state.profiles
        .filter((p) => isAuthorizedScorerRole(p))
        .sort((a, b) => (a.role === 'admin' ? -1 : b.role === 'admin' ? 1 : a.fullName.localeCompare(b.fullName))),
    [state.profiles]
  );

  const hasValidSelection = Boolean(
    draft.defaultScorerProfileId ||
      draft.defaultTeamAScorerProfileId ||
      draft.defaultTeamBScorerProfileId
  );

  const handleSave = async () => {
    setSaving(true);
    setMsg(null);
    setErr(null);
    const res = await updateScorerConfig(draft);
    setSaving(false);
    if (!res.ok) {
      setErr(res.error ?? 'Failed to save scorer config.');
    } else {
      setDraftOverride(null);
      setMsg('Scorer config saved.');
    }
  };

  return (
    <div id="scorer-config" className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserCog className="h-4 w-4 text-emerald-600" />
          <span className="text-xs font-bold text-black">Default Scorer &amp; Permissions</span>
        </div>
        <Badge variant="outline" className="text-[10px]">
          {authorizedProfiles.length} Authorized
        </Badge>
      </div>

      {!hasValidSelection && draft.requireConfiguredScorer && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-2 text-[11px] font-medium text-red-600">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Select a default Scorer or Admin below so matches can be created.</span>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="default-scorer-select" className="text-[11px] font-semibold text-zinc-700">
            Default Match Scorer
          </label>
          <select
            id="default-scorer-select"
            value={draft.defaultScorerProfileId ?? ''}
            onChange={(e) => {
              setMsg(null);
              setErr(null);
              updateDraft((prev) => ({
                ...prev,
                defaultScorerProfileId: e.target.value || null,
              }));
            }}
            className="h-8 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-black max-w-[190px]"
          >
            <option value="">Select scorer...</option>
            {authorizedProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.role})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setTeamSlotsExpanded(!showTeamSlots)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 hover:text-black cursor-pointer"
        >
          {showTeamSlots ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          Per-Team Defaults (Optional)
        </button>

        {showTeamSlots && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <select
              aria-label="Team A Default Scorer"
              value={draft.defaultTeamAScorerProfileId ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  defaultTeamAScorerProfileId: e.target.value || null,
                }))
              }
              className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-black"
            >
              <option value="">Team A: None</option>
              {authorizedProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  A: {p.fullName}
                </option>
              ))}
            </select>
            <select
              aria-label="Team B Default Scorer"
              value={draft.defaultTeamBScorerProfileId ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  defaultTeamBScorerProfileId: e.target.value || null,
                }))
              }
              className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-black"
            >
              <option value="">Team B: None</option>
              {authorizedProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  B: {p.fullName}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Granular Scorer Permissions */}
      <div className="space-y-1.5 pt-1 border-t border-zinc-200">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-700">
          <Sliders className="h-3 w-3 text-violet-600" /> Scorer Capabilities
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {PERM_ITEMS.map((item) => {
            const active = draft.permissions[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setMsg(null);
                  updateDraft((prev) => ({
                    ...prev,
                    permissions: {
                      ...prev.permissions,
                      [item.key]: !active,
                    },
                  }));
                }}
                className={cn(
                  'flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer',
                  active
                    ? 'border-black bg-white text-black'
                    : 'border-zinc-200 bg-zinc-100/70 text-zinc-500'
                )}
              >
                <span className="truncate">{item.label}</span>
                {active && <Check className="h-3 w-3 text-emerald-600 shrink-0 ml-1" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <label className="flex items-center gap-1.5 text-[11px] text-zinc-600 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.requireConfiguredScorer}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, requireConfiguredScorer: e.target.checked }))
            }
            className="h-3.5 w-3.5 accent-black rounded"
          />
          <span>Require scorer before match start</span>
        </label>

        <Button type="button" size="sm" onClick={() => void handleSave()} disabled={saving}>
          {saving ? 'Saving...' : 'Save Config'}
        </Button>
      </div>

      {err && <p className="text-[11px] font-medium text-red-600">{err}</p>}
      {msg && <p className="text-[11px] font-medium text-zinc-800">{msg}</p>}
    </div>
  );
}
