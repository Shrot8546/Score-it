import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type {
  AppDatabaseState,
  BowlingAction,
  BowlingArm,
  GlobalSyncPolicy,
  MatchAssignedScorer,
  MatchRecord,
  PlayerCricketRole,
  PinResetRequest,
  RegisteredPlayer,
  GuestPlayer,
  Profile,
  ScorerConfig,
  SyncEvent,
  SyncFrequencyMode,
  ScoringSyncMode,
} from '@/types/cricket';
import {
  canPerformScoringAction,
  createDefaultScorerConfig,
  isAuthorizedScorerRole,
  isProtectedAdminProfile,
  resolveConfiguredDefaultScorers,
  type ScoringActionKind,
} from '@/lib/cricket/permissions';
import { fetchSupabaseState } from '@/lib/storage/supabaseSync';
import {
  hashPin,
  readLocalPins,
  upsertLocalPinRecord,
  verifyPinHash,
} from '@/lib/server/pinStore';
import { normalizePhone } from '@/lib/utils';

export interface ServerDatabaseFile {
  profiles: Profile[];
  players: RegisteredPlayer[];
  guestPlayers: GuestPlayer[];
  matches: MatchRecord[];
  processedEventIds: string[];
  syncPolicy?: GlobalSyncPolicy;
  scorerConfig?: ScorerConfig;
  lastUpdatedAt: string;
}

const DEFAULT_SYNC_POLICY: GlobalSyncPolicy = {
  frequencyMode: 'over_or_5m',
  intervalMinutes: 5,
  scoringMode: 'local_first',
  updatedBy: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', '.scoreit-data')
  : path.join(process.cwd(), '.scoreit-data');
const DB_FILE = path.join(DATA_DIR, 'server-store.json');
const PIN_FILE = path.join(DATA_DIR, 'pins.json');

let writeChain: Promise<unknown> = Promise.resolve();

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey || !url.startsWith('http')) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function ensureReadStore(): Promise<ServerDatabaseFile> {
  try {
    const raw = await fs.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as ServerDatabaseFile;
    return {
      profiles: parsed.profiles ?? [],
      players: parsed.players ?? [],
      guestPlayers: parsed.guestPlayers ?? [],
      matches: parsed.matches ?? [],
      processedEventIds: parsed.processedEventIds ?? [],
      syncPolicy: parsed.syncPolicy ?? DEFAULT_SYNC_POLICY,
      scorerConfig: parsed.scorerConfig ?? createDefaultScorerConfig(),
      lastUpdatedAt: parsed.lastUpdatedAt ?? new Date().toISOString(),
    };
  } catch {
    return {
      profiles: [],
      players: [],
      guestPlayers: [],
      matches: [],
      processedEventIds: [],
      syncPolicy: DEFAULT_SYNC_POLICY,
      scorerConfig: createDefaultScorerConfig(),
      lastUpdatedAt: new Date().toISOString(),
    };
  }
}

async function writeStore(data: ServerDatabaseFile): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

