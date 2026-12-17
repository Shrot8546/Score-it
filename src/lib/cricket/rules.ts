import type { MatchFormat, MatchRules, RuleChangeFieldDiff } from '@/types/cricket';
import { generateId } from '@/lib/utils';

export const FORMAT_OVERS: Record<Exclude<MatchFormat, 'CUSTOM'>, number> = {
  T10: 10,
  T12: 12,
  T15: 15,
  T20: 20,
};

export function createDefaultMatchRules(
  matchId: string,
  overs: number = 10,
  playersPerTeam: number = 8,
  lastManBatting: boolean = false,
  shotDirectionEnabled: boolean = true
): MatchRules {
  const maxWickets = lastManBatting
    ? Math.max(1, playersPerTeam)
    : Math.max(1, playersPerTeam - 1);

  return {
    id: generateId(),
    matchId,
    // A. No-Ball Rules
    noBallPenaltyRuns: 1,
    noBallBatterCanScoreOffBat: true,
    noBallAdditionalRunningAllowed: true,
    noBallBatterRunsCountInStats: true,
    noBallFreeHitAwarded: true,
    noBallCountsAsLegal: false,
    // B. Wide Rules
    wideRuleMode: 'fixed_1',
    wideCustomPenaltyRuns: 1,
    wideConsecutiveSequence: [1, 1, 0, 1],
    wideSequenceOverflow: 'repeat',
    wideBattersCanRunAdditional: true,
    wideAdditionalRunsAddedToTeam: true,
    wideAdditionalRunsCountAsBatterRuns: false,
    wideCountsAsLegal: false,
    // C. Other Rules
    byesEnabled: true,
    legByesEnabled: true,
    runOutRule: 'standard',
    retiredHurtAllowed: true,
    retiredOutAllowed: true,
    maxWickets,
    maxOvers: overs,
    maxOversPerBowler: Math.max(2, Math.ceil(overs / 4)),
    powerplayOvers: null,
    freeHitCarriesOverOnExtras: true,
    overthrowRunsAllowed: true,
    penaltyRunsAllowed: true,
    lastManBatting,
    lastManMode: lastManBatting ? 'both' : 'off',
    oneTipOneHandCatch: false,
    shotDirectionEnabled,
    customRules: [],
    rulesConfirmed: false,
  };
}

/**
 * Resolve the wide penalty runs for the Nth consecutive wide (1-indexed).
 * Example: sequence [1, 1, 0, 1]
 *   seq 1 -> +1
 *   seq 2 -> +1
 *   seq 3 -> +0
 *   seq 4 -> +1
 *   seq 5 -> if 'repeat' -> index 0 (+1); if 'continue_last' -> index 3 (+1)
 */
export function resolveWidePenalty(consecutiveWideNumber: number, rules: MatchRules): number {
  const n = Math.max(1, Math.floor(consecutiveWideNumber));
  switch (rules.wideRuleMode) {
    case 'fixed_1':
      return 1;
    case 'fixed_custom':
      return Math.max(0, rules.wideCustomPenaltyRuns);
    case 'every_2_consecutive_1':
      return n % 2 === 0 ? 1 : 0;
    case 'custom_sequence': {
      const seq = rules.wideConsecutiveSequence.length > 0 ? rules.wideConsecutiveSequence : [1];
      const idx = n - 1;
      if (idx < seq.length) {
        return Math.max(0, seq[idx]);
      }
      if (rules.wideSequenceOverflow === 'repeat') {
        return Math.max(0, seq[idx % seq.length]);
      }
      return Math.max(0, seq[seq.length - 1]);
    }
    default:
      return 1;
  }
}

export function previewWideSequence(rules: MatchRules, length: number = 6): number[] {
  return Array.from({ length }, (_, idx) => resolveWidePenalty(idx + 1, rules));
}

export interface RuleSummarySection {
  category: string;
  items: string[];
}

export function getLastManMode(
  rules: Pick<MatchRules, 'lastManBatting' | 'lastManMode'>
): 'off' | 'both' | 'team_a' | 'team_b' {
  if (rules.lastManMode) return rules.lastManMode;
  return rules.lastManBatting ? 'both' : 'off';
}

export function isLastManAllowedForTeam(
  rules: Pick<MatchRules, 'lastManBatting' | 'lastManMode'>,
  battingTeamSide: 'A' | 'B' | null | undefined
): boolean {
  const mode = getLastManMode(rules);
  if (mode === 'off') return false;
  if (mode === 'both') return true;
  if (mode === 'team_a') return battingTeamSide === 'A';
  if (mode === 'team_b') return battingTeamSide === 'B';
  return false;
}

