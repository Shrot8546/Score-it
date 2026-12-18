'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Eye,
  History,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Trophy,
  UserCog,
  ClipboardList,
  Zap,
} from 'lucide-react';
import type {
  Delivery,
  DeliveryInput,
  MatchRecord,
  MatchRules,
  TeamPlayer,
} from '@/types/cricket';
import {
  SHOT_DIRECTIONS,
  buildInningsScorecard,
  getBowlerEligibility,
} from '@/lib/cricket/engine';
import { diffMatchRules, resolveRulesForBattingTeam, resolveWidePenalty } from '@/lib/cricket/rules';
import {
  calculateRequiredRunRate,
  calculateRunRate,
  cn,
  formatOvers,
} from '@/lib/utils';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ShotDirectionModal } from '@/components/scoring/ShotDirectionModal';
import { WicketModal } from '@/components/scoring/WicketModal';
import { ScorecardView } from '@/components/scoring/ScorecardView';
import { EditDeliveryModal } from '@/components/scoring/EditDeliveryModal';
import { OpeningLineupPicker } from '@/components/scoring/OpeningLineupPicker';
import { MatchRulesConfigurator } from '@/components/rules/MatchRulesConfigurator';
import { SyncSettingsPanel, SyncStatusBadge } from '@/components/sync/SyncPanel';
import { ScorerAssignmentCard } from '@/components/matches/ScorerAssignmentCard';
import { SuperOverModal } from '@/components/scoring/SuperOverModal';
import {
  canAssignMatchScorer,
  canPerformScoringAction,
  getMatchScorerNames,
} from '@/lib/cricket/permissions';

function deliveryChipLabel(d: Delivery): string {
  if (d.isWicket) return d.totalRuns > 0 ? `${d.totalRuns}+W` : 'W';
  if (d.extraType === 'wide') {
    return d.runningRuns > 0 ? `Wd+${d.totalRuns}` : d.totalRuns === 0 ? 'Wd(0)' : `Wd`;
  }
  if (d.extraType === 'no_ball') {
    return d.batterRuns > 0 ? `Nb+${d.batterRuns}` : 'Nb';
  }
  if (d.extraType === 'bye') return `${d.extras}B`;
  if (d.extraType === 'leg_bye') return `${d.extras}LB`;
  if (d.extraType === 'penalty') return `${d.extras}P`;
  return String(d.totalRuns);
}