async function persistBatchToSupabase(params: {
  deviceId: string;
  events: SyncEvent[];
  snapshot?: Partial<AppDatabaseState>;
  serverTimestamp: string;
  existingMatchIds?: Set<string>;
  canWriteSetup?: boolean;
}): Promise<{ ok: boolean; warning?: string }> {
  const admin = getSupabaseAdmin();
  if (!admin) return { ok: false };

  try {
    const topLevelWrites: Promise<{ error: { message: string } | null }>[] = [];

    if (params.snapshot?.profiles?.length) {
      topLevelWrites.push(
        Promise.resolve(
          admin.from('profiles').upsert(
            params.snapshot.profiles.map((p) => ({
              id: p.id,
              auth_user_id: p.authUserId,
              username: p.username ?? null,
              phone: p.phone || null,
              full_name: p.fullName,
              email: p.email,
              avatar_url: p.avatarUrl,
              role: isProtectedAdminProfile(p) ? 'admin' : p.role,
              tour_completed: Boolean(p.tourCompleted),
            })),
            { onConflict: 'id' }
          )
        )
      );
    }

    if (params.snapshot?.players?.length) {
      topLevelWrites.push(
        Promise.resolve(
          admin.from('players').upsert(
            params.snapshot.players.map((p) => ({
              id: p.id,
              player_uid: p.playerUid,
              profile_id: p.profileId,
              full_name: p.fullName,
              phone: p.phone,
              email: p.email,
              avatar_url: p.avatarUrl,
              batting_style: p.battingStyle,
              bowling_style: p.bowlingStyle,
              player_role: p.playerRole ?? 'all_rounder',
              bowling_arm: p.bowlingArm ?? null,
              bowling_action: p.bowlingAction ?? null,
              is_wicketkeeper: Boolean(p.isWicketkeeper),
              is_active: p.isActive,
              is_archived: Boolean(p.isArchived),
            })),
            { onConflict: 'id' }
          )
        )
      );
    }

    if (params.snapshot?.guestPlayers?.length) {
      topLevelWrites.push(
        Promise.resolve(
          admin.from('guest_players').upsert(
            params.snapshot.guestPlayers.map((g) => ({
              id: g.id,
              guest_uid: g.guestUid,
              full_name: g.fullName,
              phone: g.phone,
              email: g.email,
              created_for_match_id: g.createdForMatchId,
              linked_player_id: g.linkedPlayerId,
              linked_at: g.linkedAt,
            })),
            { onConflict: 'id' }
          )
        )
      );
    }

    if (topLevelWrites.length > 0) {
      const topRes = await Promise.all(topLevelWrites);
      const topErr = topRes.find((r) => r.error)?.error;
      if (topErr) return { ok: false, warning: topErr.message };
    }

    const eventsByMatchId = new Map<string, SyncEvent[]>();
    for (const ev of params.events) {
      if (!ev.matchId) continue;
      const list = eventsByMatchId.get(ev.matchId);
      if (list) list.push(ev);
      else eventsByMatchId.set(ev.matchId, [ev]);
    }

    const upsertMatchChildData = async (m: MatchRecord): Promise<string | null> => {
      const matchEvents = eventsByMatchId.get(m.id) ?? [];
      const existsOnServer = Boolean(params.existingMatchIds?.has(m.id));
      const hasFullSetupUpsert =
        !existsOnServer ||
        matchEvents.length === 0 ||
        matchEvents.some((ev) => {
          if (ev.eventType !== 'match_upserted') return false;
          const p = ev.payload as { playerOfMatchTeamPlayerId?: unknown } | null;
          return !(p && 'playerOfMatchTeamPlayerId' in p && Object.keys(p).length === 1);
        });
      const hasUndo = matchEvents.some((ev) => ev.eventType === 'delivery_undone');
      const hasEdit = matchEvents.some((ev) => ev.eventType === 'delivery_edited');
      const hasRuleChange = matchEvents.some((ev) => ev.eventType === 'rule_changed');

      const touchedIds = new Set<string>();
      let hasOpaqueDeliveryEvent = false;
      for (const ev of matchEvents) {
        if (ev.eventType === 'delivery_recorded' || ev.eventType === 'delivery_edited') {
          const p = ev.payload as {
            deliveryId?: string;
            id?: string;
            delivery?: { id?: string };
          } | null;
          const did = p?.delivery?.id ?? p?.deliveryId ?? p?.id;
          if (did) touchedIds.add(did);
          else hasOpaqueDeliveryEvent = true;
        }
      }

      const deliveriesToUpsert =
        hasFullSetupUpsert || hasUndo || hasEdit || hasOpaqueDeliveryEvent || touchedIds.size === 0
          ? m.deliveries
          : m.deliveries.filter((d) => touchedIds.has(d.id));

      const mapDeliveryRow = (d: MatchRecord['deliveries'][number]) => ({
        id: d.id,
        match_id: m.id,
        innings_id: d.inningsId,
        sequence_number: d.sequenceNumber,
        over_number: d.overNumber,
        ball_number: d.ballNumber,
        striker_id: d.strikerId,
        non_striker_id: d.nonStrikerId,
        bowler_id: d.bowlerId,
        batter_runs: d.batterRuns,
        extras: d.extras,
        extra_type: d.extraType,
        penalty_runs: d.penaltyRuns,
        running_runs: d.runningRuns,
        total_runs: d.totalRuns,
        is_wicket: d.isWicket,
        dismissal_type: d.dismissalType,
        shot_direction: d.shotDirection,
        is_legal_delivery: d.isLegalDelivery,
        is_free_hit: d.isFreeHit,
        consecutive_wide_seq: d.consecutiveWideSeq,
        is_boundary_four: d.isBoundaryFour,
        is_boundary_six: d.isBoundarySix,
        notes: d.notes,
        client_mutation_id: d.clientMutationId,
        recorded_at: d.recordedAt,
      });

      const mapInningsRow = (i: MatchRecord['innings'][number]) => ({
        id: i.id,
        match_id: m.id,
        innings_number: i.inningsNumber,
        batting_team_id: i.battingTeamId,
        bowling_team_id: i.bowlingTeamId,
        target_runs: i.targetRuns,
        status: i.status,
        total_runs: i.totalRuns,
        total_wickets: i.totalWickets,
        legal_balls: i.legalBalls,
        extras_total: i.extrasTotal,
        opening_striker_id: i.openingStrikerId,
        opening_non_striker_id: i.openingNonStrikerId,
        opening_bowler_id: i.openingBowlerId,
        current_striker_id: i.currentStrikerId,
        current_non_striker_id: i.currentNonStrikerId,
        current_bowler_id: i.currentBowlerId,
        free_hit_active: i.freeHitActive,
        consecutive_wides: i.consecutiveWides,
        started_at: i.startedAt,
        completed_at: i.completedAt,
        is_super_over: Boolean(i.isSuperOver),
        super_over_overs: i.superOverOvers ?? null,
        super_over_max_wickets: i.superOverMaxWickets ?? null,
        allowed_batter_ids: i.allowedBatterIds ?? [],
        batter_changes: i.batterChanges ?? [],
      });

      const rulesPayload = {
        id: m.rules.id,
        match_id: m.id,
        no_ball_penalty_runs: m.rules.noBallPenaltyRuns,
        no_ball_batter_can_score_off_bat: m.rules.noBallBatterCanScoreOffBat,
        no_ball_additional_running_allowed: m.rules.noBallAdditionalRunningAllowed,
        no_ball_batter_runs_count_in_stats: m.rules.noBallBatterRunsCountInStats,
        no_ball_free_hit_awarded: m.rules.noBallFreeHitAwarded,
        no_ball_counts_as_legal: m.rules.noBallCountsAsLegal,
        wide_rule_mode: m.rules.wideRuleMode,
        wide_custom_penalty_runs: m.rules.wideCustomPenaltyRuns,
        wide_consecutive_sequence: m.rules.wideConsecutiveSequence,
        wide_sequence_overflow: m.rules.wideSequenceOverflow,
        wide_batters_can_run_additional: m.rules.wideBattersCanRunAdditional,
        wide_additional_runs_added_to_team: m.rules.wideAdditionalRunsAddedToTeam,
        wide_additional_runs_count_as_batter_runs: m.rules.wideAdditionalRunsCountAsBatterRuns,
        wide_counts_as_legal: m.rules.wideCountsAsLegal,
        byes_enabled: m.rules.byesEnabled,
        leg_byes_enabled: m.rules.legByesEnabled,
        run_out_rule: m.rules.runOutRule,
        retired_hurt_allowed: m.rules.retiredHurtAllowed,
        retired_out_allowed: m.rules.retiredOutAllowed,
        max_wickets: m.rules.maxWickets,
        max_overs: m.rules.maxOvers,
        max_overs_per_bowler: m.rules.maxOversPerBowler,
        powerplay_overs: m.rules.powerplayOvers ?? null,
        free_hit_carries_over_on_extras: m.rules.freeHitCarriesOverOnExtras,
        overthrow_runs_allowed: m.rules.overthrowRunsAllowed,
        penalty_runs_allowed: m.rules.penaltyRunsAllowed,
        last_man_batting: m.rules.lastManBatting,
        one_tip_one_hand_catch: m.rules.oneTipOneHandCatch,
        custom_rules:
          m.rules.lastManMode === 'team_a' || m.rules.lastManMode === 'team_b'
            ? [
                ...m.rules.customRules.filter((r) => r.id !== '__sys_last_man_mode__'),
                { id: '__sys_last_man_mode__', title: m.rules.lastManMode, description: '', enabled: true },
              ]
            : m.rules.customRules.filter((r) => r.id !== '__sys_last_man_mode__'),
        rules_confirmed: m.rules.rulesConfirmed,
      };

      if (!hasFullSetupUpsert) {
        // Fast live-scoring path: existing match, only touch changed match fields, innings, and delta deliveries
        const matchPatch: Record<string, unknown> = {
          status: m.status,
          current_innings_number: m.currentInningsNumber,
          started_at: m.startedAt,
          completed_at: m.completedAt,
          super_over_config: m.superOverConfig ?? null,
          authoritative_device_id: m.authoritativeDeviceId ?? params.deviceId,
          last_synced_at: params.serverTimestamp,
        };
        if (params.canWriteSetup) {
          matchPatch.assigned_scorers = m.assignedScorers ?? [];
          matchPatch.toss_decision = m.tossDecision;
          matchPatch.toss_winner_team_id = m.tossWinnerTeamId;
        }

        const wave1: Array<Promise<{ error: { message: string } | null }>> = [
          Promise.resolve(admin.from('matches').update(matchPatch).eq('id', m.id)),
        ];
        if (m.innings.length > 0) {
          wave1.push(
            Promise.resolve(admin.from('innings').upsert(m.innings.map(mapInningsRow), { onConflict: 'id' }))
          );
        }
        if (hasRuleChange) {
          wave1.push(Promise.resolve(admin.from('match_rules').upsert(rulesPayload, { onConflict: 'match_id' })));
          if (m.ruleChanges?.length) {
            wave1.push(
              Promise.resolve(
                admin.from('match_rule_changes').upsert(
                  m.ruleChanges.map((rc) => ({
                    id: rc.id,
                    match_id: m.id,
                    changed_by_profile_id: rc.changedByProfileId,
                    changed_by_name: rc.changedByName,
                    changed_at: rc.changedAt,
                    effective_innings_number: rc.effectiveInningsNumber,
                    effective_legal_balls: rc.effectiveLegalBalls,
                    effective_overs_display: rc.effectiveOversDisplay,
                    effective_from_sequence_by_innings: rc.effectiveFromSequenceByInnings,
                    changes: rc.changes,
                    previous_rules: rc.previousRules,
                    new_rules: rc.newRules,
                    reason: rc.reason ?? null,
                  })),
                  { onConflict: 'id' }
                )
              )
            );
          }
        }
        const existingIdsPromise = hasUndo
          ? Promise.resolve(admin.from('deliveries').select('id').eq('match_id', m.id))
          : Promise.resolve({ data: null as Array<{ id: string }> | null, error: null });

        const [wave1Res, existingIdsRes] = await Promise.all([
          Promise.all(wave1),
          existingIdsPromise,
        ]);
        const wave1Err = wave1Res.find((r) => r.error)?.error;
        if (wave1Err) return wave1Err.message;

        const wave2: Array<Promise<{ error: { message: string } | null }>> = [];
        if (hasUndo && existingIdsRes.data) {
          const keepIds = new Set(m.deliveries.map((d) => d.id));
          const undoneIds = existingIdsRes.data.map((r) => r.id).filter((id) => !keepIds.has(id));
          if (undoneIds.length > 0) {
            wave2.push(Promise.resolve(admin.from('deliveries').delete().in('id', undoneIds)));
          }
        }
        if (deliveriesToUpsert.length > 0) {
          wave2.push(
            Promise.resolve(
              admin.from('deliveries').upsert(deliveriesToUpsert.map(mapDeliveryRow), { onConflict: 'id' })
            )
          );
        }
        if (m.result) {
          wave2.push(
            Promise.resolve(
              admin.from('match_results').upsert(
                {
                  id: m.result.id,
                  match_id: m.id,
                  winner_team_id: m.result.winnerTeamId,
                  loser_team_id: m.result.loserTeamId,
                  result_type: m.result.resultType,
                  margin: m.result.margin,
                  result_summary: m.result.resultSummary,
                  player_of_match_team_player_id: m.result.playerOfMatchTeamPlayerId,
                },
                { onConflict: 'match_id' }
              )
            )
          );
        } else if (hasUndo || hasEdit) {
          wave2.push(Promise.resolve(admin.from('match_results').delete().eq('match_id', m.id)));
        }
        if (hasEdit && m.corrections?.length) {
          wave2.push(
            Promise.resolve(
              admin.from('delivery_corrections').upsert(
                m.corrections.map((c) => ({
                  id: c.id,
                  match_id: m.id,
                  innings_id: c.inningsId,
                  delivery_id: c.deliveryId,
                  sequence_number: c.sequenceNumber,
                  original_values: c.originalValues,
                  corrected_values: c.correctedValues,
                  corrected_by_profile_id: c.correctedByProfileId,
                  corrected_by_name: c.correctedByName,
                  corrected_at: c.correctedAt,
                  reason: c.reason ?? null,
                })),
                { onConflict: 'id' }
              )
            )
          );
        }

        if (wave2.length > 0) {
          const wave2Res = await Promise.all(wave2);
          const wave2Err = wave2Res.find((r) => r.error)?.error;
          if (wave2Err) return wave2Err.message;
        }

        const wickets = deliveriesToUpsert
          .map((d) => d.wicket)
          .filter((w): w is NonNullable<typeof w> => Boolean(w));
        if (wickets.length > 0) {
          const { error: wErr } = await admin.from('wickets').upsert(
            wickets.map((w) => ({
              id: w.id,
              match_id: w.matchId,
              innings_id: w.inningsId,
              delivery_id: w.deliveryId,
              dismissed_team_player_id: w.dismissedTeamPlayerId,
              bowler_team_player_id: w.bowlerTeamPlayerId,
              fielder_team_player_id: w.fielderTeamPlayerId,
              new_batter_team_player_id: w.newBatterTeamPlayerId,
              dismissal_type: w.dismissalType,
              counts_as_team_wicket: w.countsAsTeamWicket,
              counts_for_bowler: w.countsForBowler,
              crossed_before_dismissal: w.crossedBeforeDismissal,
              wicket_number: w.wicketNumber,
              team_score_at_fall: w.teamScoreAtFall,
              overs_at_fall: w.oversAtFall,
            })),
            { onConflict: 'delivery_id' }
          );
          if (wErr) return `wickets: ${wErr.message}`;
        }

        return null;
      }

      // Full setup/new-match upsert path (parallelized waves respecting PostgreSQL FKs)
      const { error: mErr } = await admin.from('matches').upsert(
        {
          id: m.id,
          match_name: m.matchName,
          format: m.format,
          overs_per_innings: m.oversPerInnings,
          players_per_team: m.playersPerTeam,
          total_innings: m.totalInnings,
          status: m.status,
          toss_winner_team_id: null,
          toss_decision: m.tossDecision,
          current_innings_number: m.currentInningsNumber,
          started_at: m.startedAt,
          completed_at: m.completedAt,
          super_over_config: m.superOverConfig ?? null,
          assigned_scorers: m.assignedScorers ?? [],
          authoritative_device_id: m.authoritativeDeviceId ?? params.deviceId,
          last_synced_at: params.serverTimestamp,
        },
        { onConflict: 'id' }
      );
      if (mErr) return `matches: ${mErr.message}`;

      const setupWave1: Array<Promise<{ error: { message: string } | null }>> = [
        Promise.resolve(admin.from('match_rules').upsert(rulesPayload, { onConflict: 'match_id' })),
      ];
      if (m.teams.length > 0) {
        setupWave1.push(
          Promise.resolve(
            admin.from('teams').upsert(
              m.teams.map((t) => ({
                id: t.id,
                match_id: m.id,
                side: t.side,
                name: t.name,
                short_name: t.shortName,
              })),
              { onConflict: 'id' }
            )
          )
        );
      }
      if (m.attendance.length > 0) {
        setupWave1.push(
          Promise.resolve(
            admin.from('match_attendance').upsert(
              m.attendance.map((a) => ({
                id: a.id,
                match_id: m.id,
                player_id: a.playerId,
                guest_player_id: a.guestPlayerId,
                is_available: a.isAvailable,
                checked_in_at: a.checkedInAt,
              })),
              { onConflict: 'id' }
            )
          )
        );
      }
      if (m.ruleChanges?.length) {
        setupWave1.push(
          Promise.resolve(
            admin.from('match_rule_changes').upsert(
              m.ruleChanges.map((rc) => ({
                id: rc.id,
                match_id: m.id,
                changed_by_profile_id: rc.changedByProfileId,
                changed_by_name: rc.changedByName,
                changed_at: rc.changedAt,
                effective_innings_number: rc.effectiveInningsNumber,
                effective_legal_balls: rc.effectiveLegalBalls,
                effective_overs_display: rc.effectiveOversDisplay,
                effective_from_sequence_by_innings: rc.effectiveFromSequenceByInnings,
                changes: rc.changes,
                previous_rules: rc.previousRules,
                new_rules: rc.newRules,
                reason: rc.reason ?? null,
              })),
              { onConflict: 'id' }
            )
          )
        );
      }
      const existingIdsProm = existsOnServer
        ? Promise.resolve(admin.from('deliveries').select('id').eq('match_id', m.id))
        : Promise.resolve({ data: null as Array<{ id: string }> | null, error: null });

      const [sw1Res, exDelivRes] = await Promise.all([Promise.all(setupWave1), existingIdsProm]);
      const sw1Err = sw1Res.find((r) => r.error)?.error;
      if (sw1Err) return sw1Err.message;

      // team_players depends on teams/attendance; delete undone deliveries before updating/removing parents
      const setupWave2: Array<Promise<{ error: { message: string } | null }>> = [];
      if (m.teamPlayers.length > 0) {
        setupWave2.push(
          Promise.resolve(
            admin.from('team_players').upsert(
              m.teamPlayers.map((tp) => ({
                id: tp.id,
                match_id: m.id,
                team_id: tp.teamId,
                attendance_id: tp.attendanceId,
                player_id: tp.playerId,
                guest_player_id: tp.guestPlayerId,
                display_name: tp.displayName,
                is_captain: tp.isCaptain,
                batting_order: tp.battingOrder,
              })),
              { onConflict: 'id' }
            )
          )
        );
      }
      if (exDelivRes.data) {
        const keepIds = new Set(m.deliveries.map((d) => d.id));
        const undoneIds = exDelivRes.data.map((row) => row.id).filter((id) => !keepIds.has(id));
        if (undoneIds.length > 0) {
          setupWave2.push(Promise.resolve(admin.from('deliveries').delete().in('id', undoneIds)));
        }
      }
      if (setupWave2.length > 0) {
        const sw2Res = await Promise.all(setupWave2);
        const sw2Err = sw2Res.find((r) => r.error)?.error;
        if (sw2Err) return sw2Err.message;
      }

      // innings, captains, toss, and results depend on team_players/teams
      const setupWave3: Array<Promise<{ error: { message: string } | null }>> = [];
      if (m.innings.length > 0) {
        setupWave3.push(
          Promise.resolve(admin.from('innings').upsert(m.innings.map(mapInningsRow), { onConflict: 'id' }))
        );
      }
      for (const t of m.teams) {
        if (t.captainTeamPlayerId) {
          setupWave3.push(
            Promise.resolve(
              admin.from('teams').update({ captain_team_player_id: t.captainTeamPlayerId }).eq('id', t.id)
            )
          );
        }
      }
      if (m.tossWinnerTeamId) {
        setupWave3.push(
          Promise.resolve(
            admin.from('matches').update({ toss_winner_team_id: m.tossWinnerTeamId }).eq('id', m.id)
          )
        );
      }
      if (m.result) {
        setupWave3.push(
          Promise.resolve(
            admin.from('match_results').upsert(
              {
                id: m.result.id,
                match_id: m.id,
                winner_team_id: m.result.winnerTeamId,
                loser_team_id: m.result.loserTeamId,
                result_type: m.result.resultType,
                margin: m.result.margin,
                result_summary: m.result.resultSummary,
                player_of_match_team_player_id: m.result.playerOfMatchTeamPlayerId,
              },
              { onConflict: 'match_id' }
            )
          )
        );
      } else {
        setupWave3.push(Promise.resolve(admin.from('match_results').delete().eq('match_id', m.id)));
      }
      if (setupWave3.length > 0) {
        const sw3Res = await Promise.all(setupWave3);
        const sw3Err = sw3Res.find((r) => r.error)?.error;
        if (sw3Err) return sw3Err.message;
      }

      // deliveries & corrections depend on innings
      const setupWave4: Array<Promise<{ error: { message: string } | null }>> = [];
      if (deliveriesToUpsert.length > 0) {
        setupWave4.push(
          Promise.resolve(
            admin.from('deliveries').upsert(deliveriesToUpsert.map(mapDeliveryRow), { onConflict: 'id' })
          )
        );
      }
      if (m.corrections?.length) {
        setupWave4.push(
          Promise.resolve(
            admin.from('delivery_corrections').upsert(
              m.corrections.map((c) => ({
                id: c.id,
                match_id: m.id,
                innings_id: c.inningsId,
                delivery_id: c.deliveryId,
                sequence_number: c.sequenceNumber,
                original_values: c.originalValues,
                corrected_values: c.correctedValues,
                corrected_by_profile_id: c.correctedByProfileId,
                corrected_by_name: c.correctedByName,
                corrected_at: c.correctedAt,
                reason: c.reason ?? null,
              })),
              { onConflict: 'id' }
            )
          )
        );
      }
      if (setupWave4.length > 0) {
        const sw4Res = await Promise.all(setupWave4);
        const sw4Err = sw4Res.find((r) => r.error)?.error;
        if (sw4Err) return sw4Err.message;
      }

      const wickets = deliveriesToUpsert
        .map((d) => d.wicket)
        .filter((w): w is NonNullable<typeof w> => Boolean(w));
      if (wickets.length > 0) {
        const { error: wErr } = await admin.from('wickets').upsert(
          wickets.map((w) => ({
            id: w.id,
            match_id: w.matchId,
            innings_id: w.inningsId,
            delivery_id: w.deliveryId,
            dismissed_team_player_id: w.dismissedTeamPlayerId,
            bowler_team_player_id: w.bowlerTeamPlayerId,
            fielder_team_player_id: w.fielderTeamPlayerId,
            new_batter_team_player_id: w.newBatterTeamPlayerId,
            dismissal_type: w.dismissalType,
            counts_as_team_wicket: w.countsAsTeamWicket,
            counts_for_bowler: w.countsForBowler,
            crossed_before_dismissal: w.crossedBeforeDismissal,
            wicket_number: w.wicketNumber,
            team_score_at_fall: w.teamScoreAtFall,
            overs_at_fall: w.oversAtFall,
          })),
          { onConflict: 'delivery_id' }
        );
        if (wErr) return `wickets: ${wErr.message}`;
      }

      return null;
    };

    const matchErrors = await Promise.all(
      (params.snapshot?.matches ?? []).map((m) => upsertMatchChildData(m))
    );
    const firstMatchErr = matchErrors.find(Boolean);
    if (firstMatchErr) {
      return { ok: false, warning: firstMatchErr };
    }

    if (params.events.length > 0) {
      const { error: logErr } = await admin.from('sync_events_log').upsert(
        params.events.map((ev) => ({
          event_id: ev.eventId,
          match_id: ev.matchId,
          device_id: params.deviceId,
          event_sequence: ev.eventSequence,
          event_type: ev.eventType,
        })),
        { onConflict: 'event_id' }
      );
      if (logErr) {
        return { ok: false, warning: `sync_events_log: ${logErr.message}` };
      }
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      warning: err instanceof Error ? err.message : 'Supabase batch sync error',
    };
  }
}

export async function verifyAdminProfileId(profileId: string): Promise<boolean> {
  if (!profileId) return false;
  const admin = getSupabaseAdmin();
  if (admin) {
    try {
      const { data } = await admin
        .from('profiles')
        .select('role')
        .eq('id', profileId)
        .maybeSingle();
      if (data?.role === 'admin') return true;
    } catch {
      // Fallback to local stores
    }
  }
  const store = await ensureReadStore();
  if (store.profiles.some((p) => p.id === profileId && p.role === 'admin')) {
    return true;
  }
  try {
    const raw = await fs.readFile(PIN_FILE, 'utf8');
    const pins = JSON.parse(raw) as Array<{ profileId: string; role: string }>;
    if (pins.some((p) => p.profileId === profileId && p.role === 'admin')) {
      return true;
    }
  } catch {
    // Ignore missing pins file
  }
  return false;
}

