export type MatchFormat = 'T10' | 'T12' | 'T15' | 'T20' | 'CUSTOM';

export type MatchStatus =
  | 'draft'
  | 'attendance'
  | 'teams'
  | 'toss'
  | 'rules'
  | 'live'
  | 'completed'
  | 'abandoned';

export type TeamSide = 'A' | 'B';

export type ExtraType = 'wide' | 'no_ball' | 'bye' | 'leg_bye' | 'penalty';

export type DismissalType =
  | 'bowled'
  | 'caught'
  | 'caught_and_bowled'
  | 'run_out'
  | 'stumped'
  | 'lbw'
  | 'hit_wicket'
  | 'retired_out'
  | 'retired_hurt'
  | 'one_tip_one_hand'
  | 'other';

export type ShotDirection =
  | 'straight'
  | 'long_on'
  | 'long_off'
  | 'midwicket'
  | 'square_leg'
  | 'fine_leg'
  | 'third_man'
  | 'point'
  | 'cover'
  | 'extra_cover'
  | 'skip';

export type WideRuleMode =
  | 'fixed_1'
  | 'fixed_custom'
  | 'every_2_consecutive_1'
  | 'custom_sequence';

export type SequenceOverflowBehavior = 'repeat' | 'continue_last';

export interface CustomRuleItem {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
}

export type LastManMode = 'off' | 'both' | 'team_a' | 'team_b';

export interface MatchRules {
  id: string;
  matchId: string;
  // A. No-Ball Rules
  noBallPenaltyRuns: number;
  noBallBatterCanScoreOffBat: boolean;
  noBallAdditionalRunningAllowed: boolean;
  noBallBatterRunsCountInStats: boolean;
  noBallFreeHitAwarded: boolean;
  noBallCountsAsLegal: boolean;
  // B. Wide Rules
  wideRuleMode: WideRuleMode;
  wideCustomPenaltyRuns: number;
  wideConsecutiveSequence: number[];
  wideSequenceOverflow: SequenceOverflowBehavior;
  wideBattersCanRunAdditional: boolean;
  wideAdditionalRunsAddedToTeam: boolean;
  wideAdditionalRunsCountAsBatterRuns: boolean;
  wideCountsAsLegal: boolean;
  // C. Other Rules
  byesEnabled: boolean;
  legByesEnabled: boolean;
  runOutRule: 'standard' | 'strict_crease' | 'non_striker_warning';
  retiredHurtAllowed: boolean;
  retiredOutAllowed: boolean;
  maxWickets: number;
  maxOvers: number;
  maxOversPerBowler: number | null;
  powerplayOvers?: number | null;
  freeHitCarriesOverOnExtras: boolean;
  overthrowRunsAllowed: boolean;
  penaltyRunsAllowed: boolean;
  lastManBatting: boolean;
  lastManMode?: LastManMode;
  oneTipOneHandCatch: boolean;
  shotDirectionEnabled?: boolean;
  customRules: CustomRuleItem[];
  rulesConfirmed: boolean;
}

export interface RuleChangeFieldDiff {
  field: string;
  label: string;
  previousValue: string;
  newValue: string;
}

export interface RuleChangeAudit {
  id: string;
  matchId: string;
  changedByProfileId: string | null;
  changedByName: string;
  changedAt: string;
  effectiveInningsNumber: number;
  effectiveLegalBalls: number;
  effectiveOversDisplay: string;
  effectiveFromSequenceByInnings: Record<string, number>;
  changes: RuleChangeFieldDiff[];
  previousRules: MatchRules;
  newRules: MatchRules;
  reason?: string;
}

export interface DeliveryCorrectionAudit {
  id: string;
  matchId: string;
  inningsId: string;
  deliveryId: string;
  sequenceNumber: number;
  originalValues: {
    extraType: ExtraType | null;
    batterRuns: number;
    extras: number;
    totalRuns: number;
    bowlerId: string;
    shotDirection: ShotDirection | null;
    isWicket: boolean;
    dismissalType: DismissalType | null;
  };
  correctedValues: {
    extraType: ExtraType | null;
    batterRuns: number;
    extras: number;
    totalRuns: number;
    bowlerId: string;
    shotDirection: ShotDirection | null;
    isWicket: boolean;
    dismissalType: DismissalType | null;
  };
  correctedByProfileId: string | null;
  correctedByName: string;
  correctedAt: string;
  reason?: string;
}

