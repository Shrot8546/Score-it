import type {
  MatchAssignedScorer,
  MatchRecord,
  Profile,
  RegisteredPlayer,
  ScorerConfig,
  ScorerPermissionsConfig,
} from '@/types/cricket';
import { generateId } from '@/lib/utils';

export const DEFAULT_SCORER_PERMISSIONS: ScorerPermissionsConfig = {
  canScoreLive: true,
  canEditDeliveries: true,
  canChangeRulesMidMatch: false,
  canEndInnings: true,
};

export function createDefaultScorerConfig(): ScorerConfig {
  return {
    defaultScorerProfileId: null,
    defaultTeamAScorerProfileId: null,
    defaultTeamBScorerProfileId: null,
    requireConfiguredScorer: true,
    permissions: { ...DEFAULT_SCORER_PERMISSIONS },
    updatedBy: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

export function isAuthorizedScorerRole(
  profile: Pick<Profile, 'role'> | null | undefined
): boolean {
  return profile?.role === 'admin' || profile?.role === 'scorer';
}

/**
 * Checks whether a profile belongs to the protected primary administrator (Shrot).
 * This account cannot be downgraded from `'admin'` or renamed.
 */
export function isProtectedAdminProfile(
  profile: Pick<Profile, 'username' | 'fullName' | 'phone'> | null | undefined
): boolean {
  if (!profile) return false;
  if (profile.username && profile.username.trim().toLowerCase() === 'shrot') {
    return true;
  }
  if (profile.fullName.trim().toLowerCase() === 'shrot' && !profile.phone) {
    return true;
  }
  return false;
}

/**
 * Only administrators can create, configure, or start matches.
 */
export function canManageMatches(
  profile: Pick<Profile, 'role'> | null | undefined
): boolean {
  return profile?.role === 'admin';
}

/**
 * Only administrators can assign or change scorers for a match.
 */
export function canAssignMatchScorer(
  profile: Pick<Profile, 'role'> | null | undefined
): boolean {
  return profile?.role === 'admin';
}

/**
 * Determines whether the signed-in user can actively score a match:
 * - Admins can always score any match.
 * - Players and Scorers can score ONLY if assigned to this specific match by Admin.
 * - Unassigned players, unassigned scorers, and guests/signed-out users can ONLY spectate.
 */
export function canScoreMatch(
  match: Pick<MatchRecord, 'assignedScorers'> | null | undefined,
  profile: Pick<Profile, 'id' | 'role'> | null | undefined,
  player?: Pick<RegisteredPlayer, 'id' | 'profileId'> | null
): boolean {
  if (!profile) return false;
  if (profile.role === 'admin') return true;
  if (!match?.assignedScorers || match.assignedScorers.length === 0) {
    return false;
  }
  return match.assignedScorers.some(
    (s) =>
      (s.profileId !== null && s.profileId === profile.id) ||
      (player != null && s.playerId !== null && s.playerId === player.id)
  );
}

/**
 * Returns display names (with team label when assigned per team) of scorers for a match.
 */
export function getMatchScorerNames(
  match: Partial<Pick<MatchRecord, 'assignedScorers' | 'teams'>> | null | undefined
): string[] {
  if (!match?.assignedScorers?.length) return [];
  const teamALabel = match.teams?.find((t) => t.side === 'A')?.shortName || 'Team A';
  const teamBLabel = match.teams?.find((t) => t.side === 'B')?.shortName || 'Team B';
  const seen = new Set<string>();
  const names: string[] = [];
  for (const s of match.assignedScorers) {
    const clean = s.name.trim();
    if (!clean) continue;
    const label =
      s.teamSide === 'A'
        ? `${clean} (${teamALabel})`
        : s.teamSide === 'B'
          ? `${clean} (${teamBLabel})`
          : clean;
    if (!seen.has(label.toLowerCase())) {
      seen.add(label.toLowerCase());
      names.push(label);
    }
  }
  return names;
}

/**
 * Resolves the match's assigned scorers strictly from the administrator-configured ScorerConfig.
 * Never falls back silently to an unauthorized `'player'` profile.
 */
export function resolveConfiguredDefaultScorers(params: {
  scorerConfig: ScorerConfig;
  profiles: Profile[];
  players: RegisteredPlayer[];
}): {
  ok: boolean;
  assignedScorers: MatchAssignedScorer[];
  error?: string;
} {
  const { scorerConfig, profiles, players } = params;
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const playerByProfileId = new Map(
    players.filter((pl) => pl.profileId && !pl.isArchived).map((pl) => [pl.profileId!, pl])
  );

  const slots: Array<{ profileId: string | null; teamSide: 'A' | 'B' | null }> = [];
  if (scorerConfig.defaultTeamAScorerProfileId) {
    slots.push({ profileId: scorerConfig.defaultTeamAScorerProfileId, teamSide: 'A' });
  }
  if (scorerConfig.defaultTeamBScorerProfileId) {
    slots.push({ profileId: scorerConfig.defaultTeamBScorerProfileId, teamSide: 'B' });
  }
  if (scorerConfig.defaultScorerProfileId) {
    slots.push({ profileId: scorerConfig.defaultScorerProfileId, teamSide: null });
  }

  const assignedScorers: MatchAssignedScorer[] = [];
  const seenProfileIds = new Set<string>();

  for (const slot of slots) {
    if (!slot.profileId || seenProfileIds.has(slot.profileId)) continue;
    const prof = profileById.get(slot.profileId);
    if (!prof) {
      return {
        ok: false,
        assignedScorers: [],
        error: 'Configured default scorer account no longer exists. Update Scorer Configuration in Admin settings.',
      };
    }
    if (!isAuthorizedScorerRole(prof)) {
      return {
        ok: false,
        assignedScorers: [],
        error: `Configured default scorer (${prof.fullName}) is not authorized as a Scorer or Admin.`,
      };
    }
    seenProfileIds.add(prof.id);
    const linkedPlayer = playerByProfileId.get(prof.id) ?? null;
    assignedScorers.push({
      id: generateId(),
      teamSide: slot.teamSide,
      profileId: prof.id,
      playerId: linkedPlayer?.id ?? null,
      name: prof.fullName,
    });
  }

  if (assignedScorers.length === 0) {
    return {
      ok: false,
      assignedScorers: [],
      error: 'No valid default scorer is configured. Ask an Administrator to designate a Default Scorer first.',
    };
  }

  return { ok: true, assignedScorers };
}

export type ScoringActionKind =
  | 'live'
  | 'edit_delivery'
  | 'change_rules'
  | 'end_innings';

/**
 * Enforces both match assignment and administrator-configured scorer permissions.
 */
export function canPerformScoringAction(params: {
  match: Pick<MatchRecord, 'assignedScorers'> | null | undefined;
  profile: Pick<Profile, 'id' | 'role'> | null | undefined;
  player?: Pick<RegisteredPlayer, 'id' | 'profileId'> | null;
  scorerConfig?: ScorerConfig | null;
  action: ScoringActionKind;
}): boolean {
  const { match, profile, player, scorerConfig, action } = params;
  if (!profile) return false;
  if (profile.role === 'admin') return true;
  if (!canScoreMatch(match, profile, player)) return false;
  if (profile.role !== 'scorer') return false;

  const perms = scorerConfig?.permissions ?? DEFAULT_SCORER_PERMISSIONS;
  if (!perms.canScoreLive) return false;
  if (action === 'edit_delivery') return perms.canEditDeliveries;
  if (action === 'change_rules') return perms.canChangeRulesMidMatch;
  if (action === 'end_innings') return perms.canEndInnings;
  return true;
}