export function resolveRulesForBattingTeam(
  rules: MatchRules,
  battingTeamSide: 'A' | 'B' | null | undefined,
  battingSquadCount?: number
): MatchRules {
  const mode = getLastManMode(rules);
  if (mode === 'off' || mode === 'both') return rules;
  const allowed = isLastManAllowedForTeam(rules, battingTeamSide);
  const fallbackTeamSize =
    battingSquadCount && battingSquadCount > 0 ? battingSquadCount : Math.max(2, rules.maxWickets + 1);
  return {
    ...rules,
    lastManBatting: allowed,
    maxWickets: allowed ? fallbackTeamSize : Math.max(1, fallbackTeamSize - 1),
  };
}

export function buildRulesSummary(rules: MatchRules): RuleSummarySection[] {
  const lmMode = getLastManMode(rules);
  const lmLabel =
    lmMode === 'both'
      ? 'Both Teams'
      : lmMode === 'team_a'
        ? 'Single Team (Team A)'
        : lmMode === 'team_b'
          ? 'Single Team (Team B)'
          : 'Off';
  const wideDesc = (() => {
    switch (rules.wideRuleMode) {
      case 'fixed_1':
        return 'Every wide = +1 run';
      case 'fixed_custom':
        return `Every wide = +${rules.wideCustomPenaltyRuns} runs`;
      case 'every_2_consecutive_1':
        return 'Every 2nd consecutive wide = +1 run (1st=0, 2nd=+1, 3rd=0, 4th=+1)';
      case 'custom_sequence': {
        const preview = rules.wideConsecutiveSequence.map((v, i) => `#${i + 1}: +${v}`).join(', ');
        const overflow = rules.wideSequenceOverflow === 'repeat' ? 'repeats' : 'holds last value';
        return `Custom sequence (${preview}; then ${overflow})`;
      }
    }
  })();

  return [
    {
      category: 'No-Ball Rules',
      items: [
        `Penalty: +${rules.noBallPenaltyRuns} run${rules.noBallPenaltyRuns === 1 ? '' : 's'}`,
        `Runs off bat: ${rules.noBallBatterCanScoreOffBat ? 'Allowed' : 'Disabled'}${
          rules.noBallBatterCanScoreOffBat
            ? rules.noBallBatterRunsCountInStats
              ? ' (counts in batter stats)'
              : ' (team extras only)'
            : ''
        }`,
        `Additional running runs: ${rules.noBallAdditionalRunningAllowed ? 'Allowed' : 'No'}`,
        `Free hit awarded: ${rules.noBallFreeHitAwarded ? 'Yes' : 'No'}`,
        `Counts as legal delivery: ${rules.noBallCountsAsLegal ? 'Yes' : 'No'}`,
      ],
    },
    {
      category: 'Wide Rules',
      items: [
        wideDesc,
        `Additional running runs: ${
          rules.wideBattersCanRunAdditional
            ? `Allowed (${rules.wideAdditionalRunsAddedToTeam ? 'added to team' : 'not added'}${
                rules.wideAdditionalRunsCountAsBatterRuns ? ', counts as batter runs' : ', as extras'
              })`
            : 'Not allowed'
        }`,
        `Counts as legal delivery: ${rules.wideCountsAsLegal ? 'Yes' : 'No'}`,
      ],
    },
    {
      category: 'Match & Colony Rules',
      items: [
        `Overs: ${rules.maxOvers}${rules.maxOversPerBowler ? ` • Max ${rules.maxOversPerBowler} ov/bowler` : ''}${rules.powerplayOvers ? ` • PP: ${rules.powerplayOvers} ov` : ''}`,
        `Last Man Standing: ${lmLabel}`,
        `Byes: ${rules.byesEnabled ? 'ON' : 'OFF'} • Leg Byes: ${rules.legByesEnabled ? 'ON' : 'OFF'}`,
        `Overthrows: ${rules.overthrowRunsAllowed ? 'ON' : 'OFF'} • Penalty Runs: ${rules.penaltyRunsAllowed ? 'ON' : 'OFF'}`,
        `Retired Hurt: ${rules.retiredHurtAllowed ? 'Allowed' : 'No'} • Retired Out: ${rules.retiredOutAllowed ? 'Allowed' : 'No'}`,
        `One-Tip-One-Hand Catch: ${rules.oneTipOneHandCatch ? 'Enabled' : 'Disabled'}`,
        `Shot Direction: ${rules.shotDirectionEnabled !== false ? 'ON' : 'OFF'}`,
        ...rules.customRules
          .filter((r) => r.enabled)
          .map((r) => `${r.title}${r.description ? `: ${r.description}` : ''}`),
      ],
    },
  ];
}