export interface Profile {
  id: string;
  authUserId: string | null;
  username?: string | null;
  phone: string;
  fullName: string;
  email: string | null;
  avatarUrl: string | null;
  role: 'admin' | 'scorer' | 'player';
  hasPin?: boolean;
  tourCompleted?: boolean;
  createdAt: string;
}

export type PlayerCricketRole = 'batter' | 'bowler' | 'all_rounder';
export type BowlingArm = 'right_arm' | 'left_arm';
export type BowlingAction =
  | 'fast'
  | 'medium'
  | 'off_spin'
  | 'leg_spin'
  | 'orthodox_spin'
  | 'chinaman'
  | 'none';

export interface RegisteredPlayer {
  id: string;
  playerUid: string; // e.g. PLY-1001
  profileId: string | null;
  fullName: string;
  phone: string;
  email: string | null;
  avatarUrl: string | null;
  battingStyle: 'right_hand' | 'left_hand';
  bowlingStyle: string;
  playerRole?: PlayerCricketRole;
  bowlingArm?: BowlingArm | null;
  bowlingAction?: BowlingAction | null;
  isWicketkeeper?: boolean;
  isActive: boolean;
  isArchived?: boolean;
  createdAt: string;
}

export interface GuestPlayer {
  id: string;
  guestUid: string; // e.g. GST-101
  fullName: string;
  phone: string | null;
  email: string | null;
  createdForMatchId: string | null;
  linkedPlayerId: string | null;
  linkedAt: string | null;
  createdAt: string;
}

export interface MatchAttendance {
  id: string;
  matchId: string;
  playerId: string | null;
  guestPlayerId: string | null;
  isAvailable: boolean;
  checkedInAt: string;
}

export interface Team {
  id: string;
  matchId: string;
  side: TeamSide;
  name: string;
  shortName: string;
  captainTeamPlayerId: string | null;
}

export interface TeamPlayer {
  id: string;
  matchId: string;
  teamId: string;
  attendanceId: string;
  playerId: string | null;
  guestPlayerId: string | null;
  isGuest: boolean;
  uidLabel: string; // PLY-1001 or GST-101
  displayName: string;
  isCaptain: boolean;
  battingOrder: number;
}

export interface WicketRecord {
  id: string;
  matchId: string;
  inningsId: string;
  deliveryId: string;
  dismissedTeamPlayerId: string;
  bowlerTeamPlayerId: string | null;
  fielderTeamPlayerId: string | null;
  newBatterTeamPlayerId: string | null;
  dismissalType: DismissalType;
  countsAsTeamWicket: boolean;
  countsForBowler: boolean;
  crossedBeforeDismissal: boolean;
  wicketNumber: number;
  teamScoreAtFall: number;
  oversAtFall: string;
}

export interface Delivery {
  id: string;
  matchId: string;
  inningsId: string;
  sequenceNumber: number;
  overNumber: number; // 0-indexed over
  ballNumber: number; // 1..6 legal ball index within over (or current ball index for extra)
  strikerId: string;
  nonStrikerId: string | null;
  bowlerId: string;
  batterRuns: number;
  extras: number;
  extraType: ExtraType | null;
  penaltyRuns: number;
  runningRuns: number;
  totalRuns: number;
  isWicket: boolean;
  dismissalType: DismissalType | null;
  shotDirection: ShotDirection | null;
  isLegalDelivery: boolean;
  isFreeHit: boolean;
  consecutiveWideSeq: number;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  notes: string | null;
  clientMutationId: string;
  recordedAt: string;
  wicket?: WicketRecord | null;
}

export interface DeliveryInput {
  clientMutationId?: string;
  bowlerId?: string;
  extraType: ExtraType | null;
  batterRuns: number;
  runningRuns: number;
  shotDirection: ShotDirection | null;
  isWicket: boolean;
  wicket?: {
    dismissedTeamPlayerId: string;
    dismissalType: DismissalType;
    fielderTeamPlayerId: string | null;
    newBatterTeamPlayerId: string | null;
    crossedBeforeDismissal?: boolean;
  } | null;
  notes?: string | null;
}

export interface BatterChangeAudit {
  id: string;
  afterSequenceNumber: number;
  slot: 'striker' | 'non_striker';
  outBatterId: string;
  inBatterId: string;
  changedAt: string;
}