async function verifyAdminPinForProfileId(
  profileId: string,
  rawPin: string
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const isAdmin = await verifyAdminProfileId(profileId);
  if (!isAdmin) {
    return { ok: false, status: 403, error: 'Only administrators can perform deletion.' };
  }

  const pin = (rawPin ?? '').trim();
  if (!/^\d{4}$/.test(pin)) {
    return { ok: false, status: 400, error: 'Enter your 4-digit PIN to confirm deletion.' };
  }

  const admin = getSupabaseAdmin();
  if (admin) {
    try {
      const { data } = await admin
        .from('profiles')
        .select('role, username, passcode_hash')
        .eq('id', profileId)
        .maybeSingle();

      if (data) {
        if (data.role !== 'admin') {
          return { ok: false, status: 403, error: 'Only administrators can perform deletion.' };
        }
        if (data.passcode_hash) {
          if (!verifyPinHash(pin, data.passcode_hash)) {
            return { ok: false, status: 401, error: 'Incorrect 4-digit PIN. Delete cancelled.' };
          }
          return { ok: true };
        }
        if (data.username?.toLowerCase() === 'shrot' && pin === '8546') {
          return { ok: true };
        }
      }
    } catch {
      // Fallback to local pins store
    }
  }

  const localPins = await readLocalPins();
  const pinRec = localPins.find((p) => p.profileId === profileId);
  if (pinRec) {
    if (pinRec.role !== 'admin') {
      return { ok: false, status: 403, error: 'Only administrators can perform deletion.' };
    }
    if (!verifyPinHash(pin, pinRec.passcodeHash)) {
      return { ok: false, status: 401, error: 'Incorrect 4-digit PIN. Delete cancelled.' };
    }
    return { ok: true };
  }

  const store = await ensureReadStore();
  const storeProf = store.profiles.find((p) => p.id === profileId);
  if (storeProf && isProtectedAdminProfile(storeProf) && pin === '8546') {
    return { ok: true };
  }

  return {
    ok: false,
    status: 401,
    error: 'No 4-digit PIN set for your account. Set your PIN in Profile first.',
  };
}

const SCORER_ROW_DEFAULT = 'scorer_default';
const SCORER_ROW_TEAM_A = 'scorer_default_a';
const SCORER_ROW_TEAM_B = 'scorer_default_b';

interface PolicyRow {
  id: string;
  frequency_mode: SyncFrequencyMode;
  interval_minutes: 1 | 5 | 10;
  scoring_mode: ScoringSyncMode;
  updated_by: string | null;
  updated_at: string;
}

function mapPoliciesFromRows(rows: PolicyRow[]): {
  syncPolicy: GlobalSyncPolicy;
  scorerConfig: ScorerConfig;
} {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const gRow = byId.get('global');
  const syncPolicy: GlobalSyncPolicy = gRow
    ? {
        frequencyMode: gRow.frequency_mode,
        intervalMinutes: gRow.interval_minutes ?? 5,
        scoringMode: gRow.scoring_mode,
        updatedBy: gRow.updated_by ?? null,
        updatedAt: gRow.updated_at ?? new Date().toISOString(),
      }
    : DEFAULT_SYNC_POLICY;

  const base = createDefaultScorerConfig();
  const defRow = byId.get(SCORER_ROW_DEFAULT);
  const aRow = byId.get(SCORER_ROW_TEAM_A);
  const bRow = byId.get(SCORER_ROW_TEAM_B);

  const scorerConfig: ScorerConfig = defRow
    ? {
        defaultScorerProfileId: defRow.updated_by ?? null,
        defaultTeamAScorerProfileId: aRow?.updated_by ?? null,
        defaultTeamBScorerProfileId: bRow?.updated_by ?? null,
        requireConfiguredScorer: aRow ? aRow.scoring_mode === 'live_sync' : true,
        permissions: {
          canScoreLive: aRow ? aRow.frequency_mode !== 'manual' : true,
          canEditDeliveries: defRow.frequency_mode !== 'manual',
          canChangeRulesMidMatch: defRow.scoring_mode === 'live_sync',
          canEndInnings: defRow.interval_minutes !== 10,
        },
        updatedBy: bRow?.updated_by ? bRow.updated_by : defRow.updated_by ?? null,
        updatedAt: defRow.updated_at ?? base.updatedAt,
      }
    : base;

  return { syncPolicy, scorerConfig };
}

export async function getGlobalPolicies(): Promise<{
  syncPolicy: GlobalSyncPolicy;
  scorerConfig: ScorerConfig;
}> {
  const admin = getSupabaseAdmin();
  if (admin) {
    try {
      const { data, error } = await admin
        .from('sync_policy')
        .select('id, frequency_mode, interval_minutes, scoring_mode, updated_by, updated_at')
        .in('id', ['global', SCORER_ROW_DEFAULT, SCORER_ROW_TEAM_A, SCORER_ROW_TEAM_B]);
      if (!error && data) {
        return mapPoliciesFromRows(data as PolicyRow[]);
      }
    } catch {
      // Fallback to file store
    }
  }
  const db = await ensureReadStore();
  return {
    syncPolicy: db.syncPolicy ?? DEFAULT_SYNC_POLICY,
    scorerConfig: db.scorerConfig ?? createDefaultScorerConfig(),
  };
}

export async function getGlobalSyncPolicy(): Promise<GlobalSyncPolicy> {
  const { syncPolicy } = await getGlobalPolicies();
  return syncPolicy;
}

export async function getScorerConfig(): Promise<ScorerConfig> {
  const { scorerConfig } = await getGlobalPolicies();
  return scorerConfig;
}

