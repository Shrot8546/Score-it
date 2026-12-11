'use client';

import React, { useMemo, useState } from 'react';
import type { Delivery, MatchRecord, ShotDirection } from '@/types/cricket';
import { SHOT_DIRECTIONS } from '@/lib/cricket/engine';
import { cn } from '@/lib/utils';

interface ZoneMeta {
  id: Exclude<ShotDirection, 'skip'>;
  label: string;
  short: string;
  startDeg: number;
  endDeg: number;
}

const ZONES: ZoneMeta[] = [
  { id: 'straight', label: 'Straight', short: 'STR', startDeg: -18, endDeg: 18 },
  { id: 'long_off', label: 'Long Off', short: 'LOFF', startDeg: 18, endDeg: 54 },
  { id: 'extra_cover', label: 'Extra Cover', short: 'ECVR', startDeg: 54, endDeg: 90 },
  { id: 'cover', label: 'Cover', short: 'CVR', startDeg: 90, endDeg: 122 },
  { id: 'point', label: 'Point', short: 'PNT', startDeg: 122, endDeg: 154 },
  { id: 'third_man', label: 'Third Man', short: '3RD', startDeg: 154, endDeg: 184 },
  { id: 'fine_leg', label: 'Fine Leg', short: 'FINE', startDeg: 184, endDeg: 222 },
  { id: 'square_leg', label: 'Square Leg', short: 'SQ', startDeg: 222, endDeg: 266 },
  { id: 'midwicket', label: 'Midwicket', short: 'MIDW', startDeg: 266, endDeg: 308 },
  { id: 'long_on', label: 'Long On', short: 'LON', startDeg: 308, endDeg: 342 },
];

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function wedgePath(cx: number, cy: number, rIn: number, rOut: number, startDeg: number, endDeg: number) {
  const p1 = polar(cx, cy, rOut, startDeg);
  const p2 = polar(cx, cy, rOut, endDeg);
  const p3 = polar(cx, cy, rIn, endDeg);
  const p4 = polar(cx, cy, rIn, startDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return [
    `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
    `A ${rOut} ${rOut} 0 ${largeArc} 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
    `L ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`,
    `A ${rIn} ${rIn} 0 ${largeArc} 0 ${p4.x.toFixed(1)} ${p4.y.toFixed(1)}`,
    'Z',
  ].join(' ');
}

function getShotColor(runs: number, isFour: boolean, isSix: boolean): string {
  if (isSix || runs === 6) return '#92400E'; // Brown
  if (isFour || runs === 4) return '#71717A'; // Grey
  if (runs === 3) return '#16A34A'; // Green
  if (runs === 2) return '#2563EB'; // Blue
  if (runs === 1) return '#9333EA'; // Purple
  return '#52525B';
}

interface WagonWheelProps {
  deliveries: Delivery[];
  match?: MatchRecord;
  title?: string;
}

export function WagonWheel({ deliveries, match, title = 'Wagon Wheel & Shot Heatmap' }: WagonWheelProps) {
  const [inningsFilter, setInningsFilter] = useState<string>('all');
  const [batterFilter, setBatterFilter] = useState<string>('all');
  const [activeZone, setActiveZone] = useState<ShotDirection | null>(null);

  const battersInDeliveries = useMemo(() => {
    const map = new Map<string, string>();
    const tpMap = new Map((match?.teamPlayers ?? []).map((tp) => [tp.id, tp.displayName]));
    for (const d of deliveries) {
      if (d.batterRuns > 0 && !map.has(d.strikerId)) {
        map.set(d.strikerId, tpMap.get(d.strikerId) ?? 'Batter');
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [deliveries, match?.teamPlayers]);

  const filteredDeliveries = useMemo(() => {
    return deliveries.filter((d) => {
      if (d.batterRuns <= 0) return false;
      if (inningsFilter !== 'all' && d.inningsId !== inningsFilter) return false;
      if (batterFilter !== 'all' && d.strikerId !== batterFilter) return false;
      return true;
    });
  }, [deliveries, inningsFilter, batterFilter]);

  const zoneStats = useMemo(() => {
    const map = new Map<
      ShotDirection,
      { runs: number; count: number; fours: number; sixes: number }
    >();
    let skippedCount = 0;
    let skippedRuns = 0;

    for (const d of filteredDeliveries) {
      const dir = d.shotDirection ?? 'skip';
      if (dir === 'skip') {
        skippedCount += 1;
        skippedRuns += d.batterRuns;
        continue;
      }
      const prev = map.get(dir) ?? { runs: 0, count: 0, fours: 0, sixes: 0 };
      map.set(dir, {
        runs: prev.runs + d.batterRuns,
        count: prev.count + 1,
        fours: prev.fours + (d.isBoundaryFour ? 1 : 0),
        sixes: prev.sixes + (d.isBoundarySix ? 1 : 0),
      });
    }

    const maxRuns = Math.max(1, ...Array.from(map.values()).map((v) => v.runs));
    return { map, maxRuns, skippedCount, skippedRuns };
  }, [filteredDeliveries]);

  const shotRays = useMemo(() => {
    const zoneDegMap = new Map(
      ZONES.map((z) => [z.id, { start: z.startDeg, end: z.endDeg }])
    );
    return filteredDeliveries
      .filter((d) => d.shotDirection && d.shotDirection !== 'skip')
      .map((d, idx) => {
        const bounds = zoneDegMap.get(d.shotDirection as Exclude<ShotDirection, 'skip'>);
        const span = bounds ? bounds.end - bounds.start : 24;
        // Deterministic spread inside the wedge so multiple shots in one zone are visible
        const offsetRatio = ((idx * 37) % 100) / 100;
        const angle = bounds
          ? bounds.start + 4 + offsetRatio * Math.max(4, span - 8)
          : 0;
        const radius = d.isBoundarySix ? 142 : d.isBoundaryFour ? 128 : 58 + (d.batterRuns * 18);
        return {
          id: d.id,
          angle,
          radius: Math.min(144, radius),
          runs: d.batterRuns,
          isFour: d.isBoundaryFour,
          isSix: d.isBoundarySix,
          dir: d.shotDirection!,
        };
      });
  }, [filteredDeliveries]);

  const cx = 160;
  const cy = 160;

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-zinc-900">{title}</h4>
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold">
          <span className="inline-flex items-center gap-1 text-zinc-700">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#9333EA' }} /> 1
          </span>
          <span className="inline-flex items-center gap-1 text-zinc-700">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#2563EB' }} /> 2
          </span>
          <span className="inline-flex items-center gap-1 text-zinc-700">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#16A34A' }} /> 3
          </span>
          <span className="inline-flex items-center gap-1 text-zinc-700">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#71717A' }} /> 4
          </span>
          <span className="inline-flex items-center gap-1 text-zinc-700">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#92400E' }} /> 6
          </span>
        </div>
      </div>

      {/* Filters */}
      {(match || battersInDeliveries.length > 1) && (
        <div className="flex flex-wrap gap-2">
          {match && match.innings.length > 1 && (
            <select
              value={inningsFilter}
              onChange={(e) => setInningsFilter(e.target.value)}
              className="h-8 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-800"
              aria-label="Filter wagon wheel by innings"
            >
              <option value="all">All Innings</option>
              {match.innings.map((inn) => {
                const t = match.teams.find((x) => x.id === inn.battingTeamId);
                return (
                  <option key={inn.id} value={inn.id}>
                    Inn {inn.inningsNumber}: {t?.shortName ?? 'Team'}
                  </option>
                );
              })}
            </select>
          )}

          {battersInDeliveries.length > 1 && (
            <select
              value={batterFilter}
              onChange={(e) => setBatterFilter(e.target.value)}
              className="h-8 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-800"
              aria-label="Filter wagon wheel by batter"
            >
              <option value="all">All Batters</option>
              {battersInDeliveries.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {filteredDeliveries.length === 0 ? (
        <p className="text-xs text-zinc-500 py-6 text-center">
          No scoring shots recorded for this filter yet.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <svg viewBox="0 0 320 320" className="w-full max-w-[280px] mx-auto select-none">
            <circle cx={cx} cy={cy} r={148} fill="#FAFAFA" stroke="#3F3F46" strokeWidth="2" />
            <circle
              cx={cx}
              cy={cy}
              r={92}
              fill="none"
              stroke="#52525B"
              strokeOpacity="0.5"
              strokeDasharray="4 4"
            />

            {/* Heatmap wedges */}
            {ZONES.map((z) => {
              const st = zoneStats.map.get(z.id);
              const heat = st ? st.runs / zoneStats.maxRuns : 0;
              const isSelected = activeZone === z.id;
              const labelPos = polar(cx, cy, 120, (z.startDeg + z.endDeg) / 2);
              return (
                <g
                  key={z.id}
                  onClick={() => setActiveZone((prev) => (prev === z.id ? null : z.id))}
                  className="cursor-pointer"
                >
                  <path
                    d={wedgePath(cx, cy, 26, 146, z.startDeg, z.endDeg)}
                    fill={heat > 0 ? '#E4E4E7' : '#F4F4F5'}
                    fillOpacity={heat > 0 ? 0.25 + heat * 0.45 : 0.45}
                    stroke={isSelected ? '#18181B' : '#D4D4D8'}
                    strokeWidth={isSelected ? '2' : '1'}
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={heat > 0 ? '#18181B' : '#71717A'}
                    fontSize="8.5"
                    fontWeight="700"
                  >
                    {z.short}
                  </text>
                </g>
              );
            })}

            {/* Shot rays */}
            {shotRays.map((ray) => {
              const end = polar(cx, cy, ray.radius, ray.angle);
              const dim = activeZone !== null && activeZone !== ray.dir;
              const stroke = getShotColor(ray.runs, ray.isFour, ray.isSix);
              return (
                <g key={ray.id} opacity={dim ? 0.18 : 0.92}>
                  <line
                    x1={cx}
                    y1={cy}
                    x2={end.x}
                    y2={end.y}
                    stroke={stroke}
                    strokeWidth={ray.isSix || ray.isFour ? '2.2' : '1.6'}
                    strokeLinecap="round"
                  />
                  <circle cx={end.x} cy={end.y} r={ray.isSix ? 3.4 : 2.6} fill={stroke} />
                </g>
              );
            })}

            {/* Center pitch */}
            <rect x={cx - 5} y={cy - 16} width="10" height="32" rx="2" fill="#52525B" />
            <circle cx={cx} cy={cy} r="3" fill="#F4F4F5" />
          </svg>

          {/* Zone breakdown table */}
          <div className="space-y-1.5">
            {SHOT_DIRECTIONS.map((sd) => {
              const st = zoneStats.map.get(sd.id);
              if (!st) return null;
              return (
                <button
                  key={sd.id}
                  type="button"
                  onClick={() => setActiveZone((prev) => (prev === sd.id ? null : sd.id))}
                  className={cn(
                    'w-full flex items-center justify-between rounded-xl border px-3 py-1.5 text-xs transition-colors cursor-pointer',
                    activeZone === sd.id
                      ? 'border-black bg-zinc-100 text-black'
                      : 'border-zinc-200 bg-white text-zinc-800'
                  )}
                >
                  <span className="font-medium">{sd.label}</span>
                  <span className="tabular-nums text-zinc-500">
                    <strong className="text-black">{st.runs}r</strong> ({st.count} shots
                    {st.fours > 0 ? ` • ${st.fours}×4` : ''}
                    {st.sixes > 0 ? ` • ${st.sixes}×6` : ''})
                  </span>
                </button>
              );
            })}
            {zoneStats.skippedCount > 0 && (
              <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-500">
                <span>Skipped / Unknown</span>
                <span className="tabular-nums">
                  {zoneStats.skippedRuns}r ({zoneStats.skippedCount} shots)
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