export interface SuperOverConfig {
  batFirstTeamId: string;
  battersPerTeam: number;
  oversPerSide: number;
  teamABatterIds: string[];
  teamABowlerId: string;
  teamBBatterIds: string[];
  teamBBowlerId: string;
}

export interface Innings {
  id: string;
  matchId: string;
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  targetRuns: number | null;
  status: 'in_progress' | 'completed';
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  extrasTotal: number;
  openingStrikerId: string | null;
  openingNonStrikerId: string | null;
  openingBowlerId: string | null;
  currentStrikerId: string | null;
  currentNonStrikerId: string | null;
  currentBowlerId: string | null;
  freeHitActive: boolean;
  consecutiveWides: number;
  startedAt: string;
  completedAt: string | null;
  isSuperOver?: boolean;
  superOverOvers?: number | null;
  superOverMaxWickets?: number | null;
  allowedBatterIds?: string[];
  batterChanges?: BatterChangeAudit[];
}

export interface MatchResult {
  id: string;
  matchId: string;
  winnerTeamId: string | null;
  loserTeamId: string | null;
  resultType: 'won_by_runs' | 'won_by_wickets' | 'tied' | 'no_result' | 'abandoned';
  margin: number | null;
  resultSummary: string;
  playerOfMatchTeamPlayerId: string | null;
}

export interface MatchAssignedScorer {
  id: string;
  teamSide?: TeamSide | null;
  profileId: string | null;
  playerId: string | null;
  name: string;
}

export interface MatchRecord {
  id: string;
  matchName: string | null;
  format: MatchFormat;
  oversPerInnings: number;
  playersPerTeam: number;
  totalInnings: 1 | 2;
  status: MatchStatus;
  tossWinnerTeamId: string | null;
  tossDecision: 'bat' | 'bowl' | null;
  currentInningsNumber: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  rules: MatchRules;
  attendance: MatchAttendance[];
  teams: Team[];
  teamPlayers: TeamPlayer[];
  innings: Innings[];
  deliveries: Delivery[];
  result: MatchResult | null;
  superOverConfig?: SuperOverConfig | null;
  assignedScorers?: MatchAssignedScorer[];
  ruleChanges?: RuleChangeAudit[];
  corrections?: DeliveryCorrectionAudit[];
  authoritativeDeviceId?: string | null;
  lastSyncedAt?: string | null;
}

export interface BatterScorecardLine {
  teamPlayerId: string;
  displayName: string;
  isGuest: boolean;
  isCaptain: boolean;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  isRetiredHurt: boolean;
  dismissalText: string;
  isOnStrike: boolean;
  isAtCrease: boolean;
}

