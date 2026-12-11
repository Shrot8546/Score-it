import { describe, expect, it } from 'vitest';
import {
  buildInningsScorecard,
  computeMatchResult,
  computePlayerCareerStats,
  evaluateDelivery,
  getBowlerEligibility,
  replayInnings,
} from '@/lib/cricket/engine';
import { createDefaultMatchRules, resolveWidePenalty } from '@/lib/cricket/rules';
import type { Delivery, Innings, MatchRecord, Team, TeamPlayer } from '@/types/cricket';

function makeTestMatch(overrides?: Partial<MatchRecord>): MatchRecord {
  const matchId = 'match-1';
  const rules = createDefaultMatchRules(matchId, 2, 4, false);
  const teamA: Team = {
    id: 'team-a',
    matchId,
    side: 'A',
    name: 'Colony Strikers',
    shortName: 'STR',
    captainTeamPlayerId: 'tp-a1',
  };
  const teamB: Team = {
    id: 'team-b',
    matchId,
    side: 'B',
    name: 'Sunday Royals',
    shortName: 'ROY',
    captainTeamPlayerId: 'tp-b1',
  };

  const teamPlayers: TeamPlayer[] = [
    { id: 'tp-a1', matchId, teamId: 'team-a', attendanceId: 'att-1', playerId: 'p-1', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1001', displayName: 'Aarav', isCaptain: true, battingOrder: 1 },
    { id: 'tp-a2', matchId, teamId: 'team-a', attendanceId: 'att-2', playerId: 'p-2', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1002', displayName: 'Vikram', isCaptain: false, battingOrder: 2 },
    { id: 'tp-a3', matchId, teamId: 'team-a', attendanceId: 'att-3', playerId: 'p-3', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1003', displayName: 'Rohan', isCaptain: false, battingOrder: 3 },
    { id: 'tp-a4', matchId, teamId: 'team-a', attendanceId: 'att-4', playerId: null, guestPlayerId: 'g-1', isGuest: true, uidLabel: 'GST-101', displayName: 'Guest Sam', isCaptain: false, battingOrder: 4 },
    { id: 'tp-b1', matchId, teamId: 'team-b', attendanceId: 'att-5', playerId: 'p-4', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1004', displayName: 'Kabir', isCaptain: true, battingOrder: 1 },
    { id: 'tp-b2', matchId, teamId: 'team-b', attendanceId: 'att-6', playerId: 'p-5', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1005', displayName: 'Dev', isCaptain: false, battingOrder: 2 },
    { id: 'tp-b3', matchId, teamId: 'team-b', attendanceId: 'att-7', playerId: 'p-6', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1006', displayName: 'Nikhil', isCaptain: false, battingOrder: 3 },
    { id: 'tp-b4', matchId, teamId: 'team-b', attendanceId: 'att-8', playerId: 'p-7', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1007', displayName: 'Arjun', isCaptain: false, battingOrder: 4 },
  ];

  const inn1: Innings = {
    id: 'inn-1',
    matchId,
    inningsNumber: 1,
    battingTeamId: 'team-a',
    bowlingTeamId: 'team-b',
    targetRuns: null,
    status: 'in_progress',
    totalRuns: 0,
    totalWickets: 0,
    legalBalls: 0,
    extrasTotal: 0,
    openingStrikerId: 'tp-a1',
    openingNonStrikerId: 'tp-a2',
    openingBowlerId: 'tp-b1',
    currentStrikerId: 'tp-a1',
    currentNonStrikerId: 'tp-a2',
    currentBowlerId: 'tp-b1',
    freeHitActive: false,
    consecutiveWides: 0,
    startedAt: new Date().toISOString(),
    completedAt: null,
  };

  return {
    id: matchId,
    matchName: 'Sunday Morning Clash',
    format: 'CUSTOM',
    oversPerInnings: 2,
    playersPerTeam: 4,
    totalInnings: 2,
    status: 'live',
    tossWinnerTeamId: 'team-a',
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
    ...overrides,
  };
}

describe('Cricket Scoring Engine', () => {
  it('1. handles normal scoring and strike rotation', () => {
    const match = makeTestMatch();
    const inn = match.innings[0];

    const r1 = evaluateDelivery(inn, { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'cover', isWicket: false }, match.rules, 1);
    expect(r1.delivery.totalRuns).toBe(1);
    expect(r1.delivery.batterRuns).toBe(1);
    expect(r1.delivery.extras).toBe(0);
    expect(r1.delivery.isLegalDelivery).toBe(true);
    expect(r1.nextInnings.legalBalls).toBe(1);
    expect(r1.nextInnings.currentStrikerId).toBe('tp-a2');
    expect(r1.nextInnings.currentNonStrikerId).toBe('tp-a1');

    const r2 = evaluateDelivery(r1.nextInnings, { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'extra_cover', isWicket: false }, match.rules, 2);
    expect(r2.delivery.isBoundaryFour).toBe(true);
    expect(r2.nextInnings.totalRuns).toBe(5);
    expect(r2.nextInnings.currentStrikerId).toBe('tp-a2'); // 4 runs keeps strike
  });

  it('2. separates no-ball penalty from batter runs and awards free hit', () => {
    const match = makeTestMatch();
    match.rules.noBallPenaltyRuns = 2;
    const inn = match.innings[0];

    const r = evaluateDelivery(
      inn,
      { extraType: 'no_ball', batterRuns: 4, runningRuns: 0, shotDirection: 'long_off', isWicket: false },
      match.rules,
      1
    );

    expect(r.delivery.isLegalDelivery).toBe(false);
    expect(r.delivery.batterRuns).toBe(4);
    expect(r.delivery.extras).toBe(2);
    expect(r.delivery.totalRuns).toBe(6);
    expect(r.nextInnings.legalBalls).toBe(0);
    expect(r.nextInnings.freeHitActive).toBe(true);

    // Free hit protects from bowled
    const fhWicket = evaluateDelivery(
      r.nextInnings,
      {
        extraType: null,
        batterRuns: 0,
        runningRuns: 0,
        shotDirection: null,
        isWicket: true,
        wicket: {
          dismissedTeamPlayerId: 'tp-a1',
          dismissalType: 'bowled',
          fielderTeamPlayerId: null,
          newBatterTeamPlayerId: 'tp-a3',
        },
      },
      match.rules,
      2
    );
    expect(fhWicket.delivery.isFreeHit).toBe(true);
    expect(fhWicket.delivery.isWicket).toBe(false);
    expect(fhWicket.nextInnings.totalWickets).toBe(0);
    expect(fhWicket.nextInnings.freeHitActive).toBe(false);
  });

  it('3 & 4. handles custom consecutive-wide sequence [1, 1, 0, 1] with repeat and reset on legal ball', () => {
    const match = makeTestMatch();
    match.rules.wideRuleMode = 'custom_sequence';
    match.rules.wideConsecutiveSequence = [1, 1, 0, 1];
    match.rules.wideSequenceOverflow = 'repeat';

    expect(resolveWidePenalty(1, match.rules)).toBe(1);
    expect(resolveWidePenalty(2, match.rules)).toBe(1);
    expect(resolveWidePenalty(3, match.rules)).toBe(0);
    expect(resolveWidePenalty(4, match.rules)).toBe(1);
    expect(resolveWidePenalty(5, match.rules)).toBe(1); // repeats index 0

    let inn = match.innings[0];
    const penalties: number[] = [];
    for (let i = 1; i <= 4; i++) {
      const res = evaluateDelivery(inn, { extraType: 'wide', batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false }, match.rules, i);
      penalties.push(res.delivery.totalRuns);
      expect(res.delivery.consecutiveWideSeq).toBe(i);
      inn = res.nextInnings;
    }
    expect(penalties).toEqual([1, 1, 0, 1]);
    expect(inn.totalRuns).toBe(3);
    expect(inn.legalBalls).toBe(0);

    // Legal ball resets consecutive wide count
    const legal = evaluateDelivery(inn, { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false }, match.rules, 5);
    expect(legal.nextInnings.consecutiveWides).toBe(0);

    // Next wide starts back at 1st (+1)
    const nextWide = evaluateDelivery(legal.nextInnings, { extraType: 'wide', batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false }, match.rules, 6);
    expect(nextWide.delivery.consecutiveWideSeq).toBe(1);
    expect(nextWide.delivery.totalRuns).toBe(1);
  });

  it('5. handles wide + additional running runs separating extras and strike rotation', () => {
    const match = makeTestMatch();
    match.rules.wideRuleMode = 'fixed_1';
    match.rules.wideBattersCanRunAdditional = true;
    match.rules.wideAdditionalRunsAddedToTeam = true;
    match.rules.wideAdditionalRunsCountAsBatterRuns = false;

    const res = evaluateDelivery(
      match.innings[0],
      { extraType: 'wide', batterRuns: 0, runningRuns: 1, shotDirection: null, isWicket: false },
      match.rules,
      1
    );

    expect(res.delivery.batterRuns).toBe(0);
    expect(res.delivery.extras).toBe(2);
    expect(res.delivery.totalRuns).toBe(2);
    expect(res.nextInnings.currentStrikerId).toBe('tp-a2'); // 1 run rotated strike
  });

  it('6, 7 & 8. handles wicket, over completion, and end-of-over strike rotation', () => {
    const match = makeTestMatch();
    let inn = match.innings[0];
    const deliveries: Delivery[] = [];

    for (let i = 1; i <= 5; i++) {
      const r = evaluateDelivery(inn, { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false }, match.rules, i);
      deliveries.push(r.delivery);
      inn = r.nextInnings;
    }

    // 6th ball: 1 run + wicket? Let's do a caught wicket with 0 runs
    const r6 = evaluateDelivery(
      inn,
      {
        extraType: null,
        batterRuns: 0,
        runningRuns: 0,
        shotDirection: null,
        isWicket: true,
        wicket: {
          dismissedTeamPlayerId: 'tp-a1',
          dismissalType: 'caught',
          fielderTeamPlayerId: 'tp-b2',
          newBatterTeamPlayerId: 'tp-a3',
        },
      },
      match.rules,
      6
    );
    expect(r6.overJustCompleted).toBe(true);
    expect(r6.nextInnings.legalBalls).toBe(6);
    expect(r6.nextInnings.totalWickets).toBe(1);
    // New batter tp-a3 replaced tp-a1 at striker end, then over ended -> rotated to tp-a2 on strike!
    expect(r6.nextInnings.currentStrikerId).toBe('tp-a2');
    expect(r6.nextInnings.currentNonStrikerId).toBe('tp-a3');
    // Bowler cleared so UI prompts for next over's bowler
    expect(r6.nextInnings.currentBowlerId).toBeNull();
  });

  it('9 & 10. handles Undo and Editing a previous delivery with full replay recalculation', () => {
    const match = makeTestMatch();
    const baseInn = match.innings[0];
    let inn = baseInn;
    const deliveries: Delivery[] = [];

    const d1 = evaluateDelivery(inn, { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'midwicket', isWicket: false }, match.rules, 1);
    deliveries.push(d1.delivery);
    inn = d1.nextInnings;

    const d2 = evaluateDelivery(inn, { extraType: null, batterRuns: 6, runningRuns: 0, shotDirection: 'long_on', isWicket: false }, match.rules, 2);
    deliveries.push(d2.delivery);
    inn = d2.nextInnings;

    expect(inn.totalRuns).toBe(7);

    // Undo last delivery
    const undoReplay = replayInnings(baseInn, deliveries.slice(0, -1), match.rules);
    expect(undoReplay.innings.totalRuns).toBe(1);
    expect(undoReplay.innings.legalBalls).toBe(1);
    expect(undoReplay.innings.currentStrikerId).toBe('tp-a2');

    // Edit delivery 1 from 1 run to 4 runs -> strike should NOT rotate, so d2 is now faced by tp-a1!
    const editedDeliveries = deliveries.map((d, idx) =>
      idx === 0 ? { ...d, batterRuns: 4, totalRuns: 4 } : d
    );
    const editReplay = replayInnings(baseInn, editedDeliveries, match.rules);
    expect(editReplay.innings.totalRuns).toBe(10);
    expect(editReplay.deliveries[1].strikerId).toBe('tp-a1');
    expect(editReplay.innings.currentStrikerId).toBe('tp-a1');
  });

  it('11. detects innings completion, chase victory, and computes career stats including guest linking', () => {
    const match = makeTestMatch();
    match.rules.maxOvers = 1; // 1 over match

    // Innings 1: Team A scores 10 runs in 1 over
    let inn1 = match.innings[0];
    const inn1Deliveries: Delivery[] = [];
    const scores = [4, 2, 0, 1, 2, 1];
    for (let i = 0; i < 6; i++) {
      const r = evaluateDelivery(inn1, { extraType: null, batterRuns: scores[i], runningRuns: 0, shotDirection: 'cover', isWicket: false }, match.rules, i + 1);
      inn1Deliveries.push(r.delivery);
      inn1 = r.nextInnings;
    }
    expect(inn1.status).toBe('completed');
    expect(inn1.totalRuns).toBe(10);

    // Innings 2: Team B chases target 11
    let inn2: Innings = {
      id: 'inn-2',
      matchId: match.id,
      inningsNumber: 2,
      battingTeamId: 'team-b',
      bowlingTeamId: 'team-a',
      targetRuns: 11,
      status: 'in_progress',
      totalRuns: 0,
      totalWickets: 0,
      legalBalls: 0,
      extrasTotal: 0,
      openingStrikerId: 'tp-b1',
      openingNonStrikerId: 'tp-b2',
      openingBowlerId: 'tp-a4', // Guest Sam bowls!
      currentStrikerId: 'tp-b1',
      currentNonStrikerId: 'tp-b2',
      currentBowlerId: 'tp-a4',
      freeHitActive: false,
      consecutiveWides: 0,
      startedAt: new Date().toISOString(),
      completedAt: null,
    };

    const inn2Deliveries: Delivery[] = [];
    const chase1 = evaluateDelivery(inn2, { extraType: null, batterRuns: 6, runningRuns: 0, shotDirection: 'straight', isWicket: false }, match.rules, 1);
    inn2Deliveries.push(chase1.delivery);
    inn2 = chase1.nextInnings;

    const chase2 = evaluateDelivery(inn2, { extraType: null, batterRuns: 6, runningRuns: 0, shotDirection: 'long_on', isWicket: false }, match.rules, 2);
    inn2Deliveries.push(chase2.delivery);
    inn2 = chase2.nextInnings;

    expect(inn2.status).toBe('completed');
    expect(inn2.totalRuns).toBe(12);

    const fullMatch: MatchRecord = {
      ...match,
      innings: [inn1, inn2],
      deliveries: [...inn1Deliveries, ...inn2Deliveries],
    };

    const result = computeMatchResult(fullMatch);
    expect(result?.resultType).toBe('won_by_wickets');
    expect(result?.winnerTeamId).toBe('team-b');
    expect(result?.margin).toBe(3);

    const scorecard1 = buildInningsScorecard(fullMatch, inn1);
    expect(scorecard1.totalRuns).toBe(10);
    expect(scorecard1.shotBreakdown.cover?.runs).toBe(10);

    // Career stats for Guest Sam once linked to p-guest-linked
    const linkedStats = computePlayerCareerStats('p-guest-linked', [fullMatch], new Set(['g-1']));
    expect(linkedStats.matches).toBe(1);
    expect(linkedStats.runsConceded).toBe(12);
    expect(linkedStats.legalBallsBowled).toBe(2);
  });

  it('12. handles every_2_consecutive_1 wides, continue_last overflow, byes/leg-byes, and last-man batting', () => {
    const match = makeTestMatch();
    match.rules.wideRuleMode = 'every_2_consecutive_1';
    expect(resolveWidePenalty(1, match.rules)).toBe(0);
    expect(resolveWidePenalty(2, match.rules)).toBe(1);
    expect(resolveWidePenalty(3, match.rules)).toBe(0);
    expect(resolveWidePenalty(4, match.rules)).toBe(1);

    match.rules.wideRuleMode = 'custom_sequence';
    match.rules.wideConsecutiveSequence = [0, 1, 2];
    match.rules.wideSequenceOverflow = 'continue_last';
    expect(resolveWidePenalty(1, match.rules)).toBe(0);
    expect(resolveWidePenalty(2, match.rules)).toBe(1);
    expect(resolveWidePenalty(3, match.rules)).toBe(2);
    expect(resolveWidePenalty(4, match.rules)).toBe(2);

    // Byes & Leg Byes rotate strike and do not count as batter runs
    const byeRes = evaluateDelivery(
      match.innings[0],
      { extraType: 'bye', batterRuns: 0, runningRuns: 1, shotDirection: null, isWicket: false },
      match.rules,
      1
    );
    expect(byeRes.delivery.batterRuns).toBe(0);
    expect(byeRes.delivery.extras).toBe(1);
    expect(byeRes.nextInnings.currentStrikerId).toBe('tp-a2');

    // Last Man Batting: 2-player innings where 1st wicket leaves 1 solo batter
    const lastManMatch = makeTestMatch();
    lastManMatch.playersPerTeam = 2;
    lastManMatch.rules.lastManBatting = true;
    lastManMatch.rules.maxWickets = 2;

    const w1 = evaluateDelivery(
      lastManMatch.innings[0],
      {
        extraType: null,
        batterRuns: 0,
        runningRuns: 0,
        shotDirection: null,
        isWicket: true,
        wicket: {
          dismissedTeamPlayerId: 'tp-a1',
          dismissalType: 'bowled',
          fielderTeamPlayerId: null,
          newBatterTeamPlayerId: null,
        },
      },
      lastManMatch.rules,
      1
    );
    expect(w1.nextInnings.status).toBe('in_progress');
    expect(w1.nextInnings.currentStrikerId).toBe('tp-a2');
    expect(w1.nextInnings.currentNonStrikerId).toBeNull();

    // Odd run with last man batting keeps solo batter on strike
    const soloRun = evaluateDelivery(
      w1.nextInnings,
      { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'straight', isWicket: false },
      lastManMatch.rules,
      2
    );
    expect(soloRun.nextInnings.currentStrikerId).toBe('tp-a2');
    expect(soloRun.nextInnings.currentNonStrikerId).toBeNull();

    // When lastManBatting is false and no incoming batter exists, wicket automatically ends the innings
    const smallSquadMatch = makeTestMatch();
    smallSquadMatch.rules.lastManBatting = false;
    smallSquadMatch.rules.maxWickets = 6; // higher than actual 2-batter situation
    const allOutEarly = evaluateDelivery(
      smallSquadMatch.innings[0],
      {
        extraType: null,
        batterRuns: 0,
        runningRuns: 0,
        shotDirection: null,
        isWicket: true,
        wicket: {
          dismissedTeamPlayerId: 'tp-a1',
          dismissalType: 'bowled',
          fielderTeamPlayerId: null,
          newBatterTeamPlayerId: null,
        },
      },
      smallSquadMatch.rules,
      1
    );
    expect(allOutEarly.nextInnings.status).toBe('completed');

    // Single-team Last Man Standing: allowed for Team A only, not Team B
    const singleTeamMatch = makeTestMatch();
    singleTeamMatch.playersPerTeam = 2;
    singleTeamMatch.rules.lastManBatting = true;
    singleTeamMatch.rules.lastManMode = 'team_a';
    singleTeamMatch.rules.maxWickets = 1;

    const teamAWicket = evaluateDelivery(
      singleTeamMatch.innings[0],
      {
        extraType: null,
        batterRuns: 0,
        runningRuns: 0,
        shotDirection: null,
        isWicket: true,
        wicket: {
          dismissedTeamPlayerId: 'tp-a1',
          dismissalType: 'bowled',
          fielderTeamPlayerId: null,
          newBatterTeamPlayerId: null,
        },
      },
      singleTeamMatch.rules,
      1,
      'A',
      2
    );
    expect(teamAWicket.nextInnings.status).toBe('in_progress');
    expect(teamAWicket.nextInnings.currentStrikerId).toBe('tp-a2');

    const teamBWicket = evaluateDelivery(
      singleTeamMatch.innings[0],
      {
        extraType: null,
        batterRuns: 0,
        runningRuns: 0,
        shotDirection: null,
        isWicket: true,
        wicket: {
          dismissedTeamPlayerId: 'tp-a1',
          dismissalType: 'bowled',
          fielderTeamPlayerId: null,
          newBatterTeamPlayerId: null,
        },
      },
      singleTeamMatch.rules,
      1,
      'B',
      2
    );
    expect(teamBWicket.nextInnings.status).toBe('completed');
  });

  it('12. blocks bowling 2 consecutive overs and enforces maxOversPerBowler quota', () => {
    const match = makeTestMatch();
    match.rules.maxOvers = 5;
    match.rules.maxOversPerBowler = 2;

    let inn = match.innings[0];
    const deliveries: Delivery[] = [];

    // Over 1 bowled by tp-b1
    for (let i = 1; i <= 6; i++) {
      const r = evaluateDelivery(
        inn,
        { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'cover', isWicket: false },
        match.rules,
        i
      );
      deliveries.push(r.delivery);
      inn = r.nextInnings;
    }

    // Before Over 2: tp-b1 blocked from consecutive over; tp-b2 allowed
    const b1Over2 = getBowlerEligibility({
      bowlerId: 'tp-b1',
      innings: inn,
      innDeliveries: deliveries,
      rules: match.rules,
      bowlingSquadCount: 4,
    });
    expect(b1Over2.allowed).toBe(false);
    expect(b1Over2.bowledLastCompletedOver).toBe(true);

    const b2Over2 = getBowlerEligibility({
      bowlerId: 'tp-b2',
      innings: inn,
      innDeliveries: deliveries,
      rules: match.rules,
      bowlingSquadCount: 4,
    });
    expect(b2Over2.allowed).toBe(true);

    // Over 2 bowled by tp-b2
    inn = { ...inn, currentBowlerId: 'tp-b2' };
    for (let i = 7; i <= 12; i++) {
      const r = evaluateDelivery(
        inn,
        { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false },
        match.rules,
        i
      );
      deliveries.push(r.delivery);
      inn = r.nextInnings;
    }

    // Over 3 bowled by tp-b1 (his 2nd over -> hits maxOversPerBowler = 2)
    inn = { ...inn, currentBowlerId: 'tp-b1' };
    for (let i = 13; i <= 18; i++) {
      const r = evaluateDelivery(
        inn,
        { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false },
        match.rules,
        i
      );
      deliveries.push(r.delivery);
      inn = r.nextInnings;
    }

    // Over 4 bowled by tp-b2 (so Over 3 isn't last over for tp-b1)
    inn = { ...inn, currentBowlerId: 'tp-b2' };
    for (let i = 19; i <= 24; i++) {
      const r = evaluateDelivery(
        inn,
        { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false },
        match.rules,
        i
      );
      deliveries.push(r.delivery);
      inn = r.nextInnings;
    }

    // Before Over 5: tp-b1 did NOT bowl Over 4, yet is blocked because he hit 2/2 overs!
    const b1Over5 = getBowlerEligibility({
      bowlerId: 'tp-b1',
      innings: inn,
      innDeliveries: deliveries,
      rules: match.rules,
      bowlingSquadCount: 4,
    });
    expect(b1Over5.allowed).toBe(false);
    expect(b1Over5.bowledLastCompletedOver).toBe(false);
    expect(b1Over5.legalBallsBowled).toBe(12);

    const b3Over5 = getBowlerEligibility({
      bowlerId: 'tp-b3',
      innings: inn,
      innDeliveries: deliveries,
      rules: match.rules,
      bowlingSquadCount: 4,
    });
    expect(b3Over5.allowed).toBe(true);
  });
});
