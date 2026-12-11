'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  CheckCircle2,
  Crown,
  Play,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Users,
  Coins,
  Lock,
  UserCog,
} from 'lucide-react';
import type {
  GuestPlayer,
  Innings,
  MatchRecord,
  MatchRules,
  RegisteredPlayer,
  Team,
  TeamPlayer,
} from '@/types/cricket';
import {
  canManageMatches,
  getMatchScorerNames,
  resolveConfiguredDefaultScorers,
} from '@/lib/cricket/permissions';
import {
  evaluateAttendeesForBalancing,
  generateBalancedTeams,
} from '@/lib/cricket/teamBalancer';
import {
  deleteMatchSetupDraft,
  loadMatchSetupDraft,
  saveMatchSetupDraft,
  type MatchSetupStepId,
} from '@/lib/storage/dexieDb';
import { cn, generateId, nextUidNumber, normalizePhone } from '@/lib/utils';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { PlayerSelectorPanel } from '@/components/players/PlayerSelectorPanel';
import {
  MatchRulesConfigurator,
  MatchRulesSummaryCard,
} from '@/components/rules/MatchRulesConfigurator';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type SetupStep = MatchSetupStepId;

const STEPS: Array<{ id: SetupStep; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'players', label: '1. Players', icon: Users },
  { id: 'teams', label: '2. Teams', icon: ArrowLeftRight },
  { id: 'toss_rules', label: '3. Toss & Rules', icon: SlidersHorizontal },
  { id: 'confirm', label: '4. Confirm', icon: CheckCircle2 },
];

