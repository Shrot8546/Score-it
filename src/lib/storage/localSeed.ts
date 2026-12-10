import type {
  AppDatabaseState,
  Delivery,
  GuestPlayer,
  Innings,
  MatchAttendance,
  MatchRecord,
  Profile,
  RegisteredPlayer,
  Team,
  TeamPlayer,
} from '@/types/cricket';
import { createDefaultMatchRules } from '@/lib/cricket/rules';
import { computeMatchResult, evaluateDelivery } from '@/lib/cricket/engine';

export function createInitialSeedState(): AppDatabaseState {
  const now = new Date().toISOString();
  const lastSunday = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const playersData: Array<{
    id: string;
    uid: string;
    name: string;
    phone: string;
    bat: 'right_hand' | 'left_hand';
    bowl: string;
  }> = [
    { id: 'player-1', uid: 'PLY-1001', name: 'Aarav Sharma', phone: '+919876543210', bat: 'right_hand', bowl: 'right_arm_medium' },
    { id: 'player-2', uid: 'PLY-1002', name: 'Vikram Patel', phone: '+919876543211', bat: 'left_hand', bowl: 'left_arm_spin' },
    { id: 'player-3', uid: 'PLY-1003', name: 'Rohan Verma', phone: '+919876543212', bat: 'right_hand', bowl: 'right_arm_fast' },
    { id: 'player-4', uid: 'PLY-1004', name: 'Kabir Mehta', phone: '+919876543213', bat: 'right_hand', bowl: 'right_arm_offbreak' },
    { id: 'player-5', uid: 'PLY-1005', name: 'Dev Kulkarni', phone: '+919876543214', bat: 'left_hand', bowl: 'right_arm_medium' },
    { id: 'player-6', uid: 'PLY-1006', name: 'Nikhil Rao', phone: '+919876543215', bat: 'right_hand', bowl: 'leg_spin' },
    { id: 'player-7', uid: 'PLY-1007', name: 'Arjun Nair', phone: '+919876543216', bat: 'right_hand', bowl: 'right_arm_medium' },
    { id: 'player-8', uid: 'PLY-1008', name: 'Siddharth Joshi', phone: '+919876543217', bat: 'left_hand', bowl: 'left_arm_medium' },
    { id: 'player-9', uid: 'PLY-1009', name: 'Manish Gupta', phone: '+919876543218', bat: 'right_hand', bowl: 'wicketkeeper' },
    { id: 'player-10', uid: 'PLY-1010', name: 'Karan Kapoor', phone: '+919876543219', bat: 'right_hand', bowl: 'right_arm_fast' },
    { id: 'player-11', uid: 'PLY-1011', name: 'Pranav Iyer', phone: '+919876543220', bat: 'left_hand', bowl: 'right_arm_offbreak' },
    { id: 'player-12', uid: 'PLY-1012', name: 'Yash Malhotra', phone: '+919876543221', bat: 'right_hand', bowl: 'right_arm_medium' },
  ];

  const adminProfile: Profile = {
    id: 'profile-admin-1',
    authUserId: null,
    phone: '+919876543210',
    fullName: 'Aarav Sharma',
    email: 'aarav@colonycricket.local',
    avatarUrl: null,
    role: 'admin',
    createdAt: now,
  };

  const players: RegisteredPlayer[] = playersData.map((p, idx) => ({
    id: p.id,
    playerUid: p.uid,
    profileId: idx === 0 ? adminProfile.id : null,
    fullName: p.name,
    phone: p.phone,
    email: null,
    avatarUrl: null,
    battingStyle: p.bat,
    bowlingStyle: p.bowl,
    isActive: true,
    createdAt: lastSunday,
  }));

  const guestPlayers: GuestPlayer[] = [
    {
      id: 'guest-sample-1',
      guestUid: 'GST-101',
      fullName: 'Samir (Guest)',
      phone: '+919811122233',
      email: null,
      createdForMatchId: 'match-sample-1',
      linkedPlayerId: null,
      linkedAt: null,
      createdAt: lastSunday,
    },
  ];

  // Build 1 completed sample Sunday match from real deliveries
  const matchId = 'match-sample-1';
  const rules = createDefaultMatchRules(matchId, 6, 5, false);
  rules.rulesConfirmed = true;

  const teamA: Team = {
    id: 'team-sample-a',
    matchId,
    side: 'A',
    name: 'Block A Strikers',
    shortName: 'BLK-A',
    captainTeamPlayerId: 'tp-sample-1',
  };
  const teamB: Team = {
    id: 'team-sample-b',
    matchId,
    side: 'B',
    name: 'Parkview Royals',
    shortName: 'PRK-R',
    captainTeamPlayerId: 'tp-sample-6',
  };

  const attendanceIds = Array.from({ length: 10 }, (_, i) => `att-sample-${i + 1}`);
  const attendance: MatchAttendance[] = [
    ...players.slice(0, 9).map((p, idx) => ({
      id: attendanceIds[idx],
      matchId,
      playerId: p.id,
      guestPlayerId: null,
      isAvailable: true,
      checkedInAt: lastSunday,
    })),
    {
      id: attendanceIds[9],
      matchId,
      playerId: null,
      guestPlayerId: guestPlayers[0].id,
      isAvailable: true,
      checkedInAt: lastSunday,
    },
  ];

  const teamPlayers: TeamPlayer[] = [
    { id: 'tp-sample-1', matchId, teamId: teamA.id, attendanceId: attendanceIds[0], playerId: players[0].id, guestPlayerId: null, isGuest: false, uidLabel: players[0].playerUid, displayName: players[0].fullName, isCaptain: true, battingOrder: 1 },
    { id: 'tp-sample-2', matchId, teamId: teamA.id, attendanceId: attendanceIds[1], playerId: players[1].id, guestPlayerId: null, isGuest: false, uidLabel: players[1].playerUid, displayName: players[1].fullName, isCaptain: false, battingOrder: 2 },
    { id: 'tp-sample-3', matchId, teamId: teamA.id, attendanceId: attendanceIds[2], playerId: players[2].id, guestPlayerId: null, isGuest: false, uidLabel: players[2].playerUid, displayName: players[2].fullName, isCaptain: false, battingOrder: 3 },
    { id: 'tp-sample-4', matchId, teamId: teamA.id, attendanceId: attendanceIds[3], playerId: players[3].id, guestPlayerId: null, isGuest: false, uidLabel: players[3].playerUid, displayName: players[3].fullName, isCaptain: false, battingOrder: 4 },
    { id: 'tp-sample-5', matchId, teamId: teamA.id, attendanceId: attendanceIds[9], playerId: null, guestPlayerId: guestPlayers[0].id, isGuest: true, uidLabel: guestPlayers[0].guestUid, displayName: guestPlayers[0].fullName, isCaptain: false, battingOrder: 5 },

    { id: 'tp-sample-6', matchId, teamId: teamB.id, attendanceId: attendanceIds[4], playerId: players[4].id, guestPlayerId: null, isGuest: false, uidLabel: players[4].playerUid, displayName: players[4].fullName, isCaptain: true, battingOrder: 1 },
    { id: 'tp-sample-7', matchId, teamId: teamB.id, attendanceId: attendanceIds[5], playerId: players[5].id, guestPlayerId: null, isGuest: false, uidLabel: players[5].playerUid, displayName: players[5].fullName, isCaptain: false, battingOrder: 2 },
    { id: 'tp-sample-8', matchId, teamId: teamB.id, attendanceId: attendanceIds[6], playerId: players[6].id, guestPlayerId: null, isGuest: false, uidLabel: players[6].playerUid, displayName: players[6].fullName, isCaptain: false, battingOrder: 3 },
    { id: 'tp-sample-9', matchId, teamId: teamB.id, attendanceId: attendanceIds[7], playerId: players[7].id, guestPlayerId: null, isGuest: false, uidLabel: players[7].playerUid, displayName: players[7].fullName, isCaptain: false, battingOrder: 4 },
    { id: 'tp-sample-10', matchId, teamId: teamB.id, attendanceId: attendanceIds[8], playerId: players[8].id, guestPlayerId: null, isGuest: false, uidLabel: players[8].playerUid, displayName: players[8].fullName, isCaptain: false, battingOrder: 5 },
  ];

  // Simulate 2 quick completed overs per innings for a clean historical scorecard
  rules.maxOvers = 2;
  const deliveries: Delivery[] = [];
  let inn1: Innings = {
    id: 'inn-sample-1',
    matchId,
    inningsNumber: 1,
    battingTeamId: teamA.id,
    bowlingTeamId: teamB.id,
    targetRuns: null,
    status: 'in_progress',
    totalRuns: 0,
    totalWickets: 0,
    legalBalls: 0,
    extrasTotal: 0,
    openingStrikerId: 'tp-sample-1',
    openingNonStrikerId: 'tp-sample-2',
    openingBowlerId: 'tp-sample-6',
    currentStrikerId: 'tp-sample-1',
    currentNonStrikerId: 'tp-sample-2',
    currentBowlerId: 'tp-sample-6',
    freeHitActive: false,
    consecutiveWides: 0,
    startedAt: lastSunday,
    completedAt: null,
  };

  const inn1Inputs = [
    { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'cover' as const, isWicket: false },
    { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'midwicket' as const, isWicket: false },
    { extraType: 'wide' as const, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false },
    { extraType: null, batterRuns: 6, runningRuns: 0, shotDirection: 'long_on' as const, isWicket: false },
    { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: true, wicket: { dismissedTeamPlayerId: 'tp-sample-2', dismissalType: 'caught' as const, fielderTeamPlayerId: 'tp-sample-8', newBatterTeamPlayerId: 'tp-sample-3' } },
    { extraType: null, batterRuns: 2, runningRuns: 0, shotDirection: 'square_leg' as const, isWicket: false },
    { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'straight' as const, isWicket: false },
    // Over 2 by tp-sample-7
    { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'extra_cover' as const, isWicket: false, bowlerId: 'tp-sample-7' },
    { extraType: 'no_ball' as const, batterRuns: 2, runningRuns: 0, shotDirection: 'point' as const, isWicket: false, bowlerId: 'tp-sample-7' },
    { extraType: null, batterRuns: 6, runningRuns: 0, shotDirection: 'long_off' as const, isWicket: false, bowlerId: 'tp-sample-7' },
    { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'fine_leg' as const, isWicket: false, bowlerId: 'tp-sample-7' },
    { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: false, bowlerId: 'tp-sample-7' },
    { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'straight' as const, isWicket: false, bowlerId: 'tp-sample-7' },
    { extraType: null, batterRuns: 2, runningRuns: 0, shotDirection: 'midwicket' as const, isWicket: false, bowlerId: 'tp-sample-7' },
  ];

  inn1Inputs.forEach((inp, idx) => {
    const res = evaluateDelivery(inn1, inp, rules, idx + 1);
    deliveries.push(res.delivery);
    inn1 = res.nextInnings;
  });

  let inn2: Innings = {
    id: 'inn-sample-2',
    matchId,
    inningsNumber: 2,
    battingTeamId: teamB.id,
    bowlingTeamId: teamA.id,
    targetRuns: inn1.totalRuns + 1,
    status: 'in_progress',
    totalRuns: 0,
    totalWickets: 0,
    legalBalls: 0,
    extrasTotal: 0,
    openingStrikerId: 'tp-sample-6',
    openingNonStrikerId: 'tp-sample-7',
    openingBowlerId: 'tp-sample-3',
    currentStrikerId: 'tp-sample-6',
    currentNonStrikerId: 'tp-sample-7',
    currentBowlerId: 'tp-sample-3',
    freeHitActive: false,
    consecutiveWides: 0,
    startedAt: lastSunday,
    completedAt: null,
  };

  const inn2Inputs = [
    { extraType: null, batterRuns: 6, runningRuns: 0, shotDirection: 'long_on' as const, isWicket: false },
    { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'cover' as const, isWicket: false },
    { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'third_man' as const, isWicket: false },
    { extraType: null, batterRuns: 0, runningRuns: 0, shotDirection: null, isWicket: true, wicket: { dismissedTeamPlayerId: 'tp-sample-7', dismissalType: 'bowled' as const, fielderTeamPlayerId: null, newBatterTeamPlayerId: 'tp-sample-8' } },
    { extraType: null, batterRuns: 2, runningRuns: 0, shotDirection: 'midwicket' as const, isWicket: false },
    { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'point' as const, isWicket: false },
    // Over 2 by Guest Samir (tp-sample-5)
    { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'extra_cover' as const, isWicket: false, bowlerId: 'tp-sample-5' },
    { extraType: null, batterRuns: 2, runningRuns: 0, shotDirection: 'square_leg' as const, isWicket: false, bowlerId: 'tp-sample-5' },
    { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'long_off' as const, isWicket: false, bowlerId: 'tp-sample-5' },
    { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'straight' as const, isWicket: false, bowlerId: 'tp-sample-5' },
    { extraType: null, batterRuns: 1, runningRuns: 0, shotDirection: 'cover' as const, isWicket: false, bowlerId: 'tp-sample-5' },
    { extraType: null, batterRuns: 4, runningRuns: 0, shotDirection: 'midwicket' as const, isWicket: false, bowlerId: 'tp-sample-5' },
  ];

  inn2Inputs.forEach((inp, idx) => {
    const res = evaluateDelivery(inn2, inp, rules, idx + 1);
    deliveries.push(res.delivery);
    inn2 = res.nextInnings;
  });

  const sampleMatch: MatchRecord = {
    id: matchId,
    matchName: 'Sunday Colony Classic #14',
    format: 'CUSTOM',
    oversPerInnings: 2,
    playersPerTeam: 5,
    totalInnings: 2,
    status: 'completed',
    tossWinnerTeamId: teamA.id,
    tossDecision: 'bat',
    currentInningsNumber: 2,
    startedAt: lastSunday,
    completedAt: lastSunday,
    createdAt: lastSunday,
    rules,
    attendance,
    teams: [teamA, teamB],
    teamPlayers,
    innings: [inn1, inn2],
    deliveries,
    result: null,
  };
  sampleMatch.result = computeMatchResult(sampleMatch);

  return {
    profiles: [adminProfile],
    players,
    guestPlayers,
    matches: [sampleMatch],
    activeProfileId: null, // User can sign in via OTP or Quick Dev Sign-In
  };
}