export interface BowlerScorecardLine {
  teamPlayerId: string;
  displayName: string;
  isGuest: boolean;
  legalBalls: number;
  oversDisplay: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface ExtrasBreakdown {
  wide: number;
  noBall: number;
  bye: number;
  legBye: number;
  penalty: number;
  total: number;
}

export interface PartnershipSummary {
  wicketNumber: number; // 1 for 1st wkt, etc.
  batter1Id: string;
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  batter2Id: string | null;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
  totalRuns: number;
  totalBalls: number;
  extras: number;
  isActive: boolean;
}

export interface OverSummaryPoint {
  overNumber: number; // 1-indexed for display
  runsInOver: number;
  wicketsInOver: number;
  cumulativeRuns: number;
  cumulativeWickets: number;
  runRate: number;
  requiredRunRate: number | null;
}

export interface InningsScorecard {
  inningsId: string;
  inningsNumber: number;
  battingTeam: Team;
  bowlingTeam: Team;
  totalRuns: number;
  totalWickets: number;
  oversDisplay: string;
  legalBalls: number;
  runRate: number;
  requiredRunRate: number | null;
  targetRuns: number | null;
  extras: ExtrasBreakdown;
  batters: BatterScorecardLine[];
  didNotBat: TeamPlayer[];
  bowlers: BowlerScorecardLine[];
  fallOfWickets: Array<{
    wicketNumber: number;
    scoreAtFall: number;
    oversAtFall: string;
    batterName: string;
    dismissalText: string;
  }>;
  partnerships: PartnershipSummary[];
  overByOver: OverSummaryPoint[];
  shotBreakdown: Record<ShotDirection, { count: number; runs: number }>;
}

export interface PlayerRatingBreakdown {
  overall: number; // 0..100
  battingScore: number; // 0..40
  bowlingScore: number; // 0..35
  fieldingScore: number; // 0..15
  experienceScore: number; // 0..10
  roleLabel: 'Batter' | 'Bowler' | 'All-Rounder' | 'Prospect';
  explanation: string;
}

export interface PlayerMatchFormPoint {
  matchId: string;
  matchName: string;
  date: string;
  runs: number;
  balls: number;
  wickets: number;
  runsConceded: number;
  catches: number;
  cumulativeRuns: number;
  cumulativeWickets: number;
}

export interface PlayerCareerStats {
  playerId: string;
  matches: number;
  inningsBatted: number;
  runs: number;
  ballsFaced: number;
  highestScore: number;
  highestScoreNotOut: boolean;
  notOuts: number;
  average: number;
  strikeRate: number;
  fours: number;
  sixes: number;
  thirties: number;
  fifties: number;
  hundreds: number;
  inningsBowled: number;
  legalBallsBowled: number;
  oversBowledDisplay: string;
  runsConceded: number;
  wickets: number;
  bowlingAverage: number | null;
  bowlingStrikeRate: number | null;
  maidens: number;
  bestBowling: string;
  economy: number;
  catches: number;
  runOuts: number;
  stumpings: number;
  totalDismissals: number;
  shotDirections: Partial<Record<ShotDirection, { count: number; runs: number; fours: number; sixes: number }>>;
  rating: number | null;
  ratingBreakdown: PlayerRatingBreakdown | null;
  recentForm: PlayerMatchFormPoint[];
  progression: PlayerMatchFormPoint[];
}

// Local-First Sync Types
export type SyncFrequencyMode = 'over_or_5m' | 'over_only' | 'interval' | 'manual';
export type ScoringSyncMode = 'local_first' | 'live_sync';

export interface SyncSettings {
  frequencyMode: SyncFrequencyMode;
  intervalMinutes: 1 | 5 | 10;
  scoringMode: ScoringSyncMode;
  deviceId: string;
}

export interface GlobalSyncPolicy {
  frequencyMode: SyncFrequencyMode;
  intervalMinutes: 1 | 5 | 10;
  scoringMode: ScoringSyncMode;
  updatedBy: string | null;
  updatedAt: string;
}

export interface ScorerPermissionsConfig {
  canScoreLive: boolean;
  canEditDeliveries: boolean;
  canChangeRulesMidMatch: boolean;
  canEndInnings: boolean;
}

export interface ScorerConfig {
  defaultScorerProfileId: string | null;
  defaultTeamAScorerProfileId: string | null;
  defaultTeamBScorerProfileId: string | null;
  requireConfiguredScorer: boolean;
  permissions: ScorerPermissionsConfig;
  updatedBy: string | null;
  updatedAt: string;
}

export type SyncEventType =
  | 'delivery_recorded'
  | 'delivery_edited'
  | 'delivery_undone'
  | 'rule_changed'
  | 'match_upserted'
  | 'innings_updated'
  | 'player_upserted';

export interface SyncEvent {
  eventId: string;
  matchId: string | null;
  eventSequence: number;
  eventType: SyncEventType;
  payload: unknown;
  status: 'pending' | 'syncing' | 'synced' | 'failed';
  retryCount: number;
  lastError: string | null;
  createdAt: string;
  syncedAt: string | null;
}

export interface SyncStatusState {
  isSyncing: boolean;
  isOnline: boolean;
  pendingCount: number;
  failedCount: number;
  lastSuccessfulSyncAt: string | null;
  lastError: string | null;
  conflictWarning: string | null;
}

export interface PinResetRequest {
  id: string;
  profileId: string;
  playerId: string | null;
  phone: string;
  playerName: string;
  status: 'pending' | 'resolved' | 'dismissed';
  requestedAt: string;
  resolvedAt: string | null;
  resolvedByProfileId: string | null;
}

export interface AppDatabaseState {
  profiles: Profile[];
  players: RegisteredPlayer[];
  guestPlayers: GuestPlayer[];
  matches: MatchRecord[];
  pinResetRequests?: PinResetRequest[];
  activeProfileId: string | null;
}
