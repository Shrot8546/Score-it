import { describe, expect, it } from 'vitest';
import {
  canAssignMatchScorer,
  canManageMatches,
  canPerformScoringAction,
  canScoreMatch,
  createDefaultScorerConfig,
  getMatchScorerNames,
  isProtectedAdminProfile,
  resolveConfiguredDefaultScorers,
} from '../permissions';
import type { Profile, RegisteredPlayer } from '@/types/cricket';

const adminShrot: Profile = {
  id: 'admin-1',
  authUserId: null,
  username: 'Shrot',
  phone: '',
  fullName: 'Shrot',
  email: null,
  avatarUrl: null,
  role: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const playerOne: Profile = {
  id: 'prof-p1',
  authUserId: null,
  username: null,
  phone: '+919876543210',
  fullName: 'Rohan Sharma',
  email: null,
  avatarUrl: null,
  role: 'player',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const playerOneRecord: RegisteredPlayer = {
  id: 'ply-1',
  playerUid: 'PLY-1001',
  profileId: 'prof-p1',
  fullName: 'Rohan Sharma',
  phone: '+919876543210',
  email: null,
  avatarUrl: null,
  battingStyle: 'right_hand',
  bowlingStyle: 'right_arm_medium',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const unassignedScorerProfile: Profile = {
  id: 'prof-s2',
  authUserId: null,
  username: null,
  phone: '+919876543211',
  fullName: 'Vikram Patel',
  email: null,
  avatarUrl: null,
  role: 'scorer',
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('permissions & match scorer rules', () => {
  it('protects admin Shrot regardless of casing', () => {
    expect(isProtectedAdminProfile(adminShrot)).toBe(true);
    expect(isProtectedAdminProfile({ username: 'shrot', fullName: 'Shrot', phone: '' })).toBe(true);
    expect(isProtectedAdminProfile({ username: null, fullName: 'Shrot', phone: '' })).toBe(true);
    expect(isProtectedAdminProfile({ username: null, fullName: 'Shrot Pandey', phone: '+919492478546' })).toBe(false);
    expect(isProtectedAdminProfile(playerOne)).toBe(false);
  });

  it('allows only admin to assign match scorers and create/start matches', () => {
    expect(canAssignMatchScorer(adminShrot)).toBe(true);
    expect(canAssignMatchScorer(unassignedScorerProfile)).toBe(false);
    expect(canAssignMatchScorer(playerOne)).toBe(false);
    expect(canAssignMatchScorer(null)).toBe(false);

    expect(canManageMatches(adminShrot)).toBe(true);
    expect(canManageMatches(unassignedScorerProfile)).toBe(false);
    expect(canManageMatches(playerOne)).toBe(false);
    expect(canManageMatches(null)).toBe(false);
  });

  it('restricts regular players and signed-out users to spectator mode unless assigned', () => {
    const matchWithScorer = {
      assignedScorers: [
        { id: 's1', profileId: 'prof-p1', playerId: 'ply-1', name: 'Rohan Sharma' },
      ],
    };
    const matchWithoutScorer = { assignedScorers: [] };

    expect(canScoreMatch(matchWithoutScorer, null, null)).toBe(false);
    expect(canScoreMatch(matchWithoutScorer, playerOne, playerOneRecord)).toBe(false);
    expect(canScoreMatch(matchWithoutScorer, unassignedScorerProfile, null)).toBe(false);
    expect(canScoreMatch(matchWithoutScorer, adminShrot, null)).toBe(true);

    // Assigned player/scorer CAN score this match, while unassigned scorer still cannot
    expect(canScoreMatch(matchWithScorer, playerOne, playerOneRecord)).toBe(true);
    expect(canScoreMatch(matchWithScorer, unassignedScorerProfile, null)).toBe(false);
    expect(canScoreMatch(matchWithScorer, adminShrot, null)).toBe(true);
  });

  it('returns deduplicated scorer names and team labels for display', () => {
    const names = getMatchScorerNames({
      teams: [
        { id: 'tA', matchId: 'm1', side: 'A', name: 'Eagles', shortName: 'EGL', captainTeamPlayerId: null },
        { id: 'tB', matchId: 'm1', side: 'B', name: 'Hawks', shortName: 'HWK', captainTeamPlayerId: null },
      ],
      assignedScorers: [
        { id: '1', teamSide: 'A', profileId: 'p1', playerId: null, name: 'Rohan Sharma' },
        { id: '2', teamSide: 'B', profileId: 'p2', playerId: null, name: 'Vikram Patel' },
      ],
    });
    expect(names).toEqual(['Rohan Sharma (EGL)', 'Vikram Patel (HWK)']);
  });

  it('resolves administrator default scorers and rejects unconfigured/unauthorized scorers', () => {
    const emptyCfg = createDefaultScorerConfig();
    const emptyRes = resolveConfiguredDefaultScorers({
      scorerConfig: emptyCfg,
      profiles: [adminShrot, unassignedScorerProfile, playerOne],
      players: [playerOneRecord],
    });
    expect(emptyRes.ok).toBe(false);

    const unauthorizedCfg = {
      ...createDefaultScorerConfig(),
      defaultScorerProfileId: playerOne.id,
    };
    const unauthorizedRes = resolveConfiguredDefaultScorers({
      scorerConfig: unauthorizedCfg,
      profiles: [adminShrot, unassignedScorerProfile, playerOne],
      players: [playerOneRecord],
    });
    expect(unauthorizedRes.ok).toBe(false);

    const validCfg = {
      ...createDefaultScorerConfig(),
      defaultScorerProfileId: unassignedScorerProfile.id,
    };
    const validRes = resolveConfiguredDefaultScorers({
      scorerConfig: validCfg,
      profiles: [adminShrot, unassignedScorerProfile, playerOne],
      players: [playerOneRecord],
    });
    expect(validRes.ok).toBe(true);
    expect(validRes.assignedScorers).toHaveLength(1);
    expect(validRes.assignedScorers[0].profileId).toBe(unassignedScorerProfile.id);
  });

  it('enforces granular scorer permissions alongside role & match assignment', () => {
    const cfg = {
      ...createDefaultScorerConfig(),
      defaultScorerProfileId: unassignedScorerProfile.id,
      permissions: {
        canScoreLive: true,
        canEditDeliveries: false,
        canChangeRulesMidMatch: false,
        canEndInnings: true,
      },
    };
    const matchWithAuthScorer = {
      assignedScorers: [
        { id: 's2', profileId: unassignedScorerProfile.id, playerId: null, name: 'Vikram Patel' },
      ],
    };

    expect(
      canPerformScoringAction({
        match: matchWithAuthScorer,
        profile: unassignedScorerProfile,
        scorerConfig: cfg,
        action: 'live',
      })
    ).toBe(true);
    expect(
      canPerformScoringAction({
        match: matchWithAuthScorer,
        profile: unassignedScorerProfile,
        scorerConfig: cfg,
        action: 'edit_delivery',
      })
    ).toBe(false);
    expect(
      canPerformScoringAction({
        match: matchWithAuthScorer,
        profile: unassignedScorerProfile,
        scorerConfig: cfg,
        action: 'change_rules',
      })
    ).toBe(false);
    expect(
      canPerformScoringAction({
        match: matchWithAuthScorer,
        profile: adminShrot,
        scorerConfig: cfg,
        action: 'edit_delivery',
      })
    ).toBe(true);

    // Demoted player cannot score even if present in assignedScorers
    expect(
      canPerformScoringAction({
        match: {
          assignedScorers: [
            { id: 's1', profileId: playerOne.id, playerId: playerOneRecord.id, name: 'Rohan Sharma' },
          ],
        },
        profile: playerOne,
        player: playerOneRecord,
        scorerConfig: cfg,
        action: 'live',
      })
    ).toBe(false);
  });
});
