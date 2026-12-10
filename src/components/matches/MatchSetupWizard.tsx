'use client';

import React, { useMemo, useState } from 'react';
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
} from 'lucide-react';
import type { MatchRecord } from '@/types/cricket';
import { canManageMatches } from '@/lib/cricket/permissions';
import {
  evaluateAttendeesForBalancing,
  generateBalancedTeams,
} from '@/lib/cricket/teamBalancer';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { PlayerSelectorPanel } from '@/components/players/PlayerSelectorPanel';
import { ScorerAssignmentCard } from '@/components/matches/ScorerAssignmentCard';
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

type SetupStep = 'players' | 'teams' | 'toss_rules' | 'confirm';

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
    toggleMatchAttendance,
    addGuestAndCheckIn,
    assignTeams,
    setTeamCaptain,
    setToss,
    updateMatchRules,
    startMatchAndInnings,
  } = useAppStore();

  const [step, setStep] = useState<SetupStep>('players');
  const [teamAName, setTeamAName] = useState(match.teams.find((t) => t.side === 'A')?.name ?? 'Team A');
  const [teamBName, setTeamBName] = useState(match.teams.find((t) => t.side === 'B')?.name ?? 'Team B');
  const [error, setError] = useState<string | null>(null);

  // Opening lineup modal when pressing "Start Match"
  const [openersModal, setOpenersModal] = useState(false);
  const [strikerId, setStrikerId] = useState('');
  const [nonStrikerId, setNonStrikerId] = useState('');
  const [bowlerId, setBowlerId] = useState('');

  const teamA = match.teams.find((t) => t.side === 'A')!;
  const teamB = match.teams.find((t) => t.side === 'B')!;

  const teamAPlayers = useMemo(
    () => match.teamPlayers.filter((tp) => tp.teamId === teamA.id),
    [match.teamPlayers, teamA.id]
  );
  const teamBPlayers = useMemo(
    () => match.teamPlayers.filter((tp) => tp.teamId === teamB.id),
    [match.teamPlayers, teamB.id]
  );

  const playerMap = useMemo(
    () => new Map(state.players.map((p) => [p.id, p])),
    [state.players]
  );
  const guestMap = useMemo(
    () => new Map(state.guestPlayers.map((g) => [g.id, g])),
    [state.guestPlayers]
  );

  const unassignedAttendance = useMemo(() => {
    const assigned = new Set(match.teamPlayers.map((tp) => tp.attendanceId));
    return match.attendance.filter((a) => !assigned.has(a.id));
  }, [match.attendance, match.teamPlayers]);

  const registeredCount = match.attendance.filter((a) => a.playerId !== null).length;
  const guestCount = match.attendance.filter((a) => a.guestPlayerId !== null).length;

  const getAttendanceName = (attId: string) => {
    const att = match.attendance.find((a) => a.id === attId);
    if (!att) return 'Player';
    if (att.playerId) return playerMap.get(att.playerId)?.fullName ?? 'Player';
    if (att.guestPlayerId) return `${guestMap.get(att.guestPlayerId)?.fullName ?? 'Guest'} (G)`;
    return 'Player';
  };

  const evaluatedAttendees = useMemo(
    () =>
      evaluateAttendeesForBalancing(
        match.attendance,
        state.players,
        state.guestPlayers,
        state.matches
      ),
    [match.attendance, state.players, state.guestPlayers, state.matches]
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

  const handleAutoBalance = async () => {
    setError(null);
    if (match.attendance.length < 2) {
      setError('Select at least 2 available players first.');
      return;
    }

    const balanced = generateBalancedTeams(evaluatedAttendees);

    await assignTeams(match.id, {
      teamAName,
      teamBName,
      teamAAttendanceIds: balanced.teamAAttendanceIds,
      teamBAttendanceIds: balanced.teamBAttendanceIds,
    });
  };

  const handleRandomSplit = async () => {
    setError(null);
    if (match.attendance.length < 2) {
      setError('Select at least 2 available players first.');
      return;
    }
    const shuffled = [...match.attendance].sort(() => Math.random() - 0.5);
    const mid = Math.ceil(shuffled.length / 2);
    await assignTeams(match.id, {
      teamAName,
      teamBName,
      teamAAttendanceIds: shuffled.slice(0, mid).map((a) => a.id),
      teamBAttendanceIds: shuffled.slice(mid).map((a) => a.id),
    });
  };

  const moveAttendanceToTeam = async (attendanceId: string, targetSide: 'A' | 'B') => {
    const curA = teamAPlayers.map((tp) => tp.attendanceId).filter((id) => id !== attendanceId);
    const curB = teamBPlayers.map((tp) => tp.attendanceId).filter((id) => id !== attendanceId);
    if (targetSide === 'A') curA.push(attendanceId);
    else curB.push(attendanceId);

    await assignTeams(match.id, {
      teamAName,
      teamBName,
      teamAAttendanceIds: curA,
      teamBAttendanceIds: curB,
    });
  };

  const saveTeamNames = async () => {
    await assignTeams(match.id, {
      teamAName,
      teamBName,
      teamAAttendanceIds: teamAPlayers.map((tp) => tp.attendanceId),
      teamBAttendanceIds: teamBPlayers.map((tp) => tp.attendanceId),
    });
  };

  // Determine batting/bowling teams for 1st innings from toss
  const firstInningsTeams = useMemo(() => {
    if (match.tossWinnerTeamId && match.tossDecision) {
      const winner = match.tossWinnerTeamId;
      const other = winner === teamA.id ? teamB.id : teamA.id;
      return match.tossDecision === 'bat'
        ? { battingTeamId: winner, bowlingTeamId: other }
        : { battingTeamId: other, bowlingTeamId: winner };
    }
    return { battingTeamId: teamA.id, bowlingTeamId: teamB.id };
  }, [match.tossWinnerTeamId, match.tossDecision, teamA.id, teamB.id]);

  const firstBatSquad = match.teamPlayers.filter(
    (tp) => tp.teamId === firstInningsTeams.battingTeamId
  );
  const firstBowlSquad = match.teamPlayers.filter(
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

  const handleConfirmStartMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strikerId || !nonStrikerId || !bowlerId || strikerId === nonStrikerId) {
      setError('Select two different opening batters and an opening bowler.');
      return;
    }
    await startMatchAndInnings(match.id, {
      openingStrikerId: strikerId,
      openingNonStrikerId: nonStrikerId,
      openingBowlerId: bowlerId,
    });
    setOpenersModal(false);
    router.push(`/matches/${match.id}/score`);
  };

  if (!canManageMatches(activeProfile)) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-4 flex items-start gap-2.5">
          <Lock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-amber-200">Match Setup in Progress (Admin Controlled)</p>
            <p className="text-zinc-300 mt-0.5">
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
              className="rounded-2xl border border-[#222834] bg-[#11151B] p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">{team.name}</h4>
                <Badge variant="secondary">{players.length} players</Badge>
              </div>
              {players.length === 0 ? (
                <p className="text-xs text-zinc-500">Teams not assigned yet.</p>
              ) : (
                <ul className="space-y-1 text-xs text-zinc-300">
                  {players.map((p) => (
                    <li key={p.id} className="flex items-center justify-between">
                      <span>
                        {p.displayName}
                        {p.isCaptain && (
                          <span className="ml-1.5 text-emerald-400 font-bold">(Captain)</span>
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

        <ScorerAssignmentCard match={match} />
        <MatchRulesSummaryCard rules={match.rules} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stepper Bar */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-[#222834] bg-[#11151B] p-1.5">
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
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                  : 'text-zinc-400 hover:text-zinc-200'
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{s.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* STEP 1: PLAYERS & GUESTS */}
      {step === 'players' && (
        <div className="space-y-4">
          <PlayerSelectorPanel
            players={state.players}
            guestPlayers={state.guestPlayers}
            attendance={match.attendance}
            onTogglePlayer={(target) => toggleMatchAttendance(match.id, target)}
            onAddGuest={(input) => addGuestAndCheckIn(match.id, input)}
          />
          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={async () => {
              if (match.attendance.length < 3) {
                setError('Select at least 3 players before assigning teams.');
                return;
              }
              if (match.teamPlayers.length === 0) {
                await handleAutoBalance();
              }
              setStep('teams');
            }}
          >
            Continue to Teams ({match.attendance.length} selected)
          </Button>
        </div>
      )}

      {/* STEP 2: TEAMS & CAPTAINS */}
      {step === 'teams' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={handleAutoBalance}>
              <Sparkles className="h-4 w-4 text-emerald-400" /> Auto-Balance Teams
            </Button>
            <Button type="button" variant="outline" className="flex-1" onClick={handleRandomSplit}>
              <Shuffle className="h-4 w-4" /> Random Split
            </Button>
          </div>

          {teamAPlayers.length > 0 && teamBPlayers.length > 0 && (
            <div className="rounded-xl border border-[#222834] bg-[#0E1217] px-3.5 py-2.5 flex items-center justify-between text-xs">
              <div>
                <span className="text-zinc-400">{teamAName}: </span>
                <strong className="text-emerald-400 tabular-nums">
                  {teamBalanceStats.teamAAvg}/100
                </strong>
              </div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Smart Balance (New = 50)
              </span>
              <div>
                <span className="text-zinc-400">{teamBName}: </span>
                <strong className="text-sky-300 tabular-nums">
                  {teamBalanceStats.teamBAvg}/100
                </strong>
              </div>
            </div>
          )}

          {unassignedAttendance.length > 0 && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-amber-200">
                Unassigned Players ({unassignedAttendance.length})
              </p>
              <div className="space-y-1.5">
                {unassignedAttendance.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#252C38] bg-[#0B0E12] px-3 py-2"
                  >
                    <span className="text-xs font-medium text-zinc-100 truncate">
                      {getAttendanceName(att.id)}
                    </span>
                    <div className="flex gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void moveAttendanceToTeam(att.id, 'A')}
                      >
                        + {teamAName.slice(0, 6)}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void moveAttendanceToTeam(att.id, 'B')}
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
                className="rounded-2xl border border-[#222834] bg-[#11151B] p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <Input
                    value={col.name}
                    onChange={(e) => col.setName(e.target.value)}
                    onBlur={saveTeamNames}
                    className="h-9 font-semibold"
                    aria-label={`Team ${col.side} name`}
                  />
                  <Badge variant={col.side === 'A' ? 'default' : 'secondary'}>
                    {col.players.length} players
                  </Badge>
                </div>

                {col.players.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-4 text-center">No players in {col.name} yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {col.players.map((tp) => {
                      const ev = evalByAttId.get(tp.attendanceId);
                      return (
                      <div
                        key={tp.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#1E242E] bg-[#0B0E12] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-zinc-100 truncate">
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
                            <p className="text-[10px] text-zinc-400 tabular-nums">
                              {ev.role} • Rating {ev.rating}/100
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void setTeamCaptain(match.id, col.team.id, tp.id)}
                            className={cn(
                              'h-7 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer',
                              tp.isCaptain
                                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                                : 'border-[#28303E] bg-[#151A22] text-zinc-400 hover:text-zinc-200'
                            )}
                            title="Make Captain"
                          >
                            {tp.isCaptain ? 'Capt' : 'Set C'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void moveAttendanceToTeam(
                                tp.attendanceId,
                                col.side === 'A' ? 'B' : 'A'
                              )
                            }
                            className="h-7 px-2 rounded-lg border border-[#28303E] bg-[#151A22] text-[11px] text-zinc-300 hover:text-white cursor-pointer"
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
            <Button type="button" variant="outline" onClick={() => setStep('players')}>
              Back
            </Button>
            <Button
              type="button"
              size="lg"
              className="flex-1"
              onClick={async () => {
                await saveTeamNames();
                if (teamAPlayers.length < 2 || teamBPlayers.length < 1) {
                  setError('Both teams need players assigned before proceeding.');
                  return;
                }
                setStep('toss_rules');
              }}
            >
              Continue to Toss & Rules
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: TOSS & MATCH RULE CONFIGURATION */}
      {step === 'toss_rules' && (
        <div className="space-y-4">
          {/* Toss Card */}
          <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-zinc-100">Toss Result</h3>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[teamA, teamB].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    void setToss(match.id, {
                      tossWinnerTeamId: t.id,
                      tossDecision: match.tossDecision ?? 'bat',
                    })
                  }
                  className={cn(
                    'h-11 rounded-xl border text-xs font-semibold cursor-pointer',
                    match.tossWinnerTeamId === t.id
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#272E3B] bg-[#0B0E12] text-zinc-300'
                  )}
                >
                  {t.name} Won Toss
                </button>
              ))}
            </div>
            {match.tossWinnerTeamId && (
              <div className="grid grid-cols-2 gap-2">
                {(['bat', 'bowl'] as const).map((dec) => (
                  <button
                    key={dec}
                    type="button"
                    onClick={() =>
                      void setToss(match.id, {
                        tossWinnerTeamId: match.tossWinnerTeamId!,
                        tossDecision: dec,
                      })
                    }
                    className={cn(
                      'h-10 rounded-xl border text-xs font-semibold capitalize cursor-pointer',
                      match.tossDecision === dec
                        ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                        : 'border-[#272E3B] bg-[#0B0E12] text-zinc-400'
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
            rules={match.rules}
            playersPerTeam={Math.max(teamAPlayers.length, teamBPlayers.length, match.playersPerTeam)}
            onChange={(nextRules) => void updateMatchRules(match.id, nextRules)}
          />

          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setStep('teams')}>
              Back
            </Button>
            <Button
              type="button"
              size="lg"
              className="flex-1"
              onClick={async () => {
                await updateMatchRules(match.id, { ...match.rules, rulesConfirmed: true });
                setStep('confirm');
              }}
            >
              Review Match Confirmation
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4: MATCH CONFIRMATION SCREEN */}
      {step === 'confirm' && (
        <div className="space-y-4">
          {/* Format & Attendance Stats */}
          <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div>
              <p className="text-[11px] text-zinc-400">Format</p>
              <p className="text-sm font-bold text-white">
                {match.format} ({match.rules.maxOvers} ov)
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-400">Innings</p>
              <p className="text-sm font-bold text-white">{match.totalInnings}</p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-400">Registered</p>
              <p className="text-sm font-bold text-emerald-400">{registeredCount}</p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-400">Guests</p>
              <p className="text-sm font-bold text-amber-300">{guestCount}</p>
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
                className="rounded-2xl border border-[#222834] bg-[#11151B] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-white">{team.name}</h4>
                  <Badge variant="secondary">{players.length} players</Badge>
                </div>
                <ul className="space-y-1 text-xs text-zinc-300">
                  {players.map((p) => (
                    <li key={p.id} className="flex items-center justify-between">
                      <span>
                        {p.displayName}
                        {p.isCaptain && (
                          <span className="ml-1.5 text-emerald-400 font-bold">(Captain)</span>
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

          <ScorerAssignmentCard match={match} />

          <MatchRulesSummaryCard rules={match.rules} />

          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setStep('toss_rules')}>
              Edit Rules
            </Button>
            <Button type="button" size="lg" className="flex-1" onClick={openStartDialog}>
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
              {match.teams.find((t) => t.id === firstInningsTeams.battingTeamId)?.name} bats first.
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
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                        : 'border-[#252C38] bg-[#0B0E12] text-zinc-300'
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
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                          : 'border-[#252C38] bg-[#0B0E12] text-zinc-300'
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
                        ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                        : 'border-[#252C38] bg-[#0B0E12] text-zinc-300'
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
                onClick={() => setOpenersModal(false)}
              >
                Cancel
              </Button>
              <Button type="submit" className="flex-1">
                Begin 1st Innings
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
