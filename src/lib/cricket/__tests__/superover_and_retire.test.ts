import { describe, expect, it } from 'vitest';
import {
  buildInningsScorecard,
  computeMatchResult,
  evaluateDelivery,
  replayInnings,
} from '@/lib/cricket/engine';
import { createDefaultMatchRules } from '@/lib/cricket/rules';
import type { Delivery, Innings, MatchRecord, Team, TeamPlayer } from '@/types/cricket';

function makeBaseMatch(): MatchRecord {
  const matchId = 'match-so-1';
  const rules = createDefaultMatchRules(matchId, 5, 4, false);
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
    { id: 'tp-b1', matchId, teamId: 'team-b', attendanceId: 'att-4', playerId: 'p-4', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1004', displayName: 'Kabir', isCaptain: true, battingOrder: 1 },
    { id: 'tp-b2', matchId, teamId: 'team-b', attendanceId: 'att-5', playerId: 'p-5', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1005', displayName: 'Dev', isCaptain: false, battingOrder: 2 },
    { id: 'tp-b3', matchId, teamId: 'team-b', attendanceId: 'att-6', playerId: 'p-6', guestPlayerId: null, isGuest: false, uidLabel: 'PLY-1006', displayName: 'Nikhil', isCaptain: false, battingOrder: 3 },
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
    batterChanges: [],
    startedAt: new Date().toISOString(),
    completedAt: null,
  };

  return {
    id: matchId,
    matchName: 'Super Over Cup',
    format: 'CUSTOM',
    oversPerInnings: 5,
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
  };
}

describe('Mid-Match Batter Swap (Without Out) & Super Over', () => {
  it('allows swapping a batter mid-innings without recording a wicket and returning them later', () => {
    const match = makeBaseMatch();
    let inn = match.innings[0];
    const deliveries: Delivery[] = [];

    // Ball 1: Aarav hits 4
    const res1 = evaluateDelivery(
      inn,
      { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'cover', isWicket: false },
      match.rules,
      1
    );
    deliveries.push(res1.delivery);
    inn = res1.nextInnings;

    // Swap out Aarav (striker) for Rohan without out after seq 1
    inn = {
      ...inn,
      currentStrikerId: 'tp-a3',
      batterChanges: [
        {
          id: 'chg-1',
          afterSequenceNumber: 1,
          slot: 'striker',
          outBatterId: 'tp-a1',
          inBatterId: 'tp-a3',
          changedAt: new Date().toISOString(),
        },
      ],
    };

    // Ball 2: Rohan scores 2
    const res2 = evaluateDelivery(
      inn,
      { extraType: null, batterRuns: 2, runningRuns: 0, shotDirection: 'straight', isWicket: false },
      match.rules,
      2
    );
    expect(res2.delivery.strikerId).toBe('tp-a3');
    deliveries.push(res2.delivery);

    // Replay mid-state check
    const midReplayed = replayInnings(inn, deliveries, match.rules).innings;
    expect(midReplayed.totalRuns).toBe(6);
    expect(midReplayed.totalWickets).toBe(0);
    expect(midReplayed.currentStrikerId).toBe('tp-a3');

    const midMatch = { ...match, innings: [midReplayed], deliveries };
    const midCard = buildInningsScorecard(midMatch, midReplayed);
    const aaravMid = midCard.batters.find((b) => b.teamPlayerId === 'tp-a1');
    expect(aaravMid?.runs).toBe(4);
    expect(aaravMid?.balls).toBe(1);
    expect(aaravMid?.isOut).toBe(false);
    expect(aaravMid?.isAtCrease).toBe(false);
    expect(aaravMid?.dismissalText).toBe('retired (not out)');

    // Swap Aarav back in for Rohan after seq 2 and hit 6
    const innWithReturn: Innings = {
      ...midReplayed,
      currentStrikerId: 'tp-a1',
      batterChanges: [
        ...(midReplayed.batterChanges ?? []),
        {
          id: 'chg-2',
          afterSequenceNumber: 2,
          slot: 'striker',
          outBatterId: 'tp-a3',
          inBatterId: 'tp-a1',
          changedAt: new Date().toISOString(),
        },
      ],
    };
    const res3 = evaluateDelivery(
      innWithReturn,
      { extraType: null, batterRuns: 6, runningRuns: 0, shotDirection: 'long_on', isWicket: false },
      match.rules,
      3
    );
    deliveries.push(res3.delivery);

    const finalReplayed = replayInnings(innWithReturn, deliveries, match.rules).innings;
    expect(finalReplayed.totalRuns).toBe(12);
    expect(finalReplayed.totalWickets).toBe(0);
    const finalCard = buildInningsScorecard(
      { ...match, innings: [finalReplayed], deliveries },
      finalReplayed
    );
    const aaravFinal = finalCard.batters.find((b) => b.teamPlayerId === 'tp-a1');
    expect(aaravFinal?.runs).toBe(10);
    expect(aaravFinal?.balls).toBe(2);
    expect(aaravFinal?.sixes).toBe(1);
    expect(aaravFinal?.isAtCrease).toBe(true);
    expect(aaravFinal?.dismissalText).toBe('not out');
  });

  it('enforces Super Over wickets/overs limits and resolves tied/won Super Over results', () => {
    const match = makeBaseMatch();
    const inn1Done: Innings = {
      ...match.innings[0],
      status: 'completed',
      totalRuns: 50,
      totalWickets: 2,
      legalBalls: 30,
    };
    const inn2Done: Innings = {
      id: 'inn-2',
      matchId: match.id,
      inningsNumber: 2,
      battingTeamId: 'team-b',
      bowlingTeamId: 'team-a',
      targetRuns: 51,
      status: 'completed',
      totalRuns: 50,
      totalWickets: 2,
      legalBalls: 30,
      extrasTotal: 0,
      openingStrikerId: 'tp-b1',
      openingNonStrikerId: 'tp-b2',
      openingBowlerId: 'tp-a1',
      currentStrikerId: 'tp-b1',
      currentNonStrikerId: 'tp-b2',
      currentBowlerId: 'tp-a1',
      freeHitActive: false,
      consecutiveWides: 0,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };

    const tiedBaseResult = computeMatchResult({ ...match, innings: [inn1Done, inn2Done] });
    expect(tiedBaseResult?.resultType).toBe('tied');

    // Super Over Innings 1 (Team A): 1 over, max 2 wickets
    const so1: Innings = {
      id: 'so-1',
      matchId: match.id,
      inningsNumber: 3,
      battingTeamId: 'team-a',
      bowlingTeamId: 'team-b',
      targetRuns: null,
      status: 'in_progress',
      totalRuns: 8,
      totalWickets: 1,
      legalBalls: 3,
      extrasTotal: 0,
      openingStrikerId: 'tp-a1',
      openingNonStrikerId: 'tp-a2',
      openingBowlerId: 'tp-b1',
      currentStrikerId: 'tp-a3',
      currentNonStrikerId: 'tp-a2',
      currentBowlerId: 'tp-b1',
      freeHitActive: false,
      consecutiveWides: 0,
      isSuperOver: true,
      superOverOvers: 1,
      superOverMaxWickets: 2,
      allowedBatterIds: ['tp-a1', 'tp-a2', 'tp-a3'],
      startedAt: new Date().toISOString(),
      completedAt: null,
    };

    // Wicket #2 in Super Over ends SO1 immediately even though match.rules.maxWickets = 4
    const soWicketRes = evaluateDelivery(
      so1,
      {
        extraType: null,
        batterRuns: 0,
        runningRuns: 0,
        shotDirection: null,
        isWicket: true,
        wicket: {
          dismissedTeamPlayerId: 'tp-a3',
          dismissalType: 'bowled',
          fielderTeamPlayerId: null,
          newBatterTeamPlayerId: null,
        },
      },
      match.rules,
      1
    );
    expect(soWicketRes.nextInnings.status).toBe('completed');
    const so1Done = soWicketRes.nextInnings;

    // While SO2 hasn't completed, result should be null (match resumed!)
    expect(
      computeMatchResult({ ...match, innings: [inn1Done, inn2Done, so1Done] })
    ).toBeNull();

    // Super Over Innings 2 (Team B chases 9 -> scores 10/0 in 4 balls)
    const so2Done: Innings = {
      id: 'so-2',
      matchId: match.id,
      inningsNumber: 4,
      battingTeamId: 'team-b',
      bowlingTeamId: 'team-a',
      targetRuns: 9,
      status: 'completed',
      totalRuns: 10,
      totalWickets: 0,
      legalBalls: 4,
      extrasTotal: 0,
      openingStrikerId: 'tp-b1',
      openingNonStrikerId: 'tp-b2',
      openingBowlerId: 'tp-a1',
      currentStrikerId: 'tp-b1',
      currentNonStrikerId: 'tp-b2',
      currentBowlerId: 'tp-a1',
      freeHitActive: false,
      consecutiveWides: 0,
      isSuperOver: true,
      superOverOvers: 1,
      superOverMaxWickets: 2,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };

    const soWinResult = computeMatchResult({
      ...match,
      innings: [inn1Done, inn2Done, so1Done, so2Done],
    });
    expect(soWinResult?.resultType).toBe('won_by_wickets');
    expect(soWinResult?.winnerTeamId).toBe('team-b');
    expect(soWinResult?.resultSummary).toContain('Super Over');

    // If SO2 also scores 8 -> resultType should be tied again (allowing another Super Over)
    const so2Tied = { ...so2Done, totalRuns: 8, legalBalls: 6 };
    const soTieResult = computeMatchResult({
      ...match,
      innings: [inn1Done, inn2Done, so1Done, so2Tied],
    });
    expect(soTieResult?.resultType).toBe('tied');
    expect(soTieResult?.resultSummary).toContain('Super Over');
  });
});
