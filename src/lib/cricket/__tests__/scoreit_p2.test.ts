import { promises as fs } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildInningsScorecard,
  computePlayerCareerStats,
  computePlayerRating,
  evaluateDelivery,
  replayInnings,
  suggestPlayerOfMatch,
} from '@/lib/cricket/engine';
import {
  createDefaultMatchRules,
  decodeCustomRulesFromDb,
  diffMatchRules,
  encodeCustomRulesForDb,
} from '@/lib/cricket/rules';
import {
  evaluateAttendeesForBalancing,
  generateBalancedTeams,
} from '@/lib/cricket/teamBalancer';
import { processSyncBatch } from '@/lib/server/syncServerStore';
import type {
  Delivery,
  Innings,
  MatchRecord,
  RegisteredPlayer,
  RuleChangeAudit,
  SyncEvent,
  Team,
  TeamPlayer,
} from '@/types/cricket';

function makeP2Match(): MatchRecord {
  const matchId = 'p2-match-1';
  const rules = createDefaultMatchRules(matchId, 4, 4, false);
  const teamA: Team = { id: 'ta', matchId, side: 'A', name: 'Alpha', shortName: 'ALP', captainTeamPlayerId: 'tp1' };
  const teamB: Team = { id: 'tb', matchId, side: 'B', name: 'Beta', shortName: 'BET', captainTeamPlayerId: 'tp5' };
  const teamPlayers: TeamPlayer[] = [
    { id: 'tp1', matchId, teamId: 'ta', attendanceId: 'a1', playerId: 'p1', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1001', displayName: 'Aarav', isCaptain: true, battingOrder: 1 },
    { id: 'tp2', matchId, teamId: 'ta', attendanceId: 'a2', playerId: 'p2', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1002', displayName: 'Vikram', isCaptain: false, battingOrder: 2 },
    { id: 'tp3', matchId, teamId: 'ta', attendanceId: 'a3', playerId: 'p3', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1003', displayName: 'Rohan', isCaptain: false, battingOrder: 3 },
    { id: 'tp4', matchId, teamId: 'ta', attendanceId: 'a4', playerId: 'p4', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1004', displayName: 'Kabir', isCaptain: false, battingOrder: 4 },
    { id: 'tp5', matchId, teamId: 'tb', attendanceId: 'a5', playerId: 'p5', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1005', displayName: 'Dev', isCaptain: true, battingOrder: 1 },
    { id: 'tp6', matchId, teamId: 'tb', attendanceId: 'a6', playerId: 'p6', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1006', displayName: 'Nikhil', isCaptain: false, battingOrder: 2 },
    { id: 'tp7', matchId, teamId: 'tb', attendanceId: 'a7', playerId: 'p7', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1007', displayName: 'Arjun', isCaptain: false, battingOrder: 3 },
    { id: 'tp8', matchId, teamId: 'tb', attendanceId: 'a8', playerId: 'p8', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1008', displayName: 'Yash', isCaptain: false, battingOrder: 4 },
  ];
  const inn1: Innings = {
    id: 'inn1',
    matchId,
    inningsNumber: 1,
    battingTeamId: 'ta',
    bowlingTeamId: 'tb',
    targetRuns: null,
    status: 'in_progress',
    totalRuns: 0,
    totalWickets: 0,
    legalBalls: 0,
    extrasTotal: 0,
    openingStrikerId: 'tp1',
    openingNonStrikerId: 'tp2',
    openingBowlerId: 'tp5',
    currentStrikerId: 'tp1',
    currentNonStrikerId: 'tp2',
    currentBowlerId: 'tp5',
    freeHitActive: false,
    consecutiveWides: 0,
    startedAt: new Date().toISOString(),
    completedAt: null,
  };
  return {
    id: matchId,
    matchName: 'ScoreIt P2 Test',
    format: 'CUSTOM',
    oversPerInnings: 4,
    playersPerTeam: 4,
    totalInnings: 2,
    status: 'live',
    tossWinnerTeamId: 'ta',
    tossDecision: 'bat',
    currentInningsNumber: 1,
    startedAt: new Date().toISOString(),
    completedAt: null,
    createdAt: new Date().toISOString(),
    rules,
    attendance: [],
    teams: [teamA, teamB],
    teamPlayers,
    innings: [inn1],
    deliveries: [],
    result: null,
  };
}

describe('ScoreIt Prompt 2 Features', () => {
  it('preserves historical deliveries when rules change mid-match', () => {
    const match = makeP2Match();
    const baseInn = match.innings[0];

    // Ball 1: wide with original +1 penalty
    const b1 = evaluateDelivery(
      baseInn,
      { extraType: 'wide', batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false },
      match.rules,
      1
    );
    expect(b1.delivery.totalRuns).toBe(1);

    // Mid-match rule change: wide penalty changed from 1 to 2, effective from sequence 2
    const newRules = {
      ...match.rules,
      wideRuleMode: 'fixed_custom' as const,
      wideCustomPenaltyRuns: 2,
      maxOvers: 6,
    };
    const diffs = diffMatchRules(match.rules, newRules);
    expect(diffs.some((d) => d.field === 'maxOvers' && d.previousValue === '4' && d.newValue === '6')).toBe(true);

    const audit: RuleChangeAudit = {
      id: 'rc-1',
      matchId: match.id,
      changedByProfileId: null,
      changedByName: 'Admin',
      changedAt: new Date().toISOString(),
      effectiveInningsNumber: 1,
      effectiveLegalBalls: 0,
      effectiveOversDisplay: '0.0',
      effectiveFromSequenceByInnings: { inn1: 2 },
      changes: diffs,
      previousRules: match.rules,
      newRules,
    };

    // Ball 2: wide under NEW +2 rule
    const b2 = evaluateDelivery(
      b1.nextInnings,
      { extraType: 'wide', batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false },
      newRules,
      2
    );
    expect(b2.delivery.totalRuns).toBe(2);

    // Replay must keep Ball 1 as +1 and Ball 2 as +2!
    const replayed = replayInnings(baseInn, [b1.delivery, b2.delivery], newRules, [audit]);
    expect(replayed.deliveries[0].totalRuns).toBe(1);
    expect(replayed.deliveries[1].totalRuns).toBe(2);
    expect(replayed.innings.totalRuns).toBe(3);
  });

  it('computes partnerships, over-by-over analytics, POTM, and transparent player rating', () => {
    const match = makeP2Match();
    let inn = match.innings[0];
    const deliveries: Delivery[] = [];

    const inputs = [
      { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'cover' as const, isWicket: false },
      { extraType: null, batterRuns: 6, runningRuns: 0, shotDirection: 'long_on' as const, isWicket: false },
      { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'straight' as const, isWicket: false },
      { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: true, wicket: { dismissedTeamPlayerId: 'tp2', dismissalType: 'bowled' as const, fielderTeamPlayerId: null, newBatterTeamPlayerId: 'tp3' } },
      { extraType: null, batterRuns: 2, runningRuns: 0, shotDirection: 'midwicket' as const, isWicket: false },
      { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false },
    ];

    inputs.forEach((inp, idx) => {
      const r = evaluateDelivery(inn, inp, match.rules, idx + 1);
      deliveries.push(r.delivery);
      inn = r.nextInnings;
    });

    const fullMatch: MatchRecord = { ...match, innings: [inn], deliveries };
    const sc = buildInningsScorecard(fullMatch, inn);

    expect(sc.partnerships.length).toBe(2);
    expect(sc.partnerships[0].totalRuns).toBe(11);
    expect(sc.partnerships[1].totalRuns).toBe(2);
    expect(sc.overByOver.length).toBe(1);
    expect(sc.overByOver[0].runsInOver).toBe(13);
    expect(sc.overByOver[0].wicketsInOver).toBe(1);

    const pom = suggestPlayerOfMatch(fullMatch);
    expect(pom).not.toBeNull();

    // Unplayed player gets null rating (never fake ratings)
    expect(
      computePlayerRating({
        matches: 0,
        inningsBatted: 0,
        runs: 0,
        average: 0,
        strikeRate: 0,
        inningsBowled: 0,
        legalBallsBowled: 0,
        wickets: 0,
        economy: 0,
        bowlingStrikeRate: null,
        totalDismissals: 0,
      })
    ).toBeNull();

    const p1Stats = computePlayerCareerStats('p1', [fullMatch]);
    expect(p1Stats.rating).not.toBeNull();
    expect(p1Stats.rating!).toBeGreaterThan(0);
    expect(p1Stats.rating!).toBeLessThanOrEqual(100);
    expect(p1Stats.progression.length).toBe(1);
  });

  it('gives neutral 50 rating to new players in intelligent team balancing', () => {
    const players: RegisteredPlayer[] = [
      { id: 'n1', playerUid: 'PLY-1', profileId: null, fullName: 'New1', phone: '+911', email: null, avatarUrl: null, battingStyle: 'right_hand', bowlingStyle: 'medium', isActive: true, createdAt: '' },
      { id: 'n2', playerUid: 'PLY-2', profileId: null, fullName: 'New2', phone: '+912', email: null, avatarUrl: null, battingStyle: 'right_hand', bowlingStyle: 'medium', isActive: true, createdAt: '' },
      { id: 'n3', playerUid: 'PLY-3', profileId: null, fullName: 'New3', phone: '+913', email: null, avatarUrl: null, battingStyle: 'right_hand', bowlingStyle: 'medium', isActive: true, createdAt: '' },
      { id: 'n4', playerUid: 'PLY-4', profileId: null, fullName: 'New4', phone: '+914', email: null, avatarUrl: null, battingStyle: 'right_hand', bowlingStyle: 'medium', isActive: true, createdAt: '' },
    ];
    const attendance = players.map((p, i) => ({
      id: `att-${i}`,
      matchId: 'm1',
      playerId: p.id,
      guestPlayerId: null,
      isAvailable: true,
      checkedInAt: '',
    }));

    const evaluated = evaluateAttendeesForBalancing(attendance, players, [], []);
    expect(evaluated.every((e) => e.rating === 50 && e.isNew)).toBe(true);

    const balanced = generateBalancedTeams(evaluated);
    expect(balanced.teamAAttendanceIds.length).toBe(2);
    expect(balanced.teamBAttendanceIds.length).toBe(2);
    expect(balanced.teamAAvgRating).toBe(50);
    expect(balanced.teamBAvgRating).toBe(50);
  });

  it('processes server sync batch idempotently and rejects unauthenticated callers', async () => {
    const evt: SyncEvent = {
      eventId: 'evt-idempotent-test-1',
      matchId: null,
      eventSequence: 1,
      eventType: 'player_upserted',
      payload: { test: true },
      status: 'pending',
      retryCount: 0,
      lastError: null,
      createdAt: new Date().toISOString(),
      syncedAt: null,
    };

    const unauth = await processSyncBatch({
      actorProfileId: 'unauthenticated-test-id',
      deviceId: 'dev-test-a',
      scoringMode: 'local_first',
      events: [evt],
    });
    expect(unauth.ok).toBe(false);
    expect(unauth.status).toBe(401);

    const dbFile = path.join(process.cwd(), '.scoreit-data', 'server-store.json');
    let origRaw: string | null = null;
    try {
      origRaw = await fs.readFile(dbFile, 'utf8');
    } catch {
      origRaw = null;
    }

    const testAdminId = '11111111-1111-4111-8111-111111111111';
    try {
      await fs.mkdir(path.dirname(dbFile), { recursive: true });
      const parsed = origRaw
        ? (JSON.parse(origRaw) as { profiles?: unknown[]; [k: string]: unknown })
        : { profiles: [], players: [], guestPlayers: [], matches: [], processedEventIds: [] };
      const nextStore = {
        ...parsed,
        profiles: [
          ...(parsed.profiles ?? []),
          {
            id: testAdminId,
            authUserId: null,
            username: 'Shrot',
            phone: '',
            fullName: 'Shrot',
            email: null,
            avatarUrl: null,
            role: 'admin',
            createdAt: new Date().toISOString(),
          },
        ],
      };
      await fs.writeFile(dbFile, JSON.stringify(nextStore, null, 2), 'utf8');

      const res1 = await processSyncBatch({
        actorProfileId: testAdminId,
        deviceId: 'dev-test-a',
        scoringMode: 'local_first',
        events: [evt],
      });
      expect(res1.ok).toBe(true);
      expect(res1.ackedEventIds).toContain('evt-idempotent-test-1');

      const res2 = await processSyncBatch({
        actorProfileId: testAdminId,
        deviceId: 'dev-test-a',
        scoringMode: 'local_first',
        events: [evt],
      });
      expect(res2.ok).toBe(true);
      expect(res2.duplicateEventIds).toContain('evt-idempotent-test-1');
    } finally {
      if (origRaw !== null) {
        await fs.writeFile(dbFile, origRaw, 'utf8');
      } else {
        await fs.rm(dbFile, { force: true });
      }
    }
  });

  it('encodes, decodes, and diffs shotDirectionEnabled rule cleanly', () => {
    const defaultOn = createDefaultMatchRules('m-shot', 10, 7, false);
    expect(defaultOn.shotDirectionEnabled).toBe(true);

    const startOff = createDefaultMatchRules('m-shot', 10, 7, false, false);
    expect(startOff.shotDirectionEnabled).toBe(false);

    const diffs = diffMatchRules(defaultOn, startOff);
    expect(diffs.some((d) => d.field === 'shotDirectionEnabled' && d.previousValue === 'ON' && d.newValue === 'OFF')).toBe(true);

    const encoded = encodeCustomRulesForDb({
      customRules: [{ id: 'cr1', title: 'Wall = 4', description: '', enabled: true }],
      lastManMode: 'team_a',
      shotDirectionEnabled: false,
    });
    const decoded = decodeCustomRulesFromDb(encoded);
    expect(decoded.shotDirectionEnabled).toBe(false);
    expect(decoded.decodedLastManMode).toBe('team_a');
    expect(decoded.visibleCustomRules).toHaveLength(1);
    expect(decoded.visibleCustomRules[0].id).toBe('cr1');
  });
});
