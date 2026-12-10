import type { MatchRecord, Profile, RegisteredPlayer } from '@/types/cricket';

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
