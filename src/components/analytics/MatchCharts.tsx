'use client';

import React from 'react';
import type { InningsScorecard, PlayerMatchFormPoint } from '@/types/cricket';

export function OverByOverChart({ scorecards }: { scorecards: InningsScorecard[] }) {
  const maxOvers = Math.max(
    1,
    ...scorecards.flatMap((s) => s.overByOver.map((o) => o.overNumber))
  );
  const maxRunsInOver = Math.max(
    6,
    ...scorecards.flatMap((s) => s.overByOver.map((o) => o.runsInOver))
  );

  const inn1 = scorecards[0];
  const inn2 = scorecards[1];

  const width = Math.max(320, maxOvers * 38);
  const height = 165;
  const chartBottom = 135;
  const chartTop = 18;
  const usableHeight = chartBottom - chartTop;

  return (
    <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-zinc-100">Over-by-Over Scoring</h4>
        <div className="flex items-center gap-3 text-[11px]">
          {inn1 && (
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> {inn1.battingTeam.shortName}
            </span>
          )}
          {inn2 && (
            <span className="inline-flex items-center gap-1 text-sky-300">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" /> {inn2.battingTeam.shortName}
            </span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[300px] h-40">
          {[0, 0.5, 1].map((pct) => {
            const y = chartBottom - pct * usableHeight;
            const val = Math.round(pct * maxRunsInOver);
            return (
              <g key={pct}>
                <line x1={26} y1={y} x2={width - 8} y2={y} stroke="#1F2631" strokeWidth="1" />
                <text x={4} y={y + 3} fill="#71717A" fontSize="9">
                  {val}
                </text>
              </g>
            );
          })}

          {Array.from({ length: maxOvers }, (_, idx) => {
            const ovNum = idx + 1;
            const xGroup = 32 + idx * ((width - 42) / maxOvers);
            const barW = inn2 ? 11 : 18;

            const o1 = inn1?.overByOver.find((o) => o.overNumber === ovNum);
            const o2 = inn2?.overByOver.find((o) => o.overNumber === ovNum);

            const h1 = o1 ? (o1.runsInOver / maxRunsInOver) * usableHeight : 0;
            const h2 = o2 ? (o2.runsInOver / maxRunsInOver) * usableHeight : 0;

            return (
              <g key={ovNum}>
                {o1 && (
                  <>
                    <rect
                      x={xGroup}
                      y={chartBottom - h1}
                      width={barW}
                      height={Math.max(2, h1)}
                      rx="3"
                      fill="#10B981"
                    />
                    {o1.wicketsInOver > 0 && (
                      <circle
                        cx={xGroup + barW / 2}
                        cy={Math.max(8, chartBottom - h1 - 6)}
                        r="3.5"
                        fill="#EF4444"
                      />
                    )}
                  </>
                )}
                {o2 && (
                  <>
                    <rect
                      x={xGroup + barW + 2}
                      y={chartBottom - h2}
                      width={barW}
                      height={Math.max(2, h2)}
                      rx="3"
                      fill="#38BDF8"
                    />
                    {o2.wicketsInOver > 0 && (
                      <circle
                        cx={xGroup + barW + 2 + barW / 2}
                        cy={Math.max(8, chartBottom - h2 - 6)}
                        r="3.5"
                        fill="#EF4444"
                      />
                    )}
                  </>
                )}
                <text
                  x={xGroup + (inn2 ? barW : barW / 2)}
                  y={152}
                  textAnchor="middle"
                  fill="#A1A1AA"
                  fontSize="9"
                >
                  {ovNum}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function RunRateChart({ scorecards }: { scorecards: InningsScorecard[] }) {
  const allPoints = scorecards.flatMap((s) => s.overByOver);
  if (allPoints.length === 0) return null;

  const maxOvers = Math.max(1, ...allPoints.map((p) => p.overNumber));
  const maxRate = Math.max(
    12,
    ...allPoints.map((p) => Math.max(p.runRate, p.requiredRunRate ?? 0))
  );

  const width = 340;
  const height = 155;
  const left = 28;
  const right = width - 12;
  const top = 14;
  const bottom = 130;

  const toCoords = (ov: number, rate: number) => {
    const x =
      maxOvers === 1
        ? (left + right) / 2
        : left + ((ov - 1) / (maxOvers - 1)) * (right - left);
    const y = bottom - (Math.min(maxRate, rate) / maxRate) * (bottom - top);
    return { x, y };
  };

  const inn1 = scorecards[0];
  const inn2 = scorecards[1];

  const makePath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const inn1Pts = (inn1?.overByOver ?? []).map((o) => toCoords(o.overNumber, o.runRate));
  const inn2Pts = (inn2?.overByOver ?? []).map((o) => toCoords(o.overNumber, o.runRate));
  const rrrPts = (inn2?.overByOver ?? [])
    .filter((o) => o.requiredRunRate !== null)
    .map((o) => toCoords(o.overNumber, o.requiredRunRate!));

  return (
    <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-zinc-100">Run Rate & Required Run Rate</h4>
        <div className="flex items-center gap-3 text-[11px]">
          {inn1 && <span className="text-emerald-300">― {inn1.battingTeam.shortName} RR</span>}
          {inn2 && <span className="text-sky-300">― {inn2.battingTeam.shortName} RR</span>}
          {rrrPts.length > 0 && <span className="text-amber-300">╌ Req RR</span>}
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36">
        {[0, 0.5, 1].map((pct) => {
          const y = bottom - pct * (bottom - top);
          return (
            <g key={pct}>
              <line x1={left} y1={y} x2={right} y2={y} stroke="#1F2631" strokeWidth="1" />
              <text x={3} y={y + 3} fill="#71717A" fontSize="9">
                {Math.round(pct * maxRate)}
              </text>
            </g>
          );
        })}

        {inn1Pts.length > 0 && (
          <path d={makePath(inn1Pts)} fill="none" stroke="#10B981" strokeWidth="2.2" />
        )}
        {inn2Pts.length > 0 && (
          <path d={makePath(inn2Pts)} fill="none" stroke="#38BDF8" strokeWidth="2.2" />
        )}
        {rrrPts.length > 0 && (
          <path
            d={makePath(rrrPts)}
            fill="none"
            stroke="#F59E0B"
            strokeWidth="1.8"
            strokeDasharray="4 4"
          />
        )}

        {inn1Pts.map((p, i) => (
          <circle key={`1-${i}`} cx={p.x} cy={p.y} r="2.8" fill="#10B981" />
        ))}
        {inn2Pts.map((p, i) => (
          <circle key={`2-${i}`} cx={p.x} cy={p.y} r="2.8" fill="#38BDF8" />
        ))}
      </svg>
    </div>
  );
}

export function CareerProgressionChart({ points }: { points: PlayerMatchFormPoint[] }) {
  if (points.length === 0) return null;

  const maxRuns = Math.max(10, ...points.map((p) => p.runs));
  const width = 340;
  const height = 140;
  const left = 26;
  const right = width - 16;
  const top = 16;
  const bottom = 114;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1 ? (left + right) / 2 : left + (idx / (points.length - 1)) * (right - left);
    const y = bottom - (p.runs / maxRuns) * (bottom - top);
    return { x, y, ...p };
  });

  const path = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  return (
    <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-zinc-100">Runs & Wickets Progression</h4>
        <span className="text-[11px] text-zinc-400">Across {points.length} matches</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-32">
        <line x1={left} y1={bottom} x2={right} y2={bottom} stroke="#1F2631" strokeWidth="1" />
        <line x1={left} y1={top} x2={right} y2={top} stroke="#1F2631" strokeWidth="1" />
        <text x={2} y={top + 4} fill="#71717A" fontSize="9">
          {maxRuns}
        </text>
        <text x={2} y={bottom + 2} fill="#71717A" fontSize="9">
          0
        </text>
        {coords.length > 1 && (
          <path d={path} fill="none" stroke="#10B981" strokeWidth="2.2" />
        )}
        {coords.map((c, i) => (
          <g key={c.matchId + i}>
            <circle cx={c.x} cy={c.y} r="4" fill="#10B981" />
            <text x={c.x} y={c.y - 8} textAnchor="middle" fill="#E4E4E7" fontSize="8.5" fontWeight="700">
              {c.runs}r{c.wickets > 0 ? `/${c.wickets}w` : ''}
            </text>
            <text x={c.x} y={130} textAnchor="middle" fill="#71717A" fontSize="8">
              M{i + 1}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
