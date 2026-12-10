import type { GuestPlayer, MatchAttendance, MatchRecord, RegisteredPlayer } from '@/types/cricket';
import { computePlayerCareerStats } from '@/lib/cricket/engine';

export interface EvaluatedPlayerForBalance {
  attendanceId: string;
  name: string;
  isGuest: boolean;
  isNew: boolean;
  rating: number; // 0..100, neutral 50 for new/guest
  battingScore: number;
  bowlingScore: number;
  fieldingScore: number;
  recentBonus: number;
  role: 'Batter' | 'Bowler' | 'All-Rounder' | 'New / Neutral';
}

export function evaluateAttendeesForBalancing(
  attendance: MatchAttendance[],
  players: RegisteredPlayer[],
  guestPlayers: GuestPlayer[],
  matches: MatchRecord[]
): EvaluatedPlayerForBalance[] {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const guestMap = new Map(guestPlayers.map((g) => [g.id, g]));

  return attendance.map((att) => {
    const reg = att.playerId ? playerMap.get(att.playerId) : undefined;
    const guest = att.guestPlayerId ? guestMap.get(att.guestPlayerId) : undefined;
    const resolvedPlayerId = reg?.id ?? guest?.linkedPlayerId ?? null;

    if (!resolvedPlayerId) {
      return {
        attendanceId: att.id,
        name: guest?.fullName ?? 'Guest Player',
        isGuest: Boolean(guest),
        isNew: true,
        rating: 50, // Neutral default for new/unlinked players
        battingScore: 20,
        bowlingScore: 17.5,
        fieldingScore: 7.5,
        recentBonus: 0,
        role: 'New / Neutral',
      };
    }

    const linkedGuests = new Set(
      guestPlayers.filter((g) => g.linkedPlayerId === resolvedPlayerId).map((g) => g.id)
    );
    const stats = computePlayerCareerStats(resolvedPlayerId, matches, linkedGuests);

    if (stats.matches === 0 || !stats.ratingBreakdown) {
      return {
        attendanceId: att.id,
        name: reg?.fullName ?? guest?.fullName ?? 'Player',
        isGuest: Boolean(guest),
        isNew: true,
        rating: 50,
        battingScore: 20,
        bowlingScore: 17.5,
        fieldingScore: 7.5,
        recentBonus: 0,
        role: 'New / Neutral',
      };
    }

    // Recent form adjustment (last 3 matches)
    const last3 = stats.recentForm.slice(0, 3);
    const recentAvgRuns =
      last3.length > 0 ? last3.reduce((s, x) => s + x.runs, 0) / last3.length : 0;
    const recentAvgWkts =
      last3.length > 0 ? last3.reduce((s, x) => s + x.wickets, 0) / last3.length : 0;
    const recentBonus = Number(
      Math.min(8, recentAvgRuns * 0.15 + recentAvgWkts * 2.5).toFixed(1)
    );

    const composite = Math.min(100, Math.round(stats.ratingBreakdown.overall * 0.85 + recentBonus * 1.5));

    return {
      attendanceId: att.id,
      name: reg?.fullName ?? guest?.fullName ?? 'Player',
      isGuest: Boolean(guest),
      isNew: false,
      rating: composite,
      battingScore: stats.ratingBreakdown.battingScore,
      bowlingScore: stats.ratingBreakdown.bowlingScore,
      fieldingScore: stats.ratingBreakdown.fieldingScore,
      recentBonus,
      role:
        stats.ratingBreakdown.roleLabel === 'Prospect'
          ? 'All-Rounder'
          : stats.ratingBreakdown.roleLabel,
    };
  });
}

export interface BalancedTeamsResult {
  teamAAttendanceIds: string[];
  teamBAttendanceIds: string[];
  teamAAvgRating: number;
  teamBAvgRating: number;
  teamABattingTotal: number;
  teamBBattingTotal: number;
  teamABowlingTotal: number;
  teamBBowlingTotal: number;
}

/**
 * Generates balanced Team A and Team B considering overall rating, batting, bowling,
 * and squad size parity.
 */
export function generateBalancedTeams(
  evaluated: EvaluatedPlayerForBalance[]
): BalancedTeamsResult {
  const sorted = [...evaluated].sort((a, b) => b.rating - a.rating);
  const teamA: EvaluatedPlayerForBalance[] = [];
  const teamB: EvaluatedPlayerForBalance[] = [];

  let sumA = 0;
  let sumB = 0;
  let batA = 0;
  let batB = 0;
  let bowlA = 0;
  let bowlB = 0;

  const targetMaxA = Math.ceil(sorted.length / 2);
  const targetMaxB = Math.floor(sorted.length / 2);

  for (const p of sorted) {
    if (teamA.length >= targetMaxA) {
      teamB.push(p);
      sumB += p.rating;
      batB += p.battingScore;
      bowlB += p.bowlingScore;
      continue;
    }
    if (teamB.length >= targetMaxB && teamA.length < targetMaxA) {
      teamA.push(p);
      sumA += p.rating;
      batA += p.battingScore;
      bowlA += p.bowlingScore;
      continue;
    }

    // Score placing player on A vs B minimizing rating + bat/bowl imbalance
    const diffIfA =
      Math.abs(sumA + p.rating - sumB) +
      0.35 * Math.abs(batA + p.battingScore - batB) +
      0.35 * Math.abs(bowlA + p.bowlingScore - bowlB);
    const diffIfB =
      Math.abs(sumA - (sumB + p.rating)) +
      0.35 * Math.abs(batA - (batB + p.battingScore)) +
      0.35 * Math.abs(bowlA - (bowlB + p.bowlingScore));

    if (diffIfA <= diffIfB) {
      teamA.push(p);
      sumA += p.rating;
      batA += p.battingScore;
      bowlA += p.bowlingScore;
    } else {
      teamB.push(p);
      sumB += p.rating;
      batB += p.battingScore;
      bowlB += p.bowlingScore;
    }
  }

  return {
    teamAAttendanceIds: teamA.map((x) => x.attendanceId),
    teamBAttendanceIds: teamB.map((x) => x.attendanceId),
    teamAAvgRating: teamA.length > 0 ? Number((sumA / teamA.length).toFixed(1)) : 0,
    teamBAvgRating: teamB.length > 0 ? Number((sumB / teamB.length).toFixed(1)) : 0,
    teamABattingTotal: Number(batA.toFixed(1)),
    teamBBattingTotal: Number(batB.toFixed(1)),
    teamABowlingTotal: Number(bowlA.toFixed(1)),
    teamBBowlingTotal: Number(bowlB.toFixed(1)),
  };
}