const SYS_LAST_MAN_MARKER = '__sys_last_man_mode__';
const SYS_SHOT_DIR_OFF_MARKER = '__sys_shot_dir_off__';

/**
 * Serialize system rule markers into custom_rules JSONB without requiring schema alterations.
 */
export function encodeCustomRulesForDb(
  rules: Pick<MatchRules, 'customRules' | 'lastManMode' | 'shotDirectionEnabled'>
): MatchRules['customRules'] {
  const base = rules.customRules.filter(
    (r) => r.id !== SYS_LAST_MAN_MARKER && r.id !== SYS_SHOT_DIR_OFF_MARKER
  );
  if (rules.lastManMode === 'team_a' || rules.lastManMode === 'team_b') {
    base.push({ id: SYS_LAST_MAN_MARKER, title: rules.lastManMode, description: '', enabled: true });
  }
  if (rules.shotDirectionEnabled === false) {
    base.push({ id: SYS_SHOT_DIR_OFF_MARKER, title: 'off', description: '', enabled: true });
  }
  return base;
}

/**
 * Decode custom_rules JSONB markers back into typed MatchRules fields.
 */
export function decodeCustomRulesFromDb(rawCustomRules: MatchRules['customRules']) {
  const sysLmMarker = rawCustomRules.find((item) => item?.id === SYS_LAST_MAN_MARKER);
  const decodedLastManMode: 'team_a' | 'team_b' | undefined =
    sysLmMarker?.title === 'team_a' || sysLmMarker?.title === 'team_b'
      ? sysLmMarker.title
      : undefined;
  const shotDirOff = rawCustomRules.some((item) => item?.id === SYS_SHOT_DIR_OFF_MARKER);
  const visibleCustomRules = rawCustomRules.filter(
    (item) => item?.id !== SYS_LAST_MAN_MARKER && item?.id !== SYS_SHOT_DIR_OFF_MARKER
  );
  return {
    decodedLastManMode,
    shotDirectionEnabled: !shotDirOff,
    visibleCustomRules,
  };
}

export function diffMatchRules(prev: MatchRules, next: MatchRules): RuleChangeFieldDiff[] {
  const fields: Array<{ key: keyof MatchRules; label: string }> = [
    { key: 'maxOvers', label: 'Total Overs' },
    { key: 'maxWickets', label: 'Max Wickets' },
    { key: 'maxOversPerBowler', label: 'Overs Per Bowler' },
    { key: 'powerplayOvers', label: 'Powerplay Overs' },
    { key: 'noBallPenaltyRuns', label: 'No-Ball Penalty' },
    { key: 'noBallFreeHitAwarded', label: 'No-Ball Free Hit' },
    { key: 'noBallBatterCanScoreOffBat', label: 'NB Runs Off Bat' },
    { key: 'wideRuleMode', label: 'Wide Penalty Mode' },
    { key: 'wideCustomPenaltyRuns', label: 'Wide Custom Penalty' },
    { key: 'wideConsecutiveSequence', label: 'Wide Consecutive Sequence' },
    { key: 'wideSequenceOverflow', label: 'Wide Sequence Overflow' },
    { key: 'freeHitCarriesOverOnExtras', label: 'Free Hit Carries Over' },
    { key: 'byesEnabled', label: 'Byes Enabled' },
    { key: 'legByesEnabled', label: 'Leg Byes Enabled' },
    { key: 'lastManBatting', label: 'Last Man Batting' },
    { key: 'lastManMode', label: 'Last Man Standing' },
    { key: 'oneTipOneHandCatch', label: 'One-Tip-One-Hand Catch' },
    { key: 'shotDirectionEnabled', label: 'Shot Direction' },
    { key: 'customRules', label: 'Custom Colony Rules' },
  ];

  const fmt = (v: unknown, key?: keyof MatchRules): string => {
    if (key === 'shotDirectionEnabled') return v === false ? 'OFF' : 'ON';
    if (v === null || v === undefined) return 'None';
    if (typeof v === 'boolean') return v ? 'ON' : 'OFF';
    if (Array.isArray(v)) {
      if (v.length === 0) return 'None';
      if (typeof v[0] === 'number') return `[${v.join(', ')}]`;
      return `${v.length} rule(s)`;
    }
    return String(v);
  };

  const diffs: RuleChangeFieldDiff[] = [];
  for (const f of fields) {
    const pVal = fmt(prev[f.key], f.key);
    const nVal = fmt(next[f.key], f.key);
    if (pVal !== nVal) {
      diffs.push({
        field: String(f.key),
        label: f.label,
        previousValue: pVal,
        newValue: nVal,
      });
    }
  }
  return diffs;
}
