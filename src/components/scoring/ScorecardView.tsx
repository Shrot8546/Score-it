'use client';

import React, { useMemo, useState } from 'react';
import { Award, Edit3, History, ShieldAlert } from 'lucide-react';
import type { Delivery, MatchRecord } from '@/types/cricket';
import {
  SHOT_DIRECTIONS,
  buildInningsScorecard,
  suggestPlayerOfMatch,
} from '@/lib/cricket/engine';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { WagonWheel } from '@/components/analytics/WagonWheel';
import { OverByOverChart, RunRateChart } from '@/components/analytics/MatchCharts';
import { EditDeliveryModal } from '@/components/scoring/EditDeliveryModal';
import { canScoreMatch } from '@/lib/cricket/permissions';

function deliveryChip(d: Delivery): string {
  if (d.isWicket) return d.totalRuns > 0 ? `${d.totalRuns}+W` : 'W';
  if (d.extraType === 'wide') return d.runningRuns > 0 ? `Wd+${d.totalRuns}` : 'Wd';
  if (d.extraType === 'no_ball') return d.batterRuns > 0 ? `Nb+${d.batterRuns}` : 'Nb';
  if (d.extraType === 'bye') return `${d.extras}B`;
  if (d.extraType === 'leg_bye') return `${d.extras}LB`;
  if (d.extraType === 'penalty') return `${d.extras}P`;
  return String(d.totalRuns);
}

