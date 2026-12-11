import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AppDatabaseState,
  Delivery,
  DeliveryCorrectionAudit,
  GuestPlayer,
  Innings,
  MatchAttendance,
  MatchRecord,
  MatchResult,
  MatchRules,
  Profile,
  RegisteredPlayer,
  RuleChangeAudit,
  Team,
  TeamPlayer,
  WicketRecord,
} from '@/types/cricket';

function groupByMatchId<T extends { match_id: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const existing = map.get(row.match_id);
    if (existing) {
      existing.push(row);
    } else {
      map.set(row.match_id, [row]);
    }
  }
  return map;
}

/**
 * Fetch the full normalized state from Supabase PostgreSQL.
 */
export async function fetchSupabaseState(
  supabase: SupabaseClient,
  options?: { skipAuthUser?: boolean }
): Promise<Partial<AppDatabaseState>> {
  const [
    authRes,
    profilesRes,
    playersRes,
    guestsRes,
    matchesRes,
    rulesRes,
    attendanceRes,
    teamsRes,
    teamPlayersRes,
    inningsRes,
    deliveriesRes,
    wicketsRes,
    resultsRes,
    ruleChangesRes,
    correctionsRes,
  ] = await Promise.all([
    options?.skipAuthUser
      ? Promise.resolve({ data: { user: null } })
      : supabase.auth.getUser(),
    supabase.from('profiles').select('*'),
    supabase.from('players').select('*').order('created_at', { ascending: true }),
    supabase.from('guest_players').select('*').order('created_at', { ascending: false }),
    supabase.from('matches').select('*').order('created_at', { ascending: false }),
    supabase.from('match_rules').select('*'),
    supabase.from('match_attendance').select('*'),
    supabase.from('teams').select('*'),
    supabase.from('team_players').select('*').order('batting_order', { ascending: true }),
    supabase.from('innings').select('*').order('innings_number', { ascending: true }),
    supabase.from('deliveries').select('*').order('sequence_number', { ascending: true }),
    supabase.from('wickets').select('*'),
    supabase.from('match_results').select('*'),
    supabase.from('match_rule_changes').select('*').order('changed_at', { ascending: true }),
    supabase.from('delivery_corrections').select('*').order('corrected_at', { ascending: true }),
  ]);

  const authData = authRes.data;

  if (playersRes.error) {
    throw new Error(playersRes.error.message);
  }
  if (matchesRes.error) {
    throw new Error(matchesRes.error.message);
  }

  const profilesRows = profilesRes.data ?? [];
  const playersRows = playersRes.data ?? [];
  const guestsRows = guestsRes.data ?? [];
  const matchesRows = matchesRes.data ?? [];
  const rulesRows = rulesRes.data ?? [];
  const attendanceRows = attendanceRes.data ?? [];
  const teamsRows = teamsRes.data ?? [];
  const teamPlayersRows = teamPlayersRes.data ?? [];
  const inningsRows = inningsRes.data ?? [];
  const deliveriesRows = deliveriesRes.data ?? [];
  const wicketsRows = wicketsRes.data ?? [];
  const resultsRows = resultsRes.data ?? [];
  const ruleChangesRows = ruleChangesRes.data ?? [];
  const correctionsRows = correctionsRes.data ?? [];

  const profiles: Profile[] = profilesRows.map((r) => ({
    id: r.id,
    authUserId: r.auth_user_id,
    username: r.username ?? null,
    phone: r.phone ?? '',
    fullName: r.full_name,
    email: r.email,
    avatarUrl: r.avatar_url,
    role: r.role,
    hasPin: Boolean(r.passcode_hash),
    tourCompleted: Boolean(r.tour_completed),
    createdAt: r.created_at,
  }));

  const activeUser = authData?.user ?? null;
  const activeProfile = activeUser
    ? profiles.find((p) => p.authUserId === activeUser.id) ?? null
    : null;

  const players: RegisteredPlayer[] = playersRows.map((r) => ({
    id: r.id,
    playerUid: r.player_uid,
    profileId: r.profile_id,
    fullName: r.full_name,
    phone: r.phone,
    email: r.email,
    avatarUrl: r.avatar_url,
    battingStyle: r.batting_style,
    bowlingStyle: r.bowling_style,
    playerRole: r.player_role ?? undefined,
    bowlingArm: r.bowling_arm ?? null,
    bowlingAction: r.bowling_action ?? null,
    isWicketkeeper: Boolean(r.is_wicketkeeper),
    isActive: r.is_active,
    isArchived: Boolean(r.is_archived),
    createdAt: r.created_at,
  }));

  const guestPlayers: GuestPlayer[] = guestsRows.map((r) => ({
    id: r.id,
    guestUid: r.guest_uid,
    fullName: r.full_name,
    phone: r.phone,
    email: r.email,
    createdForMatchId: r.created_for_match_id,
    linkedPlayerId: r.linked_player_id,
    linkedAt: r.linked_at,
    createdAt: r.created_at,
  }));

  const playerUidMap = new Map(players.map((p) => [p.id, p.playerUid]));
  const guestUidMap = new Map(guestPlayers.map((g) => [g.id, g.guestUid]));

  const wicketByDeliveryId = new Map<string, WicketRecord>();
  for (const w of wicketsRows) {
    wicketByDeliveryId.set(w.delivery_id, {
      id: w.id,
      matchId: w.match_id,
      inningsId: w.innings_id,
      deliveryId: w.delivery_id,
      dismissedTeamPlayerId: w.dismissed_team_player_id,
      bowlerTeamPlayerId: w.bowler_team_player_id,
      fielderTeamPlayerId: w.fielder_team_player_id,
      newBatterTeamPlayerId: w.new_batter_team_player_id,
      dismissalType: w.dismissal_type,
      countsAsTeamWicket: w.counts_as_team_wicket,
      countsForBowler: w.counts_for_bowler,
      crossedBeforeDismissal: w.crossed_before_dismissal ?? false,
      wicketNumber: w.wicket_number,
      teamScoreAtFall: w.team_score_at_fall,
      oversAtFall: w.overs_at_fall,
    });
  }

  const rulesByMatchId = new Map(rulesRows.map((x) => [x.match_id as string, x]));
  const attendanceByMatchId = groupByMatchId(attendanceRows);
  const teamsByMatchId = groupByMatchId(teamsRows);
  const teamPlayersByMatchId = groupByMatchId(teamPlayersRows);
  const inningsByMatchId = groupByMatchId(inningsRows);
  const deliveriesByMatchId = groupByMatchId(deliveriesRows);
  const resultsByMatchId = new Map(resultsRows.map((x) => [x.match_id as string, x]));
  const ruleChangesByMatchId = groupByMatchId(ruleChangesRows);
  const correctionsByMatchId = groupByMatchId(correctionsRows);

  const matches: MatchRecord[] = matchesRows.map((m) => {
    const r = rulesByMatchId.get(m.id);
    const rawCustomRules: MatchRules['customRules'] = Array.isArray(r?.custom_rules)
      ? (r.custom_rules as MatchRules['customRules'])
      : [];
    const sysLmMarker = rawCustomRules.find((item) => item?.id === '__sys_last_man_mode__');
    const decodedLmMode =
      sysLmMarker?.title === 'team_a' || sysLmMarker?.title === 'team_b'
        ? sysLmMarker.title
        : undefined;
    const visibleCustomRules = rawCustomRules.filter((item) => item?.id !== '__sys_last_man_mode__');

    const rules: MatchRules = r
      ? {
          id: r.id,
          matchId: r.match_id,
          noBallPenaltyRuns: r.no_ball_penalty_runs,
          noBallBatterCanScoreOffBat: r.no_ball_batter_can_score_off_bat,
          noBallAdditionalRunningAllowed: r.no_ball_additional_running_allowed,
          noBallBatterRunsCountInStats: r.no_ball_batter_runs_count_in_stats,
          noBallFreeHitAwarded: r.no_ball_free_hit_awarded,
          noBallCountsAsLegal: r.no_ball_counts_as_legal,
          wideRuleMode: r.wide_rule_mode,
          wideCustomPenaltyRuns: r.wide_custom_penalty_runs,
          wideConsecutiveSequence: Array.isArray(r.wide_consecutive_sequence)
            ? r.wide_consecutive_sequence
            : [1],
          wideSequenceOverflow: r.wide_sequence_overflow,
          wideBattersCanRunAdditional: r.wide_batters_can_run_additional,
          wideAdditionalRunsAddedToTeam: r.wide_additional_runs_added_to_team,
          wideAdditionalRunsCountAsBatterRuns: r.wide_additional_runs_count_as_batter_runs,
          wideCountsAsLegal: r.wide_counts_as_legal,
          byesEnabled: r.byes_enabled,
          legByesEnabled: r.leg_byes_enabled,
          runOutRule: r.run_out_rule,
          retiredHurtAllowed: r.retired_hurt_allowed,
          retiredOutAllowed: r.retired_out_allowed,
          maxWickets: r.max_wickets,
          maxOvers: r.max_overs,
          maxOversPerBowler: r.max_overs_per_bowler,
          powerplayOvers: r.powerplay_overs ?? null,
          freeHitCarriesOverOnExtras: r.free_hit_carries_over_on_extras,
          overthrowRunsAllowed: r.overthrow_runs_allowed,
          penaltyRunsAllowed: r.penalty_runs_allowed,
          lastManBatting: r.last_man_batting,
          lastManMode: decodedLmMode ?? (r.last_man_batting ? 'both' : 'off'),
          oneTipOneHandCatch: r.one_tip_one_hand_catch,
          customRules: visibleCustomRules,
          rulesConfirmed: r.rules_confirmed,
        }
      : {
          id: m.id,
          matchId: m.id,
          noBallPenaltyRuns: 1,
          noBallBatterCanScoreOffBat: true,
          noBallAdditionalRunningAllowed: true,
          noBallBatterRunsCountInStats: true,
          noBallFreeHitAwarded: true,
          noBallCountsAsLegal: false,
          wideRuleMode: 'fixed_1',
          wideCustomPenaltyRuns: 1,
          wideConsecutiveSequence: [1],
          wideSequenceOverflow: 'repeat',
          wideBattersCanRunAdditional: true,
          wideAdditionalRunsAddedToTeam: true,
          wideAdditionalRunsCountAsBatterRuns: false,
          wideCountsAsLegal: false,
          byesEnabled: true,
          legByesEnabled: true,
          runOutRule: 'standard',
          retiredHurtAllowed: true,
          retiredOutAllowed: true,
          maxWickets: Math.max(1, m.players_per_team - 1),
          maxOvers: m.overs_per_innings,
          maxOversPerBowler: null,
          powerplayOvers: null,
          freeHitCarriesOverOnExtras: true,
          overthrowRunsAllowed: true,
          penaltyRunsAllowed: true,
          lastManBatting: false,
          oneTipOneHandCatch: false,
          customRules: [],
          rulesConfirmed: false,
        };

    const attendance: MatchAttendance[] = (attendanceByMatchId.get(m.id) ?? []).map((a) => ({
      id: a.id,
      matchId: a.match_id,
      playerId: a.player_id,
      guestPlayerId: a.guest_player_id,
      isAvailable: a.is_available,
      checkedInAt: a.checked_in_at,
    }));

    const teams: Team[] = (teamsByMatchId.get(m.id) ?? []).map((t) => ({
      id: t.id,
      matchId: t.match_id,
      side: t.side,
      name: t.name,
      shortName: t.short_name,
      captainTeamPlayerId: t.captain_team_player_id,
    }));

    const teamPlayers: TeamPlayer[] = (teamPlayersByMatchId.get(m.id) ?? []).map((tp) => ({
      id: tp.id,
      matchId: tp.match_id,
      teamId: tp.team_id,
      attendanceId: tp.attendance_id,
      playerId: tp.player_id,
      guestPlayerId: tp.guest_player_id,
      isGuest: tp.guest_player_id !== null,
      uidLabel:
        (tp.player_id ? playerUidMap.get(tp.player_id) : guestUidMap.get(tp.guest_player_id)) ??
        'PLY',
      displayName: tp.display_name,
      isCaptain: tp.is_captain,
      battingOrder: tp.batting_order,
    }));

    const innings: Innings[] = (inningsByMatchId.get(m.id) ?? []).map((i) => ({
      id: i.id,
      matchId: i.match_id,
      inningsNumber: i.innings_number,
      battingTeamId: i.batting_team_id,
      bowlingTeamId: i.bowling_team_id,
      targetRuns: i.target_runs,
      status: i.status,
      totalRuns: i.total_runs,
      totalWickets: i.total_wickets,
      legalBalls: i.legal_balls,
      extrasTotal: i.extras_total,
      openingStrikerId: i.opening_striker_id,
      openingNonStrikerId: i.opening_non_striker_id,
      openingBowlerId: i.opening_bowler_id,
      currentStrikerId: i.current_striker_id,
      currentNonStrikerId: i.current_non_striker_id,
      currentBowlerId: i.current_bowler_id,
      freeHitActive: i.free_hit_active,
      consecutiveWides: i.consecutive_wides,
      startedAt: i.started_at,
      completedAt: i.completed_at,
      isSuperOver: Boolean(i.is_super_over),
      superOverOvers: i.super_over_overs ?? null,
      superOverMaxWickets: i.super_over_max_wickets ?? null,
      allowedBatterIds: Array.isArray(i.allowed_batter_ids) ? i.allowed_batter_ids : [],
      batterChanges: Array.isArray(i.batter_changes) ? i.batter_changes : [],
    }));

    const deliveries: Delivery[] = (deliveriesByMatchId.get(m.id) ?? []).map((d) => ({
      id: d.id,
      matchId: d.match_id,
      inningsId: d.innings_id,
      sequenceNumber: d.sequence_number,
      overNumber: d.over_number,
      ballNumber: d.ball_number,
      strikerId: d.striker_id,
      nonStrikerId: d.non_striker_id,
      bowlerId: d.bowler_id,
      batterRuns: d.batter_runs,
      extras: d.extras,
      extraType: d.extra_type,
      penaltyRuns: d.penalty_runs,
      runningRuns: d.running_runs,
      totalRuns: d.total_runs,
      isWicket: d.is_wicket,
      dismissalType: d.dismissal_type,
      shotDirection: d.shot_direction,
      isLegalDelivery: d.is_legal_delivery,
      isFreeHit: d.is_free_hit,
      consecutiveWideSeq: d.consecutive_wide_seq,
      isBoundaryFour: d.is_boundary_four,
      isBoundarySix: d.is_boundary_six,
      notes: d.notes,
      clientMutationId: d.client_mutation_id ?? d.id,
      recordedAt: d.recorded_at,
      wicket: wicketByDeliveryId.get(d.id) ?? null,
    }));

    const resRow = resultsByMatchId.get(m.id);
    const result: MatchResult | null = resRow
      ? {
          id: resRow.id,
          matchId: resRow.match_id,
          winnerTeamId: resRow.winner_team_id,
          loserTeamId: resRow.loser_team_id,
          resultType: resRow.result_type,
          margin: resRow.margin,
          resultSummary: resRow.result_summary,
          playerOfMatchTeamPlayerId: resRow.player_of_match_team_player_id,
        }
      : null;

    const ruleChanges: RuleChangeAudit[] = (ruleChangesByMatchId.get(m.id) ?? []).map((rc) => ({
      id: rc.id,
      matchId: rc.match_id,
      changedByProfileId: rc.changed_by_profile_id,
      changedByName: rc.changed_by_name,
      changedAt: rc.changed_at,
      effectiveInningsNumber: rc.effective_innings_number,
      effectiveLegalBalls: rc.effective_legal_balls,
      effectiveOversDisplay: rc.effective_overs_display,
      effectiveFromSequenceByInnings: rc.effective_from_sequence_by_innings ?? {},
      changes: rc.changes ?? [],
      previousRules: rc.previous_rules,
      newRules: rc.new_rules,
      reason: rc.reason ?? undefined,
    }));

    const corrections: DeliveryCorrectionAudit[] = (correctionsByMatchId.get(m.id) ?? []).map((c) => ({
      id: c.id,
      matchId: c.match_id,
      inningsId: c.innings_id,
      deliveryId: c.delivery_id,
      sequenceNumber: c.sequence_number,
      originalValues: c.original_values,
      correctedValues: c.corrected_values,
      correctedByProfileId: c.corrected_by_profile_id,
      correctedByName: c.corrected_by_name,
      correctedAt: c.corrected_at,
      reason: c.reason ?? undefined,
    }));

    return {
      id: m.id,
      matchName: m.match_name,
      format: m.format,
      oversPerInnings: m.overs_per_innings,
      playersPerTeam: m.players_per_team,
      totalInnings: m.total_innings,
      status: m.status,
      tossWinnerTeamId: m.toss_winner_team_id,
      tossDecision: m.toss_decision,
      currentInningsNumber: m.current_innings_number,
      startedAt: m.started_at,
      completedAt: m.completed_at,
      createdAt: m.created_at,
      rules,
      attendance,
      teams,
      teamPlayers,
      innings,
      deliveries,
      result,
      superOverConfig: m.super_over_config ?? null,
      assignedScorers: Array.isArray(m.assigned_scorers) ? m.assigned_scorers : [],
      ruleChanges,
      corrections,
      authoritativeDeviceId: m.authoritative_device_id ?? null,
      lastSyncedAt: m.last_synced_at ?? null,
    };
  });

  return {
    profiles,
    players,
    guestPlayers,
    matches,
    activeProfileId: activeProfile?.id ?? null,
  };
}
