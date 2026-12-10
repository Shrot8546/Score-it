'use client';

import React, { useMemo, useState } from 'react';
import { Check, Lock, Search, UserCog, X } from 'lucide-react';
import type { MatchAssignedScorer, MatchRecord, TeamSide } from '@/types/cricket';
import { canAssignMatchScorer } from '@/lib/cricket/permissions';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn, generateId, normalizePhone } from '@/lib/utils';

interface ScorerCandidate {
  key: string;
  profileId: string | null;
  playerId: string | null;
  name: string;
  subtitle: string;
  teamSide: TeamSide | null;
}

export function ScorerAssignmentCard({
  match,
  onLocalChange,
}: {
  match: MatchRecord;
  onLocalChange?: (scorers: MatchAssignedScorer[]) => void;
}) {
  const { state, activeProfile, assignMatchScorers } = useAppStore();
  const [activeSide, setActiveSide] = useState<TeamSide>('A');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = canAssignMatchScorer(activeProfile);
  const teamA = match.teams.find((t) => t.side === 'A');
  const teamB = match.teams.find((t) => t.side === 'B');
  const assigned = useMemo(() => match.assignedScorers ?? [], [match.assignedScorers]);

  const teamAScorer = assigned.find((s) => s.teamSide === 'A') ?? null;
  const teamBScorer = assigned.find((s) => s.teamSide === 'B') ?? null;
  const legacyScorers = assigned.filter((s) => s.teamSide !== 'A' && s.teamSide !== 'B');

  const teamPlayerSideByPlayerId = useMemo(() => {
    const map = new Map<string, TeamSide>();
    for (const tp of match.teamPlayers) {
      if (!tp.playerId) continue;
      if (teamA && tp.teamId === teamA.id) map.set(tp.playerId, 'A');
      else if (teamB && tp.teamId === teamB.id) map.set(tp.playerId, 'B');
    }
    return map;
  }, [match.teamPlayers, teamA, teamB]);

  const candidates = useMemo<ScorerCandidate[]>(() => {
    const list: ScorerCandidate[] = [];
    const seenProfileIds = new Set<string>();
    const seenPlayerIds = new Set<string>();
    const phoneToIndex = new Map<string, number>();

    for (const prof of state.profiles) {
      const linkedPlayer =
        state.players.find((pl) => pl.profileId === prof.id) ??
        (prof.phone
          ? state.players.find((pl) => normalizePhone(pl.phone) === normalizePhone(prof.phone))
          : undefined);
      seenProfileIds.add(prof.id);
      if (linkedPlayer) seenPlayerIds.add(linkedPlayer.id);
      const normPhone = prof.phone ? normalizePhone(prof.phone) : '';
      const idx = list.length;
      if (normPhone) phoneToIndex.set(normPhone, idx);
      const playerSide = linkedPlayer ? (teamPlayerSideByPlayerId.get(linkedPlayer.id) ?? null) : null;
      list.push({
        key: `prof-${prof.id}`,
        profileId: prof.id,
        playerId: linkedPlayer?.id ?? null,
        name: prof.fullName,
        teamSide: playerSide,
        subtitle:
          prof.role === 'admin'
            ? 'Admin'
            : linkedPlayer
              ? `${linkedPlayer.playerUid}${playerSide ? ` • ${playerSide === 'A' ? teamA?.shortName ?? 'Team A' : teamB?.shortName ?? 'Team B'}` : ''}`
              : prof.role,
      });
    }

    for (const pl of state.players) {
      if (pl.isArchived || seenPlayerIds.has(pl.id)) continue;
      if (pl.profileId && seenProfileIds.has(pl.profileId)) continue;
      const normPhone = pl.phone ? normalizePhone(pl.phone) : '';
      if (normPhone && phoneToIndex.has(normPhone)) {
        const existingIdx = phoneToIndex.get(normPhone)!;
        if (!list[existingIdx].playerId) {
          list[existingIdx].playerId = pl.id;
        }
        continue;
      }
      const playerSide = teamPlayerSideByPlayerId.get(pl.id) ?? null;
      list.push({
        key: `ply-${pl.id}`,
        profileId: pl.profileId ?? null,
        playerId: pl.id,
        name: pl.fullName,
        teamSide: playerSide,
        subtitle: `${pl.playerUid}${playerSide ? ` • ${playerSide === 'A' ? teamA?.shortName ?? 'Team A' : teamB?.shortName ?? 'Team B'}` : ''}`,
      });
    }

    const q = query.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (c) => c.name.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q)
        )
      : list;

    // Sort candidates belonging to the active team first
    return [...filtered].sort((a, b) => {
      const aMatch = a.teamSide === activeSide ? 0 : 1;
      const bMatch = b.teamSide === activeSide ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [state.profiles, state.players, query, activeSide, teamPlayerSideByPlayerId, teamA, teamB]);

  const matchesScorer = (c: ScorerCandidate, s: MatchAssignedScorer | null) =>
    Boolean(
      s &&
        ((c.profileId && s.profileId === c.profileId) ||
          (c.playerId && s.playerId === c.playerId))
    );

  const selectScorerForSide = async (side: TeamSide, candidate: ScorerCandidate | null) => {
    if (!isAdmin || saving) return;
    setError(null);
    setSaving(true);
    try {
      // Keep only the other side's scorer (1 guy per team), and ensure same person isn't assigned twice
      const otherSide: TeamSide = side === 'A' ? 'B' : 'A';
      const otherScorer = side === 'A' ? teamBScorer : teamAScorer;
      const keepOther =
        otherScorer && !(candidate && matchesScorer(candidate, otherScorer))
          ? [{ ...otherScorer, teamSide: otherSide }]
          : [];

      const next: MatchAssignedScorer[] = candidate
        ? [
            ...keepOther,
            {
              id: generateId(),
              teamSide: side,
              profileId: candidate.profileId,
              playerId: candidate.playerId,
              name: candidate.name,
            },
          ]
        : keepOther;

      if (onLocalChange) {
        onLocalChange(next);
      } else {
        await assignMatchScorers(match.id, next);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign scorer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <UserCog className="h-4 w-4 text-zinc-800" />
            <h3 className="text-sm font-bold text-black">Team Scorers (1 per Team)</h3>
          </div>
          <p className="text-xs text-zinc-500 mt-0.5">
            {isAdmin
              ? 'Assign 1 scorer for each team. Everyone else can only spectate.'
              : 'View-only mode — only Admin or the assigned team scorers can score.'}
          </p>
        </div>
        {!isAdmin && (
          <Badge variant="outline" className="text-[10px] shrink-0">
            <Lock className="h-3 w-3 mr-1" /> Admin Controlled
          </Badge>
        )}
      </div>

      {/* Selected Scorer Slots (Team A & Team B) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {(
          [
            { side: 'A' as const, label: teamA?.name ?? 'Team A', scorer: teamAScorer },
            { side: 'B' as const, label: teamB?.name ?? 'Team B', scorer: teamBScorer },
          ]
        ).map((slot) => (
          <div
            key={slot.side}
            className={cn(
              'rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-xs',
              isAdmin && activeSide === slot.side
                ? 'border-black bg-zinc-100'
                : 'border-zinc-200 bg-white'
            )}
          >
            <div
              className={cn('min-w-0 flex-1', isAdmin && 'cursor-pointer')}
              onClick={() => isAdmin && setActiveSide(slot.side)}
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                {slot.label} Scorer
              </p>
              <p className="font-semibold text-black truncate mt-0.5">
                {slot.scorer ? slot.scorer.name : 'Unassigned'}
              </p>
            </div>
            {isAdmin && slot.scorer ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void selectScorerForSide(slot.side, null)}
                className="h-7 w-7 rounded-lg border border-zinc-200 bg-zinc-100 flex items-center justify-center text-zinc-500 hover:text-red-600 cursor-pointer shrink-0"
                title={`Remove ${slot.label} scorer`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : isAdmin ? (
              <button
                type="button"
                onClick={() => setActiveSide(slot.side)}
                className="text-[11px] font-semibold text-zinc-700 hover:text-black shrink-0 cursor-pointer"
              >
                {activeSide === slot.side ? 'Picking...' : 'Assign'}
              </button>
            ) : null}
          </div>
        ))}
      </div>

      {legacyScorers.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {legacyScorers.map((s) => (
            <Badge key={s.id} variant="secondary" className="text-xs">
              Scorer: {s.name}
            </Badge>
          ))}
        </div>
      )}

      {isAdmin && (
        <div className="space-y-2 pt-2 border-t border-zinc-200">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-800">
              Select 1 Scorer for {activeSide === 'A' ? teamA?.name ?? 'Team A' : teamB?.name ?? 'Team B'}
            </span>
            <div className="flex gap-1">
              {(['A', 'B'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setActiveSide(s)}
                  className={cn(
                    'h-7 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer',
                    activeSide === s
                      ? 'border-black bg-black text-white'
                      : 'border-zinc-200 bg-white text-zinc-500'
                  )}
                >
                  {s === 'A' ? teamA?.shortName ?? 'Team A' : teamB?.shortName ?? 'Team B'}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-9500" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search player or account..."
              className="h-9 pl-8 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
            {candidates.map((c) => {
              const currentForActive = activeSide === 'A' ? teamAScorer : teamBScorer;
              const isSelectedHere = matchesScorer(c, currentForActive);
              const isOtherSide = matchesScorer(
                c,
                activeSide === 'A' ? teamBScorer : teamAScorer
              );
              return (
                <button
                  key={c.key}
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void selectScorerForSide(activeSide, isSelectedHere ? null : c)
                  }
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer',
                    isSelectedHere
                      ? 'border-black bg-zinc-100 text-black'
                      : isOtherSide
                        ? 'border-zinc-300 bg-white text-zinc-500'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                  )}
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{c.name}</p>
                    <p className="text-[10px] text-zinc-500 truncate">
                      {c.subtitle}
                      {isOtherSide ? ' • Assigned to other team' : ''}
                    </p>
                  </div>
                  {isSelectedHere && <Check className="h-4 w-4 text-black shrink-0" />}
                </button>
              );
            })}
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