export async function updateScorerConfigOnServer(params: {
  profileId: string;
  scorerConfig: Partial<ScorerConfig>;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  scorerConfig?: ScorerConfig;
}> {
  const isAdmin = await verifyAdminProfileId(params.profileId);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      error: 'Only administrators can configure default scorers and permissions.',
    };
  }

  const current = await getScorerConfig();
  const next: ScorerConfig = {
    defaultScorerProfileId:
      params.scorerConfig.defaultScorerProfileId !== undefined
        ? params.scorerConfig.defaultScorerProfileId || null
        : current.defaultScorerProfileId,
    defaultTeamAScorerProfileId:
      params.scorerConfig.defaultTeamAScorerProfileId !== undefined
        ? params.scorerConfig.defaultTeamAScorerProfileId || null
        : current.defaultTeamAScorerProfileId,
    defaultTeamBScorerProfileId:
      params.scorerConfig.defaultTeamBScorerProfileId !== undefined
        ? params.scorerConfig.defaultTeamBScorerProfileId || null
        : current.defaultTeamBScorerProfileId,
    requireConfiguredScorer:
      params.scorerConfig.requireConfiguredScorer ?? current.requireConfiguredScorer,
    permissions: {
      canScoreLive: params.scorerConfig.permissions?.canScoreLive ?? current.permissions.canScoreLive,
      canEditDeliveries:
        params.scorerConfig.permissions?.canEditDeliveries ?? current.permissions.canEditDeliveries,
      canChangeRulesMidMatch:
        params.scorerConfig.permissions?.canChangeRulesMidMatch ??
        current.permissions.canChangeRulesMidMatch,
      canEndInnings:
        params.scorerConfig.permissions?.canEndInnings ?? current.permissions.canEndInnings,
    },
    updatedBy: params.profileId,
    updatedAt: new Date().toISOString(),
  };

  const designatedIds = Array.from(
    new Set(
      [
        next.defaultScorerProfileId,
        next.defaultTeamAScorerProfileId,
        next.defaultTeamBScorerProfileId,
      ].filter((id): id is string => Boolean(id))
    )
  );

  if (next.requireConfiguredScorer && designatedIds.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Select at least one default Scorer or Admin account before saving.',
    };
  }

  const task = writeChain.then(async () => {
    const admin = getSupabaseAdmin();
    if (admin) {
      if (designatedIds.length > 0) {
        const { data: profRows, error: pErr } = await admin
          .from('profiles')
          .select('id, full_name, role')
          .in('id', designatedIds);
        if (pErr) return { ok: false, status: 500, error: pErr.message };
        const profMap = new Map((profRows ?? []).map((r) => [String(r.id), r]));
        for (const id of designatedIds) {
          const prof = profMap.get(id);
          if (!prof) {
            return {
              ok: false,
              status: 400,
              error: 'Selected default scorer profile does not exist.',
            };
          }
          if (!isAuthorizedScorerRole({ role: prof.role as Profile['role'] })) {
            return {
              ok: false,
              status: 400,
              error: `${prof.full_name} has role "${prof.role}" and cannot be set as default scorer. Grant them Scorer or Admin role first.`,
            };
          }
        }
      }

      const { error } = await admin.from('sync_policy').upsert(
        [
          {
            id: SCORER_ROW_DEFAULT,
            frequency_mode: next.permissions.canEditDeliveries ? 'over_or_5m' : 'manual',
            interval_minutes: next.permissions.canEndInnings ? 1 : 10,
            scoring_mode: next.permissions.canChangeRulesMidMatch ? 'live_sync' : 'local_first',
            updated_by: next.defaultScorerProfileId,
            updated_at: next.updatedAt,
          },
          {
            id: SCORER_ROW_TEAM_A,
            frequency_mode: next.permissions.canScoreLive ? 'over_or_5m' : 'manual',
            interval_minutes: 5,
            scoring_mode: next.requireConfiguredScorer ? 'live_sync' : 'local_first',
            updated_by: next.defaultTeamAScorerProfileId,
            updated_at: next.updatedAt,
          },
          {
            id: SCORER_ROW_TEAM_B,
            frequency_mode: 'over_or_5m',
            interval_minutes: 5,
            scoring_mode: 'local_first',
            updated_by: next.defaultTeamBScorerProfileId,
            updated_at: next.updatedAt,
          },
        ],
        { onConflict: 'id' }
      );
      if (error) {
        return { ok: false, status: 500, error: error.message };
      }
      return { ok: true, scorerConfig: next };
    }

    const store = await ensureReadStore();
    for (const id of designatedIds) {
      const prof = store.profiles.find((p) => p.id === id);
      if (!prof) {
        return { ok: false, status: 400, error: 'Selected default scorer profile does not exist.' };
      }
      if (!isAuthorizedScorerRole(prof)) {
        return {
          ok: false,
          status: 400,
          error: `${prof.fullName} has role "${prof.role}" and cannot be set as default scorer.`,
        };
      }
    }

    store.scorerConfig = next;
    store.lastUpdatedAt = next.updatedAt;
    await writeStore(store);
    return { ok: true, scorerConfig: next };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function updateGlobalSyncPolicy(params: {
  profileId: string;
  frequencyMode?: SyncFrequencyMode;
  intervalMinutes?: 1 | 5 | 10;
  scoringMode?: ScoringSyncMode;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  syncPolicy?: GlobalSyncPolicy;
}> {
  const isAdmin = await verifyAdminProfileId(params.profileId);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      error: 'Only admins can update sync schedule and scoring mode.',
    };
  }

  const current = await getGlobalSyncPolicy();
  const next: GlobalSyncPolicy = {
    frequencyMode: params.frequencyMode ?? current.frequencyMode,
    intervalMinutes: params.intervalMinutes ?? current.intervalMinutes,
    scoringMode: params.scoringMode ?? current.scoringMode,
    updatedBy: params.profileId,
    updatedAt: new Date().toISOString(),
  };

  const task = writeChain.then(async () => {
    const admin = getSupabaseAdmin();
    if (admin) {
      const { error } = await admin.from('sync_policy').upsert(
        {
          id: 'global',
          frequency_mode: next.frequencyMode,
          interval_minutes: next.intervalMinutes,
          scoring_mode: next.scoringMode,
          updated_by: next.updatedBy,
          updated_at: next.updatedAt,
        },
        { onConflict: 'id' }
      );
      if (error) {
        return { ok: false, status: 500, error: error.message };
      }
      return { ok: true, syncPolicy: next };
    }

    const store = await ensureReadStore();
    store.syncPolicy = next;
    store.lastUpdatedAt = next.updatedAt;
    await writeStore(store);

    return { ok: true, syncPolicy: next };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function deleteRegisteredPlayerOnServer(params: {
  profileId: string;
  playerId: string;
  pin: string;
  playerName?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  deletedPlayerId?: string;
  preservedGuest?: GuestPlayer | null;
}> {
  const auth = await verifyAdminPinForProfileId(params.profileId, params.pin);
  if (!auth.ok) {
    return {
      ok: false,
      status: auth.status ?? 403,
      error: auth.error ?? 'Only administrators with valid PIN can delete players.',
    };
  }

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();
    const now = new Date().toISOString();

    let resolvedName =
      params.playerName ??
      store.players.find((p) => p.id === params.playerId)?.fullName ??
      'Deleted Player';

    let hasRecordedPlayRefs = store.matches.some((m) => {
      const tpIds = new Set(
        m.teamPlayers.filter((tp) => tp.playerId === params.playerId).map((tp) => tp.id)
      );
      if (tpIds.size === 0) return false;
      return (
        m.deliveries.some(
          (d) =>
            tpIds.has(d.strikerId) ||
            (d.nonStrikerId !== null && tpIds.has(d.nonStrikerId)) ||
            tpIds.has(d.bowlerId)
        ) ||
        m.innings.some(
          (inn) =>
            (inn.openingStrikerId !== null && tpIds.has(inn.openingStrikerId)) ||
            (inn.openingNonStrikerId !== null && tpIds.has(inn.openingNonStrikerId)) ||
            (inn.openingBowlerId !== null && tpIds.has(inn.openingBowlerId)) ||
            (inn.currentStrikerId !== null && tpIds.has(inn.currentStrikerId)) ||
            (inn.currentNonStrikerId !== null && tpIds.has(inn.currentNonStrikerId)) ||
            (inn.currentBowlerId !== null && tpIds.has(inn.currentBowlerId))
        )
      );
    });

    let resolvedProfileId: string | null =
      store.players.find((p) => p.id === params.playerId)?.profileId ?? null;

    if (admin) {
      const { data: sbPlayer } = await admin
        .from('players')
        .select('id, full_name, profile_id')
        .eq('id', params.playerId)
        .maybeSingle();

      if (sbPlayer?.full_name) {
        resolvedName = sbPlayer.full_name;
      }
      if (sbPlayer?.profile_id) {
        resolvedProfileId = sbPlayer.profile_id;
      }

      const { data: sbTps } = await admin
        .from('team_players')
        .select('id')
        .eq('player_id', params.playerId);
      const sbTpIds = (sbTps ?? []).map((row) => row.id);

      if (sbTpIds.length > 0) {
        const idList = sbTpIds.join(',');
        const [delivRef, wicketRef, innRef] = await Promise.all([
          admin
            .from('deliveries')
            .select('id')
            .or(`striker_id.in.(${idList}),non_striker_id.in.(${idList}),bowler_id.in.(${idList})`)
            .limit(1),
          admin
            .from('wickets')
            .select('id')
            .or(
              `dismissed_team_player_id.in.(${idList}),bowler_team_player_id.in.(${idList}),fielder_team_player_id.in.(${idList}),new_batter_team_player_id.in.(${idList})`
            )
            .limit(1),
          admin
            .from('innings')
            .select('id')
            .or(
              `opening_striker_id.in.(${idList}),opening_non_striker_id.in.(${idList}),opening_bowler_id.in.(${idList}),current_striker_id.in.(${idList}),current_non_striker_id.in.(${idList}),current_bowler_id.in.(${idList})`
            )
            .limit(1),
        ]);
        if (
          (delivRef.data?.length ?? 0) > 0 ||
          (wicketRef.data?.length ?? 0) > 0 ||
          (innRef.data?.length ?? 0) > 0
        ) {
          hasRecordedPlayRefs = true;
        }
      }
    }

    let preservedGuest: GuestPlayer | null = null;
    if (hasRecordedPlayRefs) {
      const guestId = crypto.randomUUID();
      const shortCode = guestId.replace(/-/g, '').slice(0, 6).toUpperCase();
      preservedGuest = {
        id: guestId,
        guestUid: `DEL-${shortCode}`,
        fullName: resolvedName,
        phone: null,
        email: null,
        createdForMatchId: null,
        linkedPlayerId: null,
        linkedAt: null,
        createdAt: now,
      };
    }

    if (admin) {
      if (preservedGuest) {
        const { error: guestErr } = await admin.from('guest_players').insert({
          id: preservedGuest.id,
          guest_uid: preservedGuest.guestUid,
          full_name: preservedGuest.fullName,
          phone: null,
          email: null,
          linked_player_id: null,
        });
        if (guestErr) {
          return { ok: false, status: 500, error: guestErr.message };
        }

        const { error: attUpdErr } = await admin
          .from('match_attendance')
          .update({ player_id: null, guest_player_id: preservedGuest.id })
          .eq('player_id', params.playerId);
        if (attUpdErr) {
          return { ok: false, status: 500, error: attUpdErr.message };
        }

        const { error: tpUpdErr } = await admin
          .from('team_players')
          .update({ player_id: null, guest_player_id: preservedGuest.id })
          .eq('player_id', params.playerId);
        if (tpUpdErr) {
          return { ok: false, status: 500, error: tpUpdErr.message };
        }
      } else {
        await admin.from('team_players').delete().eq('player_id', params.playerId);
        await admin.from('match_attendance').delete().eq('player_id', params.playerId);
      }

      const { data: scorerMatches } = await admin
        .from('matches')
        .select('id, assigned_scorers');
      for (const sm of scorerMatches ?? []) {
        const arr = Array.isArray(sm.assigned_scorers)
          ? (sm.assigned_scorers as MatchAssignedScorer[])
          : [];
        const filtered = arr.filter(
          (s) =>
            s.playerId !== params.playerId &&
            (!resolvedProfileId || s.profileId !== resolvedProfileId)
        );
        if (filtered.length !== arr.length) {
          await admin.from('matches').update({ assigned_scorers: filtered }).eq('id', sm.id);
        }
      }

      await admin.from('pin_reset_requests').delete().eq('player_id', params.playerId);
      if (resolvedProfileId) {
        await admin.from('pin_reset_requests').delete().eq('profile_id', resolvedProfileId);
      }

      await admin
        .from('guest_players')
        .update({ linked_player_id: null })
        .eq('linked_player_id', params.playerId);

      const { error: delErr } = await admin
        .from('players')
        .delete()
        .eq('id', params.playerId);

      if (delErr) {
        return { ok: false, status: 500, error: delErr.message };
      }

      // Clean up non-admin login profile tied solely to this deleted player
      if (resolvedProfileId) {
        const { data: sbProf } = await admin
          .from('profiles')
          .select('id, username, full_name, phone, role')
          .eq('id', resolvedProfileId)
          .maybeSingle();
        if (
          sbProf &&
          sbProf.role !== 'admin' &&
          !isProtectedAdminProfile({
            username: sbProf.username,
            fullName: sbProf.full_name,
            phone: sbProf.phone ?? '',
          })
        ) {
          await admin.from('profiles').delete().eq('id', resolvedProfileId);
        }
      }
    }

    // Update local server-store mirror
    store.players = store.players.filter((p) => p.id !== params.playerId);
    if (resolvedProfileId) {
      store.profiles = store.profiles.filter(
        (prof) =>
          prof.id !== resolvedProfileId ||
          prof.role === 'admin' ||
          isProtectedAdminProfile(prof)
      );
      try {
        const rawPins = await fs.readFile(PIN_FILE, 'utf8');
        const pins = JSON.parse(rawPins) as Array<{
          profileId: string;
          username?: string | null;
          role: Profile['role'];
        }>;
        const filteredPins = pins.filter(
          (rec) =>
            rec.profileId !== resolvedProfileId ||
            rec.role === 'admin' ||
            rec.username?.toLowerCase() === 'shrot'
        );
        await fs.writeFile(PIN_FILE, JSON.stringify(filteredPins, null, 2), 'utf8');
      } catch {
        // Ignore if pins file does not exist
      }
    }
    store.guestPlayers = store.guestPlayers.map((g) =>
      g.linkedPlayerId === params.playerId ? { ...g, linkedPlayerId: null } : g
    );
    if (preservedGuest) {
      store.guestPlayers.push(preservedGuest);
      store.matches = store.matches.map((m) => ({
        ...m,
        assignedScorers: (m.assignedScorers ?? []).filter(
          (s) => s.playerId !== params.playerId && (!resolvedProfileId || s.profileId !== resolvedProfileId)
        ),
        attendance: m.attendance.map((a) =>
          a.playerId === params.playerId
            ? { ...a, playerId: null, guestPlayerId: preservedGuest!.id }
            : a
        ),
        teamPlayers: m.teamPlayers.map((tp) =>
          tp.playerId === params.playerId
            ? { ...tp, playerId: null, guestPlayerId: preservedGuest!.id }
            : tp
        ),
      }));
    } else {
      store.matches = store.matches.map((m) => ({
        ...m,
        assignedScorers: (m.assignedScorers ?? []).filter(
          (s) => s.playerId !== params.playerId && (!resolvedProfileId || s.profileId !== resolvedProfileId)
        ),
        attendance: m.attendance.filter((a) => a.playerId !== params.playerId),
        teamPlayers: m.teamPlayers.filter((tp) => tp.playerId !== params.playerId),
      }));
    }
    store.lastUpdatedAt = now;
    await writeStore(store);

    return {
      ok: true,
      deletedPlayerId: params.playerId,
      preservedGuest,
    };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function getServerProfilesSnapshot(): Promise<Profile[]> {
  const db = await ensureReadStore();
  return db.profiles;
}

export async function getServerStoreSummary() {
  const { syncPolicy, scorerConfig } = await getGlobalPolicies();
  const admin = getSupabaseAdmin();
  if (admin) {
    return {
      totalProfiles: 0,
      totalPlayers: 0,
      totalGuests: 0,
      totalMatches: 0,
      processedEventsCount: 0,
      lastUpdatedAt: syncPolicy.updatedAt,
      matches: [],
      syncPolicy,
      scorerConfig,
    };
  }
  const db = await ensureReadStore();
  return {
    totalProfiles: db.profiles.length,
    totalPlayers: db.players.length,
    totalGuests: db.guestPlayers.length,
    totalMatches: db.matches.length,
    processedEventsCount: db.processedEventIds.length,
    lastUpdatedAt: db.lastUpdatedAt,
    matches: db.matches,
    syncPolicy,
    scorerConfig,
  };
}

function getRequiredScoringActions(events: SyncEvent[]): ScoringActionKind[] {
  const actions = new Set<ScoringActionKind>();
  for (const ev of events) {
    if (ev.eventType === 'delivery_edited') actions.add('edit_delivery');
    else if (ev.eventType === 'rule_changed') actions.add('change_rules');
    else if (ev.eventType === 'innings_updated') actions.add('end_innings');
    else if (
      ev.eventType === 'delivery_recorded' ||
      ev.eventType === 'delivery_undone' ||
      ev.eventType === 'match_upserted'
    ) {
      actions.add('live');
    }
  }
  if (actions.size === 0) actions.add('live');
  return Array.from(actions);
}

export async function processSyncBatch(params: {
  actorProfileId: string;
  deviceId: string;
  scoringMode: ScoringSyncMode;
  events: SyncEvent[];
  snapshot?: Partial<AppDatabaseState>;
}): Promise<{
  ok?: boolean;
  status?: number;
  error?: string;
  ackedEventIds: string[];
  duplicateEventIds: string[];
  conflicts: Array<{ matchId: string; message: string }>;
  serverTimestamp: string;
  supabaseSynced: boolean;
  syncPolicy: GlobalSyncPolicy;
  scorerConfig?: ScorerConfig;
}> {
  const task = writeChain.then(async () => {
    const admin = getSupabaseAdmin();
    const ackedEventIds: string[] = [];
    const duplicateEventIds: string[] = [];
    const conflicts: Array<{ matchId: string; message: string }> = [];
    const serverTimestamp = new Date().toISOString();

    const affectedMatchIds = Array.from(
      new Set(
        [
          ...(params.snapshot?.matches ?? []).map((m) => m.id),
          ...params.events.map((e) => e.matchId).filter((id): id is string => Boolean(id)),
        ].filter(Boolean)
      )
    );

    if (admin) {
      const eventIds = params.events.map((e) => e.eventId);

      // Single parallel read wave: deduplication + match ownership/scorers + actor auth + global policies
      const [existingEvtsRes, existingMatchesRes, actorProfRes, actorPlayerRes, policies] =
        await Promise.all([
          eventIds.length > 0
            ? admin.from('sync_events_log').select('event_id').in('event_id', eventIds)
            : Promise.resolve({ data: [] as Array<{ event_id: string }> }),
          affectedMatchIds.length > 0
            ? admin
                .from('matches')
                .select('id, status, authoritative_device_id, assigned_scorers')
                .in('id', affectedMatchIds)
            : Promise.resolve({
                data: [] as Array<{
                  id: string;
                  status: string;
                  authoritative_device_id: string | null;
                  assigned_scorers: MatchAssignedScorer[] | null;
                }>,
              }),
          params.actorProfileId
            ? admin
                .from('profiles')
                .select('id, role')
                .eq('id', params.actorProfileId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          params.actorProfileId
            ? admin
                .from('players')
                .select('id, profile_id')
                .eq('profile_id', params.actorProfileId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          getGlobalPolicies(),
        ]);

      const actorProfile = actorProfRes.data
        ? ({ id: actorProfRes.data.id, role: actorProfRes.data.role } as Pick<
            Profile,
            'id' | 'role'
          >)
        : null;
      const actorPlayer = actorPlayerRes.data
        ? ({ id: actorPlayerRes.data.id, profileId: actorPlayerRes.data.profile_id } as Pick<
            RegisteredPlayer,
            'id' | 'profileId'
          >)
        : null;

      if (!actorProfile) {
        return {
          ok: false,
          status: 401,
          error: 'Sign in required before syncing match events.',
          ackedEventIds: [],
          duplicateEventIds: [],
          conflicts: [],
          serverTimestamp,
          supabaseSynced: false,
          syncPolicy: policies.syncPolicy,
          scorerConfig: policies.scorerConfig,
        };
      }

      const existingMap = new Map(
        (existingMatchesRes.data ?? []).map((row) => [String(row.id), row])
      );
      const isAdminActor = actorProfile.role === 'admin';

      // Reject unauthorized scoring/editing/rule-change/end-innings attempts on backend
      if (affectedMatchIds.length > 0 && !isAdminActor) {
        const eventsByMatch = new Map<string, SyncEvent[]>();
        for (const ev of params.events) {
          if (!ev.matchId) continue;
          const arr = eventsByMatch.get(ev.matchId);
          if (arr) arr.push(ev);
          else eventsByMatch.set(ev.matchId, [ev]);
        }

        for (const matchId of affectedMatchIds) {
          const existing = existingMap.get(matchId);
          if (!existing) {
            return {
              ok: false,
              status: 403,
              error: 'Only administrators can create new matches.',
              ackedEventIds: [],
              duplicateEventIds: [],
              conflicts: [],
              serverTimestamp,
              supabaseSynced: false,
              syncPolicy: policies.syncPolicy,
              scorerConfig: policies.scorerConfig,
            };
          }
          const requiredActions = getRequiredScoringActions(eventsByMatch.get(matchId) ?? []);
          const authorizedForAll = requiredActions.every((action) =>
            canPerformScoringAction({
              match: {
                assignedScorers: Array.isArray(existing.assigned_scorers)
                  ? existing.assigned_scorers
                  : [],
              },
              profile: actorProfile,
              player: actorPlayer,
              scorerConfig: policies.scorerConfig,
              action,
            })
          );
          if (!authorizedForAll) {
            return {
              ok: false,
              status: 403,
              error: 'You are not authorized to score or perform this action on the match.',
              ackedEventIds: [],
              duplicateEventIds: [],
              conflicts: [],
              serverTimestamp,
              supabaseSynced: false,
              syncPolicy: policies.syncPolicy,
              scorerConfig: policies.scorerConfig,
            };
          }
        }
      }

      const processedSet = new Set<string>(
        (existingEvtsRes.data ?? []).map((row) => String(row.event_id))
      );

      const conflictMatchIds = new Set<string>();
      const filteredMatches: MatchRecord[] = [];
      if (params.snapshot?.matches?.length) {
        for (const incomingMatch of params.snapshot.matches) {
          const existing = existingMap.get(incomingMatch.id);
          if (
            params.scoringMode === 'local_first' &&
            existing?.authoritative_device_id &&
            existing.authoritative_device_id !== params.deviceId &&
            existing.status === 'live'
          ) {
            conflictMatchIds.add(incomingMatch.id);
            conflicts.push({
              matchId: incomingMatch.id,
              message: `Match is owned by another scoring device (${existing.authoritative_device_id}). Switch to Live Sync or confirm takeover.`,
            });
            continue;
          }
          filteredMatches.push(
            existing && !isAdminActor
              ? {
                  ...incomingMatch,
                  assignedScorers: Array.isArray(existing.assigned_scorers)
                    ? existing.assigned_scorers
                    : incomingMatch.assignedScorers,
                }
              : incomingMatch
          );
        }
      }

      for (const evt of params.events) {
        if (processedSet.has(evt.eventId)) {
          duplicateEventIds.push(evt.eventId);
          ackedEventIds.push(evt.eventId);
          continue;
        }
        if (evt.matchId && conflictMatchIds.has(evt.matchId)) {
          continue;
        }
        processedSet.add(evt.eventId);
        ackedEventIds.push(evt.eventId);
      }

      const sbRes = await persistBatchToSupabase({
        deviceId: params.deviceId,
        events: params.events.filter((e) => ackedEventIds.includes(e.eventId)),
        snapshot: {
          ...params.snapshot,
          matches: filteredMatches,
        },
        serverTimestamp,
        existingMatchIds: new Set(existingMap.keys()),
        canWriteSetup: isAdminActor,
      });

      if (!sbRes.ok) {
        throw new Error(sbRes.warning ?? 'Failed to persist sync batch to Supabase.');
      }

      return {
        ok: true,
        ackedEventIds,
        duplicateEventIds,
        conflicts,
        serverTimestamp,
        supabaseSynced: true,
        syncPolicy: policies.syncPolicy,
        scorerConfig: policies.scorerConfig,
      };
    }

    const [store, policies] = await Promise.all([ensureReadStore(), getGlobalPolicies()]);
    const actorProfile = store.profiles.find((p) => p.id === params.actorProfileId) ?? null;
    if (!actorProfile) {
      return {
        ok: false,
        status: 401,
        error: 'Sign in required before syncing match events.',
        ackedEventIds: [],
        duplicateEventIds: [],
        conflicts: [],
        serverTimestamp,
        supabaseSynced: false,
        syncPolicy: policies.syncPolicy,
        scorerConfig: policies.scorerConfig,
      };
    }

    const actorPlayer = store.players.find((pl) => pl.profileId === actorProfile.id) ?? null;
    const matchMap = new Map(store.matches.map((m) => [m.id, m]));
    const isAdminActor = actorProfile.role === 'admin';

    if (affectedMatchIds.length > 0 && !isAdminActor) {
      const eventsByMatch = new Map<string, SyncEvent[]>();
      for (const ev of params.events) {
        if (!ev.matchId) continue;
        const arr = eventsByMatch.get(ev.matchId);
        if (arr) arr.push(ev);
        else eventsByMatch.set(ev.matchId, [ev]);
      }

      for (const matchId of affectedMatchIds) {
        const existing = matchMap.get(matchId);
        if (!existing) {
          return {
            ok: false,
            status: 403,
            error: 'Only administrators can create new matches.',
            ackedEventIds: [],
            duplicateEventIds: [],
            conflicts: [],
            serverTimestamp,
            supabaseSynced: false,
            syncPolicy: policies.syncPolicy,
            scorerConfig: policies.scorerConfig,
          };
        }
        const requiredActions = getRequiredScoringActions(eventsByMatch.get(matchId) ?? []);
        const authorizedForAll = requiredActions.every((action) =>
          canPerformScoringAction({
            match: existing,
            profile: actorProfile,
            player: actorPlayer,
            scorerConfig: policies.scorerConfig,
            action,
          })
        );
        if (!authorizedForAll) {
          return {
            ok: false,
            status: 403,
            error: 'You are not authorized to score or perform this action on the match.',
            ackedEventIds: [],
            duplicateEventIds: [],
            conflicts: [],
            serverTimestamp,
            supabaseSynced: false,
            syncPolicy: policies.syncPolicy,
            scorerConfig: policies.scorerConfig,
          };
        }
      }
    }

    const processedSet = new Set(store.processedEventIds);

    if (params.snapshot?.profiles && isAdminActor) {
      const map = new Map(store.profiles.map((p) => [p.id, p]));
      for (const p of params.snapshot.profiles) map.set(p.id, p);
      store.profiles = Array.from(map.values());
    }
    if (params.snapshot?.players && isAdminActor) {
      const map = new Map(store.players.map((p) => [p.id, p]));
      for (const p of params.snapshot.players) map.set(p.id, p);
      store.players = Array.from(map.values());
    }
    if (params.snapshot?.guestPlayers && isAdminActor) {
      const map = new Map(store.guestPlayers.map((g) => [g.id, g]));
      for (const g of params.snapshot.guestPlayers) map.set(g.id, g);
      store.guestPlayers = Array.from(map.values());
    }

    if (params.snapshot?.matches) {
      for (const incomingMatch of params.snapshot.matches) {
        const existing = matchMap.get(incomingMatch.id);
        if (
          params.scoringMode === 'local_first' &&
          existing?.authoritativeDeviceId &&
          existing.authoritativeDeviceId !== params.deviceId &&
          existing.status === 'live'
        ) {
          conflicts.push({
            matchId: incomingMatch.id,
            message: `Match is owned by another scoring device (${existing.authoritativeDeviceId}). Switch to Live Sync or confirm takeover.`,
          });
          continue;
        }
        matchMap.set(incomingMatch.id, {
          ...incomingMatch,
          assignedScorers: existing && !isAdminActor ? existing.assignedScorers : incomingMatch.assignedScorers,
          authoritativeDeviceId: incomingMatch.authoritativeDeviceId ?? params.deviceId,
          lastSyncedAt: serverTimestamp,
        });
      }
    }

    for (const evt of params.events) {
      if (processedSet.has(evt.eventId)) {
        duplicateEventIds.push(evt.eventId);
        ackedEventIds.push(evt.eventId);
        continue;
      }

      if (evt.matchId && conflicts.some((c) => c.matchId === evt.matchId)) {
        continue;
      }

      processedSet.add(evt.eventId);
      ackedEventIds.push(evt.eventId);
    }

    store.matches = Array.from(matchMap.values());
    store.processedEventIds = Array.from(processedSet).slice(-5000);
    store.lastUpdatedAt = serverTimestamp;

    await writeStore(store);

    return {
      ok: true,
      ackedEventIds,
      duplicateEventIds,
      conflicts,
      serverTimestamp,
      supabaseSynced: false,
      syncPolicy: policies.syncPolicy,
      scorerConfig: policies.scorerConfig,
    };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function assignMatchScorersOnServer(params: {
  profileId: string;
  matchId: string;
  scorers: MatchAssignedScorer[];
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  assignedScorers?: MatchAssignedScorer[];
}> {
  const isAdmin = await verifyAdminProfileId(params.profileId);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      error: 'Only administrators can assign match scorers.',
    };
  }

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();
    const bySide = new Map<string, MatchAssignedScorer>();
    for (const s of params.scorers) {
      const sideKey = s.teamSide === 'A' || s.teamSide === 'B' ? s.teamSide : s.id;
      bySide.set(sideKey, {
        id: s.id,
        teamSide: s.teamSide ?? null,
        profileId: s.profileId ?? null,
        playerId: s.playerId ?? null,
        name: s.name.trim(),
      });
    }
    const cleanScorers = Array.from(bySide.values());

    if (admin) {
      const { error } = await admin
        .from('matches')
        .update({ assigned_scorers: cleanScorers })
        .eq('id', params.matchId);
      if (error) {
        return { ok: false, status: 500, error: error.message };
      }
    }

    store.matches = store.matches.map((m) =>
      m.id === params.matchId ? { ...m, assignedScorers: cleanScorers } : m
    );
    store.lastUpdatedAt = new Date().toISOString();
    await writeStore(store);

    return { ok: true, assignedScorers: cleanScorers };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function updateProfileRoleOnServer(params: {
  actorProfileId: string;
  targetProfileId: string;
  role: Profile['role'];
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
}> {
  const isAdmin = await verifyAdminProfileId(params.actorProfileId);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      error: 'Only administrators can change user roles.',
    };
  }

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();

    const localTarget = store.profiles.find((p) => p.id === params.targetProfileId);
    if (localTarget && isProtectedAdminProfile(localTarget) && params.role !== 'admin') {
      return {
        ok: false,
        status: 403,
        error: 'Protected admin account Shrot cannot be changed from admin role.',
      };
    }

    if (admin) {
      const { data: sbTarget } = await admin
        .from('profiles')
        .select('id, username, full_name, phone')
        .eq('id', params.targetProfileId)
        .maybeSingle();

      if (
        sbTarget &&
        isProtectedAdminProfile({
          username: sbTarget.username,
          fullName: sbTarget.full_name,
          phone: sbTarget.phone ?? '',
        }) &&
        params.role !== 'admin'
      ) {
        return {
          ok: false,
          status: 403,
          error: 'Protected admin account Shrot cannot be changed from admin role.',
        };
      }

      const { error } = await admin
        .from('profiles')
        .update({ role: params.role })
        .eq('id', params.targetProfileId);
      if (error) {
        return { ok: false, status: 403, error: error.message };
      }
    }

    store.profiles = store.profiles.map((p) =>
      p.id === params.targetProfileId
        ? { ...p, role: isProtectedAdminProfile(p) ? 'admin' : params.role }
        : p
    );
    store.lastUpdatedAt = new Date().toISOString();
    await writeStore(store);

    try {
      const rawPins = await fs.readFile(PIN_FILE, 'utf8');
      const pins = JSON.parse(rawPins) as Array<{
        profileId: string;
        username?: string | null;
        role: Profile['role'];
      }>;
      const updatedPins = pins.map((rec) =>
        rec.profileId === params.targetProfileId
          ? {
              ...rec,
              role:
                rec.username?.toLowerCase() === 'shrot' ? ('admin' as const) : params.role,
            }
          : rec
      );
      await fs.writeFile(PIN_FILE, JSON.stringify(updatedPins, null, 2), 'utf8');
    } catch {
      // Ignore if pins file does not exist
    }

    return { ok: true };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function createPlayerWithPinOnServer(params: {
  fullName: string;
  phone: string;
  email?: string | null;
  pin?: string;
  battingStyle?: 'right_hand' | 'left_hand';
  bowlingStyle?: string;
  playerRole?: PlayerCricketRole;
  bowlingArm?: BowlingArm | null;
  bowlingAction?: BowlingAction | null;
  isWicketkeeper?: boolean;
  linkExistingPlayerId?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  duplicatePlayer?: RegisteredPlayer | null;
  hasPin?: boolean;
  profile?: Profile;
  player?: RegisteredPlayer;
  autoMergedGuestIds?: string[];
}> {
  const phone = normalizePhone(params.phone);
  const fullName = params.fullName.trim();
  const email = params.email?.trim() || null;
  const pin = (params.pin ?? '1234').trim();

  if (!phone || phone.length < 10) {
    return { ok: false, status: 400, error: 'Valid mobile number is required.' };
  }
  if (!/^\d{4}$/.test(pin)) {
    return { ok: false, status: 400, error: 'PIN must be exactly 4 digits.' };
  }

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();
    const now = new Date().toISOString();
    const passcodeHash = hashPin(pin);

    let sbExistingPlayer: RegisteredPlayer | null = null;
    let sbExistingProfile: (Profile & { passcodeHash?: string | null }) | null = null;
    let maxUidNum = 1000;

    if (admin) {
      const [{ data: allPlayersRows }, { data: allProfilesRows }] = await Promise.all([
        admin.from('players').select('*'),
        admin.from('profiles').select('*'),
      ]);

      for (const u of allPlayersRows ?? []) {
        if (typeof u.player_uid === 'string' && u.player_uid.startsWith('PLY-')) {
          const n = parseInt(u.player_uid.slice(4), 10);
          if (!Number.isNaN(n) && n > maxUidNum) maxUidNum = n;
        }
      }

      const plRow =
        (allPlayersRows ?? []).find(
          (r) => r.phone && normalizePhone(String(r.phone)) === phone
        ) ?? null;
      const profRow =
        (allProfilesRows ?? []).find(
          (r) => r.phone && normalizePhone(String(r.phone)) === phone
        ) ?? null;

      if (plRow) {
        sbExistingPlayer = {
          id: plRow.id,
          playerUid: plRow.player_uid,
          profileId: plRow.profile_id,
          fullName: plRow.full_name,
          phone: plRow.phone,
          email: plRow.email,
          avatarUrl: plRow.avatar_url,
          battingStyle: plRow.batting_style,
          bowlingStyle: plRow.bowling_style,
          playerRole: plRow.player_role ?? 'all_rounder',
          bowlingArm: plRow.bowling_arm ?? null,
          bowlingAction: plRow.bowling_action ?? null,
          isWicketkeeper: Boolean(plRow.is_wicketkeeper),
          isActive: plRow.is_active,
          isArchived: Boolean(plRow.is_archived),
          createdAt: plRow.created_at,
        };
      }

      if (profRow) {
        sbExistingProfile = {
          id: profRow.id,
          authUserId: profRow.auth_user_id,
          username: profRow.username ?? null,
          phone: profRow.phone ?? phone,
          fullName: profRow.full_name,
          email: profRow.email,
          avatarUrl: profRow.avatar_url,
          role: profRow.role,
          hasPin: Boolean(profRow.passcode_hash),
          tourCompleted: Boolean(profRow.tour_completed),
          createdAt: profRow.created_at,
          passcodeHash: profRow.passcode_hash,
        };
      }
    }

    if (!admin) {
      for (const p of store.players) {
        if (p.playerUid.startsWith('PLY-')) {
          const n = parseInt(p.playerUid.slice(4), 10);
          if (!Number.isNaN(n) && n > maxUidNum) maxUidNum = n;
        }
      }
    }

    const existingPlayer = admin
      ? sbExistingPlayer
      : (store.players.find((p) => normalizePhone(p.phone) === phone) ?? null);
    const existingProfile = admin
      ? sbExistingProfile
      : (store.profiles.find((p) => p.phone && normalizePhone(p.phone) === phone) ?? null);

    // Duplicate check unless explicitly claiming an existing unpinned player
    if (existingPlayer && existingPlayer.id !== params.linkExistingPlayerId) {
      const hasExistingPin = Boolean(existingProfile?.hasPin);
      return {
        ok: false,
        status: 409,
        duplicatePlayer: existingPlayer,
        hasPin: hasExistingPin,
        error: hasExistingPin
          ? `Player ${existingPlayer.fullName} (${existingPlayer.playerUid}) already exists. Sign in with mobile number + 4-digit PIN (default 1234 if added by Admin).`
          : `Player ${existingPlayer.fullName} (${existingPlayer.playerUid}) already exists.`,
      };
    }

    if (!existingPlayer && !fullName) {
      return { ok: false, status: 400, error: 'Full name is mandatory for new players.' };
    }

    const profileId = existingProfile?.id ?? crypto.randomUUID();
    const finalName = fullName || existingPlayer?.fullName || existingProfile?.fullName || 'ScoreIt Player';

    const profile: Profile = {
      id: profileId,
      authUserId: existingProfile?.authUserId ?? null,
      username: existingProfile?.username ?? null,
      phone,
      fullName: finalName,
      email: email ?? existingProfile?.email ?? existingPlayer?.email ?? null,
      avatarUrl: existingProfile?.avatarUrl ?? null,
      role: existingProfile?.role ?? 'player',
      hasPin: true,
      tourCompleted: existingProfile?.tourCompleted ?? false,
      createdAt: existingProfile?.createdAt ?? now,
    };

    const player: RegisteredPlayer = existingPlayer
      ? {
          ...existingPlayer,
          profileId,
          email: email ?? existingPlayer.email,
        }
      : {
          id: crypto.randomUUID(),
          playerUid: `PLY-${maxUidNum + 1}`,
          profileId,
          fullName: finalName,
          phone,
          email,
          avatarUrl: null,
          battingStyle: params.battingStyle ?? 'right_hand',
          bowlingStyle: params.bowlingStyle ?? 'right_arm_medium',
          playerRole: params.playerRole ?? 'all_rounder',
          bowlingArm: params.bowlingArm ?? 'right_arm',
          bowlingAction: params.bowlingAction ?? 'medium',
          isWicketkeeper: Boolean(params.isWicketkeeper),
          isActive: true,
          isArchived: false,
          createdAt: now,
        };

    if (admin) {
      const { error: profErr } = await admin.from('profiles').upsert(
        {
          id: profile.id,
          auth_user_id: profile.authUserId,
          username: profile.username ?? null,
          phone: profile.phone,
          full_name: profile.fullName,
          email: profile.email,
          avatar_url: profile.avatarUrl,
          role: profile.role,
          passcode_hash: passcodeHash,
          tour_completed: Boolean(profile.tourCompleted),
        },
        { onConflict: 'id' }
      );
      if (profErr) {
        return { ok: false, status: 500, error: profErr.message };
      }

      if (existingPlayer) {
        const { error: updErr } = await admin
          .from('players')
          .update({ profile_id: profileId, email: player.email })
          .eq('id', player.id);
        if (updErr) return { ok: false, status: 500, error: updErr.message };
      } else {
        const { error: insErr } = await admin.from('players').insert({
          id: player.id,
          player_uid: player.playerUid,
          profile_id: profileId,
          full_name: player.fullName,
          phone: player.phone,
          email: player.email,
          batting_style: player.battingStyle,
          bowling_style: player.bowlingStyle,
          player_role: player.playerRole ?? 'all_rounder',
          bowling_arm: player.bowlingArm ?? null,
          bowling_action: player.bowlingAction ?? null,
          is_wicketkeeper: Boolean(player.isWicketkeeper),
          is_active: true,
          is_archived: false,
        });
        if (insErr) return { ok: false, status: 500, error: insErr.message };
      }
    }

    // Prevent duplicate guest+registered IDs for the exact same normalized phone number
    const autoMergedGuestIds: string[] = [];
    if (admin) {
      const { data: matchingGuests } = await admin
        .from('guest_players')
        .select('id, phone, linked_player_id')
        .is('linked_player_id', null);
      for (const g of matchingGuests ?? []) {
        if (!g.phone || normalizePhone(String(g.phone)) !== phone) continue;
        let conflict = false;
        const { data: gAtts } = await admin
          .from('match_attendance')
          .select('id, match_id')
          .eq('guest_player_id', g.id);
        for (const att of gAtts ?? []) {
          const { data: dupAtt } = await admin
            .from('match_attendance')
            .select('id')
            .eq('match_id', att.match_id)
            .eq('player_id', player.id)
            .maybeSingle();
          if (dupAtt) {
            conflict = true;
            break;
          }
        }
        if (!conflict) {
          await admin
            .from('match_attendance')
            .update({ player_id: player.id, guest_player_id: null })
            .eq('guest_player_id', g.id);
          await admin
            .from('team_players')
            .update({
              player_id: player.id,
              guest_player_id: null,
              display_name: player.fullName,
            })
            .eq('guest_player_id', g.id);
          await admin.from('guest_players').delete().eq('id', g.id);
          autoMergedGuestIds.push(g.id);
        } else {
          await admin
            .from('guest_players')
            .update({ linked_player_id: player.id, linked_at: now })
            .eq('id', g.id);
        }
      }
    }

    await upsertLocalPinRecord({
      profileId: profile.id,
      username: profile.username ?? null,
      phone,
      email: profile.email,
      fullName: profile.fullName,
      role: profile.role,
      passcodeHash,
      playerId: player.id,
    });

    if (autoMergedGuestIds.length > 0) {
      const mergedSet = new Set(autoMergedGuestIds);
      store.guestPlayers = store.guestPlayers.filter((g) => !mergedSet.has(g.id));
    }
    store.profiles = store.profiles.some((p) => p.id === profile.id)
      ? store.profiles.map((p) => (p.id === profile.id ? profile : p))
      : [...store.profiles, profile];
    store.players = store.players.some((p) => p.id === player.id)
      ? store.players.map((p) => (p.id === player.id ? player : p))
      : [...store.players, player];
    store.lastUpdatedAt = now;
    await writeStore(store);

    return { ok: true, profile, player, autoMergedGuestIds };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function deleteMatchOnServer(params: {
  profileId: string;
  matchId: string;
  pin: string;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
}> {
  const auth = await verifyAdminPinForProfileId(params.profileId, params.pin);
  if (!auth.ok) {
    return {
      ok: false,
      status: auth.status ?? 403,
      error: auth.error ?? 'Only administrators with valid PIN can delete matches.',
    };
  }

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();

    if (admin) {
      const { error } = await admin.from('matches').delete().eq('id', params.matchId);
      if (error) {
        return { ok: false, status: 500, error: error.message };
      }
    }

    store.matches = store.matches.filter((m) => m.id !== params.matchId);
    store.lastUpdatedAt = new Date().toISOString();
    await writeStore(store);

    return { ok: true };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function updatePlayerCricketProfileOnServer(params: {
  actorProfileId: string;
  playerId: string;
  patch: {
    battingStyle?: 'right_hand' | 'left_hand';
    playerRole?: PlayerCricketRole;
    bowlingArm?: BowlingArm | null;
    bowlingAction?: BowlingAction | null;
    bowlingStyle?: string;
    isWicketkeeper?: boolean;
  };
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  player?: RegisteredPlayer;
}> {
  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();
    const isAdmin = await verifyAdminProfileId(params.actorProfileId);

    let ownerProfileId: string | null =
      store.players.find((p) => p.id === params.playerId)?.profileId ?? null;

    if (admin && !ownerProfileId) {
      const { data } = await admin
        .from('players')
        .select('profile_id')
        .eq('id', params.playerId)
        .maybeSingle();
      ownerProfileId = data?.profile_id ?? null;
    }

    if (!isAdmin && ownerProfileId !== params.actorProfileId) {
      return {
        ok: false,
        status: 403,
        error: 'You can only update your own cricket profile (or ask an Admin).',
      };
    }

    const derivedBowlingStyle =
      params.patch.bowlingStyle ??
      (params.patch.playerRole === 'batter'
        ? params.patch.isWicketkeeper
          ? 'wicketkeeper'
          : 'none'
        : `${params.patch.bowlingArm ?? 'right_arm'}_${params.patch.bowlingAction ?? 'medium'}`);

    if (admin) {
      const { error } = await admin
        .from('players')
        .update({
          ...(params.patch.battingStyle !== undefined
            ? { batting_style: params.patch.battingStyle }
            : {}),
          ...(params.patch.playerRole !== undefined
            ? { player_role: params.patch.playerRole }
            : {}),
          ...(params.patch.bowlingArm !== undefined
            ? { bowling_arm: params.patch.bowlingArm }
            : {}),
          ...(params.patch.bowlingAction !== undefined
            ? { bowling_action: params.patch.bowlingAction }
            : {}),
          ...(params.patch.isWicketkeeper !== undefined
            ? { is_wicketkeeper: params.patch.isWicketkeeper }
            : {}),
          bowling_style: derivedBowlingStyle,
        })
        .eq('id', params.playerId);
      if (error) {
        return { ok: false, status: 500, error: error.message };
      }
    }

    let updatedPlayer: RegisteredPlayer | undefined;
    store.players = store.players.map((p) => {
      if (p.id !== params.playerId) return p;
      updatedPlayer = {
        ...p,
        ...params.patch,
        bowlingStyle: derivedBowlingStyle,
      };
      return updatedPlayer;
    });
    store.lastUpdatedAt = new Date().toISOString();
    await writeStore(store);

    return { ok: true, player: updatedPlayer };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function promoteGuestToPlayerOnServer(params: {
  actorProfileId: string;
  guestId: string;
  fullName: string;
  phone: string;
  email?: string | null;
  pin?: string;
  battingStyle?: 'right_hand' | 'left_hand';
  bowlingStyle?: string;
  playerRole?: PlayerCricketRole;
  bowlingArm?: BowlingArm | null;
  bowlingAction?: BowlingAction | null;
  isWicketkeeper?: boolean;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  duplicatePlayer?: RegisteredPlayer | null;
  profile?: Profile;
  player?: RegisteredPlayer;
  removedGuestId?: string | null;
}> {
  const isAdmin = await verifyAdminProfileId(params.actorProfileId);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      error: 'Only administrators can shift a guest to a permanent player.',
    };
  }

  // Create permanent profile + player BEFORE entering writeChain (createPlayerWithPinOnServer queues onto writeChain)
  const created = await createPlayerWithPinOnServer({
    fullName: params.fullName,
    phone: params.phone,
    email: params.email ?? null,
    pin: params.pin ?? '1234',
    battingStyle: params.battingStyle,
    bowlingStyle: params.bowlingStyle,
    playerRole: params.playerRole,
    bowlingArm: params.bowlingArm,
    bowlingAction: params.bowlingAction,
    isWicketkeeper: params.isWicketkeeper,
  });

  if (!created.ok || !created.player || !created.profile) {
    return {
      ok: false,
      status: created.status ?? 400,
      error: created.error ?? 'Failed to create permanent player.',
      duplicatePlayer: created.duplicatePlayer ?? null,
    };
  }

  const newPlayer = created.player;

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();
    const now = new Date().toISOString();
    let removedGuestId: string | null = params.guestId;

    if (admin) {
      let hasUniqueConflict = false;
      const { data: guestAtts } = await admin
        .from('match_attendance')
        .select('id, match_id')
        .eq('guest_player_id', params.guestId);

      for (const att of guestAtts ?? []) {
        const { data: conflict } = await admin
          .from('match_attendance')
          .select('id')
          .eq('match_id', att.match_id)
          .eq('player_id', newPlayer.id)
          .maybeSingle();
        if (conflict) {
          hasUniqueConflict = true;
          break;
        }
      }

      if (!hasUniqueConflict) {
        const { error: attErr } = await admin
          .from('match_attendance')
          .update({ player_id: newPlayer.id, guest_player_id: null })
          .eq('guest_player_id', params.guestId);
        if (attErr) {
          return { ok: false, status: 500, error: attErr.message };
        }

        const { error: tpErr } = await admin
          .from('team_players')
          .update({
            player_id: newPlayer.id,
            guest_player_id: null,
            display_name: newPlayer.fullName,
          })
          .eq('guest_player_id', params.guestId);
        if (tpErr) {
          return { ok: false, status: 500, error: tpErr.message };
        }

        const { error: delGuestErr } = await admin
          .from('guest_players')
          .delete()
          .eq('id', params.guestId);
        if (delGuestErr) {
          return { ok: false, status: 500, error: delGuestErr.message };
        }
      } else {
        removedGuestId = null;
        await admin
          .from('guest_players')
          .update({ linked_player_id: newPlayer.id, linked_at: now })
          .eq('id', params.guestId);
      }
    }

    if (removedGuestId) {
      store.guestPlayers = store.guestPlayers.filter((g) => g.id !== params.guestId);
      store.matches = store.matches.map((m) => ({
        ...m,
        attendance: m.attendance.map((a) =>
          a.guestPlayerId === params.guestId
            ? { ...a, playerId: newPlayer.id, guestPlayerId: null }
            : a
        ),
        teamPlayers: m.teamPlayers.map((tp) =>
          tp.guestPlayerId === params.guestId
            ? {
                ...tp,
                playerId: newPlayer.id,
                guestPlayerId: null,
                isGuest: false,
                uidLabel: newPlayer.playerUid,
                displayName: newPlayer.fullName,
              }
            : tp
        ),
      }));
    } else {
      store.guestPlayers = store.guestPlayers.map((g) =>
        g.id === params.guestId ? { ...g, linkedPlayerId: newPlayer.id, linkedAt: now } : g
      );
    }

    store.lastUpdatedAt = now;
    await writeStore(store);

    return {
      ok: true,
      profile: created.profile,
      player: newPlayer,
      removedGuestId,
    };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function deleteGuestOnServer(params: {
  profileId: string;
  guestId: string;
  pin: string;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  deletedGuestId?: string;
}> {
  const auth = await verifyAdminPinForProfileId(params.profileId, params.pin);
  if (!auth.ok) {
    return {
      ok: false,
      status: auth.status ?? 403,
      error: auth.error ?? 'Only administrators with valid PIN can delete guest players.',
    };
  }

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();

    // Check recorded delivery/wicket/innings references before deleting guest
    const localGuestTpIds = new Set(
      store.matches.flatMap((m) =>
        m.teamPlayers.filter((tp) => tp.guestPlayerId === params.guestId).map((tp) => tp.id)
      )
    );
    const referencedLocally = store.matches.some(
      (m) =>
        m.deliveries.some(
          (d) =>
            localGuestTpIds.has(d.strikerId) ||
            (d.nonStrikerId !== null && localGuestTpIds.has(d.nonStrikerId)) ||
            localGuestTpIds.has(d.bowlerId)
        ) ||
        m.innings.some(
          (inn) =>
            (inn.openingStrikerId !== null && localGuestTpIds.has(inn.openingStrikerId)) ||
            (inn.openingNonStrikerId !== null && localGuestTpIds.has(inn.openingNonStrikerId)) ||
            (inn.openingBowlerId !== null && localGuestTpIds.has(inn.openingBowlerId)) ||
            (inn.currentStrikerId !== null && localGuestTpIds.has(inn.currentStrikerId)) ||
            (inn.currentNonStrikerId !== null && localGuestTpIds.has(inn.currentNonStrikerId)) ||
            (inn.currentBowlerId !== null && localGuestTpIds.has(inn.currentBowlerId))
        )
    );
    if (referencedLocally) {
      return {
        ok: false,
        status: 409,
        error:
          'This guest has recorded deliveries in a match. Shift to a permanent player or delete that match first.',
      };
    }

    if (admin) {
      const { data: sbTps } = await admin
        .from('team_players')
        .select('id')
        .eq('guest_player_id', params.guestId);
      const sbTpIds = (sbTps ?? []).map((row) => row.id);

      if (sbTpIds.length > 0) {
        const idList = sbTpIds.join(',');
        const [delivRef, wicketRef, innRef] = await Promise.all([
          admin
            .from('deliveries')
            .select('id')
            .or(`striker_id.in.(${idList}),non_striker_id.in.(${idList}),bowler_id.in.(${idList})`)
            .limit(1),
          admin
            .from('wickets')
            .select('id')
            .or(
              `dismissed_team_player_id.in.(${idList}),bowler_team_player_id.in.(${idList}),fielder_team_player_id.in.(${idList}),new_batter_team_player_id.in.(${idList})`
            )
            .limit(1),
          admin
            .from('innings')
            .select('id')
            .or(
              `opening_striker_id.in.(${idList}),opening_non_striker_id.in.(${idList}),opening_bowler_id.in.(${idList}),current_striker_id.in.(${idList}),current_non_striker_id.in.(${idList}),current_bowler_id.in.(${idList})`
            )
            .limit(1),
        ]);

        if (
          (delivRef.data?.length ?? 0) > 0 ||
          (wicketRef.data?.length ?? 0) > 0 ||
          (innRef.data?.length ?? 0) > 0
        ) {
          return {
            ok: false,
            status: 409,
            error:
              'This guest has recorded deliveries in a match. Shift to a permanent player or delete that match first.',
          };
        }

        const { error: tpDelErr } = await admin
          .from('team_players')
          .delete()
          .eq('guest_player_id', params.guestId);
        if (tpDelErr) {
          return { ok: false, status: 500, error: tpDelErr.message };
        }
      }

      const { error: attDelErr } = await admin
        .from('match_attendance')
        .delete()
        .eq('guest_player_id', params.guestId);
      if (attDelErr) {
        return { ok: false, status: 500, error: attDelErr.message };
      }

      const { error: guestDelErr } = await admin
        .from('guest_players')
        .delete()
        .eq('id', params.guestId);
      if (guestDelErr) {
        return { ok: false, status: 500, error: guestDelErr.message };
      }
    }

    store.guestPlayers = store.guestPlayers.filter((g) => g.id !== params.guestId);
    store.matches = store.matches.map((m) => ({
      ...m,
      attendance: m.attendance.filter((a) => a.guestPlayerId !== params.guestId),
      teamPlayers: m.teamPlayers.filter((tp) => tp.guestPlayerId !== params.guestId),
    }));
    store.lastUpdatedAt = new Date().toISOString();
    await writeStore(store);

    return { ok: true, deletedGuestId: params.guestId };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function requestPinResetOnServer(params: {
  phone: string;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  message?: string;
}> {
  const phone = normalizePhone(params.phone);
  if (!phone || phone.length < 10) {
    return { ok: false, status: 400, error: 'Enter a valid 10-digit mobile number.' };
  }

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();
    const now = new Date().toISOString();

    if (admin) {
      const [{ data: allProfs }, { data: allPlayers }] = await Promise.all([
        admin.from('profiles').select('id, username, full_name, phone, role'),
        admin.from('players').select('id, profile_id, full_name, phone'),
      ]);

      const targetProf = (allProfs ?? []).find(
        (p) => p.phone && normalizePhone(String(p.phone)) === phone
      );
      const targetPlayer = (allPlayers ?? []).find(
        (p) => p.phone && normalizePhone(String(p.phone)) === phone
      );

      if (!targetProf && !targetPlayer) {
        return {
          ok: false,
          status: 404,
          error: 'No registered player account found for this mobile number.',
        };
      }

      if (
        targetProf &&
        isProtectedAdminProfile({
          username: targetProf.username,
          fullName: targetProf.full_name,
          phone: targetProf.phone ?? '',
        })
      ) {
        return {
          ok: false,
          status: 403,
          error: 'Protected Admin PIN cannot be reset via Forgot PIN.',
        };
      }

      const profId = targetProf?.id ?? targetPlayer?.profile_id;
      if (!profId) {
        return {
          ok: false,
          status: 404,
          error: 'Account profile not linked yet. Ask Admin to reset or re-add your player.',
        };
      }

      const playerName = targetPlayer?.full_name ?? targetProf?.full_name ?? 'ScoreIt Player';

      const { data: existingPending } = await admin
        .from('pin_reset_requests')
        .select('id')
        .eq('profile_id', profId)
        .eq('status', 'pending')
        .maybeSingle();

      if (existingPending) {
        await admin
          .from('pin_reset_requests')
          .update({ requested_at: now, phone, player_name: playerName })
          .eq('id', existingPending.id);
        return {
          ok: true,
          message:
            'PIN reset request already sent to Admin. Once Admin resets your PIN to 1234, sign in and set a new PIN in Profile.',
        };
      }

      const { error: insErr } = await admin.from('pin_reset_requests').insert({
        profile_id: profId,
        player_id: targetPlayer?.id ?? null,
        phone,
        player_name: playerName,
        status: 'pending',
        requested_at: now,
      });
      if (insErr) {
        return { ok: false, status: 500, error: insErr.message };
      }

      return {
        ok: true,
        message:
          'PIN reset request sent to Admin! Once Admin resets it to 1234, sign in with 1234 and change your PIN in Profile.',
      };
    }

    // Local fallback when Supabase isn't configured
    const localProf = store.profiles.find(
      (p) => p.phone && normalizePhone(p.phone) === phone
    );
    if (!localProf) {
      return {
        ok: false,
        status: 404,
        error: 'No player account found for this mobile number.',
      };
    }
    return {
      ok: true,
      message: 'PIN reset request recorded. Ask Admin to reset your PIN to 1234.',
    };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function adminResetPlayerPinOnServer(params: {
  actorProfileId: string;
  targetProfileId: string;
  requestId?: string | null;
  dismissOnly?: boolean;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  message?: string;
}> {
  const isAdmin = await verifyAdminProfileId(params.actorProfileId);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      error: 'Only administrators can reset player PINs.',
    };
  }

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const admin = getSupabaseAdmin();
    const now = new Date().toISOString();

    if (admin) {
      const { data: targetProf } = await admin
        .from('profiles')
        .select('id, username, full_name, phone, email, role')
        .eq('id', params.targetProfileId)
        .maybeSingle();

      if (!targetProf) {
        return { ok: false, status: 404, error: 'Player profile not found.' };
      }

      if (
        isProtectedAdminProfile({
          username: targetProf.username,
          fullName: targetProf.full_name,
          phone: targetProf.phone ?? '',
        })
      ) {
        return {
          ok: false,
          status: 403,
          error: 'Protected admin PIN cannot be reset here.',
        };
      }

      if (!params.dismissOnly) {
        const defaultHash = hashPin('1234');
        const { error: updErr } = await admin
          .from('profiles')
          .update({ passcode_hash: defaultHash })
          .eq('id', params.targetProfileId);
        if (updErr) {
          return { ok: false, status: 500, error: updErr.message };
        }

        await upsertLocalPinRecord({
          profileId: targetProf.id,
          username: targetProf.username ?? null,
          phone: targetProf.phone ?? '',
          email: targetProf.email ?? null,
          fullName: targetProf.full_name,
          role: targetProf.role as Profile['role'],
          passcodeHash: defaultHash,
        });
      }

      if (params.requestId) {
        await admin
          .from('pin_reset_requests')
          .update({
            status: params.dismissOnly ? 'dismissed' : 'resolved',
            resolved_at: now,
            resolved_by_profile_id: params.actorProfileId,
          })
          .eq('id', params.requestId);
      } else if (!params.dismissOnly) {
        await admin
          .from('pin_reset_requests')
          .update({
            status: 'resolved',
            resolved_at: now,
            resolved_by_profile_id: params.actorProfileId,
          })
          .eq('profile_id', params.targetProfileId)
          .eq('status', 'pending');
      }

      return {
        ok: true,
        message: params.dismissOnly
          ? 'Request dismissed.'
          : `${targetProf.full_name}'s PIN reset to default 1234.`,
      };
    }

    if (!params.dismissOnly) {
      const target = store.profiles.find((p) => p.id === params.targetProfileId);
      if (!target) {
        return { ok: false, status: 404, error: 'Profile not found.' };
      }
      await upsertLocalPinRecord({
        profileId: target.id,
        username: target.username ?? null,
        phone: target.phone ?? '',
        email: target.email ?? null,
        fullName: target.fullName,
        role: target.role,
        passcodeHash: hashPin('1234'),
      });
    }

    return { ok: true, message: 'PIN reset to default 1234.' };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function getLiveStateSnapshotOnServer(verifiedProfileId: string): Promise<{
  ok: boolean;
  activeProfile: Profile | null;
  profiles: Profile[];
  players: RegisteredPlayer[];
  guestPlayers: GuestPlayer[];
  matches: MatchRecord[];
  pinResetRequests: PinResetRequest[];
  syncPolicy: GlobalSyncPolicy;
  scorerConfig: ScorerConfig;
}> {
  const admin = getSupabaseAdmin();
  if (admin) {
    const [loaded, reqRes, policies] = await Promise.all([
      fetchSupabaseState(admin, { skipAuthUser: true }),
      admin
        .from('pin_reset_requests')
        .select('*')
        .eq('status', 'pending')
        .order('requested_at', { ascending: false }),
      getGlobalPolicies(),
    ]);
    const profiles = loaded.profiles ?? [];
    const activeProfile = profiles.find((p) => p.id === verifiedProfileId) ?? null;
    const pinResetRequests: PinResetRequest[] = (reqRes.data ?? []).map((r) => ({
      id: r.id,
      profileId: r.profile_id,
      playerId: r.player_id ?? null,
      phone: r.phone,
      playerName: r.player_name,
      status: r.status,
      requestedAt: r.requested_at,
      resolvedAt: r.resolved_at ?? null,
      resolvedByProfileId: r.resolved_by_profile_id ?? null,
    }));

    return {
      ok: true,
      activeProfile,
      profiles,
      players: loaded.players ?? [],
      guestPlayers: loaded.guestPlayers ?? [],
      matches: loaded.matches ?? [],
      pinResetRequests,
      syncPolicy: policies.syncPolicy,
      scorerConfig: policies.scorerConfig,
    };
  }

  const [store, policies] = await Promise.all([ensureReadStore(), getGlobalPolicies()]);
  const activeProfile = store.profiles.find((p) => p.id === verifiedProfileId) ?? null;
  return {
    ok: true,
    activeProfile,
    profiles: store.profiles,
    players: store.players,
    guestPlayers: store.guestPlayers,
    matches: store.matches,
    pinResetRequests: [],
    syncPolicy: policies.syncPolicy,
    scorerConfig: policies.scorerConfig,
  };
}

export async function saveMatchStateOnServer(params: {
  actorProfileId: string;
  match: MatchRecord;
  newGuest?: GuestPlayer | null;
  newGuests?: GuestPlayer[];
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  match?: MatchRecord;
  guest?: GuestPlayer | null;
  guests?: GuestPlayer[];
}> {
  const task = writeChain.then(async () => {
    const admin = getSupabaseAdmin();
    let m = params.match;
    const incomingGuests: GuestPlayer[] = [];
    const seenGuestIds = new Set<string>();
    for (const g of [...(params.newGuests ?? []), ...(params.newGuest ? [params.newGuest] : [])]) {
      if (g && !seenGuestIds.has(g.id)) {
        seenGuestIds.add(g.id);
        incomingGuests.push(g);
      }
    }
    const savedGuests: GuestPlayer[] = [];

    if (admin) {
      const [existingMatchRes, actorProfRes, actorPlayerRes, policies] = await Promise.all([
        admin
          .from('matches')
          .select('id, status, assigned_scorers')
          .eq('id', m.id)
          .maybeSingle(),
        admin.from('profiles').select('id, role').eq('id', params.actorProfileId).maybeSingle(),
        admin
          .from('players')
          .select('id, profile_id')
          .eq('profile_id', params.actorProfileId)
          .maybeSingle(),
        getGlobalPolicies(),
      ]);

      const actorProfile = actorProfRes.data
        ? ({ id: actorProfRes.data.id, role: actorProfRes.data.role } as Pick<
            Profile,
            'id' | 'role'
          >)
        : null;
      if (!actorProfile) {
        return { ok: false, status: 401, error: 'Sign in required.' };
      }
      const actorPlayer = actorPlayerRes.data
        ? ({ id: actorPlayerRes.data.id, profileId: actorPlayerRes.data.profile_id } as Pick<
            RegisteredPlayer,
            'id' | 'profileId'
          >)
        : null;
      const isAdmin = actorProfile.role === 'admin';
      const existingMatch = existingMatchRes.data;
      const isCreationOrSetupTransition =
        !existingMatch ||
        (existingMatch.status !== 'live' && existingMatch.status !== 'completed') ||
        (m.status !== 'live' && m.status !== 'completed');

      if (isCreationOrSetupTransition) {
        if (!isAdmin) {
          return {
            ok: false,
            status: 403,
            error: 'Only administrators can create or configure matches.',
          };
        }
        const [allProfilesRes, allPlayersRes] = await Promise.all([
          admin.from('profiles').select('id, full_name, role, username, phone, email, avatar_url, auth_user_id, created_at'),
          admin.from('players').select('id, player_uid, profile_id, full_name, phone, is_archived'),
        ]);
        const profilesList: Profile[] = (allProfilesRes.data ?? []).map((p) => ({
          id: p.id,
          authUserId: p.auth_user_id ?? null,
          username: p.username ?? null,
          phone: p.phone ?? '',
          fullName: p.full_name,
          email: p.email ?? null,
          avatarUrl: p.avatar_url ?? null,
          role: p.role,
          createdAt: p.created_at ?? '',
        }));
        const playersList = (allPlayersRes.data ?? []).map((p) => ({
          id: p.id,
          playerUid: p.player_uid,
          profileId: p.profile_id,
          fullName: p.full_name,
          phone: p.phone,
          isArchived: Boolean(p.is_archived),
        })) as RegisteredPlayer[];

        const resolvedScorers = resolveConfiguredDefaultScorers({
          scorerConfig: policies.scorerConfig,
          profiles: profilesList,
          players: playersList,
        });
        if (!resolvedScorers.ok && (m.status === 'live' || policies.scorerConfig.requireConfiguredScorer)) {
          return {
            ok: false,
            status: 400,
            error: resolvedScorers.error ?? 'No valid default scorer is configured.',
          };
        }
        m = {
          ...m,
          assignedScorers: resolvedScorers.ok ? resolvedScorers.assignedScorers : [],
        };

        if (incomingGuests.length > 0) {
          for (const g of incomingGuests) {
            const cleanPhone = g.phone ? normalizePhone(g.phone) : null;
            if (cleanPhone) {
              const regConflict = playersList.find(
                (r) => !r.isArchived && r.phone && normalizePhone(String(r.phone)) === cleanPhone
              );
              if (regConflict) {
                return {
                  ok: false,
                  status: 409,
                  error: `${regConflict.fullName} (${regConflict.playerUid}) is already registered with this mobile number. Select them from Registered Players.`,
                };
              }
            }
          }
          const guestResList = await Promise.all(
            incomingGuests.map((g) =>
              admin
                .from('guest_players')
                .upsert(
                  {
                    id: g.id,
                    full_name: g.fullName,
                    phone: g.phone ? normalizePhone(g.phone) : null,
                    email: g.email,
                    created_for_match_id: g.createdForMatchId,
                    linked_player_id: g.linkedPlayerId,
                    linked_at: g.linkedAt,
                  },
                  { onConflict: 'id' }
                )
                .select()
                .single()
            )
          );
          for (let idx = 0; idx < incomingGuests.length; idx++) {
            const resItem = guestResList[idx];
            const orig = incomingGuests[idx];
            if (resItem.error) {
              return { ok: false, status: 500, error: resItem.error.message };
            }
            const cleanPhone = orig.phone ? normalizePhone(orig.phone) : null;
            savedGuests.push(
              resItem.data?.guest_uid
                ? { ...orig, guestUid: resItem.data.guest_uid, phone: cleanPhone }
                : { ...orig, phone: cleanPhone }
            );
          }
        }
      } else {
        const existingScorers = Array.isArray(existingMatch.assigned_scorers)
          ? (existingMatch.assigned_scorers as MatchAssignedScorer[])
          : [];
        const allowedLive = canPerformScoringAction({
          match: { assignedScorers: existingScorers },
          profile: actorProfile,
          player: actorPlayer,
          scorerConfig: policies.scorerConfig,
          action: 'live',
        });
        if (!allowedLive) {
          return {
            ok: false,
            status: 403,
            error: 'You are not authorized to score or update this match.',
          };
        }
        if (!isAdmin) {
          m = { ...m, assignedScorers: existingScorers };
        }
      }

      const { error: mErr } = await admin.from('matches').upsert(
        {
          id: m.id,
          match_name: m.matchName,
          format: m.format,
          overs_per_innings: m.oversPerInnings,
          players_per_team: m.playersPerTeam,
          total_innings: m.totalInnings,
          status: m.status,
          toss_winner_team_id: null,
          toss_decision: m.tossDecision,
          current_innings_number: m.currentInningsNumber,
          created_by_profile_id: params.actorProfileId,
          started_at: m.startedAt,
          completed_at: m.completedAt,
          super_over_config: m.superOverConfig ?? null,
          assigned_scorers: m.assignedScorers ?? [],
          authoritative_device_id: m.authoritativeDeviceId ?? 'server',
          last_synced_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (mErr) {
        return { ok: false, status: 500, error: mErr.message };
      }

      const wave1: Array<Promise<{ error: { message: string } | null }>> = [
        Promise.resolve(
          admin.from('match_rules').upsert(
            {
              id: m.rules.id,
              match_id: m.id,
              no_ball_penalty_runs: m.rules.noBallPenaltyRuns,
              no_ball_batter_can_score_off_bat: m.rules.noBallBatterCanScoreOffBat,
              no_ball_additional_running_allowed: m.rules.noBallAdditionalRunningAllowed,
              no_ball_batter_runs_count_in_stats: m.rules.noBallBatterRunsCountInStats,
              no_ball_free_hit_awarded: m.rules.noBallFreeHitAwarded,
              no_ball_counts_as_legal: m.rules.noBallCountsAsLegal,
              wide_rule_mode: m.rules.wideRuleMode,
              wide_custom_penalty_runs: m.rules.wideCustomPenaltyRuns,
              wide_consecutive_sequence: m.rules.wideConsecutiveSequence,
              wide_sequence_overflow: m.rules.wideSequenceOverflow,
              wide_batters_can_run_additional: m.rules.wideBattersCanRunAdditional,
              wide_additional_runs_added_to_team: m.rules.wideAdditionalRunsAddedToTeam,
              wide_additional_runs_count_as_batter_runs: m.rules.wideAdditionalRunsCountAsBatterRuns,
              wide_counts_as_legal: m.rules.wideCountsAsLegal,
              byes_enabled: m.rules.byesEnabled,
              leg_byes_enabled: m.rules.legByesEnabled,
              run_out_rule: m.rules.runOutRule,
              retired_hurt_allowed: m.rules.retiredHurtAllowed,
              retired_out_allowed: m.rules.retiredOutAllowed,
              max_wickets: m.rules.maxWickets,
              max_overs: m.rules.maxOvers,
              max_overs_per_bowler: m.rules.maxOversPerBowler,
              powerplay_overs: m.rules.powerplayOvers ?? null,
              free_hit_carries_over_on_extras: m.rules.freeHitCarriesOverOnExtras,
              overthrow_runs_allowed: m.rules.overthrowRunsAllowed,
              penalty_runs_allowed: m.rules.penaltyRunsAllowed,
              last_man_batting: m.rules.lastManBatting,
              one_tip_one_hand_catch: m.rules.oneTipOneHandCatch,
              custom_rules:
                m.rules.lastManMode === 'team_a' || m.rules.lastManMode === 'team_b'
                  ? [
                      ...m.rules.customRules.filter((r) => r.id !== '__sys_last_man_mode__'),
                      { id: '__sys_last_man_mode__', title: m.rules.lastManMode, description: '', enabled: true },
                    ]
                  : m.rules.customRules.filter((r) => r.id !== '__sys_last_man_mode__'),
              rules_confirmed: m.rules.rulesConfirmed,
            },
            { onConflict: 'match_id' }
          )
        ),
      ];
      if (m.teams.length > 0) {
        wave1.push(
          Promise.resolve(
            admin.from('teams').upsert(
              m.teams.map((t) => ({
                id: t.id,
                match_id: m.id,
                side: t.side,
                name: t.name,
                short_name: t.shortName,
                captain_team_player_id: null,
              })),
              { onConflict: 'id' }
            )
          )
        );
      }

      if (m.deliveries.length === 0 && m.innings.length === 0) {
        const [existingTpsRes, existingAttsRes, ...w1Res] = await Promise.all([
          admin.from('team_players').select('id').eq('match_id', m.id),
          admin.from('match_attendance').select('id').eq('match_id', m.id),
          ...wave1,
        ]);
        const w1Err = w1Res.find((r) => r.error)?.error;
        if (w1Err) return { ok: false, status: 500, error: w1Err.message };

        const keepTpIds = new Set(m.teamPlayers.map((tp) => tp.id));
        const delTpIds = (existingTpsRes.data ?? []).map((x) => x.id).filter((id) => !keepTpIds.has(id));
        const keepAttIds = new Set(m.attendance.map((a) => a.id));
        const delAttIds = (existingAttsRes.data ?? []).map((x) => x.id).filter((id) => !keepAttIds.has(id));

        const pruneOps: Array<Promise<{ error: { message: string } | null }>> = [];
        if (delTpIds.length > 0) {
          pruneOps.push(Promise.resolve(admin.from('team_players').delete().in('id', delTpIds)));
        }
        if (delAttIds.length > 0) {
          pruneOps.push(Promise.resolve(admin.from('match_attendance').delete().in('id', delAttIds)));
        }
        if (pruneOps.length > 0) await Promise.all(pruneOps);
      } else {
        const w1Res = await Promise.all(wave1);
        const w1Err = w1Res.find((r) => r.error)?.error;
        if (w1Err) return { ok: false, status: 500, error: w1Err.message };
      }

      if (m.attendance.length > 0) {
        const { error: aErr } = await admin.from('match_attendance').upsert(
          m.attendance.map((a) => ({
            id: a.id,
            match_id: m.id,
            player_id: a.playerId,
            guest_player_id: a.guestPlayerId,
            is_available: a.isAvailable,
            checked_in_at: a.checkedInAt,
          })),
          { onConflict: 'id' }
        );
        if (aErr) return { ok: false, status: 500, error: aErr.message };
      }

      if (m.teamPlayers.length > 0) {
        const { error: tpErr } = await admin.from('team_players').upsert(
          m.teamPlayers.map((tp) => ({
            id: tp.id,
            match_id: m.id,
            team_id: tp.teamId,
            attendance_id: tp.attendanceId,
            player_id: tp.playerId,
            guest_player_id: tp.guestPlayerId,
            display_name: tp.displayName,
            is_captain: tp.isCaptain,
            batting_order: tp.battingOrder,
          })),
          { onConflict: 'id' }
        );
        if (tpErr) return { ok: false, status: 500, error: tpErr.message };
      }

      const wave3: Array<Promise<{ error: { message: string } | null }>> = [];
      if (m.innings.length > 0) {
        wave3.push(
          Promise.resolve(
            admin.from('innings').upsert(
              m.innings.map((i) => ({
                id: i.id,
                match_id: m.id,
                innings_number: i.inningsNumber,
                batting_team_id: i.battingTeamId,
                bowling_team_id: i.bowlingTeamId,
                target_runs: i.targetRuns,
                status: i.status,
                total_runs: i.totalRuns,
                total_wickets: i.totalWickets,
                legal_balls: i.legalBalls,
                extras_total: i.extrasTotal,
                opening_striker_id: i.openingStrikerId,
                opening_non_striker_id: i.openingNonStrikerId,
                opening_bowler_id: i.openingBowlerId,
                current_striker_id: i.currentStrikerId,
                current_non_striker_id: i.currentNonStrikerId,
                current_bowler_id: i.currentBowlerId,
                free_hit_active: i.freeHitActive,
                consecutive_wides: i.consecutiveWides,
                started_at: i.startedAt,
                completed_at: i.completedAt,
                is_super_over: Boolean(i.isSuperOver),
                super_over_overs: i.superOverOvers ?? null,
                super_over_max_wickets: i.superOverMaxWickets ?? null,
                allowed_batter_ids: i.allowedBatterIds ?? [],
                batter_changes: i.batterChanges ?? [],
              })),
              { onConflict: 'id' }
            )
          )
        );
      }
      for (const t of m.teams) {
        wave3.push(
          Promise.resolve(
            admin.from('teams').update({ captain_team_player_id: t.captainTeamPlayerId }).eq('id', t.id)
          )
        );
      }
      if (m.tossWinnerTeamId) {
        wave3.push(
          Promise.resolve(
            admin.from('matches').update({ toss_winner_team_id: m.tossWinnerTeamId }).eq('id', m.id)
          )
        );
      }
      if (m.result) {
        wave3.push(
          Promise.resolve(
            admin.from('match_results').upsert(
              {
                id: m.result.id,
                match_id: m.id,
                winner_team_id: m.result.winnerTeamId,
                loser_team_id: m.result.loserTeamId,
                result_type: m.result.resultType,
                margin: m.result.margin,
                result_summary: m.result.resultSummary,
                player_of_match_team_player_id: m.result.playerOfMatchTeamPlayerId,
              },
              { onConflict: 'match_id' }
            )
          )
        );
      }
      if (wave3.length > 0) {
        const w3Res = await Promise.all(wave3);
        const w3Err = w3Res.find((r) => r.error)?.error;
        if (w3Err) return { ok: false, status: 500, error: w3Err.message };
      }

      return { ok: true, match: m, guest: savedGuests[0] ?? null, guests: savedGuests };
    }

    const [store, policies] = await Promise.all([ensureReadStore(), getGlobalPolicies()]);
    const actorProfile = store.profiles.find((p) => p.id === params.actorProfileId) ?? null;
    if (!actorProfile) {
      return { ok: false, status: 401, error: 'Sign in required.' };
    }
    const actorPlayer = store.players.find((pl) => pl.profileId === actorProfile.id) ?? null;
    const isAdmin = actorProfile.role === 'admin';
    const existingMatch = store.matches.find((x) => x.id === m.id) ?? null;
    const isCreationOrSetupTransition =
      !existingMatch ||
      (existingMatch.status !== 'live' && existingMatch.status !== 'completed') ||
      (m.status !== 'live' && m.status !== 'completed');

    if (isCreationOrSetupTransition) {
      if (!isAdmin) {
        return { ok: false, status: 403, error: 'Only administrators can create or configure matches.' };
      }
      const resolvedScorers = resolveConfiguredDefaultScorers({
        scorerConfig: policies.scorerConfig,
        profiles: store.profiles,
        players: store.players,
      });
      if (!resolvedScorers.ok && (m.status === 'live' || policies.scorerConfig.requireConfiguredScorer)) {
        return {
          ok: false,
          status: 400,
          error: resolvedScorers.error ?? 'No valid default scorer is configured.',
        };
      }
      m = {
        ...m,
        assignedScorers: resolvedScorers.ok ? resolvedScorers.assignedScorers : [],
      };
    } else {
      const allowedLive = canPerformScoringAction({
        match: existingMatch,
        profile: actorProfile,
        player: actorPlayer,
        scorerConfig: policies.scorerConfig,
        action: 'live',
      });
      if (!allowedLive) {
        return { ok: false, status: 403, error: 'You are not authorized to score or update this match.' };
      }
      if (!isAdmin) {
        m = { ...m, assignedScorers: existingMatch.assignedScorers };
      }
    }

    for (const g of incomingGuests) {
      const cleanPhone = g.phone ? normalizePhone(g.phone) : null;
      if (cleanPhone) {
        const regConflict = store.players.find(
          (r) => !r.isArchived && r.phone && normalizePhone(r.phone) === cleanPhone
        );
        if (regConflict) {
          return {
            ok: false,
            status: 409,
            error: `${regConflict.fullName} (${regConflict.playerUid}) is already registered with this mobile number. Select them from Registered Players.`,
          };
        }
      }
      const nextG = { ...g, phone: cleanPhone };
      savedGuests.push(nextG);
      store.guestPlayers = store.guestPlayers.some((existing) => existing.id === nextG.id)
        ? store.guestPlayers.map((existing) => (existing.id === nextG.id ? nextG : existing))
        : [nextG, ...store.guestPlayers];
    }
    store.matches = store.matches.some((x) => x.id === m.id)
      ? store.matches.map((x) => (x.id === m.id ? m : x))
      : [m, ...store.matches];
    store.lastUpdatedAt = new Date().toISOString();
    await writeStore(store);

    return { ok: true, match: m, guest: savedGuests[0] ?? null, guests: savedGuests };
  });

  writeChain = task.catch(() => undefined);
  return task;
}

export async function mutatePlayerMetaOnServer(params: {
  actorProfileId: string;
  action: 'archive' | 'link_profile' | 'link_guest';
  playerId?: string;
  archived?: boolean;
  profileId?: string;
  guestPlayerId?: string;
  registeredPlayerId?: string;
}): Promise<{ ok: boolean; status?: number; error?: string }> {
  const admin = getSupabaseAdmin();
  const isAdmin = await verifyAdminProfileId(params.actorProfileId);
  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      error: 'Only administrators can perform this player update.',
    };
  }

  const task = writeChain.then(async () => {
    const store = await ensureReadStore();
    const now = new Date().toISOString();

    if (params.action === 'archive' && params.playerId) {
      const archived = Boolean(params.archived);
      if (admin) {
        const { error } = await admin
          .from('players')
          .update({ is_active: !archived, is_archived: archived })
          .eq('id', params.playerId);
        if (error) return { ok: false, status: 500, error: error.message };
      } else {
        store.players = store.players.map((p) =>
          p.id === params.playerId ? { ...p, isActive: !archived, isArchived: archived } : p
        );
        await writeStore(store);
      }
      return { ok: true };
    }

    if (params.action === 'link_profile' && params.playerId && params.profileId) {
      if (admin) {
        const { error } = await admin
          .from('players')
          .update({ profile_id: params.profileId })
          .eq('id', params.playerId);
        if (error) return { ok: false, status: 500, error: error.message };
      } else {
        store.players = store.players.map((p) =>
          p.id === params.playerId ? { ...p, profileId: params.profileId! } : p
        );
        await writeStore(store);
      }
      return { ok: true };
    }

    if (params.action === 'link_guest' && params.guestPlayerId && params.registeredPlayerId) {
      if (admin) {
        const { error } = await admin.rpc('link_guest_to_player', {
          p_guest_player_id: params.guestPlayerId,
          p_registered_player_id: params.registeredPlayerId,
        });
        if (error) return { ok: false, status: 500, error: error.message };
      } else {
        store.guestPlayers = store.guestPlayers.map((g) =>
          g.id === params.guestPlayerId
            ? { ...g, linkedPlayerId: params.registeredPlayerId!, linkedAt: now }
            : g
        );
        await writeStore(store);
      }
      return { ok: true };
    }

    return { ok: false, status: 400, error: 'Invalid player meta action.' };
  });

  writeChain = task.catch(() => undefined);
  return task;
}