export function LiveScoringBoard({ match }: { match: MatchRecord }) {
  const {
    activeProfile,
    activePlayer,
    scorerConfig,
    recordBall,
    undoLastBall,
    editDelivery,
    setCurrentBowler,
    swapStrike,
    changeBatter,
    startSecondInnings,
    startSuperOver,
    startNextSuperOverInnings,
    endInnings,
    updateMatchRulesMidMatch,
    isScoringBusy,
  } = useAppStore();

  const canScore = canPerformScoringAction({
    match,
    profile: activeProfile,
    player: activePlayer,
    scorerConfig,
    action: 'live',
  });
  const canEditDeliveries = canPerformScoringAction({
    match,
    profile: activeProfile,
    player: activePlayer,
    scorerConfig,
    action: 'edit_delivery',
  });
  const canChangeRules = canPerformScoringAction({
    match,
    profile: activeProfile,
    player: activePlayer,
    scorerConfig,
    action: 'change_rules',
  });
  const canEndInnings = canPerformScoringAction({
    match,
    profile: activeProfile,
    player: activePlayer,
    scorerConfig,
    action: 'end_innings',
  });
  const isAdmin = canAssignMatchScorer(activeProfile);
  const scorerNames = useMemo(() => getMatchScorerNames(match), [match]);

  const currentInnings = useMemo(
    () =>
      match.innings.find((i) => i.inningsNumber === match.currentInningsNumber) ??
      match.innings[match.innings.length - 1] ??
      null,
    [match.innings, match.currentInningsNumber]
  );

  // Pending shot direction modal state
  const [pendingShotInput, setPendingShotInput] = useState<{
    input: Omit<DeliveryInput, 'shotDirection'>;
    label: string;
  } | null>(null);

  // Extra sheets
  const [extraSheet, setExtraSheet] = useState<'wide' | 'no_ball' | 'bye' | 'leg_bye' | null>(null);
  const [wicketModalOpen, setWicketModalOpen] = useState(false);
  const [scorecardModalOpen, setScorecardModalOpen] = useState(false);
  const [latestDeliveriesOpen, setLatestDeliveriesOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<Delivery | null>(null);
  const [bowlerPickerOpen, setBowlerPickerOpen] = useState(false);
  const [changeBatterOpen, setChangeBatterOpen] = useState(false);
  const [changeSlot, setChangeSlot] = useState<'striker' | 'non_striker'>('striker');
  const [replacementBatterId, setReplacementBatterId] = useState('');
  const [superOverModalOpen, setSuperOverModalOpen] = useState(false);
  const [endInningsModalOpen, setEndInningsModalOpen] = useState(false);
  const [ruleSettingsOpen, setRuleSettingsOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [scorerModalOpen, setScorerModalOpen] = useState(false);

  // Mid-match rule change draft
  const [draftRules, setDraftRules] = useState<MatchRules>(match.rules);
  const [ruleReason, setRuleReason] = useState('');
  const [ruleConfirmStep, setRuleConfirmStep] = useState(false);

  // Second innings / 2nd Super Over opener selection
  const [inn2Striker, setInn2Striker] = useState('');
  const [inn2NonStriker, setInn2NonStriker] = useState('');
  const [inn2Bowler, setInn2Bowler] = useState('');
  const [so2Striker, setSo2Striker] = useState('');
  const [so2NonStriker, setSo2NonStriker] = useState('');
  const [so2Bowler, setSo2Bowler] = useState('');

  const [actionError, setActionError] = useState<string | null>(null);

  const innDeliveries = useMemo(() => {
    if (!currentInnings) return [];
    return match.deliveries
      .filter((d) => d.inningsId === currentInnings.id)
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  }, [match.deliveries, currentInnings]);

  const lastDelivery = innDeliveries[innDeliveries.length - 1] ?? null;
  const currentOverNumber = currentInnings
    ? currentInnings.status === 'completed'
      ? Math.max(0, Math.floor(Math.max(0, currentInnings.legalBalls - 1) / 6))
      : Math.floor(currentInnings.legalBalls / 6)
    : 0;
  const currentOverDeliveries = innDeliveries.filter(
    (d) => d.overNumber === currentOverNumber
  );
  const currentOverRuns = currentOverDeliveries.reduce((sum, d) => sum + d.totalRuns, 0);

  const tpMap = useMemo(
    () => new Map(match.teamPlayers.map((tp) => [tp.id, tp])),
    [match.teamPlayers]
  );

  const scorecard = useMemo(() => {
    if (!currentInnings) return null;
    return buildInningsScorecard(match, currentInnings);
  }, [match, currentInnings]);

  // Next innings players if Inn 1 completed & Inn 2 hasn't started
  const inn1 = match.innings.find((i) => i.inningsNumber === 1);
  const inn2 = match.innings.find((i) => i.inningsNumber === 2);
  const needsSecondInningsStart =
    match.totalInnings === 2 && inn1?.status === 'completed' && !inn2;

  // Next Super Over innings if an odd Super Over innings (>= 3) completed without the paired even innings started
  const latestInnings = match.innings[match.innings.length - 1] ?? null;
  const needsSecondSuperOverInnings = Boolean(
    latestInnings &&
      latestInnings.isSuperOver &&
      latestInnings.inningsNumber >= 3 &&
      latestInnings.inningsNumber % 2 === 1 &&
      latestInnings.status === 'completed'
  );

  const so2BattingTeamId = needsSecondSuperOverInnings ? latestInnings!.bowlingTeamId : null;
  const so2BowlingTeamId = needsSecondSuperOverInnings ? latestInnings!.battingTeamId : null;
  const sideATeamId = useMemo(
    () => (match.teams.find((t) => t.side === 'A') ?? match.teams[0])?.id ?? '',
    [match.teams]
  );
  const so2AllowedBatterSet = useMemo(() => {
    const cfg = match.superOverConfig;
    if (!cfg || !so2BattingTeamId) return null;
    const ids =
      so2BattingTeamId === sideATeamId ? cfg.teamABatterIds : cfg.teamBBatterIds;
    return ids.length > 0 ? new Set(ids) : null;
  }, [match.superOverConfig, so2BattingTeamId, sideATeamId]);

  const so2BattingSquad = useMemo(() => {
    if (!so2BattingTeamId) return [];
    const squad = match.teamPlayers.filter((tp) => tp.teamId === so2BattingTeamId);
    return so2AllowedBatterSet ? squad.filter((tp) => so2AllowedBatterSet.has(tp.id)) : squad;
  }, [match.teamPlayers, so2BattingTeamId, so2AllowedBatterSet]);

  const so2BowlingSquad = useMemo(() => {
    if (!so2BowlingTeamId) return [];
    return match.teamPlayers.filter((tp) => tp.teamId === so2BowlingTeamId);
  }, [match.teamPlayers, so2BowlingTeamId]);

  const configuredSo2Bowler =
    match.superOverConfig && so2BowlingTeamId
      ? so2BowlingTeamId === sideATeamId
        ? match.superOverConfig.teamABowlerId
        : match.superOverConfig.teamBBowlerId
      : '';

  const effectiveSo2Striker = so2Striker || so2BattingSquad[0]?.id || '';
  const effectiveSo2NonStriker =
    so2NonStriker && so2NonStriker !== effectiveSo2Striker
      ? so2NonStriker
      : so2BattingSquad.find((p) => p.id !== effectiveSo2Striker)?.id || '';
  const effectiveSo2Bowler = so2Bowler || configuredSo2Bowler || so2BowlingSquad[0]?.id || '';

  const inn2BattingSquad = useMemo(() => {
    if (!inn1) return [];
    return match.teamPlayers.filter((tp) => tp.teamId === inn1.bowlingTeamId);
  }, [match.teamPlayers, inn1]);

  const inn2BowlingSquad = useMemo(() => {
    if (!inn1) return [];
    return match.teamPlayers.filter((tp) => tp.teamId === inn1.battingTeamId);
  }, [match.teamPlayers, inn1]);

  const effectiveInn2Striker = inn2Striker || inn2BattingSquad[0]?.id || '';
  const effectiveInn2NonStriker =
    inn2NonStriker && inn2NonStriker !== effectiveInn2Striker
      ? inn2NonStriker
      : inn2BattingSquad.find((p) => p.id !== effectiveInn2Striker)?.id || '';
  const effectiveInn2Bowler = inn2Bowler || inn2BowlingSquad[0]?.id || '';

  const currentBattingTeam = currentInnings
    ? match.teams.find((t) => t.id === currentInnings.battingTeamId) ?? null
    : null;
  const currentBattingSquadCount = currentInnings
    ? match.teamPlayers.filter((tp) => tp.teamId === currentInnings.battingTeamId).length
    : match.playersPerTeam;

  const effectiveMaxOvers = currentInnings?.isSuperOver
    ? currentInnings.superOverOvers ?? 1
    : match.rules.maxOvers;
  const teamResolvedRules = useMemo(
    () =>
      resolveRulesForBattingTeam(
        match.rules,
        currentBattingTeam?.side,
        currentBattingSquadCount
      ),
    [match.rules, currentBattingTeam?.side, currentBattingSquadCount]
  );
  const effectiveMaxWickets = currentInnings?.isSuperOver
    ? currentInnings.superOverMaxWickets ?? 2
    : teamResolvedRules.maxWickets;

  const effectiveRules = useMemo(
    () => ({
      ...teamResolvedRules,
      maxOvers: effectiveMaxOvers,
      maxWickets: effectiveMaxWickets,
    }),
    [teamResolvedRules, effectiveMaxOvers, effectiveMaxWickets]
  );

  const pendingRuleDiffs = useMemo(
    () => diffMatchRules(match.rules, draftRules),
    [match.rules, draftRules]
  );

  if (!currentInnings || !scorecard) {
    return (
      <div className="p-4 text-center space-y-3">
        <p className="text-sm text-zinc-500">Match innings not initialized yet.</p>
        <Button asChild>
          <Link href={`/matches/${match.id}`}>Back to Match Setup</Link>
        </Button>
      </div>
    );
  }

  const battingSquad = match.teamPlayers.filter(
    (tp) => tp.teamId === currentInnings.battingTeamId
  );
  const bowlingSquad = match.teamPlayers.filter(
    (tp) => tp.teamId === currentInnings.bowlingTeamId
  );

  const striker = currentInnings.currentStrikerId
    ? tpMap.get(currentInnings.currentStrikerId) ?? null
    : null;
  const nonStriker = currentInnings.currentNonStrikerId
    ? tpMap.get(currentInnings.currentNonStrikerId) ?? null
    : null;
  const currentBowler = currentInnings.currentBowlerId
    ? tpMap.get(currentInnings.currentBowlerId) ?? null
    : null;

  const strikerLine = scorecard.batters.find((b) => b.teamPlayerId === striker?.id);
  const nonStrikerLine = scorecard.batters.find((b) => b.teamPlayerId === nonStriker?.id);
  const bowlerLine = scorecard.bowlers.find((b) => b.teamPlayerId === currentBowler?.id);

  // Available next batters (did not bat yet, retired hurt, or tactically changed not out; respect Super Over nominated list)
  const allowedBatterSet = currentInnings.allowedBatterIds?.length
    ? new Set(currentInnings.allowedBatterIds)
    : null;
  const outOrCreaseIds = new Set(
    scorecard.batters
      .filter((b) => (b.isOut && !b.isRetiredHurt) || b.isAtCrease)
      .map((b) => b.teamPlayerId)
  );
  const availableNextBatters = battingSquad.filter(
    (tp) => !outOrCreaseIds.has(tp.id) && (!allowedBatterSet || allowedBatterSet.has(tp.id))
  );

  const nextWidePenalty = resolveWidePenalty(
    currentInnings.consecutiveWides + 1,
    effectiveRules
  );

  const needsBowlerSelection =
    currentInnings.status === 'in_progress' && !currentInnings.currentBowlerId;

  const ballsRemaining = Math.max(0, effectiveMaxOvers * 6 - currentInnings.legalBalls);
  const runsNeeded =
    currentInnings.targetRuns !== null
      ? Math.max(0, currentInnings.targetRuns - currentInnings.totalRuns)
      : null;

  const crr = calculateRunRate(currentInnings.totalRuns, currentInnings.legalBalls);
  const rrr =
    currentInnings.targetRuns !== null
      ? calculateRequiredRunRate(
          currentInnings.targetRuns,
          currentInnings.totalRuns,
          currentInnings.legalBalls,
          effectiveMaxOvers
        )
      : null;

  const submitDelivery = async (input: DeliveryInput) => {
    setActionError(null);
    if (needsBowlerSelection && !input.bowlerId) {
      setBowlerPickerOpen(true);
      return;
    }
    try {
      const res = await recordBall(match.id, currentInnings.id, input);
      if (res.overJustCompleted && !res.inningsCompleted) {
        setBowlerPickerOpen(true);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to record ball.');
    }
  };

  const askShotDirection = effectiveRules.shotDirectionEnabled !== false;

  const handleRunTap = (runs: number) => {
    if (needsBowlerSelection) {
      setBowlerPickerOpen(true);
      return;
    }
    if (runs === 0 || !askShotDirection) {
      void submitDelivery({
        extraType: null,
        batterRuns: runs,
        runningRuns: 0,
        shotDirection: runs === 0 ? null : 'skip',
        isWicket: false,
      });
      return;
    }
    // 1, 2, 3, 4, 6 -> immediately ask Shot Direction
    setPendingShotInput({
      label: `${runs} Run${runs === 1 ? '' : 's'}`,
      input: {
        extraType: null,
        batterRuns: runs,
        runningRuns: 0,
        isWicket: false,
      },
    });
  };

  const openEditLastDelivery = () => {
    if (!lastDelivery) return;
    setEditingTarget(lastDelivery);
  };

  const openMatchSettings = () => {
    setDraftRules(match.rules);
    setRuleReason('');
    setRuleConfirmStep(false);
    setRuleSettingsOpen(true);
  };

  const handleStartSecondInnings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !effectiveInn2Striker ||
      !effectiveInn2NonStriker ||
      !effectiveInn2Bowler ||
      effectiveInn2Striker === effectiveInn2NonStriker
    ) {
      setActionError('Select two different opening batters and an opening bowler.');
      return;
    }
    await startSecondInnings(match.id, {
      openingStrikerId: effectiveInn2Striker,
      openingNonStrikerId: effectiveInn2NonStriker,
      openingBowlerId: effectiveInn2Bowler,
    });
  };

  const handleStartSecondSuperOver = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    if (
      !effectiveSo2Striker ||
      !effectiveSo2NonStriker ||
      !effectiveSo2Bowler ||
      effectiveSo2Striker === effectiveSo2NonStriker
    ) {
      setActionError('Select two different Super Over batters and a bowler.');
      return;
    }
    try {
      await startNextSuperOverInnings(match.id, {
        openingStrikerId: effectiveSo2Striker,
        openingNonStrikerId: effectiveSo2NonStriker,
        openingBowlerId: effectiveSo2Bowler,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to start Super Over innings.');
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-white text-zinc-900">
      {/* Sticky Top Header & Live Scoreboard */}
      <div className="sticky top-0 z-20 border-b border-zinc-200 bg-white/95 backdrop-blur-md px-3.5 pt-2.5 pb-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Link
            href={`/matches/${match.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-900"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="truncate max-w-[160px]">
              {match.matchName || 'Live Match'}
            </span>
          </Link>
          <div className="flex items-center gap-1.5">
            <SyncStatusBadge onClick={() => setSyncModalOpen(true)} />
            {isAdmin && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setScorerModalOpen(true)}
                className="h-8 px-2"
                title="Scorer Override"
                aria-label="Scorer Override"
              >
                <UserCog className="h-3.5 w-3.5 text-indigo-600" />
              </Button>
            )}
            {canChangeRules ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={openMatchSettings}
                className="h-8 px-2"
                title="Match Rules"
                aria-label="Match Rules"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-violet-600" />
              </Button>
            ) : !canScore ? (
              <Badge variant="secondary" className="h-8 px-2 text-[10px]">
                <Eye className="h-3 w-3 mr-1 text-zinc-500" /> Spectator
              </Badge>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setScorecardModalOpen(true)}
              className="h-8 px-2.5"
              title="Scorecard"
            >
              <ClipboardList className="h-3.5 w-3.5 text-emerald-600" /> Card
            </Button>
          </div>
        </div>

        {/* Main Score Row */}
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-bold text-zinc-600">
                {scorecard.battingTeam.name}
              </p>
              {currentInnings.isSuperOver && (
                <Badge variant="amber" className="text-[10px] px-1.5 py-0">
                  <Zap className="h-2.5 w-2.5 mr-0.5" /> SO{' '}
                  {Math.ceil((currentInnings.inningsNumber - 2) / 2)}
                </Badge>
              )}
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-extrabold tracking-tight tabular-nums text-black leading-none">
                {currentInnings.totalRuns}/{currentInnings.totalWickets}
              </span>
              <span className="text-sm font-bold tabular-nums text-zinc-600">
                {formatOvers(currentInnings.legalBalls)}/{effectiveMaxOvers} ov
              </span>
            </div>
          </div>

          <div className="text-right tabular-nums space-y-0.5">
            <p className="text-xs text-zinc-500">
              CRR <span className="font-bold text-black">{crr.toFixed(2)}</span>
            </p>
            {currentInnings.targetRuns !== null && (
              <p className="text-xs text-emerald-700 font-bold">
                Target {currentInnings.targetRuns}
              </p>
            )}
          </div>
        </div>

        {/* Chase Equation / Free Hit Banner */}
        {currentInnings.targetRuns !== null && currentInnings.status === 'in_progress' && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 px-3 py-1.5 text-xs font-bold text-emerald-950 flex items-center justify-between tabular-nums">
            <span>
              Need {runsNeeded} ({ballsRemaining}b)
            </span>
            <span className="text-emerald-700">
              RRR {rrr !== null ? rrr.toFixed(2) : '-'}
            </span>
          </div>
        )}

        {currentInnings.freeHitActive && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold tracking-wide text-amber-950 flex items-center justify-between">
            <span>FREE HIT</span>
            <span className="text-[11px] font-medium text-amber-800">Run Out only</span>
          </div>
        )}

        {/* Active Batters & Bowler Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="rounded-xl border border-zinc-200 bg-white p-2 flex items-center gap-2">
            <div className="min-w-0 flex-1 space-y-1.5">
              {/* Highlighted Active Striker Box (Bright eye-catching box, never dark fill) */}
              <div className="flex items-center justify-between gap-2 rounded-lg border-2 border-emerald-500 bg-emerald-50/75 px-2.5 py-1.5 shadow-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span className="text-xs font-extrabold text-black truncate">
                    {striker?.displayName ?? 'Select Striker'}
                  </span>
                  <span className="rounded bg-emerald-600 px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white shrink-0">
                    BAT
                  </span>
                </div>
                <span className="text-xs font-extrabold tabular-nums text-emerald-950 shrink-0">
                  {strikerLine?.runs ?? 0}({strikerLine?.balls ?? 0})
                </span>
              </div>

              {/* Non-Striker Box */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2.5 py-1 text-xs">
                <span className="text-zinc-600 font-medium truncate">
                  {nonStriker?.displayName ?? (effectiveRules.lastManBatting ? 'Last Man Solo' : '—')}
                </span>
                {nonStriker && (
                  <span className="tabular-nums font-semibold text-zinc-600 shrink-0">
                    {nonStrikerLine?.runs ?? 0}({nonStrikerLine?.balls ?? 0})
                  </span>
                )}
              </div>
            </div>

            {canScore && currentInnings.status === 'in_progress' && (
              <div className="flex flex-col gap-1 shrink-0">
                {nonStriker && (
                  <button
                    type="button"
                    onClick={() => void swapStrike(match.id, currentInnings.id)}
                    className="h-8 w-8 rounded-lg border border-sky-200 bg-sky-50 flex items-center justify-center text-sky-700 hover:bg-sky-100 cursor-pointer"
                    title="Swap Strike"
                    aria-label="Swap Strike"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  </button>
                )}
                {availableNextBatters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setChangeSlot('striker');
                      setReplacementBatterId(availableNextBatters[0]?.id ?? '');
                      setChangeBatterOpen(true);
                    }}
                    className="h-8 w-8 sm:w-auto sm:px-2 rounded-lg border border-amber-200 bg-amber-50 flex items-center justify-center gap-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                    title="Change Batter (Not Out)"
                    aria-label="Change Batter"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Change</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canScore || currentInnings.status !== 'in_progress'}
            onClick={() =>
              canScore && currentInnings.status === 'in_progress' && setBowlerPickerOpen(true)
            }
            className={cn(
              'rounded-xl border px-3 py-2 flex items-center justify-between text-left transition-colors',
              canScore ? 'cursor-pointer' : 'cursor-default',
              needsBowlerSelection && canScore
                ? 'border-2 border-amber-500 bg-amber-50/80'
                : 'border-indigo-200 bg-indigo-50/35 hover:border-indigo-300'
            )}
          >
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                {canScore && needsBowlerSelection ? 'Choose Bowler' : 'Bowler'}
              </p>
              <p className="text-xs font-bold text-black truncate">
                {currentBowler?.displayName ?? (canScore ? 'Tap to select' : 'TBD')}
              </p>
            </div>
            {bowlerLine && (
              <span className="text-xs font-bold tabular-nums text-indigo-950 shrink-0 ml-2">
                {bowlerLine.wickets}-{bowlerLine.runsConceded} ({bowlerLine.oversDisplay})
              </span>
            )}
          </button>
        </div>

        {/* Current Over Deliveries Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 shrink-0 mr-1 tabular-nums">
            Ov {currentOverNumber + 1}
          </span>
          {currentOverDeliveries.length === 0 ? (
            <span className="text-xs text-zinc-400">New over</span>
          ) : (
            <>
              {currentOverDeliveries.map((d) => (
                <span
                  key={d.id}
                  className={cn(
                    'h-7 min-w-7 px-2 rounded-full border text-xs font-bold tabular-nums inline-flex items-center justify-center shrink-0',
                    d.isWicket
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : d.isBoundarySix
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : d.isBoundaryFour
                          ? 'border-sky-300 bg-sky-50 text-sky-900'
                          : d.extraType
                            ? 'border-amber-200 bg-amber-50 text-amber-900'
                            : 'border-zinc-200 bg-white text-zinc-800'
                  )}
                >
                  {deliveryChipLabel(d)}
                </span>
              ))}
              <span className="ml-auto pl-2 text-[11px] font-bold tabular-nums text-zinc-600 shrink-0">
                {currentOverRuns}r
              </span>
            </>
          )}
        </div>
      </div>

      {/* Main Middle Area: Match/Innings Status OR Action Errors */}
      <div className="flex-1 p-3.5 space-y-3 max-w-2xl w-full mx-auto">
        {actionError && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-600 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Match Completed Banner */}
        {match.status === 'completed' && match.result && (
          <div className="rounded-2xl border border-zinc-300 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-black">
                <Trophy className="h-5 w-5" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  {match.result.resultType === 'tied' ? 'Match Tied / Draw' : 'Match Completed'}
                </span>
              </div>
              {match.result.resultType === 'tied' && (
                <Badge variant="amber">Super Over Available</Badge>
              )}
            </div>
            <p className="text-lg font-bold text-black">{match.result.resultSummary}</p>
            <div className="flex flex-wrap gap-2">
              {match.result.resultType === 'tied' && canScore && (
                <Button
                  type="button"
                  onClick={() => setSuperOverModalOpen(true)}
                  className="flex-1 font-bold"
                >
                  <Zap className="h-4 w-4" /> Play Super Over
                </Button>
              )}
              <Button asChild className="flex-1">
                <Link href={`/matches/${match.id}`}>View Final Scorecard</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/matches">All Matches</Link>
              </Button>
            </div>
          </div>
        )}

        {/* Start 2nd Innings Flow */}
        {needsSecondInningsStart && !canScore && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2 text-center">
            <Badge variant="amber">Innings Break</Badge>
            <h3 className="text-base font-bold text-black">
              Target {inn1!.totalRuns + 1} • Waiting for 2nd Innings
            </h3>
            <p className="text-xs text-zinc-500">
              Only the assigned scorer ({scorerNames.join(', ') || 'Admin'}) can start the 2nd innings.
            </p>
          </div>
        )}

        {needsSecondInningsStart && canScore && (
          <form
            onSubmit={handleStartSecondInnings}
            className="rounded-2xl border border-zinc-300 bg-white p-4 space-y-4"
          >
            <div>
              <Badge>Innings Break</Badge>
              <h3 className="text-base font-bold text-black mt-1.5">
                Start 2nd Innings • Target {inn1!.totalRuns + 1}
              </h3>
              <p className="text-xs text-zinc-500">
                Select opening batters and opening bowler for the chase.
              </p>
            </div>

            <OpeningLineupPicker
              batSquad={inn2BattingSquad}
              bowlSquad={inn2BowlingSquad}
              strikerId={effectiveInn2Striker}
              nonStrikerId={effectiveInn2NonStriker}
              bowlerId={effectiveInn2Bowler}
              onStrikerChange={setInn2Striker}
              onNonStrikerChange={setInn2NonStriker}
              onBowlerChange={setInn2Bowler}
            />

            <Button type="submit" size="lg" className="w-full">
              <CheckCircle2 className="h-4 w-4" /> Start 2nd Innings
            </Button>
          </form>
        )}

        {/* Start 2nd Super Over Innings Flow */}
        {needsSecondSuperOverInnings && !canScore && latestInnings && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2 text-center">
            <Badge variant="amber">Super Over Break</Badge>
            <h3 className="text-base font-bold text-black">
              Target {latestInnings.totalRuns + 1} • Waiting for Super Over Chase
            </h3>
            <p className="text-xs text-zinc-500">
              Only the assigned scorer ({scorerNames.join(', ') || 'Admin'}) can start the Super Over chase.
            </p>
          </div>
        )}

        {needsSecondSuperOverInnings && canScore && latestInnings && (
          <form
            onSubmit={handleStartSecondSuperOver}
            className="rounded-2xl border border-zinc-300 bg-white p-4 space-y-4"
          >
            <div>
              <Badge variant="amber">Super Over Chase</Badge>
              <h3 className="text-base font-bold text-black mt-1.5">
                Start Super Over 2nd Innings • Target {latestInnings.totalRuns + 1}
              </h3>
              <p className="text-xs text-zinc-500">
                Confirm the nominated opening batters and bowler for the chase.
              </p>
            </div>

            <OpeningLineupPicker
              batSquad={so2BattingSquad}
              bowlSquad={so2BowlingSquad}
              strikerId={effectiveSo2Striker}
              nonStrikerId={effectiveSo2NonStriker}
              bowlerId={effectiveSo2Bowler}
              onStrikerChange={setSo2Striker}
              onNonStrikerChange={setSo2NonStriker}
              onBowlerChange={setSo2Bowler}
            />

            <Button type="submit" size="lg" className="w-full">
              <Zap className="h-4 w-4" /> Start Super Over Chase
            </Button>
          </form>
        )}

        {/* Contextual Active Rule Signals (Only shown when special rule active) */}
        {currentInnings.status === 'in_progress' &&
          (currentInnings.consecutiveWides > 0 ||
            nextWidePenalty !== 1 ||
            Boolean(
              match.rules.powerplayOvers &&
                Math.floor(currentInnings.legalBalls / 6) < match.rules.powerplayOvers
            ) ||
            match.rules.oneTipOneHandCatch) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(currentInnings.consecutiveWides > 0 || nextWidePenalty !== 1) && (
                <Badge variant="amber" className="text-[10px]">
                  Next Wide +{nextWidePenalty}
                  {currentInnings.consecutiveWides > 0 && ` (#${currentInnings.consecutiveWides + 1})`}
                </Badge>
              )}
              {match.rules.powerplayOvers &&
                Math.floor(currentInnings.legalBalls / 6) < match.rules.powerplayOvers && (
                  <Badge variant="sky" className="text-[10px]">
                    PP {Math.floor(currentInnings.legalBalls / 6) + 1}/{match.rules.powerplayOvers}
                  </Badge>
                )}
              {match.rules.oneTipOneHandCatch && (
                <Badge variant="violet" className="text-[10px]">
                  1-Tip-1-Hand
                </Badge>
              )}
            </div>
          )}

        {/* Clean One-Tap Trigger to View Latest Deliveries */}
        {innDeliveries.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLatestDeliveriesOpen(true)}
              className="flex-1 flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:border-zinc-300 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <History className="h-3.5 w-3.5 text-sky-600" />
                <span>View Latest Deliveries</span>
                <span className="rounded-full bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-zinc-700">
                  {innDeliveries.length}
                </span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
            </button>

            {canScore && canEditDeliveries && lastDelivery && (
              <button
                type="button"
                onClick={openEditLastDelivery}
                className="h-9 px-3 rounded-xl border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-900 hover:bg-amber-100 inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Edit3 className="h-3 w-3 text-amber-700" /> Edit Last
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom One-Handed Scoring Keypad (Admin / Assigned Scorer Only) or Spectator Bar */}
      {currentInnings.status === 'in_progress' && !canScore && (
        <div className="sticky bottom-0 z-20 border-t border-zinc-200 bg-white/95 backdrop-blur-md p-3 pb-safe">
          <div className="max-w-2xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 shrink-0">
                <Eye className="h-4 w-4" />
              </span>
              <p className="text-zinc-600 font-medium">
                <span className="font-bold text-black">Spectator</span> • Scorer:{' '}
                <span className="text-indigo-700 font-semibold">
                  {scorerNames.length > 0 ? scorerNames.join(', ') : 'Admin'}
                </span>
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setScorecardModalOpen(true)}
            >
              <ClipboardList className="h-3.5 w-3.5 text-emerald-600" /> Scorecard
            </Button>
          </div>
        </div>
      )}

      {currentInnings.status === 'in_progress' && canScore && (
        <div className="sticky bottom-0 z-20 border-t border-zinc-200 bg-white/95 backdrop-blur-md p-3 pb-safe">
          <div className="max-w-2xl mx-auto space-y-2">
            {/* Primary Runs Grid */}
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2, 3, 4, 6].map((runs) => (
                <button
                  key={runs}
                  type="button"
                  disabled={isScoringBusy}
                  onClick={() => handleRunTap(runs)}
                  className={cn(
                    'h-14 rounded-2xl border text-xl font-extrabold tabular-nums transition-transform active:scale-95 disabled:opacity-50 cursor-pointer',
                    runs === 6
                      ? 'border-indigo-700 bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs'
                      : runs === 4
                        ? 'border-2 border-sky-400 bg-sky-50 text-sky-900 hover:bg-sky-100'
                        : runs === 0
                          ? 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100'
                          : 'border-zinc-200 bg-white text-black hover:bg-zinc-50 shadow-[0_1px_1px_rgba(0,0,0,0.03)]'
                  )}
                >
                  {runs}
                </button>
              ))}
            </div>

            {/* Extras & Wicket Row */}
            <div className="grid grid-cols-5 gap-1.5">
              <button
                type="button"
                disabled={isScoringBusy}
                onClick={() =>
                  needsBowlerSelection ? setBowlerPickerOpen(true) : setExtraSheet('wide')
                }
                className="h-12 rounded-xl border border-amber-200 bg-amber-50 text-xs font-bold text-amber-900 hover:bg-amber-100 active:scale-95 cursor-pointer"
              >
                Wide
              </button>
              <button
                type="button"
                disabled={isScoringBusy}
                onClick={() =>
                  needsBowlerSelection ? setBowlerPickerOpen(true) : setExtraSheet('no_ball')
                }
                className="h-12 rounded-xl border border-amber-200 bg-amber-50 text-xs font-bold text-amber-900 hover:bg-amber-100 active:scale-95 cursor-pointer"
              >
                No-Ball
              </button>
              <button
                type="button"
                disabled={isScoringBusy || !match.rules.byesEnabled}
                onClick={() =>
                  needsBowlerSelection ? setBowlerPickerOpen(true) : setExtraSheet('bye')
                }
                className="h-12 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-bold text-zinc-700 hover:bg-zinc-100 disabled:opacity-35 active:scale-95 cursor-pointer"
              >
                Bye
              </button>
              <button
                type="button"
                disabled={isScoringBusy || !match.rules.legByesEnabled}
                onClick={() =>
                  needsBowlerSelection ? setBowlerPickerOpen(true) : setExtraSheet('leg_bye')
                }
                className="h-12 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-bold text-zinc-700 hover:bg-zinc-100 disabled:opacity-35 active:scale-95 cursor-pointer"
              >
                Leg Bye
              </button>
              <button
                type="button"
                disabled={isScoringBusy}
                onClick={() =>
                  needsBowlerSelection ? setBowlerPickerOpen(true) : setWicketModalOpen(true)
                }
                className="h-12 rounded-xl border-2 border-red-400 bg-red-50 text-xs font-extrabold text-red-700 hover:bg-red-100 active:scale-95 cursor-pointer"
              >
                Wicket
              </button>
            </div>

            {/* Undo, Edit Last & End Innings */}
            <div className="grid grid-cols-3 gap-1.5">
              <Button
                type="button"
                variant="secondary"
                disabled={!canEditDeliveries || isScoringBusy || innDeliveries.length === 0}
                onClick={() => void undoLastBall(match.id, currentInnings.id)}
                className="h-10 text-xs px-2"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0 text-sky-600" /> Undo
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!canEditDeliveries || isScoringBusy || !lastDelivery}
                onClick={openEditLastDelivery}
                className="h-10 text-xs px-2"
              >
                <Edit3 className="h-3.5 w-3.5 shrink-0 text-amber-600" /> Edit
              </Button>
              <Button
                type="button"
                variant="amber"
                disabled={!canEndInnings || isScoringBusy}
                onClick={() => setEndInningsModalOpen(true)}
                className="h-10 text-xs px-2"
              >
                End Inn
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Shot Direction Modal */}
      <ShotDirectionModal
        open={Boolean(pendingShotInput)}
        runsLabel={pendingShotInput?.label ?? ''}
        onSelect={(dir) => {
          if (!pendingShotInput) return;
          const payload: DeliveryInput = {
            ...pendingShotInput.input,
            shotDirection: dir,
          };
          setPendingShotInput(null);
          void submitDelivery(payload);
        }}
        onCancel={() => setPendingShotInput(null)}
      />

      {/* Extras Quick Sheet (Wide / No-Ball / Bye / Leg Bye) */}
      <Dialog open={Boolean(extraSheet)} onOpenChange={(o) => !o && setExtraSheet(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {extraSheet === 'wide'
                ? `Wide (+${nextWidePenalty} penalty)`
                : extraSheet === 'no_ball'
                  ? `No-Ball (+${match.rules.noBallPenaltyRuns} penalty)`
                  : extraSheet === 'bye'
                    ? 'Bye Runs'
                    : 'Leg Bye Runs'}
            </DialogTitle>
            <DialogDescription>
              {extraSheet === 'wide'
                ? 'Tap additional running runs completed by batters (0 for standard wide).'
                : extraSheet === 'no_ball'
                  ? 'Tap runs scored off the bat on this no-ball.'
                  : 'Tap runs completed.'}
            </DialogDescription>
          </DialogHeader>

          {extraSheet === 'wide' && (
            <div className="space-y-2 mt-2">
              <Button
                type="button"
                size="lg"
                className="w-full"
                onClick={() => {
                  setExtraSheet(null);
                  void submitDelivery({
                    extraType: 'wide',
                    batterRuns: 0,
                    runningRuns: 0,
                    shotDirection: null,
                    isWicket: false,
                  });
                }}
              >
                Standard Wide (+{nextWidePenalty})
              </Button>
              {match.rules.wideBattersCanRunAdditional && (
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {[1, 2, 3, 4].map((r) => (
                    <Button
                      key={r}
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setExtraSheet(null);
                        void submitDelivery({
                          extraType: 'wide',
                          batterRuns: 0,
                          runningRuns: r,
                          shotDirection: null,
                          isWicket: false,
                        });
                      }}
                    >
                      +{r} run{r > 1 ? 's' : ''}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}

          {extraSheet === 'no_ball' && (
            <div className="space-y-2 mt-2">
              <Button
                type="button"
                size="lg"
                className="w-full"
                onClick={() => {
                  setExtraSheet(null);
                  void submitDelivery({
                    extraType: 'no_ball',
                    batterRuns: 0,
                    runningRuns: 0,
                    shotDirection: null,
                    isWicket: false,
                  });
                }}
              >
                No-Ball Only (+{match.rules.noBallPenaltyRuns})
              </Button>
              {match.rules.noBallBatterCanScoreOffBat && (
                <div>
                  <p className="text-[11px] text-zinc-500 mb-1.5">Runs scored off the bat:</p>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 6].map((r) => (
                      <Button
                        key={r}
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setExtraSheet(null);
                          if (!askShotDirection) {
                            void submitDelivery({
                              extraType: 'no_ball',
                              batterRuns: r,
                              runningRuns: 0,
                              shotDirection: 'skip',
                              isWicket: false,
                            });
                            return;
                          }
                          setPendingShotInput({
                            label: `NB + ${r}`,
                            input: {
                              extraType: 'no_ball',
                              batterRuns: r,
                              runningRuns: 0,
                              isWicket: false,
                            },
                          });
                        }}
                      >
                        +{r}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {(extraSheet === 'bye' || extraSheet === 'leg_bye') && (
            <div className="grid grid-cols-4 gap-2 mt-2">
              {[1, 2, 3, 4].map((r) => (
                <Button
                  key={r}
                  type="button"
                  size="lg"
                  variant="secondary"
                  onClick={() => {
                    const type = extraSheet;
                    setExtraSheet(null);
                    void submitDelivery({
                      extraType: type,
                      batterRuns: 0,
                      runningRuns: r,
                      shotDirection: null,
                      isWicket: false,
                    });
                  }}
                >
                  {r}
                </Button>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Wicket Modal */}
      <WicketModal
        open={wicketModalOpen}
        onOpenChange={setWicketModalOpen}
        rules={effectiveRules}
        isFreeHit={currentInnings.freeHitActive}
        striker={striker}
        nonStriker={nonStriker}
        availableNextBatters={availableNextBatters}
        bowlingTeamPlayers={bowlingSquad}
        currentWickets={currentInnings.totalWickets}
        onConfirm={(payload) => {
          setWicketModalOpen(false);
          void submitDelivery({
            extraType: null,
            batterRuns: payload.runsCompleted,
            runningRuns: 0,
            shotDirection: null,
            isWicket: true,
            wicket: {
              dismissedTeamPlayerId: payload.dismissedTeamPlayerId,
              dismissalType: payload.dismissalType,
              fielderTeamPlayerId: payload.fielderTeamPlayerId,
              newBatterTeamPlayerId: payload.newBatterTeamPlayerId,
              crossedBeforeDismissal: payload.crossedBeforeDismissal,
            },
          });
        }}
      />

      {/* Bowler Selection Modal */}
      <Dialog open={bowlerPickerOpen} onOpenChange={setBowlerPickerOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Select Bowler</DialogTitle>
            <DialogDescription>
              Over #{Math.floor(currentInnings.legalBalls / 6) + 1}
              {effectiveRules.maxOversPerBowler && !currentInnings.isSuperOver
                ? ` • Max ${effectiveRules.maxOversPerBowler} ov/bowler • No 2 consecutive overs`
                : ' • No 2 consecutive overs'}
            </DialogDescription>
          </DialogHeader>
          {bowlingSquad.every(
            (bw) =>
              !getBowlerEligibility({
                bowlerId: bw.id,
                innings: currentInnings,
                innDeliveries,
                rules: effectiveRules,
                bowlingSquadCount: bowlingSquad.length,
              }).allowed
          ) && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-600 space-y-2">
              <p className="font-medium">
                No eligible bowler remaining under current Ov/Bowler limit.
              </p>
              {canChangeRules && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setBowlerPickerOpen(false);
                    openMatchSettings();
                  }}
                >
                  Update Ov/Bowler in Rules
                </Button>
              )}
            </div>
          )}
          <div className="space-y-1.5 mt-2 max-h-72 overflow-y-auto">
            {bowlingSquad.map((bw: TeamPlayer) => {
              const bwStats = scorecard.bowlers.find((b) => b.teamPlayerId === bw.id);
              const elig = getBowlerEligibility({
                bowlerId: bw.id,
                innings: currentInnings,
                innDeliveries,
                rules: effectiveRules,
                bowlingSquadCount: bowlingSquad.length,
              });
              const selected = bw.id === currentInnings.currentBowlerId;
              return (
                <button
                  key={bw.id}
                  type="button"
                  disabled={!elig.allowed}
                  onClick={async () => {
                    try {
                      setActionError(null);
                      await setCurrentBowler(match.id, currentInnings.id, bw.id);
                      setBowlerPickerOpen(false);
                    } catch (err) {
                      setActionError(
                        err instanceof Error ? err.message : 'Unable to select bowler.'
                      );
                    }
                  }}
                  className={cn(
                    'w-full flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm font-semibold transition-colors',
                    selected
                      ? 'border-2 border-indigo-500 bg-indigo-50/80 text-indigo-950 cursor-pointer'
                      : elig.allowed
                        ? 'border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50 cursor-pointer'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-400 opacity-65 cursor-not-allowed'
                  )}
                >
                  <div className="min-w-0">
                    <span className="block truncate font-bold">{bw.displayName}</span>
                    {!elig.allowed && elig.reason && (
                      <span className="block text-[10px] font-medium text-red-600">
                        {elig.reason}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        selected ? 'text-indigo-800 font-bold' : 'text-zinc-500'
                      )}
                    >
                      {bwStats
                        ? `${bwStats.oversDisplay}${
                            elig.maxBallsAllowed ? `/${Math.floor(elig.maxBallsAllowed / 6)}` : ''
                          } ov • ${bwStats.wickets}-${bwStats.runsConceded}`
                        : `0.0${
                            elig.maxBallsAllowed ? `/${Math.floor(elig.maxBallsAllowed / 6)}` : ''
                          } ov`}
                    </span>
                    {selected && (
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Any / Last Delivery Modal with Audit Trail */}
      <EditDeliveryModal
        open={Boolean(editingTarget)}
        onOpenChange={(o) => !o && setEditingTarget(null)}
        match={match}
        delivery={editingTarget}
        onSave={async (patch, reason) => {
          if (!editingTarget) return;
          await editDelivery(
            match.id,
            editingTarget.inningsId,
            editingTarget.id,
            patch,
            reason
          );
        }}
      />

      {/* Mid-Match Rules / Settings Modal */}
      <Dialog open={ruleSettingsOpen} onOpenChange={setRuleSettingsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Match Settings (Live Rules)</DialogTitle>
            <DialogDescription>
              Modify match rules mid-game. Changes apply from this ball onward ({formatOvers(currentInnings.legalBalls)} ov) and never silently rewrite past deliveries.
            </DialogDescription>
          </DialogHeader>

          {!ruleConfirmStep ? (
            <div className="space-y-3 mt-2">
              <MatchRulesConfigurator
                rules={draftRules}
                playersPerTeam={match.playersPerTeam}
                teamAName={match.teams.find((t) => t.side === 'A')?.name}
                teamBName={match.teams.find((t) => t.side === 'B')?.name}
                onChange={setDraftRules}
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setRuleSettingsOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  className="flex-1"
                  disabled={pendingRuleDiffs.length === 0}
                  onClick={() => setRuleConfirmStep(true)}
                >
                  Review Changes ({pendingRuleDiffs.length})
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 mt-2">
              <div className="rounded-xl border border-zinc-300 bg-white p-3 space-y-2 text-xs">
                <p className="font-bold text-black">
                  Confirm Rule Changes (Effective Inn {currentInnings.inningsNumber},{' '}
                  {formatOvers(currentInnings.legalBalls)} ov)
                </p>
                <ul className="space-y-1 text-zinc-800">
                  {pendingRuleDiffs.map((d) => (
                    <li key={d.field}>
                      <strong>{d.label}:</strong>{' '}
                      <span className="text-zinc-500">{d.previousValue}</span> →{' '}
                      <span className="text-black font-semibold">{d.newValue}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <Label htmlFor="rule-reason" className="block mb-1.5">
                  Reason / Note (optional)
                </Label>
                <Input
                  id="rule-reason"
                  value={ruleReason}
                  onChange={(e) => setRuleReason(e.target.value)}
                  placeholder="e.g. Both captains agreed to extend to 15 overs"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setRuleConfirmStep(false)}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  className="flex-1"
                  onClick={async () => {
                    await updateMatchRulesMidMatch(match.id, draftRules, ruleReason);
                    setRuleSettingsOpen(false);
                  }}
                >
                  Apply Rules Forward
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Sync Settings Modal */}
      <Dialog open={syncModalOpen} onOpenChange={setSyncModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Sync & Offline Storage</DialogTitle>
            <DialogDescription>
              Local-first IndexedDB persistence and batched synchronization status.
            </DialogDescription>
          </DialogHeader>
          <SyncSettingsPanel />
        </DialogContent>
      </Dialog>

      {/* End Innings Confirmation Dialog */}
      <Dialog open={endInningsModalOpen} onOpenChange={setEndInningsModalOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>End Innings {currentInnings.inningsNumber}?</DialogTitle>
            <DialogDescription>
              {scorecard.battingTeam.name}: {currentInnings.totalRuns}/{currentInnings.totalWickets} in{' '}
              {formatOvers(currentInnings.legalBalls)} overs.
              {currentInnings.inningsNumber === 1 && match.totalInnings === 2
                ? ` This will set a target of ${currentInnings.totalRuns + 1} for ${scorecard.bowlingTeam.name}.`
                : ' This will finalize the match result.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => setEndInningsModalOpen(false)}
            >
              Keep Scoring
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="flex-1"
              onClick={async () => {
                await endInnings(match.id, currentInnings.id);
                setEndInningsModalOpen(false);
              }}
            >
              Confirm End Innings
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Live Full Scorecard Modal */}
      <Dialog open={scorecardModalOpen} onOpenChange={setScorecardModalOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Live Scorecard</DialogTitle>
            <DialogDescription>
              Calculated directly from ball-by-ball delivery records.
            </DialogDescription>
          </DialogHeader>
          <ScorecardView match={match} />
        </DialogContent>
      </Dialog>

      {/* Admin Assign Match Scorer Modal */}
      {isAdmin && (
        <Dialog open={scorerModalOpen} onOpenChange={setScorerModalOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Assign Match Scorer</DialogTitle>
              <DialogDescription>
                Choose who can score this match live. All other players remain spectators.
              </DialogDescription>
            </DialogHeader>
            <ScorerAssignmentCard match={match} />
          </DialogContent>
        </Dialog>
      )}

      {/* Mid-Match Tactical Change of Batter (Without Out) */}
      <Dialog open={changeBatterOpen} onOpenChange={setChangeBatterOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Change Batter</DialogTitle>
            <DialogDescription>Swap active batter without wicket.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5 pt-1">
            <div>
              <Label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Leaving Crease
              </Label>
              <div className="grid grid-cols-2 gap-2 mt-1.5">
                <button
                  type="button"
                  disabled={!striker}
                  onClick={() => setChangeSlot('striker')}
                  className={cn(
                    'rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all cursor-pointer',
                    changeSlot === 'striker'
                      ? 'border-2 border-amber-500 bg-amber-50/80 text-amber-950'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block rounded px-1.5 py-0.5 text-[9px] font-bold uppercase',
                      changeSlot === 'striker'
                        ? 'bg-amber-600 text-white'
                        : 'bg-zinc-100 text-zinc-500'
                    )}
                  >
                    Striker
                  </span>
                  <p className="mt-1 truncate font-bold text-black">
                    {striker?.displayName ?? 'None'}
                  </p>
                </button>
                <button
                  type="button"
                  disabled={!nonStriker}
                  onClick={() => setChangeSlot('non_striker')}
                  className={cn(
                    'rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all cursor-pointer disabled:opacity-40',
                    changeSlot === 'non_striker'
                      ? 'border-2 border-amber-500 bg-amber-50/80 text-amber-950'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block rounded px-1.5 py-0.5 text-[9px] font-bold uppercase',
                      changeSlot === 'non_striker'
                        ? 'bg-amber-600 text-white'
                        : 'bg-zinc-100 text-zinc-500'
                    )}
                  >
                    Non-Striker
                  </span>
                  <p className="mt-1 truncate font-bold text-black">
                    {nonStriker?.displayName ?? 'None'}
                  </p>
                </button>
              </div>
            </div>

            <div>
              <Label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Incoming Batter
              </Label>
              <div className="space-y-1.5 mt-1.5 max-h-52 overflow-y-auto pr-0.5">
                {availableNextBatters.map((tp) => {
                  const prevLine = scorecard.batters.find((b) => b.teamPlayerId === tp.id);
                  const isSelected = replacementBatterId === tp.id;
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => setReplacementBatterId(tp.id)}
                      className={cn(
                        'w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer',
                        isSelected
                          ? 'border-2 border-emerald-500 bg-emerald-50/80 text-emerald-950'
                          : 'border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50'
                      )}
                    >
                      <span className="truncate font-bold">{tp.displayName}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={cn(
                            'text-[10px] tabular-nums',
                            isSelected ? 'text-emerald-800 font-semibold' : 'text-zinc-500'
                          )}
                        >
                          {prevLine
                            ? `${prevLine.runs}(${prevLine.balls})`
                            : 'Ready'}
                        </span>
                        {isSelected && (
                          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => setChangeBatterOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="flex-1"
                disabled={!replacementBatterId}
                onClick={async () => {
                  if (!replacementBatterId) return;
                  try {
                    await changeBatter(match.id, currentInnings.id, {
                      slot: changeSlot,
                      inBatterId: replacementBatterId,
                    });
                    setChangeBatterOpen(false);
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : 'Failed to swap batter.');
                    setChangeBatterOpen(false);
                  }
                }}
              >
                Swap Batter
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Latest Deliveries Drawer / Modal */}
      <Dialog open={latestDeliveriesOpen} onOpenChange={setLatestDeliveriesOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between pr-6">
              <span>Latest Deliveries</span>
              <Badge variant="sky">{innDeliveries.length} balls</Badge>
            </DialogTitle>
            <DialogDescription>
              Tap Edit on any ball to correct it.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[60dvh] overflow-y-auto space-y-1.5 pr-0.5">
            {[...innDeliveries].reverse().map((d) => {
              const st = tpMap.get(d.strikerId)?.displayName ?? 'Batter';
              const bw = tpMap.get(d.bowlerId)?.displayName ?? 'Bowler';
              const shotLabel =
                d.shotDirection && d.shotDirection !== 'skip'
                  ? SHOT_DIRECTIONS.find((s) => s.id === d.shotDirection)?.label
                  : null;
              return (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 text-xs rounded-xl bg-zinc-50 border border-zinc-200 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-zinc-500">
                        {d.overNumber}.{d.ballNumber}
                      </span>
                      <span className="text-black font-semibold truncate">
                        {bw} → {st}
                      </span>
                    </div>
                    {shotLabel && (
                      <p className="text-[10px] text-zinc-500 mt-0.5">{shotLabel}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={cn(
                        'h-6 min-w-6 px-2 rounded-full border text-[11px] font-bold tabular-nums inline-flex items-center justify-center',
                        d.isWicket
                          ? 'border-red-300 bg-red-50 text-red-700'
                          : d.isBoundarySix
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : d.isBoundaryFour
                              ? 'border-sky-300 bg-sky-50 text-sky-900'
                              : d.extraType
                                ? 'border-amber-200 bg-amber-50 text-amber-900'
                                : 'border-zinc-200 bg-white text-zinc-800'
                      )}
                    >
                      {deliveryChipLabel(d)}
                    </span>
                    {canScore && canEditDeliveries && (
                      <button
                        type="button"
                        onClick={() => {
                          setLatestDeliveriesOpen(false);
                          setEditingTarget(d);
                        }}
                        className="h-7 w-7 rounded-lg border border-amber-200 bg-amber-50 flex items-center justify-center text-amber-700 hover:bg-amber-100 cursor-pointer"
                        title="Edit delivery"
                        aria-label={`Edit delivery ${d.overNumber}.${d.ballNumber}`}
                      >
                        <Edit3 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Super Over Setup Modal (for Tied Matches) */}
      <SuperOverModal
        open={superOverModalOpen}
        onOpenChange={setSuperOverModalOpen}
        match={match}
        onConfirm={async (config) => {
          await startSuperOver(match.id, config);
        }}
      />
    </div>
  );
}
