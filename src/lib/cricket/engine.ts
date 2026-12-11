import type {
  BatterScorecardLine,
  BowlerScorecardLine,
  Delivery,
  DeliveryInput,
  DismissalType,
  ExtrasBreakdown,
  Innings,
  InningsScorecard,
  MatchRecord,
  MatchResult,
  MatchRules,
  OverSummaryPoint,
  PartnershipSummary,
  PlayerCareerStats,
  PlayerMatchFormPoint,
  PlayerRatingBreakdown,
  RuleChangeAudit,
  ShotDirection,
  Team,
  TeamPlayer,
  WicketRecord,
} from '@/types/cricket';
import {
  isLastManAllowedForTeam,
  resolveRulesForBattingTeam,
  resolveWidePenalty,
} from '@/lib/cricket/rules';
import { calculateRequiredRunRate, calculateRunRate, formatOvers, generateId } from '@/lib/utils';

export const SHOT_DIRECTIONS: Array<{
  id: ShotDirection;
  label: string;
  shortLabel: string;
  angleDeg: number; // 0 = straight down the ground (top), clockwise
}> = [
  { id: 'straight', label: 'Straight', shortLabel: 'STR', angleDeg: 0 },
  { id: 'long_off', label: 'Long Off', shortLabel: 'LOFF', angleDeg: 32 },
  { id: 'extra_cover', label: 'Extra Cover', shortLabel: 'ECVR', angleDeg: 64 },
  { id: 'cover', label: 'Cover', shortLabel: 'CVR', angleDeg: 95 },
  { id: 'point', label: 'Point', shortLabel: 'PNT', angleDeg: 126 },
  { id: 'third_man', label: 'Third Man', shortLabel: '3RD', angleDeg: 158 },
  { id: 'fine_leg', label: 'Fine Leg', shortLabel: 'FINE', angleDeg: 202 },
  { id: 'square_leg', label: 'Square Leg', shortLabel: 'SQ', angleDeg: 245 },
  { id: 'midwicket', label: 'Midwicket', shortLabel: 'MIDW', angleDeg: 292 },
  { id: 'long_on', label: 'Long On', shortLabel: 'LON', angleDeg: 328 },
];

export const DISMISSAL_OPTIONS: Array<{
  id: DismissalType;
  label: string;
  needsFielder: boolean;
  fielderLabel?: string;
  allowedOnFreeHit: boolean;
  countsForBowler: boolean;
  countsAsTeamWicket: boolean;
}> = [
  { id: 'bowled', label: 'Bowled', needsFielder: false, allowedOnFreeHit: false, countsForBowler: true, countsAsTeamWicket: true },
  { id: 'caught', label: 'Caught', needsFielder: true, fielderLabel: 'Catcher', allowedOnFreeHit: false, countsForBowler: true, countsAsTeamWicket: true },
  { id: 'caught_and_bowled', label: 'Caught & Bowled', needsFielder: false, allowedOnFreeHit: false, countsForBowler: true, countsAsTeamWicket: true },
  { id: 'run_out', label: 'Run Out', needsFielder: true, fielderLabel: 'Thrower / Fielder', allowedOnFreeHit: true, countsForBowler: false, countsAsTeamWicket: true },
  { id: 'stumped', label: 'Stumped', needsFielder: true, fielderLabel: 'Wicketkeeper', allowedOnFreeHit: false, countsForBowler: true, countsAsTeamWicket: true },
  { id: 'lbw', label: 'LBW', needsFielder: false, allowedOnFreeHit: false, countsForBowler: true, countsAsTeamWicket: true },
  { id: 'hit_wicket', label: 'Hit Wicket', needsFielder: false, allowedOnFreeHit: false, countsForBowler: true, countsAsTeamWicket: true },
  { id: 'one_tip_one_hand', label: 'One-Tip One-Hand', needsFielder: true, fielderLabel: 'Catcher', allowedOnFreeHit: false, countsForBowler: true, countsAsTeamWicket: true },
  { id: 'retired_out', label: 'Retired Out', needsFielder: false, allowedOnFreeHit: true, countsForBowler: false, countsAsTeamWicket: true },
  { id: 'retired_hurt', label: 'Retired Hurt', needsFielder: false, allowedOnFreeHit: true, countsForBowler: false, countsAsTeamWicket: false },
  { id: 'other', label: 'Other', needsFielder: false, allowedOnFreeHit: false, countsForBowler: false, countsAsTeamWicket: true },
];

export interface ReplayStepResult {
  innings: Innings;
  deliveries: Delivery[];
  overJustCompleted: boolean;
}

/**
 * Evaluate a single delivery input against current innings state and match rules.
 * Pure deterministic function — does not mutate inputs.
 */