export function ScorecardView({ match }: { match: MatchRecord }) {
  const { activeProfile, activePlayer, editDelivery, setPlayerOfMatch } = useAppStore();
  const canScore = canScoreMatch(match, activeProfile, activePlayer);
  const [editingDelivery, setEditingDelivery] = useState<Delivery | null>(null);

  const scorecards = useMemo(
    () => match.innings.map((inn) => buildInningsScorecard(match, inn)),
    [match]
  );

  const suggestedPom = useMemo(() => suggestPlayerOfMatch(match), [match]);
  const tpMap = useMemo(
    () => new Map(match.teamPlayers.map((tp) => [tp.id, tp])),
    [match.teamPlayers]
  );

  const selectedPom = match.result?.playerOfMatchTeamPlayerId
    ? tpMap.get(match.result.playerOfMatchTeamPlayerId)
    : suggestedPom?.teamPlayer ?? null;

  if (match.innings.length === 0) {
    return (
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-6 text-center text-xs text-zinc-400">
        No innings started yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Tabs defaultValue="scorecard" className="w-full">
        <TabsList>
          <TabsTrigger value="scorecard">Scorecard</TabsTrigger>
          <TabsTrigger value="analytics">Analytics & Wheel</TabsTrigger>
          <TabsTrigger value="balls">
            Ball-by-Ball ({match.deliveries.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: SCORECARD, PARTNERSHIPS, POTM */}
        <TabsContent value="scorecard" className="space-y-4">
          {match.result && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Award className="h-5 w-5 text-amber-400 shrink-0" />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Player of the Match
                  </p>
                  <p className="text-sm font-bold text-white">
                    {selectedPom?.displayName ?? 'Pending'}
                    {suggestedPom && selectedPom?.id === suggestedPom.teamPlayer.id && (
                      <span className="ml-2 text-xs font-normal text-zinc-300">
                        ({suggestedPom.summary})
                      </span>
                    )}
                  </p>
                </div>
              </div>
              {canScore && (
                <select
                  value={match.result.playerOfMatchTeamPlayerId ?? selectedPom?.id ?? ''}
                  onChange={(e) => void setPlayerOfMatch(match.id, e.target.value || null)}
                  className="h-8 rounded-lg border border-[#2A313E] bg-[#0B0E12] px-2.5 text-xs text-zinc-200"
                  aria-label="Select Player of the Match"
                >
                  {match.teamPlayers.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.displayName}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <Tabs defaultValue={String(match.innings[match.innings.length - 1].inningsNumber)}>
            <TabsList>
              {match.innings.map((inn) => {
                const team = match.teams.find((t) => t.id === inn.battingTeamId);
                const soTag =
                  inn.isSuperOver || inn.inningsNumber >= 3
                    ? `SO${Math.ceil((inn.inningsNumber - 2) / 2)} `
                    : '';
                return (
                  <TabsTrigger key={inn.id} value={String(inn.inningsNumber)}>
                    {soTag}
                    {team?.shortName ?? `Inn ${inn.inningsNumber}`} • {inn.totalRuns}/{inn.totalWickets}
                  </TabsTrigger>
                );
              })}
            </TabsList>

            {scorecards.map((sc) => (
              <TabsContent key={sc.inningsId} value={String(sc.inningsNumber)} className="space-y-3">
                {/* Summary Header */}
                <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-zinc-400">{sc.battingTeam.name}</p>
                    <p className="text-2xl font-bold tabular-nums text-zinc-50">
                      {sc.totalRuns}/{sc.totalWickets}{' '}
                      <span className="text-sm font-medium text-zinc-400">
                        ({sc.oversDisplay} ov)
                      </span>
                    </p>
                  </div>
                  <div className="text-right text-xs text-zinc-400 tabular-nums">
                    <p>RR: {sc.runRate.toFixed(2)}</p>
                    {sc.targetRuns && <p className="text-emerald-400">Target: {sc.targetRuns}</p>}
                  </div>
                </div>

                {/* Batting Table */}
                <div className="rounded-2xl border border-[#222834] bg-[#11151B] overflow-hidden">
                  <div className="grid grid-cols-12 px-3.5 py-2 bg-[#0E1217] text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    <div className="col-span-6">Batter</div>
                    <div className="col-span-1 text-right">R</div>
                    <div className="col-span-1 text-right">B</div>
                    <div className="col-span-1 text-right">4s</div>
                    <div className="col-span-1 text-right">6s</div>
                    <div className="col-span-2 text-right">SR</div>
                  </div>
                  <div className="divide-y divide-[#1B2029]">
                    {sc.batters.map((b) => (
                      <div key={b.teamPlayerId} className="grid grid-cols-12 items-center px-3.5 py-2.5 text-xs">
                        <div className="col-span-6 pr-2 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'font-semibold truncate',
                                b.isOnStrike ? 'text-emerald-400' : 'text-zinc-100'
                              )}
                            >
                              {b.displayName}
                              {b.isOnStrike ? '*' : ''}
                            </span>
                            {b.isCaptain && (
                              <span className="text-[10px] text-amber-400 font-bold">(C)</span>
                            )}
                            {b.isGuest && (
                              <Badge variant="amber" className="text-[9px] px-1.5 py-0">
                                G
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-500 truncate">{b.dismissalText}</p>
                        </div>
                        <div className="col-span-1 text-right font-bold tabular-nums text-zinc-100">
                          {b.runs}
                        </div>
                        <div className="col-span-1 text-right tabular-nums text-zinc-400">{b.balls}</div>
                        <div className="col-span-1 text-right tabular-nums text-zinc-400">{b.fours}</div>
                        <div className="col-span-1 text-right tabular-nums text-zinc-400">{b.sixes}</div>
                        <div className="col-span-2 text-right tabular-nums text-zinc-400">
                          {b.strikeRate.toFixed(0)}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-[#1D222B] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 bg-[#0D1015]">
                    <span className="font-semibold text-zinc-300">Extras</span>
                    <span className="tabular-nums text-zinc-400">
                      <strong className="text-zinc-100">{sc.extras.total}</strong> (w {sc.extras.wide}, nb{' '}
                      {sc.extras.noBall}, b {sc.extras.bye}, lb {sc.extras.legBye}, p {sc.extras.penalty})
                    </span>
                  </div>
                </div>

                {sc.didNotBat.length > 0 && (
                  <div className="rounded-2xl border border-[#222834] bg-[#11151B] px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-zinc-400">Did not bat: </span>
                    <span className="text-zinc-300">
                      {sc.didNotBat.map((p) => `${p.displayName}${p.isGuest ? ' (G)' : ''}`).join(', ')}
                    </span>
                  </div>
                )}

                {/* Bowling Table */}
                <div className="rounded-2xl border border-[#222834] bg-[#11151B] overflow-hidden">
                  <div className="grid grid-cols-12 px-3.5 py-2 bg-[#0E1217] text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    <div className="col-span-5">Bowler</div>
                    <div className="col-span-1 text-right">O</div>
                    <div className="col-span-1 text-right">M</div>
                    <div className="col-span-1 text-right">R</div>
                    <div className="col-span-1 text-right">W</div>
                    <div className="col-span-3 text-right">Econ</div>
                  </div>
                  <div className="divide-y divide-[#1B2029]">
                    {sc.bowlers.map((bw) => (
                      <div key={bw.teamPlayerId} className="grid grid-cols-12 items-center px-3.5 py-2.5 text-xs">
                        <div className="col-span-5 pr-2 font-semibold text-zinc-100 truncate flex items-center gap-1.5">
                          <span className="truncate">{bw.displayName}</span>
                          {bw.isGuest && (
                            <Badge variant="amber" className="text-[9px] px-1.5 py-0">
                              G
                            </Badge>
                          )}
                        </div>
                        <div className="col-span-1 text-right tabular-nums text-zinc-300">
                          {bw.oversDisplay}
                        </div>
                        <div className="col-span-1 text-right tabular-nums text-zinc-400">
                          {bw.maidens}
                        </div>
                        <div className="col-span-1 text-right tabular-nums text-zinc-300">
                          {bw.runsConceded}
                        </div>
                        <div className="col-span-1 text-right font-bold tabular-nums text-emerald-400">
                          {bw.wickets}
                        </div>
                        <div className="col-span-3 text-right tabular-nums text-zinc-400">
                          {bw.economy.toFixed(2)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Partnerships */}
                {sc.partnerships.length > 0 && (
                  <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-3.5 space-y-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Partnerships
                    </p>
                    <div className="space-y-2">
                      {sc.partnerships.map((p) => {
                        const pct1 =
                          p.batter1Runs + p.batter2Runs > 0
                            ? (p.batter1Runs / (p.batter1Runs + p.batter2Runs)) * 100
                            : 50;
                        return (
                          <div key={p.wicketNumber} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-zinc-300 truncate">
                                <span className="text-zinc-500 mr-1">#{p.wicketNumber}</span>
                                {p.batter1Name} ({p.batter1Runs}) & {p.batter2Name} ({p.batter2Runs})
                              </span>
                              <span className="font-bold tabular-nums text-emerald-400 shrink-0 ml-2">
                                {p.totalRuns} ({p.totalBalls}b)
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#1C222D] overflow-hidden flex">
                              <div className="bg-emerald-500" style={{ width: `${pct1}%` }} />
                              <div className="bg-sky-400 flex-1" />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Fall of Wickets */}
                {sc.fallOfWickets.length > 0 && (
                  <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-3.5 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Fall of Wickets
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {sc.fallOfWickets.map((f) => (
                        <span
                          key={f.wicketNumber}
                          className="rounded-lg border border-[#252C38] bg-[#0B0E12] px-2.5 py-1 text-xs tabular-nums text-zinc-300"
                        >
                          <strong className="text-red-300">
                            {f.scoreAtFall}/{f.wicketNumber}
                          </strong>{' '}
                          ({f.batterName}, {f.oversAtFall})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </TabsContent>

        {/* TAB 2: ANALYTICS CHARTS & WAGON WHEEL */}
        <TabsContent value="analytics" className="space-y-4">
          <OverByOverChart scorecards={scorecards} />
          <RunRateChart scorecards={scorecards} />
          <WagonWheel deliveries={match.deliveries} match={match} />
        </TabsContent>

        {/* TAB 3: BALL-BY-BALL LOG WITH EDIT + AUDIT TRAILS */}
        <TabsContent value="balls" className="space-y-4">
          {match.innings.map((inn) => {
            const team = match.teams.find((t) => t.id === inn.battingTeamId);
            const innDels = match.deliveries
              .filter((d) => d.inningsId === inn.id)
              .sort((a, b) => b.sequenceNumber - a.sequenceNumber);

            return (
              <div
                key={inn.id}
                className="rounded-2xl border border-[#222834] bg-[#11151B] overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-[#0E1217] flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    Innings {inn.inningsNumber}: {team?.name}
                  </span>
                  <span className="text-xs tabular-nums text-zinc-400">
                    {innDels.length} deliveries
                  </span>
                </div>

                {innDels.length === 0 ? (
                  <p className="p-4 text-xs text-zinc-500">No deliveries bowled yet.</p>
                ) : (
                  <div className="divide-y divide-[#1B2029] max-h-96 overflow-y-auto">
                    {innDels.map((d) => {
                      const st = tpMap.get(d.strikerId)?.displayName ?? 'Batter';
                      const bw = tpMap.get(d.bowlerId)?.displayName ?? 'Bowler';
                      const shot =
                        d.shotDirection && d.shotDirection !== 'skip'
                          ? SHOT_DIRECTIONS.find((s) => s.id === d.shotDirection)?.label
                          : null;
                      return (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] text-zinc-500">
                                {d.overNumber}.{d.ballNumber}
                              </span>
                              <span className="font-semibold text-zinc-100 truncate">
                                {bw} → {st}
                              </span>
                              {shot && <span className="text-zinc-400">• {shot}</span>}
                            </div>
                            {d.isWicket && d.dismissalType && (
                              <p className="text-[11px] text-red-300 mt-0.5">
                                Wicket: {d.dismissalType.replace('_', ' ')}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Badge
                              variant={
                                d.isWicket ? 'destructive' : d.extraType ? 'amber' : 'secondary'
                              }
                              className="tabular-nums"
                            >
                              {deliveryChip(d)} ({d.totalRuns})
                            </Badge>
                            {canScore && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs text-emerald-400"
                                onClick={() => setEditingDelivery(d)}
                              >
                                <Edit3 className="h-3 w-3" /> Edit
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Correction Audit History */}
          {(match.corrections?.length ?? 0) > 0 && (
            <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <History className="h-4 w-4" />
                <span>Score Correction Audit History ({match.corrections!.length})</span>
              </div>
              <div className="space-y-2">
                {match.corrections!.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[#1E242E] bg-[#0B0E12] p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-zinc-400">
                      <span>
                        Ball #{c.sequenceNumber} • by {c.correctedByName}
                      </span>
                      <span>{new Date(c.correctedAt).toLocaleString()}</span>
                    </div>
                    <p className="text-zinc-200">
                      Runs: {c.originalValues.totalRuns} ({c.originalValues.extraType ?? 'legal'}) →{' '}
                      <strong className="text-emerald-400">
                        {c.correctedValues.totalRuns} ({c.correctedValues.extraType ?? 'legal'})
                      </strong>
                    </p>
                    {c.reason && <p className="text-zinc-400">Reason: {c.reason}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rule Change Audit History */}
          {(match.ruleChanges?.length ?? 0) > 0 && (
            <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                <ShieldAlert className="h-4 w-4" />
                <span>Mid-Match Rule Changes ({match.ruleChanges!.length})</span>
              </div>
              <div className="space-y-2">
                {match.ruleChanges!.map((rc) => (
                  <div
                    key={rc.id}
                    className="rounded-xl border border-[#1E242E] bg-[#0B0E12] p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-zinc-400">
                      <span>
                        Inn {rc.effectiveInningsNumber} ({rc.effectiveOversDisplay} ov) • by{' '}
                        {rc.changedByName}
                      </span>
                      <span>{new Date(rc.changedAt).toLocaleString()}</span>
                    </div>
                    <ul className="space-y-0.5 text-zinc-200">
                      {rc.changes.map((ch, idx) => (
                        <li key={idx}>
                          {ch.label}: <span className="text-zinc-400">{ch.previousValue}</span> →{' '}
                          <strong className="text-emerald-400">{ch.newValue}</strong>
                        </li>
                      ))}
                    </ul>
                    {rc.reason && <p className="text-zinc-400">Note: {rc.reason}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <EditDeliveryModal
        open={Boolean(editingDelivery)}
        onOpenChange={(o) => !o && setEditingDelivery(null)}
        match={match}
        delivery={editingDelivery}
        onSave={async (patch, reason) => {
          if (!editingDelivery) return;
          await editDelivery(
            match.id,
            editingDelivery.inningsId,
            editingDelivery.id,
            patch,
            reason
          );
        }}
      />
    </div>
  );
}