export function MatchSetupWizard({ match }: { match: MatchRecord }) {
  const router = useRouter();
  const {
    state,
    activeProfile,
    scorerConfig,
    fetchServerRoster,
    commitMatchSetupStep,
  } = useAppStore();

  const configuredScorersSummary = useMemo(() => {
    const names = getMatchScorerNames(match);
    if (names.length > 0) return names.join(', ');
    const resolved = resolveConfiguredDefaultScorers({
      scorerConfig,
      profiles: state.profiles,
      players: state.players,
    });
    return resolved.ok ? resolved.assignedScorers.map((s) => s.name).join(', ') : 'Admin Config Required';
  }, [match, scorerConfig, state.profiles, state.players]);

  const isAdmin = canManageMatches(activeProfile);

  const [step, setStep] = useState<SetupStep>('players');
  const [draftMatch, setDraftMatch] = useState<MatchRecord>(match);
  const [pendingGuests, setPendingGuests] = useState<GuestPlayer[]>([]);
  const [cachedPlayers, setCachedPlayers] = useState<RegisteredPlayer[]>(state.players);
  const [cachedGuestPlayers, setCachedGuestPlayers] = useState<GuestPlayer[]>(state.guestPlayers);
  const [rosterCachedAt, setRosterCachedAt] = useState<string>('');
  const [loadingRoster, setLoadingRoster] = useState(false);

  const [teamAName, setTeamAName] = useState(match.teams.find((t) => t.side === 'A')?.name ?? 'Team A');
  const [teamBName, setTeamBName] = useState(match.teams.find((t) => t.side === 'B')?.name ?? 'Team B');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const initializedRef = useRef(false);

  // Opening lineup modal when pressing "Start Match"
  const [openersModal, setOpenersModal] = useState(false);
  const [strikerId, setStrikerId] = useState('');
  const [nonStrikerId, setNonStrikerId] = useState('');
  const [bowlerId, setBowlerId] = useState('');

  const persistDraftLocally = useCallback(
    (
      nextMatch: MatchRecord,
      nextPendingGuests: GuestPlayer[],
      nextStep: SetupStep,
      nextPlayers?: RegisteredPlayer[],
      nextGuests?: GuestPlayer[],
      nextCachedAt?: string
    ) => {
      const playersList = nextPlayers ?? cachedPlayers;
      const guestsList = nextGuests ?? cachedGuestPlayers;
      const cachedAt = nextCachedAt ?? rosterCachedAt;
      void saveMatchSetupDraft({
        matchId: match.id,
        step: nextStep,
        cachedPlayers: playersList,
        cachedGuestPlayers: guestsList,
        cachedRosterAt: cachedAt,
        draftMatch: nextMatch,
        pendingGuests: nextPendingGuests,
        updatedAt: new Date().toISOString(),
      });
    },
    [match.id, cachedPlayers, cachedGuestPlayers, rosterCachedAt]
  );

  // Initialize from IndexedDB draft (if present) and fetch server roster once when entering Page 1
  useEffect(() => {
    if (!isAdmin || initializedRef.current) return;
    initializedRef.current = true;

    let cancelled = false;
    (async () => {
      const existingDraft = await loadMatchSetupDraft(match.id);
      if (cancelled) return;

      let activeMatch = match;
      let activeStep: SetupStep = 'players';
      let activePendingGuests: GuestPlayer[] = [];
      let activePlayers = state.players;
      let activeGuests = state.guestPlayers;
      let activeCachedAt = '';

      if (existingDraft) {
        activeMatch = existingDraft.draftMatch;
        activeStep = existingDraft.step;
        activePendingGuests = existingDraft.pendingGuests ?? [];
        if (existingDraft.cachedPlayers?.length > 0) {
          activePlayers = existingDraft.cachedPlayers;
        }
        if (existingDraft.cachedGuestPlayers?.length > 0) {
          activeGuests = existingDraft.cachedGuestPlayers;
        }
        activeCachedAt = existingDraft.cachedRosterAt ?? '';

        setDraftMatch(activeMatch);
        setStep(activeStep);
        setPendingGuests(activePendingGuests);
        setCachedPlayers(activePlayers);
        setCachedGuestPlayers(activeGuests);
        setRosterCachedAt(activeCachedAt);
        setTeamAName(activeMatch.teams.find((t) => t.side === 'A')?.name ?? 'Team A');
        setTeamBName(activeMatch.teams.find((t) => t.side === 'B')?.name ?? 'Team B');
      }

      // Fetch registered player list from server when entering Page 1 (once per session if not cached)
      if (!activeCachedAt) {
        setLoadingRoster(true);
        try {
          const roster = await fetchServerRoster();
          if (cancelled) return;
          const nowIso = new Date().toISOString();
          // Merge any locally pending guests so they are not lost
          const mergedGuests = [...roster.guestPlayers];
          for (const pg of activePendingGuests) {
            if (!mergedGuests.some((g) => g.id === pg.id)) {
              mergedGuests.unshift(pg);
            }
          }
          setCachedPlayers(roster.players);
          setCachedGuestPlayers(mergedGuests);
          setRosterCachedAt(nowIso);
          await saveMatchSetupDraft({
            matchId: match.id,
            step: activeStep,
            cachedPlayers: roster.players,
            cachedGuestPlayers: mergedGuests,
            cachedRosterAt: nowIso,
            draftMatch: activeMatch,
            pendingGuests: activePendingGuests,
            updatedAt: nowIso,
          });
        } catch {
          // Fallback to already loaded store players if offline/transient failure
        } finally {
          if (!cancelled) setLoadingRoster(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAdmin, match, fetchServerRoster, state.players, state.guestPlayers]);

  const activeMatchView = isAdmin ? draftMatch : match;
  const teamA = activeMatchView.teams.find((t) => t.side === 'A')!;
  const teamB = activeMatchView.teams.find((t) => t.side === 'B')!;

  const teamAPlayers = useMemo(
    () => activeMatchView.teamPlayers.filter((tp) => tp.teamId === teamA.id),
    [activeMatchView.teamPlayers, teamA.id]
  );
  const teamBPlayers = useMemo(
    () => activeMatchView.teamPlayers.filter((tp) => tp.teamId === teamB.id),
    [activeMatchView.teamPlayers, teamB.id]
  );

  const playerMap = useMemo(
    () => new Map(cachedPlayers.map((p) => [p.id, p])),
    [cachedPlayers]
  );
  const guestMap = useMemo(
    () => new Map(cachedGuestPlayers.map((g) => [g.id, g])),
    [cachedGuestPlayers]
  );

  const unassignedAttendance = useMemo(() => {
    const assigned = new Set(activeMatchView.teamPlayers.map((tp) => tp.attendanceId));
    return activeMatchView.attendance.filter((a) => !assigned.has(a.id));
  }, [activeMatchView.attendance, activeMatchView.teamPlayers]);

  const registeredCount = activeMatchView.attendance.filter((a) => a.playerId !== null).length;
  const guestCount = activeMatchView.attendance.filter((a) => a.guestPlayerId !== null).length;

  const getAttendanceName = (attId: string) => {
    const att = activeMatchView.attendance.find((a) => a.id === attId);
    if (!att) return 'Player';
    if (att.playerId) return playerMap.get(att.playerId)?.fullName ?? 'Player';
    if (att.guestPlayerId) return `${guestMap.get(att.guestPlayerId)?.fullName ?? 'Guest'} (G)`;
    return 'Player';
  };

  const evaluatedAttendees = useMemo(
    () =>
      evaluateAttendeesForBalancing(
        activeMatchView.attendance,
        cachedPlayers,
        cachedGuestPlayers,
        state.matches
      ),
    [activeMatchView.attendance, cachedPlayers, cachedGuestPlayers, state.matches]
  );

  const evalByAttId = useMemo(
    () => new Map(evaluatedAttendees.map((e) => [e.attendanceId, e])),
    [evaluatedAttendees]
  );

  const teamBalanceStats = useMemo(() => {
    const avg = (ids: string[]) => {
      if (ids.length === 0) return 0;
      const sum = ids.reduce((s, id) => s + (evalByAttId.get(id)?.rating ?? 50), 0);
      return Number((sum / ids.length).toFixed(1));
    };
    return {
      teamAAvg: avg(teamAPlayers.map((p) => p.attendanceId)),
      teamBAvg: avg(teamBPlayers.map((p) => p.attendanceId)),
    };
  }, [evalByAttId, teamAPlayers, teamBPlayers]);

  // Purely local team assignment builder (zero server requests)
  const buildTeamsLocally = useCallback(
    (
      baseMatch: MatchRecord,
      params: {
        teamAName: string;
        teamBName: string;
        teamAAttendanceIds: string[];
        teamBAttendanceIds: string[];
      }
    ): MatchRecord => {
      const tA = baseMatch.teams.find((t) => t.side === 'A')!;
      const tB = baseMatch.teams.find((t) => t.side === 'B')!;
      const attById = new Map(baseMatch.attendance.map((a) => [a.id, a]));
      const prevTpByAttId = new Map(baseMatch.teamPlayers.map((tp) => [tp.attendanceId, tp]));

      const buildTp = (attId: string, teamId: string, idx: number): TeamPlayer | null => {
        const att = attById.get(attId);
        if (!att) return null;
        const prevTp = prevTpByAttId.get(attId);
        const reg = att.playerId ? playerMap.get(att.playerId) : undefined;
        const guest = att.guestPlayerId ? guestMap.get(att.guestPlayerId) : undefined;
        const displayName = reg?.fullName ?? guest?.fullName ?? 'Player';
        const uidLabel = reg?.playerUid ?? guest?.guestUid ?? 'PLY';
        const keepCaptain = Boolean(prevTp && prevTp.teamId === teamId && prevTp.isCaptain);

        return {
          id: prevTp?.id ?? generateId(),
          matchId: baseMatch.id,
          teamId,
          attendanceId: attId,
          playerId: att.playerId,
          guestPlayerId: att.guestPlayerId,
          isGuest: Boolean(att.guestPlayerId),
          uidLabel,
          displayName,
          isCaptain: keepCaptain,
          battingOrder: idx + 1,
        };
      };

      const tpA = params.teamAAttendanceIds
        .map((id, idx) => buildTp(id, tA.id, idx))
        .filter((x): x is TeamPlayer => x !== null);
      const tpB = params.teamBAttendanceIds
        .map((id, idx) => buildTp(id, tB.id, idx))
        .filter((x): x is TeamPlayer => x !== null);

      const capA = tpA.find((tp) => tp.isCaptain)?.id ?? null;
      const capB = tpB.find((tp) => tp.isCaptain)?.id ?? null;

      const nextTeams: Team[] = baseMatch.teams.map((t) => {
        if (t.id === tA.id) {
          return {
            ...t,
            name: params.teamAName.trim() || 'Team A',
            shortName: (params.teamAName.trim() || 'TMA').slice(0, 4).toUpperCase(),
            captainTeamPlayerId: capA,
          };
        }
        return {
          ...t,
          name: params.teamBName.trim() || 'Team B',
          shortName: (params.teamBName.trim() || 'TMB').slice(0, 4).toUpperCase(),
          captainTeamPlayerId: capB,
        };
      });

      return {
        ...baseMatch,
        teams: nextTeams,
        teamPlayers: [...tpA, ...tpB],
      };
    },
    [playerMap, guestMap]
  );

  // Page 1: Local attendance toggle (zero server requests)
  const handleLocalTogglePlayer = async (target: { playerId?: string; guestPlayerId?: string }) => {
    setError(null);
    const existing = draftMatch.attendance.find(
      (a) =>
        (target.playerId && a.playerId === target.playerId) ||
        (target.guestPlayerId && a.guestPlayerId === target.guestPlayerId)
    );

    let nextMatch: MatchRecord;
    if (existing) {
      nextMatch = {
        ...draftMatch,
        attendance: draftMatch.attendance.filter((a) => a.id !== existing.id),
        teamPlayers: draftMatch.teamPlayers.filter((tp) => tp.attendanceId !== existing.id),
      };
    } else {
      const newAtt = {
        id: generateId(),
        matchId: draftMatch.id,
        playerId: target.playerId ?? null,
        guestPlayerId: target.guestPlayerId ?? null,
        isAvailable: true,
        checkedInAt: new Date().toISOString(),
      };
      nextMatch = {
        ...draftMatch,
        attendance: [...draftMatch.attendance, newAtt],
      };
    }
    setDraftMatch(nextMatch);
    persistDraftLocally(nextMatch, pendingGuests, step);
  };

  // Page 1: Local guest player entry (zero server requests)
  const handleLocalAddGuest = async (input: {
    fullName: string;
    phone?: string;
    email?: string;
  }): Promise<{ guest: GuestPlayer; deduplicated: boolean }> => {
    const cleanName = input.fullName.trim();
    const normPhone = input.phone?.trim() ? normalizePhone(input.phone) : null;
    const cleanEmail = input.email?.trim() || null;

    if (normPhone) {
      const existingReg = cachedPlayers.find(
        (p) => !p.isArchived && p.phone && normalizePhone(p.phone) === normPhone
      );
      if (existingReg) {
        throw new Error(
          `${existingReg.fullName} (${existingReg.playerUid}) is already registered with this mobile number. Select them from Registered Players.`
        );
      }
    }

    const existingGuest = cachedGuestPlayers.find(
      (g) =>
        !g.linkedPlayerId &&
        ((normPhone && g.phone && normalizePhone(g.phone) === normPhone) ||
          (g.createdForMatchId === draftMatch.id &&
            g.fullName.toLowerCase() === cleanName.toLowerCase()))
    );

    if (existingGuest) {
      const alreadyCheckedIn = draftMatch.attendance.some(
        (a) => a.guestPlayerId === existingGuest.id
      );
      if (!alreadyCheckedIn) {
        await handleLocalTogglePlayer({ guestPlayerId: existingGuest.id });
      }
      return { guest: existingGuest, deduplicated: true };
    }

    const guestUid = nextUidNumber(
      cachedGuestPlayers.map((g) => g.guestUid),
      'GST-',
      101
    );
    const guest: GuestPlayer = {
      id: generateId(),
      guestUid,
      fullName: cleanName,
      phone: normPhone,
      email: cleanEmail,
      createdForMatchId: draftMatch.id,
      linkedPlayerId: null,
      linkedAt: null,
      createdAt: new Date().toISOString(),
    };

    const att = {
      id: generateId(),
      matchId: draftMatch.id,
      playerId: null,
      guestPlayerId: guest.id,
      isAvailable: true,
      checkedInAt: new Date().toISOString(),
    };

    const nextMatch: MatchRecord = {
      ...draftMatch,
      attendance: [...draftMatch.attendance, att],
    };
    const nextPending = [guest, ...pendingGuests];
    const nextGuests = [guest, ...cachedGuestPlayers];

    setDraftMatch(nextMatch);
    setPendingGuests(nextPending);
    setCachedGuestPlayers(nextGuests);
    persistDraftLocally(nextMatch, nextPending, step, cachedPlayers, nextGuests);

    return { guest, deduplicated: false };
  };

  // Page 2: Local team operations (zero server requests)
  const handleAutoBalance = () => {
    setError(null);
    if (draftMatch.attendance.length < 2) {
      setError('Select at least 2 available players first.');
      return;
    }
    const balanced = generateBalancedTeams(evaluatedAttendees);
    const nextMatch = buildTeamsLocally(draftMatch, {
      teamAName,
      teamBName,
      teamAAttendanceIds: balanced.teamAAttendanceIds,
      teamBAttendanceIds: balanced.teamBAttendanceIds,
    });
    setDraftMatch(nextMatch);
    persistDraftLocally(nextMatch, pendingGuests, step);
  };

  const handleRandomSplit = () => {
    setError(null);
    if (draftMatch.attendance.length < 2) {
      setError('Select at least 2 available players first.');
      return;
    }
    const shuffled = [...draftMatch.attendance].sort(() => Math.random() - 0.5);
    const mid = Math.ceil(shuffled.length / 2);
    const nextMatch = buildTeamsLocally(draftMatch, {
      teamAName,
      teamBName,
      teamAAttendanceIds: shuffled.slice(0, mid).map((a) => a.id),
      teamBAttendanceIds: shuffled.slice(mid).map((a) => a.id),
    });
    setDraftMatch(nextMatch);
    persistDraftLocally(nextMatch, pendingGuests, step);
  };

  const moveAttendanceToTeam = (attendanceId: string, targetSide: 'A' | 'B') => {
    const curA = teamAPlayers.map((tp) => tp.attendanceId).filter((id) => id !== attendanceId);
    const curB = teamBPlayers.map((tp) => tp.attendanceId).filter((id) => id !== attendanceId);
    if (targetSide === 'A') curA.push(attendanceId);
    else curB.push(attendanceId);

    const nextMatch = buildTeamsLocally(draftMatch, {
      teamAName,
      teamBName,
      teamAAttendanceIds: curA,
      teamBAttendanceIds: curB,
    });
    setDraftMatch(nextMatch);
    persistDraftLocally(nextMatch, pendingGuests, step);
  };

  const handleSetTeamCaptain = (teamId: string, teamPlayerId: string) => {
    const member = draftMatch.teamPlayers.find(
      (tp) => tp.id === teamPlayerId && tp.teamId === teamId
    );
    if (!member) {
      setError('Captain must belong to the selected team.');
      return;
    }
    const nextMatch: MatchRecord = {
      ...draftMatch,
      teams: draftMatch.teams.map((t) =>
        t.id === teamId ? { ...t, captainTeamPlayerId: teamPlayerId } : t
      ),
      teamPlayers: draftMatch.teamPlayers.map((tp) =>
        tp.teamId === teamId ? { ...tp, isCaptain: tp.id === teamPlayerId } : tp
      ),
    };
    setDraftMatch(nextMatch);
    persistDraftLocally(nextMatch, pendingGuests, step);
  };

  const handleTeamNameChange = (side: 'A' | 'B', value: string) => {
    if (side === 'A') setTeamAName(value);
    else setTeamBName(value);

    const nextMatch: MatchRecord = {
      ...draftMatch,
      teams: draftMatch.teams.map((t) =>
        t.side === side
          ? {
              ...t,
              name: value.trim() || (side === 'A' ? 'Team A' : 'Team B'),
              shortName: (value.trim() || (side === 'A' ? 'TMA' : 'TMB')).slice(0, 4).toUpperCase(),
            }
          : t
      ),
    };
    setDraftMatch(nextMatch);
    persistDraftLocally(nextMatch, pendingGuests, step);
  };

  // Page 3: Local toss & rules operations (zero server requests)
  const handleLocalSetToss = (params: { tossWinnerTeamId: string; tossDecision: 'bat' | 'bowl' }) => {
    const nextMatch: MatchRecord = {
      ...draftMatch,
      tossWinnerTeamId: params.tossWinnerTeamId,
      tossDecision: params.tossDecision,
    };
    setDraftMatch(nextMatch);
    persistDraftLocally(nextMatch, pendingGuests, step);
  };

  const handleLocalRulesChange = (nextRules: MatchRules) => {
    const nextMatch: MatchRecord = {
      ...draftMatch,
      oversPerInnings: nextRules.maxOvers,
      rules: nextRules,
    };
    setDraftMatch(nextMatch);
    persistDraftLocally(nextMatch, pendingGuests, step);
  };

  // Determine batting/bowling teams for 1st innings from toss
  const firstInningsTeams = useMemo(() => {
    if (activeMatchView.tossWinnerTeamId && activeMatchView.tossDecision) {
      const winner = activeMatchView.tossWinnerTeamId;
      const other = winner === teamA.id ? teamB.id : teamA.id;
      return activeMatchView.tossDecision === 'bat'
        ? { battingTeamId: winner, bowlingTeamId: other }
        : { battingTeamId: other, bowlingTeamId: winner };
    }
    return { battingTeamId: teamA.id, bowlingTeamId: teamB.id };
  }, [activeMatchView.tossWinnerTeamId, activeMatchView.tossDecision, teamA.id, teamB.id]);

  const firstBatSquad = activeMatchView.teamPlayers.filter(
    (tp) => tp.teamId === firstInningsTeams.battingTeamId
  );
  const firstBowlSquad = activeMatchView.teamPlayers.filter(
    (tp) => tp.teamId === firstInningsTeams.bowlingTeamId
  );

  const openStartDialog = () => {
    setError(null);
    if (teamAPlayers.length < 2 || teamBPlayers.length < 1) {
      setError('Assign players to both teams (at least 2 batters & 1 bowler) before starting.');
      return;
    }
    setStrikerId(firstBatSquad[0]?.id ?? '');
    setNonStrikerId(firstBatSquad[1]?.id ?? '');
    setBowlerId(firstBowlSquad[0]?.id ?? '');
    setOpenersModal(true);
  };

  // Page 4 Final Action: Create/Confirm Match (ONE batched server request)
  const handleConfirmStartMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!strikerId || !nonStrikerId || !bowlerId || strikerId === nonStrikerId) {
      setError('Select two different opening batters and an opening bowler.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const inn1: Innings = {
        id: generateId(),
        matchId: draftMatch.id,
        inningsNumber: 1,
        battingTeamId: firstInningsTeams.battingTeamId,
        bowlingTeamId: firstInningsTeams.bowlingTeamId,
        targetRuns: null,
        status: 'in_progress',
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
        extrasTotal: 0,
        openingStrikerId: strikerId,
        openingNonStrikerId: nonStrikerId,
        openingBowlerId: bowlerId,
        currentStrikerId: strikerId,
        currentNonStrikerId: nonStrikerId,
        currentBowlerId: bowlerId,
        freeHitActive: false,
        consecutiveWides: 0,
        startedAt: now,
        completedAt: null,
      };

      const finalMatch: MatchRecord = {
        ...draftMatch,
        status: 'live',
        currentInningsNumber: 1,
        startedAt: now,
        rules: { ...draftMatch.rules, rulesConfirmed: true },
        innings: [inn1],
      };

      const confirmed = await commitMatchSetupStep({ match: finalMatch });
      await deleteMatchSetupDraft(draftMatch.id);
      setOpenersModal(false);
      router.push(`/matches/${confirmed.match.id}/score`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start match. Please retry.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!canManageMatches(activeProfile)) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 flex items-start gap-2.5">
          <Lock className="h-4 w-4 text-zinc-500 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-black">Match Setup in Progress (Admin Controlled)</p>
            <p className="text-zinc-700 mt-0.5">
              Only Admin can select squads, set rules, assign team scorers, and start this match.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { team: teamA, players: teamAPlayers },
            { team: teamB, players: teamBPlayers },
          ].map(({ team, players }) => (
            <div
              key={team.id}
              className="rounded-2xl border border-zinc-200 bg-white p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-black">{team.name}</h4>
                <Badge variant="secondary">{players.length} players</Badge>
              </div>
              {players.length === 0 ? (
                <p className="text-xs text-zinc-500">Teams not assigned yet.</p>
              ) : (
                <ul className="space-y-1 text-xs text-zinc-700">
                  {players.map((p) => (
                    <li key={p.id} className="flex items-center justify-between">
                      <span>
                        {p.displayName}
                        {p.isCaptain && (
                          <span className="ml-1.5 text-black font-bold">(Captain)</span>
                        )}
                      </span>
                      {p.isGuest && (
                        <Badge variant="amber" className="text-[9px] px-1.5 py-0">
                          Guest
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-zinc-600">
            <UserCog className="h-3.5 w-3.5 text-indigo-600" />
            <span>Configured Scorer:</span>
          </span>
          <strong className="text-black">{configuredScorersSummary}</strong>
        </div>
        <MatchRulesSummaryCard rules={match.rules} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stepper Bar */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-zinc-200 bg-white p-1.5">
        {STEPS.map((s) => {
          const Icon = s.icon;
          const active = step === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setError(null);
                setStep(s.id);
              }}
              className={cn(
                'flex flex-col sm:flex-row items-center justify-center gap-1 rounded-xl py-2 px-1.5 text-[11px] font-semibold transition-colors cursor-pointer',
                active
                  ? 'bg-black text-white'
                  : 'text-zinc-500 hover:text-zinc-800'
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{s.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600">
          {error}
        </div>
      )}

      {/* STEP 1: PLAYERS & GUESTS */}
      {step === 'players' && (
        <div className="space-y-4">
          {loadingRoster && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-100 px-3 py-2 text-[11px] text-zinc-500">
              Syncing latest player roster…
            </div>
          )}
          <PlayerSelectorPanel
            players={cachedPlayers}
            guestPlayers={cachedGuestPlayers}
            attendance={draftMatch.attendance}
            onTogglePlayer={handleLocalTogglePlayer}
            onAddGuest={handleLocalAddGuest}
          />
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={submitting}
            onClick={async () => {
              if (submittingRef.current) return;
              setError(null);
              if (draftMatch.attendance.length < 3) {
                setError('Select at least 3 players before assigning teams.');
                return;
              }
              let nextMatch = draftMatch;
              if (nextMatch.teamPlayers.length === 0) {
                const balanced = generateBalancedTeams(evaluatedAttendees);
                nextMatch = buildTeamsLocally(nextMatch, {
                  teamAName,
                  teamBName,
                  teamAAttendanceIds: balanced.teamAAttendanceIds,
                  teamBAttendanceIds: balanced.teamBAttendanceIds,
                });
              }

              submittingRef.current = true;
              setSubmitting(true);
              try {
                const confirmed = await commitMatchSetupStep({
                  match: nextMatch,
                  newGuests: pendingGuests,
                });
                const mergedGuests = [...cachedGuestPlayers];
                for (const cg of confirmed.guests) {
                  const idx = mergedGuests.findIndex((g) => g.id === cg.id);
                  if (idx >= 0) mergedGuests[idx] = cg;
                  else mergedGuests.unshift(cg);
                }
                setDraftMatch(confirmed.match);
                setPendingGuests([]);
                setCachedGuestPlayers(mergedGuests);
                setStep('teams');
                persistDraftLocally(
                  confirmed.match,
                  [],
                  'teams',
                  cachedPlayers,
                  mergedGuests
                );
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : 'Failed to save players. Your local selections are preserved — please retry.'
                );
              } finally {
                submittingRef.current = false;
                setSubmitting(false);
              }
            }}
          >
            {submitting
              ? 'Saving Players…'
              : `Continue to Teams (${draftMatch.attendance.length} selected)`}
          </Button>
        </div>
      )}

      {/* STEP 2: TEAMS & CAPTAINS */}
      {step === 'teams' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={handleAutoBalance}>
              <Sparkles className="h-4 w-4 text-zinc-700" /> Auto-Balance Teams
            </Button>
            <Button type="button" variant="outline" className="flex-1" onClick={handleRandomSplit}>
              <Shuffle className="h-4 w-4" /> Random Split
            </Button>
          </div>

          {teamAPlayers.length > 0 && teamBPlayers.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-100 px-3.5 py-2.5 flex items-center justify-between text-xs">
              <div>
                <span className="text-zinc-500">{teamAName}: </span>
                <strong className="text-black tabular-nums">
                  {teamBalanceStats.teamAAvg}/100
                </strong>
              </div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-9500">
                Smart Balance (New = 50)
              </span>
              <div>
                <span className="text-zinc-500">{teamBName}: </span>
                <strong className="text-zinc-800 tabular-nums">
                  {teamBalanceStats.teamBAvg}/100
                </strong>
              </div>
            </div>
          )}

          {unassignedAttendance.length > 0 && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 space-y-2">
              <p className="text-xs font-semibold text-zinc-800">
                Unassigned Players ({unassignedAttendance.length})
              </p>
              <div className="space-y-1.5">
                {unassignedAttendance.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2"
                  >
                    <span className="text-xs font-medium text-zinc-900 truncate">
                      {getAttendanceName(att.id)}
                    </span>
                    <div className="flex gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => moveAttendanceToTeam(att.id, 'A')}
                      >
                        + {teamAName.slice(0, 6)}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => moveAttendanceToTeam(att.id, 'B')}
                      >
                        + {teamBName.slice(0, 6)}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              {
                side: 'A' as const,
                team: teamA,
                name: teamAName,
                setName: setTeamAName,
                players: teamAPlayers,
                otherLabel: teamBName,
              },
              {
                side: 'B' as const,
                team: teamB,
                name: teamBName,
                setName: setTeamBName,
                players: teamBPlayers,
                otherLabel: teamAName,
              },
            ].map((col) => (
              <div
                key={col.side}
                className="rounded-2xl border border-zinc-200 bg-white p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <Input
                    value={col.name}
                    onChange={(e) => handleTeamNameChange(col.side, e.target.value)}
                    className="h-9 font-semibold"
                    aria-label={`Team ${col.side} name`}
                  />
                  <Badge variant={col.side === 'A' ? 'default' : 'secondary'}>
                    {col.players.length} players
                  </Badge>
                </div>

                {col.players.length === 0 ? (
                  <p className="text-xs text-zinc-9500 py-4 text-center">No players in {col.name} yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {col.players.map((tp) => {
                      const ev = evalByAttId.get(tp.attendanceId);
                      return (
                      <div
                        key={tp.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-zinc-900 truncate">
                              {tp.displayName}
                            </span>
                            {tp.isCaptain && (
                              <Badge className="text-[10px] px-1.5 py-0 gap-0.5">
                                <Crown className="h-2.5 w-2.5" /> C
                              </Badge>
                            )}
                            {tp.isGuest && (
                              <Badge variant="amber" className="text-[10px] px-1.5 py-0">
                                G
                              </Badge>
                            )}
                          </div>
                          {ev && (
                            <p className="text-[10px] text-zinc-500 tabular-nums">
                              {ev.role} • Rating {ev.rating}/100
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSetTeamCaptain(col.team.id, tp.id)}
                            className={cn(
                              'h-7 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer',
                              tp.isCaptain
                                ? 'border-black bg-black text-white'
                                : 'border-zinc-200 bg-zinc-100 text-zinc-500 hover:text-zinc-800'
                            )}
                            title="Make Captain"
                          >
                            {tp.isCaptain ? 'Capt' : 'Set C'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              moveAttendanceToTeam(
                                tp.attendanceId,
                                col.side === 'A' ? 'B' : 'A'
                              )
                            }
                            className="h-7 px-2 rounded-lg border border-zinc-200 bg-zinc-100 text-[11px] text-zinc-700 hover:text-black cursor-pointer"
                            title={`Move to ${col.otherLabel}`}
                          >
                            → {col.side === 'A' ? 'B' : 'A'}
                          </button>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStep('players');
                persistDraftLocally(draftMatch, pendingGuests, 'players');
              }}
            >
              Back
            </Button>
            <Button
              type="button"
              size="lg"
              className="flex-1"
              disabled={submitting}
              onClick={async () => {
                if (submittingRef.current) return;
                setError(null);
                if (teamAPlayers.length < 2 || teamBPlayers.length < 1) {
                  setError('Both teams need players assigned before proceeding.');
                  return;
                }
                const nextMatch = buildTeamsLocally(draftMatch, {
                  teamAName,
                  teamBName,
                  teamAAttendanceIds: teamAPlayers.map((tp) => tp.attendanceId),
                  teamBAttendanceIds: teamBPlayers.map((tp) => tp.attendanceId),
                });

                submittingRef.current = true;
                setSubmitting(true);
                try {
                  const confirmed = await commitMatchSetupStep({ match: nextMatch });
                  setDraftMatch(confirmed.match);
                  setStep('toss_rules');
                  persistDraftLocally(confirmed.match, pendingGuests, 'toss_rules');
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Failed to save teams. Your local assignments are preserved — please retry.'
                  );
                } finally {
                  submittingRef.current = false;
                  setSubmitting(false);
                }
              }}
            >
              {submitting ? 'Saving Teams…' : 'Continue to Toss & Rules'}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: TOSS & MATCH RULE CONFIGURATION */}
      {step === 'toss_rules' && (
        <div className="space-y-4">
          {/* Toss Card */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-zinc-700" />
              <h3 className="text-sm font-semibold text-zinc-900">Toss Result</h3>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[teamA, teamB].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    handleLocalSetToss({
                      tossWinnerTeamId: t.id,
                      tossDecision: draftMatch.tossDecision ?? 'bat',
                    })
                  }
                  className={cn(
                    'h-11 rounded-xl border text-xs font-semibold cursor-pointer',
                    draftMatch.tossWinnerTeamId === t.id
                      ? 'border-black bg-black text-white'
                      : 'border-zinc-200 bg-white text-zinc-700'
                  )}
                >
                  {t.name} Won Toss
                </button>
              ))}
            </div>
            {draftMatch.tossWinnerTeamId && (
              <div className="grid grid-cols-2 gap-2">
                {(['bat', 'bowl'] as const).map((dec) => (
                  <button
                    key={dec}
                    type="button"
                    onClick={() =>
                      handleLocalSetToss({
                        tossWinnerTeamId: draftMatch.tossWinnerTeamId!,
                        tossDecision: dec,
                      })
                    }
                    className={cn(
                      'h-10 rounded-xl border text-xs font-semibold capitalize cursor-pointer',
                      draftMatch.tossDecision === dec
                        ? 'border-black bg-zinc-200 text-black'
                        : 'border-zinc-200 bg-white text-zinc-500'
                    )}
                  >
                    Elected to {dec}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Interactive Match Rules Checklist */}
          <MatchRulesConfigurator
            rules={draftMatch.rules}
            playersPerTeam={Math.max(
              teamAPlayers.length,
              teamBPlayers.length,
              draftMatch.playersPerTeam
            )}
            teamAName={teamA.name}
            teamBName={teamB.name}
            onChange={handleLocalRulesChange}
          />

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStep('teams');
                persistDraftLocally(draftMatch, pendingGuests, 'teams');
              }}
            >
              Back
            </Button>
            <Button
              type="button"
              size="lg"
              className="flex-1"
              disabled={submitting}
              onClick={async () => {
                if (submittingRef.current) return;
                setError(null);
                const nextMatch: MatchRecord = {
                  ...draftMatch,
                  oversPerInnings: draftMatch.rules.maxOvers,
                  rules: { ...draftMatch.rules, rulesConfirmed: true },
                };

                submittingRef.current = true;
                setSubmitting(true);
                try {
                  const confirmed = await commitMatchSetupStep({ match: nextMatch });
                  setDraftMatch(confirmed.match);
                  setStep('confirm');
                  persistDraftLocally(confirmed.match, pendingGuests, 'confirm');
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Failed to save toss and rules. Your local settings are preserved — please retry.'
                  );
                } finally {
                  submittingRef.current = false;
                  setSubmitting(false);
                }
              }}
            >
              {submitting ? 'Saving Toss & Rules…' : 'Review Match Confirmation'}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4: MATCH CONFIRMATION SCREEN */}
      {step === 'confirm' && (
        <div className="space-y-4">
          {/* Format & Attendance Stats */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div>
              <p className="text-[11px] text-zinc-500">Format</p>
              <p className="text-sm font-bold text-black">
                {draftMatch.format} ({draftMatch.rules.maxOvers} ov)
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">Innings</p>
              <p className="text-sm font-bold text-black">{draftMatch.totalInnings}</p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">Registered</p>
              <p className="text-sm font-bold text-black">{registeredCount}</p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">Guests</p>
              <p className="text-sm font-bold text-zinc-700">{guestCount}</p>
            </div>
          </div>

          {/* Team Lineups & Captains */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { team: teamA, players: teamAPlayers },
              { team: teamB, players: teamBPlayers },
            ].map(({ team, players }) => (
              <div
                key={team.id}
                className="rounded-2xl border border-zinc-200 bg-white p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-black">{team.name}</h4>
                  <Badge variant="secondary">{players.length} players</Badge>
                </div>
                <ul className="space-y-1 text-xs text-zinc-700">
                  {players.map((p) => (
                    <li key={p.id} className="flex items-center justify-between">
                      <span>
                        {p.displayName}
                        {p.isCaptain && (
                          <span className="ml-1.5 text-black font-bold">(Captain)</span>
                        )}
                      </span>
                      {p.isGuest && (
                        <Badge variant="amber" className="text-[9px] px-1.5 py-0">
                          Guest
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-zinc-600">
              <UserCog className="h-3.5 w-3.5 text-indigo-600" />
              <span>Scorer (Admin Config):</span>
            </span>
            <strong className="text-black">{configuredScorersSummary}</strong>
          </div>

          <MatchRulesSummaryCard rules={draftMatch.rules} />

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStep('toss_rules');
                persistDraftLocally(draftMatch, pendingGuests, 'toss_rules');
              }}
            >
              Edit Rules
            </Button>
            <Button
              type="button"
              size="lg"
              className="flex-1"
              disabled={submitting}
              onClick={openStartDialog}
            >
              <Play className="h-4 w-4 fill-current" /> Start Match
            </Button>
          </div>
        </div>
      )}

      {/* Opening Lineup Modal */}
      <Dialog open={openersModal} onOpenChange={setOpenersModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Select Opening Lineup</DialogTitle>
            <DialogDescription>
              {draftMatch.teams.find((t) => t.id === firstInningsTeams.battingTeamId)?.name} bats first.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmStartMatch} className="space-y-3 mt-2">
            <div>
              <Label className="block mb-1.5">Opening Striker</Label>
              <div className="grid grid-cols-2 gap-1.5 max-h-28 overflow-y-auto">
                {firstBatSquad.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setStrikerId(p.id)}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-left text-xs font-semibold truncate cursor-pointer',
                      strikerId === p.id
                        ? 'border-black bg-black text-white'
                        : 'border-zinc-200 bg-white text-zinc-700'
                    )}
                  >
                    {p.displayName}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label className="block mb-1.5">Opening Non-Striker</Label>
              <div className="grid grid-cols-2 gap-1.5 max-h-28 overflow-y-auto">
                {firstBatSquad
                  .filter((p) => p.id !== strikerId)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setNonStrikerId(p.id)}
                      className={cn(
                        'rounded-xl border px-3 py-2 text-left text-xs font-semibold truncate cursor-pointer',
                        nonStrikerId === p.id
                          ? 'border-black bg-black text-white'
                          : 'border-zinc-200 bg-white text-zinc-700'
                      )}
                    >
                      {p.displayName}
                    </button>
                  ))}
              </div>
            </div>

            <div>
              <Label className="block mb-1.5">Opening Bowler</Label>
              <div className="grid grid-cols-2 gap-1.5 max-h-28 overflow-y-auto">
                {firstBowlSquad.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setBowlerId(p.id)}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-left text-xs font-semibold truncate cursor-pointer',
                      bowlerId === p.id
                        ? 'border-black bg-black text-white'
                        : 'border-zinc-200 bg-white text-zinc-700'
                    )}
                  >
                    {p.displayName}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                disabled={submitting}
                onClick={() => setOpenersModal(false)}
              >
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={submitting}>
                {submitting ? 'Starting Match…' : 'Begin 1st Innings'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