export function evaluateDelivery(
  innings: Innings,
  input: DeliveryInput,
  rawRules: MatchRules,
  sequenceNumber: number,
  battingTeamSide?: 'A' | 'B' | null,
  battingSquadCount?: number
): { delivery: Delivery; nextInnings: Innings; overJustCompleted: boolean } {
  const rules = resolveRulesForBattingTeam(rawRules, battingTeamSide, battingSquadCount);
  const strikerId = innings.currentStrikerId;
  const nonStrikerId = innings.currentNonStrikerId;
  const bowlerId = input.bowlerId || innings.currentBowlerId;

  if (!strikerId) {
    throw new Error('Cannot record delivery without an active striker.');
  }
  if (!bowlerId) {
    throw new Error('Cannot record delivery without an active bowler.');
  }

  let batterRuns = 0;
  let extras = 0;
  let penaltyRuns = 0;
  let runningRuns = 0;
  let isLegalDelivery = true;
  let consecutiveWideSeq = 0;
  let nextConsecutiveWides = 0;
  let nextFreeHitActive = false;
  let runsForStrikeRotation = 0;
  let isBoundaryFour = false;
  let isBoundarySix = false;

  const extraType = input.extraType;

  if (extraType === null) {
    isLegalDelivery = true;
    batterRuns = Math.max(0, input.batterRuns);
    runningRuns = batterRuns;
    runsForStrikeRotation = batterRuns;
    nextFreeHitActive = false;
    isBoundaryFour = batterRuns === 4;
    isBoundarySix = batterRuns === 6;
  } else if (extraType === 'wide') {
    nextConsecutiveWides = innings.consecutiveWides + 1;
    consecutiveWideSeq = nextConsecutiveWides;
    const widePenalty = resolveWidePenalty(nextConsecutiveWides, rules);
    const additionalRunning = rules.wideBattersCanRunAdditional
      ? Math.max(0, input.runningRuns)
      : 0;

    penaltyRuns = widePenalty;
    runningRuns = additionalRunning;

    if (rules.wideAdditionalRunsAddedToTeam) {
      if (rules.wideAdditionalRunsCountAsBatterRuns) {
        batterRuns = additionalRunning;
        extras = widePenalty;
      } else {
        batterRuns = 0;
        extras = widePenalty + additionalRunning;
      }
    } else {
      batterRuns = 0;
      extras = widePenalty;
    }

    isLegalDelivery = rules.wideCountsAsLegal;
    runsForStrikeRotation = additionalRunning;
    nextFreeHitActive =
      innings.freeHitActive && (!isLegalDelivery || rules.freeHitCarriesOverOnExtras);
    isBoundaryFour = batterRuns === 4;
    isBoundarySix = batterRuns === 6;
  } else if (extraType === 'no_ball') {
    nextConsecutiveWides = 0;
    const nbPenalty = Math.max(0, rules.noBallPenaltyRuns);
    const offBat = rules.noBallBatterCanScoreOffBat ? Math.max(0, input.batterRuns) : 0;
    const additionalRunning = rules.noBallAdditionalRunningAllowed
      ? Math.max(0, input.runningRuns)
      : 0;

    penaltyRuns = nbPenalty;
    runningRuns = offBat + additionalRunning;

    if (rules.noBallBatterRunsCountInStats) {
      batterRuns = offBat;
      extras = nbPenalty + additionalRunning;
    } else {
      batterRuns = 0;
      extras = nbPenalty + offBat + additionalRunning;
    }

    isLegalDelivery = rules.noBallCountsAsLegal;
    runsForStrikeRotation = offBat + additionalRunning;
    if (rules.noBallFreeHitAwarded) {
      nextFreeHitActive = true;
    } else {
      nextFreeHitActive =
        innings.freeHitActive && (!isLegalDelivery || rules.freeHitCarriesOverOnExtras);
    }
    isBoundaryFour = offBat === 4;
    isBoundarySix = offBat === 6;
  } else if (extraType === 'bye' || extraType === 'leg_bye') {
    nextConsecutiveWides = 0;
    const running = Math.max(0, input.runningRuns || input.batterRuns);
    isLegalDelivery = true;
    batterRuns = 0;
    extras = running;
    runningRuns = running;
    runsForStrikeRotation = running;
    nextFreeHitActive = false;
  } else if (extraType === 'penalty') {
    nextConsecutiveWides = 0;
    const pen = Math.max(0, input.runningRuns || input.batterRuns);
    isLegalDelivery = false;
    batterRuns = 0;
    penaltyRuns = pen;
    extras = pen;
    runningRuns = 0;
    runsForStrikeRotation = 0;
    nextFreeHitActive = innings.freeHitActive;
  }

  const totalRuns = batterRuns + extras;
  const legalBallsBefore = innings.legalBalls;
  const overNumber = Math.floor(legalBallsBefore / 6);
  const legalBallsAfter = isLegalDelivery ? legalBallsBefore + 1 : legalBallsBefore;
  const ballNumber = isLegalDelivery
    ? ((legalBallsAfter - 1) % 6) + 1
    : (legalBallsBefore % 6) + 1;

  const overJustCompleted = isLegalDelivery && legalBallsAfter > 0 && legalBallsAfter % 6 === 0;

  // Evaluate wicket & free-hit protection
  let isWicket = Boolean(input.isWicket && input.wicket);
  let dismissalType: DismissalType | null = isWicket ? input.wicket!.dismissalType : null;
  let wicketRecord: WicketRecord | null = null;
  let nextTotalWickets = innings.totalWickets;

  // Strike rotation from completed runs first
  let nextStrikerId: string | null = strikerId;
  let nextNonStrikerId: string | null = nonStrikerId;

  if (nextNonStrikerId && runsForStrikeRotation % 2 === 1) {
    [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
  }

  const deliveryId = generateId();
  const nextTotalRuns = innings.totalRuns + totalRuns;

  if (isWicket && input.wicket) {
    const meta = DISMISSAL_OPTIONS.find((d) => d.id === input.wicket!.dismissalType);
    if (innings.freeHitActive && meta && !meta.allowedOnFreeHit) {
      // Protected by Free Hit — cancel wicket unless allowed (run_out / retired)
      isWicket = false;
      dismissalType = null;
    } else {
      const countsAsTeamWicket = meta ? meta.countsAsTeamWicket : true;
      const countsForBowler = meta ? meta.countsForBowler : false;

      if (countsAsTeamWicket) {
        nextTotalWickets += 1;
      }

      if (input.wicket.crossedBeforeDismissal && nextNonStrikerId && runsForStrikeRotation % 2 === 0) {
        [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
      }

      const dismissedId = input.wicket.dismissedTeamPlayerId;
      const newBatterId = input.wicket.newBatterTeamPlayerId;

      if (dismissedId === nextStrikerId) {
        nextStrikerId = newBatterId;
      } else if (dismissedId === nextNonStrikerId) {
        nextNonStrikerId = newBatterId;
      } else {
        // Fallback if dismissed was original striker
        nextStrikerId = newBatterId;
      }

      // Support Last Man Batting: if striker ended up null and non-striker is still in, move survivor to strike
      if (!nextStrikerId && nextNonStrikerId) {
        nextStrikerId = nextNonStrikerId;
        nextNonStrikerId = null;
      }

      wicketRecord = {
        id: generateId(),
        matchId: innings.matchId,
        inningsId: innings.id,
        deliveryId,
        dismissedTeamPlayerId: dismissedId,
        bowlerTeamPlayerId: bowlerId,
        fielderTeamPlayerId: input.wicket.fielderTeamPlayerId,
        newBatterTeamPlayerId: newBatterId,
        dismissalType: input.wicket.dismissalType,
        countsAsTeamWicket,
        countsForBowler,
        crossedBeforeDismissal: Boolean(input.wicket.crossedBeforeDismissal),
        wicketNumber: nextTotalWickets,
        teamScoreAtFall: nextTotalRuns,
        oversAtFall: formatOvers(legalBallsAfter),
      };
    }
  }

  // End-of-over strike rotation
  if (overJustCompleted && nextStrikerId && nextNonStrikerId) {
    [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
  }

  // Check innings completion (respect Super Over limits if active)
  const effectiveMaxOvers = innings.isSuperOver ? (innings.superOverOvers ?? 1) : rules.maxOvers;
  const effectiveMaxWickets = innings.isSuperOver
    ? (innings.superOverMaxWickets ?? 2)
    : rules.maxWickets;

  const targetReached = innings.targetRuns !== null && nextTotalRuns >= innings.targetRuns;
  const noBattersLeft =
    nextStrikerId === null || (!rules.lastManBatting && nextNonStrikerId === null);
  const allOut = nextTotalWickets >= effectiveMaxWickets || noBattersLeft;
  const oversCompleted = legalBallsAfter >= effectiveMaxOvers * 6;
  const inningsCompleted = targetReached || allOut || oversCompleted;

  const delivery: Delivery = {
    id: deliveryId,
    matchId: innings.matchId,
    inningsId: innings.id,
    sequenceNumber,
    overNumber,
    ballNumber,
    strikerId,
    nonStrikerId,
    bowlerId,
    batterRuns,
    extras,
    extraType,
    penaltyRuns,
    runningRuns,
    totalRuns,
    isWicket,
    dismissalType,
    shotDirection: input.shotDirection,
    isLegalDelivery,
    isFreeHit: innings.freeHitActive,
    consecutiveWideSeq,
    isBoundaryFour,
    isBoundarySix,
    notes: input.notes ?? null,
    clientMutationId: input.clientMutationId || generateId(),
    recordedAt: new Date().toISOString(),
    wicket: wicketRecord,
  };

  const nextInnings: Innings = {
    ...innings,
    totalRuns: nextTotalRuns,
    totalWickets: nextTotalWickets,
    legalBalls: legalBallsAfter,
    extrasTotal: innings.extrasTotal + extras,
    currentStrikerId: nextStrikerId,
    currentNonStrikerId: nextNonStrikerId,
    // Clear currentBowlerId on over completion (when innings continues) so UI prompts for next bowler
    currentBowlerId: overJustCompleted && !inningsCompleted ? null : bowlerId,
    freeHitActive: inningsCompleted ? false : nextFreeHitActive,
    consecutiveWides: nextConsecutiveWides,
    status: inningsCompleted ? 'completed' : 'in_progress',
    completedAt: inningsCompleted ? new Date().toISOString() : null,
  };

  return { delivery, nextInnings, overJustCompleted };
}

/**
 * Replays all deliveries in an innings from the opening lineup.
 * Respects mid-match rule change effective points so historical deliveries
 * are never silently rewritten when rules change later in the innings.
 */
export function replayInnings(
  baseInnings: Innings,
  deliveries: Delivery[],
  rules: MatchRules,
  ruleChanges: RuleChangeAudit[] = [],
  battingTeamSide?: 'A' | 'B' | null,
  battingSquadCount?: number
): ReplayStepResult {
  const ordered = [...deliveries].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const orderedRuleChanges = [...ruleChanges].sort(
    (a, b) =>
      (a.effectiveFromSequenceByInnings[baseInnings.id] ?? Number.MAX_SAFE_INTEGER) -
      (b.effectiveFromSequenceByInnings[baseInnings.id] ?? Number.MAX_SAFE_INTEGER)
  );

  const resolveRulesForSequence = (seq: number): MatchRules => {
    const applicable = orderedRuleChanges.filter(
      (rc) => rc.effectiveFromSequenceByInnings[baseInnings.id] !== undefined
    );
    if (applicable.length === 0) return rules;
    // If seq is before the first rule change, use the first change's previousRules snapshot
    const firstCutoff = applicable[0].effectiveFromSequenceByInnings[baseInnings.id];
    if (seq < firstCutoff) return applicable[0].previousRules;
    let active = rules;
    for (const rc of applicable) {
      const cutoff = rc.effectiveFromSequenceByInnings[baseInnings.id];
      if (seq >= cutoff) active = rc.newRules;
    }
    return active;
  };

  let state: Innings = {
    ...baseInnings,
    totalRuns: 0,
    totalWickets: 0,
    legalBalls: 0,
    extrasTotal: 0,
    currentStrikerId: baseInnings.openingStrikerId ?? ordered[0]?.strikerId ?? baseInnings.currentStrikerId,
    currentNonStrikerId:
      baseInnings.openingNonStrikerId ?? ordered[0]?.nonStrikerId ?? baseInnings.currentNonStrikerId,
    currentBowlerId: baseInnings.openingBowlerId ?? ordered[0]?.bowlerId ?? baseInnings.currentBowlerId,
    freeHitActive: false,
    consecutiveWides: 0,
    status: 'in_progress',
    completedAt: null,
  };

  const batterChanges = baseInnings.batterChanges ?? [];
  const applyBatterChangesAfter = (seq: number) => {
    for (const bc of batterChanges) {
      if (bc.afterSequenceNumber === seq) {
        if (bc.slot === 'striker') state.currentStrikerId = bc.inBatterId;
        else state.currentNonStrikerId = bc.inBatterId;
      }
    }
  };
  applyBatterChangesAfter(0);

  const replayedDeliveries: Delivery[] = [];
  let overJustCompleted = false;

  for (let idx = 0; idx < ordered.length; idx++) {
    const d = ordered[idx];
    const input: DeliveryInput = {
      clientMutationId: d.clientMutationId,
      bowlerId: d.bowlerId,
      extraType: d.extraType,
      batterRuns:
        d.extraType === 'no_ball'
          ? d.batterRuns > 0
            ? d.batterRuns
            : Math.max(0, d.runningRuns)
          : d.extraType === 'bye' || d.extraType === 'leg_bye' || d.extraType === 'penalty'
            ? 0
            : d.batterRuns,
      runningRuns:
        d.extraType === 'wide'
          ? d.runningRuns
          : d.extraType === 'no_ball'
            ? Math.max(0, d.runningRuns - d.batterRuns)
            : d.extraType === 'bye' || d.extraType === 'leg_bye'
              ? d.runningRuns || d.extras
              : d.extraType === 'penalty'
                ? d.penaltyRuns || d.extras
                : 0,
      shotDirection: d.shotDirection,
      isWicket: d.isWicket,
      wicket: d.wicket
        ? {
            dismissedTeamPlayerId: d.wicket.dismissedTeamPlayerId,
            dismissalType: d.wicket.dismissalType,
            fielderTeamPlayerId: d.wicket.fielderTeamPlayerId,
            newBatterTeamPlayerId: d.wicket.newBatterTeamPlayerId,
            crossedBeforeDismissal: d.wicket.crossedBeforeDismissal,
          }
        : null,
      notes: d.notes,
    };

    const seqNum = idx + 1;
    const effectiveRules = resolveRulesForSequence(seqNum);
    const evaluated = evaluateDelivery(
      state,
      input,
      effectiveRules,
      seqNum,
      battingTeamSide,
      battingSquadCount
    );
    const preservedDelivery: Delivery = {
      ...evaluated.delivery,
      id: d.id,
      recordedAt: d.recordedAt,
      wicket: evaluated.delivery.wicket
        ? {
            ...evaluated.delivery.wicket,
            id: d.wicket?.id ?? evaluated.delivery.wicket.id,
            deliveryId: d.id,
          }
        : null,
    };

    replayedDeliveries.push(preservedDelivery);
    state = evaluated.nextInnings;
    overJustCompleted = evaluated.overJustCompleted;
    applyBatterChangesAfter(seqNum);
  }

  return {
    innings: state,
    deliveries: replayedDeliveries,
    overJustCompleted,
  };
}

export interface BowlerEligibilityResult {
  allowed: boolean;
  reason: string | null;
  bowledLastCompletedOver: boolean;
  legalBallsBowled: number;
  maxBallsAllowed: number | null;
}

/**
 * Returns the bowler ID who completed the immediately preceding over (`currentOverIdx - 1`),
 * or null if no prior over has been completed in this innings.
 */
export function getLastCompletedOverBowlerId(
  innings: Pick<Innings, 'legalBalls'>,
  innDeliveries: Delivery[]
): string | null {
  if (innings.legalBalls < 6) return null;
  const currentOverIdx = Math.floor(innings.legalBalls / 6);
  const prevOverIdx = currentOverIdx - 1;
  const prevOverDeliveries = innDeliveries
    .filter((d) => d.isLegalDelivery && d.overNumber === prevOverIdx)
    .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  if (prevOverDeliveries.length > 0) {
    return prevOverDeliveries[prevOverDeliveries.length - 1].bowlerId;
  }
  return null;
}

/**
 * Validates whether a bowler is eligible to bowl next:
 * 1) Cannot bowl two consecutive overs (unless squad only has 1 bowler).
 * 2) Cannot exceed configured `maxOversPerBowler` (or 1 over in Super Over).
 */
export function getBowlerEligibility(params: {
  bowlerId: string;
  innings: Pick<Innings, 'legalBalls' | 'isSuperOver'>;
  innDeliveries: Delivery[];
  rules: Pick<MatchRules, 'maxOversPerBowler'>;
  bowlingSquadCount?: number;
}): BowlerEligibilityResult {
  const { bowlerId, innings, innDeliveries, rules, bowlingSquadCount = 0 } = params;
  const legalBallsBowled = innDeliveries.filter(
    (d) => d.bowlerId === bowlerId && d.isLegalDelivery
  ).length;

  const lastOverBowlerId = getLastCompletedOverBowlerId(innings, innDeliveries);
  const bowledLastCompletedOver = lastOverBowlerId === bowlerId;

  const maxOversLimit = innings.isSuperOver ? 1 : rules.maxOversPerBowler;
  const maxBallsAllowed =
    maxOversLimit !== null && maxOversLimit !== undefined && maxOversLimit > 0
      ? maxOversLimit * 6
      : null;

  const reachedMaxOvers = maxBallsAllowed !== null && legalBallsBowled >= maxBallsAllowed;

  if (bowledLastCompletedOver && bowlingSquadCount !== 1) {
    return {
      allowed: false,
      reason: 'Cannot bowl 2 consecutive overs',
      bowledLastCompletedOver: true,
      legalBallsBowled,
      maxBallsAllowed,
    };
  }

  if (reachedMaxOvers) {
    return {
      allowed: false,
      reason: `Max ${maxOversLimit} ov/bowler reached`,
      bowledLastCompletedOver,
      legalBallsBowled,
      maxBallsAllowed,
    };
  }

  return {
    allowed: true,
    reason: null,
    bowledLastCompletedOver,
    legalBallsBowled,
    maxBallsAllowed,
  };
}

/**
 * Derive match result from completed innings.
 */
export function computeMatchResult(match: MatchRecord): MatchResult | null {
  const teamById = new Map(match.teams.map((t) => [t.id, t]));

  // Handle Super Over innings if any exist (inningsNumber >= 3)
  const superOverInnings = match.innings
    .filter((i) => i.isSuperOver || i.inningsNumber >= 3)
    .sort((a, b) => a.inningsNumber - b.inningsNumber);

  if (superOverInnings.length > 0) {
    const latestNum = superOverInnings[superOverInnings.length - 1].inningsNumber;
    // Odd innings number means 1st innings of a Super Over pair; wait for 2nd SO innings
    if (latestNum % 2 === 1) return null;
    const so1 = superOverInnings.find((i) => i.inningsNumber === latestNum - 1);
    const so2 = superOverInnings.find((i) => i.inningsNumber === latestNum);
    if (!so1 || !so2 || so2.status !== 'completed') return null;

    const soTeam1 = teamById.get(so1.battingTeamId);
    const soTeam2 = teamById.get(so2.battingTeamId);
    if (so2.totalRuns > so1.totalRuns) {
      return {
        id: match.result?.id ?? generateId(),
        matchId: match.id,
        winnerTeamId: so2.battingTeamId,
        loserTeamId: so1.battingTeamId,
        resultType: 'won_by_wickets',
        margin: Math.max(1, (so2.superOverMaxWickets ?? 2) - so2.totalWickets),
        resultSummary: `${soTeam2?.name ?? 'Team'} won in Super Over (${so2.totalRuns}/${so2.totalWickets} vs ${so1.totalRuns}/${so1.totalWickets})`,
        playerOfMatchTeamPlayerId: match.result?.playerOfMatchTeamPlayerId ?? null,
      };
    }
    if (so1.totalRuns > so2.totalRuns) {
      return {
        id: match.result?.id ?? generateId(),
        matchId: match.id,
        winnerTeamId: so1.battingTeamId,
        loserTeamId: so2.battingTeamId,
        resultType: 'won_by_runs',
        margin: so1.totalRuns - so2.totalRuns,
        resultSummary: `${soTeam1?.name ?? 'Team'} won in Super Over (${so1.totalRuns}/${so1.totalWickets} vs ${so2.totalRuns}/${so2.totalWickets})`,
        playerOfMatchTeamPlayerId: match.result?.playerOfMatchTeamPlayerId ?? null,
      };
    }
    return {
      id: match.result?.id ?? generateId(),
      matchId: match.id,
      winnerTeamId: null,
      loserTeamId: null,
      resultType: 'tied',
      margin: 0,
      resultSummary: `Super Over tied (${so1.totalRuns} each)`,
      playerOfMatchTeamPlayerId: match.result?.playerOfMatchTeamPlayerId ?? null,
    };
  }

  const inn1 = match.innings.find((i) => i.inningsNumber === 1);
  const inn2 = match.innings.find((i) => i.inningsNumber === 2);

  if (!inn1) return null;

  if (match.totalInnings === 1) {
    if (inn1.status !== 'completed') return null;
    const batTeam = teamById.get(inn1.battingTeamId);
    return {
      id: match.result?.id ?? generateId(),
      matchId: match.id,
      winnerTeamId: inn1.battingTeamId,
      loserTeamId: inn1.bowlingTeamId,
      resultType: 'won_by_runs',
      margin: inn1.totalRuns,
      resultSummary: `${batTeam?.name ?? 'Team'} scored ${inn1.totalRuns}/${inn1.totalWickets} in ${formatOvers(inn1.legalBalls)} overs`,
      playerOfMatchTeamPlayerId: match.result?.playerOfMatchTeamPlayerId ?? null,
    };
  }

  if (!inn2 || inn2.status !== 'completed') return null;

  const team1 = teamById.get(inn1.battingTeamId);
  const team2 = teamById.get(inn2.battingTeamId);
  const target = inn1.totalRuns + 1;

  if (inn2.totalRuns >= target) {
    const batSquadCount = match.teamPlayers.filter((tp) => tp.teamId === inn2.battingTeamId).length;
    const lmAllowed = isLastManAllowedForTeam(match.rules, team2?.side);
    const effectiveMaxWickets =
      batSquadCount > 0
        ? lmAllowed
          ? batSquadCount
          : Math.max(1, batSquadCount - 1)
        : match.rules.maxWickets;
    const wicketsRemaining = Math.max(1, effectiveMaxWickets - inn2.totalWickets);
    return {
      id: match.result?.id ?? generateId(),
      matchId: match.id,
      winnerTeamId: inn2.battingTeamId,
      loserTeamId: inn2.bowlingTeamId,
      resultType: 'won_by_wickets',
      margin: wicketsRemaining,
      resultSummary: `${team2?.name ?? 'Chasing team'} won by ${wicketsRemaining} wicket${wicketsRemaining === 1 ? '' : 's'}`,
      playerOfMatchTeamPlayerId: match.result?.playerOfMatchTeamPlayerId ?? null,
    };
  }

  if (inn2.totalRuns === inn1.totalRuns) {
    return {
      id: match.result?.id ?? generateId(),
      matchId: match.id,
      winnerTeamId: null,
      loserTeamId: null,
      resultType: 'tied',
      margin: 0,
      resultSummary: `Match tied (${inn1.totalRuns} each)`,
      playerOfMatchTeamPlayerId: match.result?.playerOfMatchTeamPlayerId ?? null,
    };
  }

  const runsMargin = inn1.totalRuns - inn2.totalRuns;
  return {
    id: match.result?.id ?? generateId(),
    matchId: match.id,
    winnerTeamId: inn1.battingTeamId,
    loserTeamId: inn1.bowlingTeamId,
    resultType: 'won_by_runs',
    margin: runsMargin,
    resultSummary: `${team1?.name ?? 'Defending team'} won by ${runsMargin} run${runsMargin === 1 ? '' : 's'}`,
    playerOfMatchTeamPlayerId: match.result?.playerOfMatchTeamPlayerId ?? null,
  };
}

function formatDismissalText(wicket: WicketRecord | undefined, tpMap: Map<string, TeamPlayer>): string {
  if (!wicket) return 'not out';
  const bowler = wicket.bowlerTeamPlayerId ? tpMap.get(wicket.bowlerTeamPlayerId)?.displayName : undefined;
  const fielder = wicket.fielderTeamPlayerId ? tpMap.get(wicket.fielderTeamPlayerId)?.displayName : undefined;

  switch (wicket.dismissalType) {
    case 'bowled':
      return `b ${bowler ?? ''}`.trim();
    case 'caught':
      return `c ${fielder ?? 'sub'} b ${bowler ?? ''}`.trim();
    case 'caught_and_bowled':
      return `c & b ${bowler ?? ''}`.trim();
    case 'one_tip_one_hand':
      return `c (1-tip) ${fielder ?? ''} b ${bowler ?? ''}`.trim();
    case 'lbw':
      return `lbw b ${bowler ?? ''}`.trim();
    case 'stumped':
      return `st ${fielder ?? 'wk'} b ${bowler ?? ''}`.trim();
    case 'hit_wicket':
      return `hit wicket b ${bowler ?? ''}`.trim();
    case 'run_out':
      return `run out (${fielder ?? 'field'})`;
    case 'retired_out':
      return 'retired out';
    case 'retired_hurt':
      return 'retired hurt';
    default:
      return 'out';
  }
}

/**
 * Compute full scorecard (batters, bowlers, extras, fall of wickets, shot breakdown)
 * directly from delivery records.
 */
export function buildInningsScorecard(
  match: MatchRecord,
  innings: Innings
): InningsScorecard {
  const deliveries = match.deliveries
    .filter((d) => d.inningsId === innings.id)
    .sort((a, b) => a.sequenceNumber - b.sequenceNumber);

  const tpMap = new Map(match.teamPlayers.map((tp) => [tp.id, tp]));
  const battingSquad = match.teamPlayers
    .filter((tp) => tp.teamId === innings.battingTeamId)
    .sort((a, b) => a.battingOrder - b.battingOrder);

  const battingTeam =
    match.teams.find((t) => t.id === innings.battingTeamId) ??
    ({ id: innings.battingTeamId, matchId: match.id, side: 'A', name: 'Batting', shortName: 'BAT', captainTeamPlayerId: null } as Team);
  const bowlingTeam =
    match.teams.find((t) => t.id === innings.bowlingTeamId) ??
    ({ id: innings.bowlingTeamId, matchId: match.id, side: 'B', name: 'Bowling', shortName: 'BWL', captainTeamPlayerId: null } as Team);

  const extras: ExtrasBreakdown = { wide: 0, noBall: 0, bye: 0, legBye: 0, penalty: 0, total: 0 };
  const batterOrder: string[] = [];
  const batterStats = new Map<
    string,
    { runs: number; balls: number; fours: number; sixes: number; wicket?: WicketRecord }
  >();
  const ensureBatter = (id: string | null | undefined) => {
    if (!id) return;
    if (!batterStats.has(id)) {
      batterOrder.push(id);
      batterStats.set(id, { runs: 0, balls: 0, fours: 0, sixes: 0 });
    }
  };

  ensureBatter(innings.openingStrikerId);
  ensureBatter(innings.openingNonStrikerId);

  const bowlerOrder: string[] = [];
  const bowlerStats = new Map<
    string,
    { legalBalls: number; runsConceded: number; wickets: number; wides: number; noBalls: number; overRuns: Map<number, { runs: number; legalBalls: number }> }
  >();
  const ensureBowler = (id: string) => {
    if (!bowlerStats.has(id)) {
      bowlerOrder.push(id);
      bowlerStats.set(id, {
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
        overRuns: new Map(),
      });
    }
    return bowlerStats.get(id)!;
  };

  const fallOfWickets: InningsScorecard['fallOfWickets'] = [];
  const partnerships: PartnershipSummary[] = [];
  const overMap = new Map<number, { runs: number; wickets: number; legalBallsEnd: number; cumRunsEnd: number }>();
  const shotBreakdown = {} as Record<ShotDirection, { count: number; runs: number }>;

  let pBatter1Id = innings.openingStrikerId ?? deliveries[0]?.strikerId ?? '';
  let pBatter2Id: string | null = innings.openingNonStrikerId ?? deliveries[0]?.nonStrikerId ?? null;
  let pRuns1 = 0;
  let pBalls1 = 0;
  let pRuns2 = 0;
  let pBalls2 = 0;
  let pExtras = 0;
  let pTotalRuns = 0;
  let pTotalBalls = 0;
  let pWicketCount = 1;
  let runningCumRuns = 0;
  let runningLegalBalls = 0;

  for (const d of deliveries) {
    ensureBatter(d.strikerId);
    ensureBatter(d.nonStrikerId);
    if (!pBatter1Id) pBatter1Id = d.strikerId;
    if (pBatter2Id === null && d.nonStrikerId && d.nonStrikerId !== pBatter1Id) {
      pBatter2Id = d.nonStrikerId;
    }

    const bStat = batterStats.get(d.strikerId)!;
    bStat.runs += d.batterRuns;
    // Wides don't count as balls faced by the batter; legal balls and no-balls faced count
    if (d.extraType !== 'wide' && d.extraType !== 'penalty') {
      bStat.balls += 1;
    }
    if (d.isBoundaryFour) bStat.fours += 1;
    if (d.isBoundarySix) bStat.sixes += 1;

    // Track partnership runs/balls
    pTotalRuns += d.totalRuns;
    pExtras += d.extras;
    if (d.isLegalDelivery) pTotalBalls += 1;
    if (d.strikerId === pBatter1Id) {
      pRuns1 += d.batterRuns;
      if (d.extraType !== 'wide' && d.extraType !== 'penalty') pBalls1 += 1;
    } else if (d.strikerId === pBatter2Id) {
      pRuns2 += d.batterRuns;
      if (d.extraType !== 'wide' && d.extraType !== 'penalty') pBalls2 += 1;
    }

    // Track over-by-over summary
    runningCumRuns += d.totalRuns;
    if (d.isLegalDelivery) runningLegalBalls += 1;
    const ovRec = overMap.get(d.overNumber) ?? {
      runs: 0,
      wickets: 0,
      legalBallsEnd: runningLegalBalls,
      cumRunsEnd: runningCumRuns,
    };
    ovRec.runs += d.totalRuns;
    ovRec.legalBallsEnd = runningLegalBalls;
    ovRec.cumRunsEnd = runningCumRuns;
    if (d.isWicket && d.wicket?.countsAsTeamWicket) {
      ovRec.wickets += 1;
    }
    overMap.set(d.overNumber, ovRec);

    if (d.shotDirection && d.shotDirection !== 'skip') {
      const prev = shotBreakdown[d.shotDirection] ?? { count: 0, runs: 0 };
      shotBreakdown[d.shotDirection] = {
        count: prev.count + 1,
        runs: prev.runs + d.batterRuns,
      };
    }

    // Extras breakdown
    if (d.extraType === 'wide') extras.wide += d.extras;
    else if (d.extraType === 'no_ball') extras.noBall += d.extras;
    else if (d.extraType === 'bye') extras.bye += d.extras;
    else if (d.extraType === 'leg_bye') extras.legBye += d.extras;
    else if (d.extraType === 'penalty') extras.penalty += d.extras;
    extras.total += d.extras;

    // Bowler stats
    const bw = ensureBowler(d.bowlerId);
    if (d.isLegalDelivery) bw.legalBalls += 1;
    if (d.extraType === 'wide') bw.wides += 1;
    if (d.extraType === 'no_ball') bw.noBalls += 1;

    // Byes, leg-byes, and team penalties are not charged to bowler's runs conceded
    const bowlerChargedRuns =
      d.extraType === 'bye' || d.extraType === 'leg_bye' || d.extraType === 'penalty'
        ? 0
        : d.totalRuns;
    bw.runsConceded += bowlerChargedRuns;

    const ovEntry = bw.overRuns.get(d.overNumber) ?? { runs: 0, legalBalls: 0 };
    ovEntry.runs += bowlerChargedRuns;
    if (d.isLegalDelivery) ovEntry.legalBalls += 1;
    bw.overRuns.set(d.overNumber, ovEntry);

    if (d.isWicket && d.wicket) {
      ensureBatter(d.wicket.dismissedTeamPlayerId);
      const dismissedStat = batterStats.get(d.wicket.dismissedTeamPlayerId)!;
      dismissedStat.wicket = d.wicket;
      if (d.wicket.newBatterTeamPlayerId) {
        ensureBatter(d.wicket.newBatterTeamPlayerId);
      }
      if (d.wicket.countsForBowler) {
        bw.wickets += 1;
      }
      if (d.wicket.countsAsTeamWicket) {
        fallOfWickets.push({
          wicketNumber: d.wicket.wicketNumber,
          scoreAtFall: d.wicket.teamScoreAtFall,
          oversAtFall: d.wicket.oversAtFall,
          batterName: tpMap.get(d.wicket.dismissedTeamPlayerId)?.displayName ?? 'Batter',
          dismissalText: formatDismissalText(d.wicket, tpMap),
        });
      }

      if (pBatter1Id) {
        partnerships.push({
          wicketNumber: pWicketCount,
          batter1Id: pBatter1Id,
          batter1Name: tpMap.get(pBatter1Id)?.displayName ?? 'Batter 1',
          batter1Runs: pRuns1,
          batter1Balls: pBalls1,
          batter2Id: pBatter2Id,
          batter2Name: pBatter2Id ? (tpMap.get(pBatter2Id)?.displayName ?? 'Batter 2') : 'Last Man',
          batter2Runs: pRuns2,
          batter2Balls: pBalls2,
          totalRuns: pTotalRuns,
          totalBalls: pTotalBalls,
          extras: pExtras,
          isActive: false,
        });
        pWicketCount += 1;
        const survivorId =
          d.wicket.dismissedTeamPlayerId === pBatter1Id ? pBatter2Id : pBatter1Id;
        pBatter1Id = survivorId ?? d.wicket.newBatterTeamPlayerId ?? '';
        pBatter2Id = survivorId ? d.wicket.newBatterTeamPlayerId : null;
        pRuns1 = 0;
        pBalls1 = 0;
        pRuns2 = 0;
        pBalls2 = 0;
        pExtras = 0;
        pTotalRuns = 0;
        pTotalBalls = 0;
      }
    }
  }

  if (pBatter1Id && (pTotalBalls > 0 || pTotalRuns > 0 || innings.status === 'in_progress')) {
    partnerships.push({
      wicketNumber: pWicketCount,
      batter1Id: pBatter1Id,
      batter1Name: tpMap.get(pBatter1Id)?.displayName ?? 'Batter 1',
      batter1Runs: pRuns1,
      batter1Balls: pBalls1,
      batter2Id: pBatter2Id,
      batter2Name: pBatter2Id ? (tpMap.get(pBatter2Id)?.displayName ?? 'Batter 2') : 'Last Man',
      batter2Runs: pRuns2,
      batter2Balls: pBalls2,
      totalRuns: pTotalRuns,
      totalBalls: pTotalBalls,
      extras: pExtras,
      isActive: innings.status === 'in_progress',
    });
  }

  let cumWicketsForChart = 0;
  const overByOver: OverSummaryPoint[] = Array.from(overMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([ovIdx, ov]) => {
      cumWicketsForChart += ov.wickets;
      return {
        overNumber: ovIdx + 1,
        runsInOver: ov.runs,
        wicketsInOver: ov.wickets,
        cumulativeRuns: ov.cumRunsEnd,
        cumulativeWickets: cumWicketsForChart,
        runRate: calculateRunRate(ov.cumRunsEnd, ov.legalBallsEnd),
        requiredRunRate:
          innings.targetRuns !== null
            ? calculateRequiredRunRate(
                innings.targetRuns,
                ov.cumRunsEnd,
                ov.legalBallsEnd,
                match.rules.maxOvers
              )
            : null,
      };
    });

  ensureBatter(innings.currentStrikerId);
  ensureBatter(innings.currentNonStrikerId);
  const swappedOutIds = new Set(innings.batterChanges?.map((bc) => bc.outBatterId) ?? []);
  for (const bc of innings.batterChanges ?? []) {
    ensureBatter(bc.outBatterId);
    ensureBatter(bc.inBatterId);
  }

  const batters: BatterScorecardLine[] = batterOrder
    .map((id) => {
      const tp = tpMap.get(id);
      if (!tp) return null;
      const st = batterStats.get(id)!;
      const isOut = Boolean(st.wicket && st.wicket.dismissalType !== 'retired_hurt');
      const isRetiredHurt =
        !isOut && (st.wicket?.dismissalType === 'retired_hurt' || swappedOutIds.has(id));
      const isAtCrease = id === innings.currentStrikerId || id === innings.currentNonStrikerId;
      const dismissalText = isAtCrease
        ? 'not out'
        : st.wicket
          ? formatDismissalText(st.wicket, tpMap)
          : swappedOutIds.has(id)
            ? 'retired (not out)'
            : 'not out';
      return {
        teamPlayerId: id,
        displayName: tp.displayName,
        isGuest: tp.isGuest,
        isCaptain: tp.isCaptain,
        runs: st.runs,
        balls: st.balls,
        fours: st.fours,
        sixes: st.sixes,
        strikeRate: st.balls > 0 ? Number(((st.runs * 100) / st.balls).toFixed(1)) : 0,
        isOut,
        isRetiredHurt,
        dismissalText,
        isOnStrike: id === innings.currentStrikerId,
        isAtCrease,
      };
    })
    .filter((b): b is BatterScorecardLine => b !== null);

  const battedIds = new Set(batters.map((b) => b.teamPlayerId));
  const didNotBat = battingSquad.filter((tp) => !battedIds.has(tp.id));

  const bowlers: BowlerScorecardLine[] = bowlerOrder
    .map((id) => {
      const tp = tpMap.get(id);
      if (!tp) return null;
      const bw = bowlerStats.get(id)!;
      let maidens = 0;
      for (const ov of bw.overRuns.values()) {
        if (ov.legalBalls === 6 && ov.runs === 0) maidens += 1;
      }
      return {
        teamPlayerId: id,
        displayName: tp.displayName,
        isGuest: tp.isGuest,
        legalBalls: bw.legalBalls,
        oversDisplay: formatOvers(bw.legalBalls),
        maidens,
        runsConceded: bw.runsConceded,
        wickets: bw.wickets,
        economy: bw.legalBalls > 0 ? Number(((bw.runsConceded * 6) / bw.legalBalls).toFixed(2)) : 0,
        wides: bw.wides,
        noBalls: bw.noBalls,
      };
    })
    .filter((b): b is BowlerScorecardLine => b !== null);

  return {
    inningsId: innings.id,
    inningsNumber: innings.inningsNumber,
    battingTeam,
    bowlingTeam,
    totalRuns: innings.totalRuns,
    totalWickets: innings.totalWickets,
    oversDisplay: formatOvers(innings.legalBalls),
    legalBalls: innings.legalBalls,
    runRate: calculateRunRate(innings.totalRuns, innings.legalBalls),
    requiredRunRate:
      innings.targetRuns !== null
        ? calculateRequiredRunRate(
            innings.targetRuns,
            innings.totalRuns,
            innings.legalBalls,
            innings.isSuperOver ? innings.superOverOvers ?? 1 : match.rules.maxOvers
          )
        : null,
    targetRuns: innings.targetRuns,
    extras,
    batters,
    didNotBat,
    bowlers,
    fallOfWickets,
    partnerships,
    overByOver,
    shotBreakdown,
  };
}

/**
 * Suggests Player of the Match from actual match impact (batting, bowling, fielding).
 */
export function suggestPlayerOfMatch(match: MatchRecord): {
  teamPlayer: TeamPlayer;
  points: number;
  summary: string;
} | null {
  if (match.deliveries.length === 0) return null;

  const impact = new Map<string, { runs: number; balls: number; wickets: number; runsConceded: number; legalBalls: number; fielding: number }>();
  const ensure = (id: string) => {
    if (!impact.has(id)) {
      impact.set(id, { runs: 0, balls: 0, wickets: 0, runsConceded: 0, legalBalls: 0, fielding: 0 });
    }
    return impact.get(id)!;
  };

  for (const d of match.deliveries) {
    const bt = ensure(d.strikerId);
    bt.runs += d.batterRuns;
    if (d.extraType !== 'wide' && d.extraType !== 'penalty') bt.balls += 1;

    const bw = ensure(d.bowlerId);
    if (d.isLegalDelivery) bw.legalBalls += 1;
    if (d.extraType !== 'bye' && d.extraType !== 'leg_bye' && d.extraType !== 'penalty') {
      bw.runsConceded += d.totalRuns;
    }
    if (d.isWicket && d.wicket?.countsForBowler) {
      bw.wickets += 1;
    }
    if (d.isWicket && d.wicket?.fielderTeamPlayerId) {
      ensure(d.wicket.fielderTeamPlayerId).fielding += 1;
    }
  }

  let bestTp: TeamPlayer | null = null;
  let bestScore = -1;
  let bestSummary = '';

  for (const tp of match.teamPlayers) {
    const st = impact.get(tp.id);
    if (!st) continue;
    const srBonus = st.balls >= 6 && st.runs > 0 ? Math.min(15, (st.runs / st.balls) * 10) : 0;
    const econBonus =
      st.legalBalls >= 6 ? Math.max(0, (8 - (st.runsConceded * 6) / st.legalBalls) * 2) : 0;
    const winBonus =
      match.result?.winnerTeamId && tp.teamId === match.result.winnerTeamId ? 10 : 0;

    const total = st.runs * 1.2 + srBonus + st.wickets * 24 + econBonus + st.fielding * 10 + winBonus;
    if (total > bestScore) {
      bestScore = total;
      bestTp = tp;
      const parts: string[] = [];
      if (st.runs > 0) parts.push(`${st.runs}(${st.balls})`);
      if (st.wickets > 0) parts.push(`${st.wickets}/${st.runsConceded}`);
      if (st.fielding > 0) parts.push(`${st.fielding} dis`);
      bestSummary = parts.join(' • ') || 'All-round impact';
    }
  }

  return bestTp ? { teamPlayer: bestTp, points: Math.round(bestScore), summary: bestSummary } : null;
}

/**
 * Transparent 0-100 Player Rating formula.
 * Returns null if the player has 0 recorded matches (never generates fake ratings).
 *
 * Breakdown:
 * - Batting (0-40): average (up to 16), strike rate (up to 14), runs/innings consistency (up to 10)
 * - Bowling (0-35): wickets/match (up to 20), economy control (up to 10), strike rate (up to 5)
 * - Fielding (0-15): dismissals per match (up to 15)
 * - Experience reliability (0-10): min(10, matches * 2)
 */
export function computePlayerRating(stats: {
  matches: number;
  inningsBatted: number;
  runs: number;
  average: number;
  strikeRate: number;
  inningsBowled: number;
  legalBallsBowled: number;
  wickets: number;
  economy: number;
  bowlingStrikeRate: number | null;
  totalDismissals: number;
}): PlayerRatingBreakdown | null {
  if (stats.matches <= 0) return null;

  // Batting (0-40)
  const batAvgPts = stats.inningsBatted > 0 ? Math.min(16, (stats.average / 35) * 16) : 0;
  const batSrPts = stats.inningsBatted > 0 ? Math.min(14, (stats.strikeRate / 150) * 14) : 0;
  const rpi = stats.inningsBatted > 0 ? stats.runs / stats.inningsBatted : 0;
  const batConsPts = Math.min(10, (rpi / 30) * 10);
  const battingScore = Number((batAvgPts + batSrPts + batConsPts).toFixed(1));

  // Bowling (0-35)
  const wpm = stats.inningsBowled > 0 ? stats.wickets / stats.matches : 0;
  const bowlWktPts = Math.min(20, (wpm / 2) * 20);
  const bowlEconPts =
    stats.legalBallsBowled >= 6 ? Math.max(0, Math.min(10, ((11 - stats.economy) / 6) * 10)) : 0;
  const bowlSrPts =
    stats.bowlingStrikeRate && stats.bowlingStrikeRate > 0
      ? Math.max(0, Math.min(5, (18 / stats.bowlingStrikeRate) * 5))
      : 0;
  const bowlingScore = Number((bowlWktPts + bowlEconPts + bowlSrPts).toFixed(1));

  // Fielding (0-15)
  const dpm = stats.totalDismissals / stats.matches;
  const fieldingScore = Number(Math.min(15, dpm * 10).toFixed(1));

  // Sample reliability (0-10)
  const experienceScore = Number(Math.min(10, stats.matches * 2).toFixed(1));

  const overall = Math.min(
    100,
    Math.round(battingScore + bowlingScore + fieldingScore + experienceScore)
  );

  let roleLabel: PlayerRatingBreakdown['roleLabel'] = 'Prospect';
  if (battingScore >= 16 && bowlingScore >= 14) roleLabel = 'All-Rounder';
  else if (battingScore >= bowlingScore + 6) roleLabel = 'Batter';
  else if (bowlingScore >= battingScore + 4) roleLabel = 'Bowler';
  else if (stats.matches >= 2) roleLabel = 'All-Rounder';

  return {
    overall,
    battingScore,
    bowlingScore,
    fieldingScore,
    experienceScore,
    roleLabel,
    explanation: `Bat ${battingScore}/40 + Bowl ${bowlingScore}/35 + Field ${fieldingScore}/15 + Experience ${experienceScore}/10 (${stats.matches} match${stats.matches === 1 ? '' : 'es'})`,
  };
}

/**
 * Aggregate a registered player's career statistics from delivery records across all matches,
 * including any guest appearances that have been linked to this playerId.
 */
export function computePlayerCareerStats(
  playerId: string,
  matches: MatchRecord[],
  linkedGuestIds: Set<string> = new Set()
): PlayerCareerStats {
  let matchesCount = 0;
  let inningsBatted = 0;
  let runs = 0;
  let ballsFaced = 0;
  let highestScore = 0;
  let highestScoreNotOut = false;
  let notOuts = 0;
  let fours = 0;
  let sixes = 0;
  let thirties = 0;
  let fifties = 0;
  let hundreds = 0;

  let inningsBowled = 0;
  let legalBallsBowled = 0;
  let runsConceded = 0;
  let wickets = 0;
  let maidens = 0;
  let bestWickets = -1;
  let bestRuns = 9999;

  let catches = 0;
  let runOuts = 0;
  let stumpings = 0;
  const shotDirections: Partial<
    Record<ShotDirection, { count: number; runs: number; fours: number; sixes: number }>
  > = {};

  const chronologicalMatches = [...matches].sort(
    (a, b) =>
      new Date(a.completedAt ?? a.createdAt).getTime() -
      new Date(b.completedAt ?? b.createdAt).getTime()
  );

  const progression: PlayerMatchFormPoint[] = [];

  for (const match of chronologicalMatches) {
    const matchingTeamPlayerIds = new Set(
      match.teamPlayers
        .filter(
          (tp) =>
            tp.playerId === playerId ||
            (tp.guestPlayerId !== null && linkedGuestIds.has(tp.guestPlayerId))
        )
        .map((tp) => tp.id)
    );

    if (matchingTeamPlayerIds.size === 0) continue;
    matchesCount += 1;

    let matchRuns = 0;
    let matchBalls = 0;
    let matchWickets = 0;
    let matchRunsConceded = 0;
    let matchCatches = 0;

    for (const inn of match.innings) {
      const innDeliveries = match.deliveries.filter((d) => d.inningsId === inn.id);

      let battedInInnings = false;
      let innRuns = 0;
      let innBalls = 0;
      let dismissedInInnings = false;

      let bowledInInnings = false;
      let innBowlRuns = 0;
      let innBowlWickets = 0;
      const bowlerOverMap = new Map<number, { runs: number; legalBalls: number }>();

      if (
        (inn.currentStrikerId && matchingTeamPlayerIds.has(inn.currentStrikerId)) ||
        (inn.currentNonStrikerId && matchingTeamPlayerIds.has(inn.currentNonStrikerId))
      ) {
        battedInInnings = true;
      }

      for (const d of innDeliveries) {
        if (matchingTeamPlayerIds.has(d.strikerId)) {
          battedInInnings = true;
          innRuns += d.batterRuns;
          matchRuns += d.batterRuns;
          runs += d.batterRuns;
          if (d.extraType !== 'wide' && d.extraType !== 'penalty') {
            innBalls += 1;
            matchBalls += 1;
            ballsFaced += 1;
          }
          if (d.isBoundaryFour) fours += 1;
          if (d.isBoundarySix) sixes += 1;
          if (d.shotDirection && d.shotDirection !== 'skip') {
            const cur = shotDirections[d.shotDirection] ?? { count: 0, runs: 0, fours: 0, sixes: 0 };
            shotDirections[d.shotDirection] = {
              count: cur.count + 1,
              runs: cur.runs + d.batterRuns,
              fours: cur.fours + (d.isBoundaryFour ? 1 : 0),
              sixes: cur.sixes + (d.isBoundarySix ? 1 : 0),
            };
          }
        }
        if (d.nonStrikerId && matchingTeamPlayerIds.has(d.nonStrikerId)) {
          battedInInnings = true;
        }

        if (matchingTeamPlayerIds.has(d.bowlerId)) {
          bowledInInnings = true;
          if (d.isLegalDelivery) legalBallsBowled += 1;
          const charged =
            d.extraType === 'bye' || d.extraType === 'leg_bye' || d.extraType === 'penalty'
              ? 0
              : d.totalRuns;
          innBowlRuns += charged;
          matchRunsConceded += charged;
          runsConceded += charged;

          const ov = bowlerOverMap.get(d.overNumber) ?? { runs: 0, legalBalls: 0 };
          ov.runs += charged;
          if (d.isLegalDelivery) ov.legalBalls += 1;
          bowlerOverMap.set(d.overNumber, ov);

          if (d.isWicket && d.wicket?.countsForBowler) {
            innBowlWickets += 1;
            matchWickets += 1;
            wickets += 1;
          }
        }

        if (d.isWicket && d.wicket) {
          if (matchingTeamPlayerIds.has(d.wicket.dismissedTeamPlayerId)) {
            battedInInnings = true;
            if (d.wicket.dismissalType !== 'retired_hurt') {
              dismissedInInnings = true;
            }
          }
          if (
            d.wicket.fielderTeamPlayerId &&
            matchingTeamPlayerIds.has(d.wicket.fielderTeamPlayerId)
          ) {
            if (
              d.wicket.dismissalType === 'caught' ||
              d.wicket.dismissalType === 'one_tip_one_hand'
            ) {
              catches += 1;
              matchCatches += 1;
            } else if (d.wicket.dismissalType === 'run_out') {
              runOuts += 1;
            } else if (d.wicket.dismissalType === 'stumped') {
              stumpings += 1;
            }
          }
          if (
            d.wicket.dismissalType === 'caught_and_bowled' &&
            matchingTeamPlayerIds.has(d.bowlerId)
          ) {
            catches += 1;
            matchCatches += 1;
          }
        }
      }

      for (const ov of bowlerOverMap.values()) {
        if (ov.legalBalls === 6 && ov.runs === 0) maidens += 1;
      }

      if (battedInInnings && (innBalls > 0 || innRuns > 0 || dismissedInInnings)) {
        inningsBatted += 1;
        if (!dismissedInInnings) notOuts += 1;
        if (innRuns > highestScore || (innRuns === highestScore && !dismissedInInnings)) {
          highestScore = innRuns;
          highestScoreNotOut = !dismissedInInnings;
        }
        if (innRuns >= 100) hundreds += 1;
        else if (innRuns >= 50) fifties += 1;
        else if (innRuns >= 30) thirties += 1;
      }

      if (bowledInInnings) {
        inningsBowled += 1;
        if (
          innBowlWickets > bestWickets ||
          (innBowlWickets === bestWickets && innBowlRuns < bestRuns)
        ) {
          bestWickets = innBowlWickets;
          bestRuns = innBowlRuns;
        }
      }
    }

    progression.push({
      matchId: match.id,
      matchName: match.matchName || `${match.teams[0]?.shortName ?? 'A'} vs ${match.teams[1]?.shortName ?? 'B'}`,
      date: match.completedAt ?? match.createdAt,
      runs: matchRuns,
      balls: matchBalls,
      wickets: matchWickets,
      runsConceded: matchRunsConceded,
      catches: matchCatches,
      cumulativeRuns: runs,
      cumulativeWickets: wickets,
    });
  }

  const dismissals = Math.max(0, inningsBatted - notOuts);
  const average = dismissals > 0 ? Number((runs / dismissals).toFixed(2)) : runs;
  const strikeRate = ballsFaced > 0 ? Number(((runs * 100) / ballsFaced).toFixed(1)) : 0;
  const economy =
    legalBallsBowled > 0 ? Number(((runsConceded * 6) / legalBallsBowled).toFixed(2)) : 0;
  const bowlingAverage =
    wickets > 0 ? Number((runsConceded / wickets).toFixed(2)) : null;
  const bowlingStrikeRate =
    wickets > 0 ? Number((legalBallsBowled / wickets).toFixed(1)) : null;
  const totalDismissals = catches + runOuts + stumpings;

  const ratingBreakdown = computePlayerRating({
    matches: matchesCount,
    inningsBatted,
    runs,
    average,
    strikeRate,
    inningsBowled,
    legalBallsBowled,
    wickets,
    economy,
    bowlingStrikeRate,
    totalDismissals,
  });

  return {
    playerId,
    matches: matchesCount,
    inningsBatted,
    runs,
    ballsFaced,
    highestScore,
    highestScoreNotOut,
    notOuts,
    average,
    strikeRate,
    fours,
    sixes,
    thirties,
    fifties,
    hundreds,
    inningsBowled,
    legalBallsBowled,
    oversBowledDisplay: formatOvers(legalBallsBowled),
    runsConceded,
    wickets,
    bowlingAverage,
    bowlingStrikeRate,
    maidens,
    bestBowling: bestWickets >= 0 ? `${bestWickets}/${bestRuns}` : '-',
    economy,
    catches,
    runOuts,
    stumpings,
    totalDismissals,
    shotDirections,
    rating: ratingBreakdown?.overall ?? null,
    ratingBreakdown,
    recentForm: progression.slice(-5).reverse(),
    progression,
  };
}
