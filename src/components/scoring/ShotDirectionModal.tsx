'use client';

import React from 'react';
import type { ShotDirection } from '@/types/cricket';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ShotZone {
  id: Exclude<ShotDirection, 'skip'>;
  label: string;
  short: string;
  startDeg: number;
  endDeg: number;
}

const ZONES: ShotZone[] = [
  { id: 'straight', label: 'Straight', short: 'STRAIGHT', startDeg: -18, endDeg: 18 },
  { id: 'long_off', label: 'Long Off', short: 'LONG OFF', startDeg: 18, endDeg: 54 },
  { id: 'extra_cover', label: 'Extra Cover', short: 'EX COVER', startDeg: 54, endDeg: 90 },
  { id: 'cover', label: 'Cover', short: 'COVER', startDeg: 90, endDeg: 122 },
  { id: 'point', label: 'Point', short: 'POINT', startDeg: 122, endDeg: 154 },
  { id: 'third_man', label: 'Third Man', short: '3RD MAN', startDeg: 154, endDeg: 184 },
  { id: 'fine_leg', label: 'Fine Leg', short: 'FINE LEG', startDeg: 184, endDeg: 222 },
  { id: 'square_leg', label: 'Square Leg', short: 'SQ LEG', startDeg: 222, endDeg: 266 },
  { id: 'midwicket', label: 'Midwicket', short: 'MIDWKT', startDeg: 266, endDeg: 308 },
  { id: 'long_on', label: 'Long On', short: 'LONG ON', startDeg: 308, endDeg: 342 },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeWedge(cx: number, cy: number, rInner: number, rOuter: number, startDeg: number, endDeg: number) {
  const p1 = polarToCartesian(cx, cy, rOuter, startDeg);
  const p2 = polarToCartesian(cx, cy, rOuter, endDeg);
  const p3 = polarToCartesian(cx, cy, rInner, endDeg);
  const p4 = polarToCartesian(cx, cy, rInner, startDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

interface ShotDirectionModalProps {
  open: boolean;
  runsLabel: string;
  selectedDirection?: ShotDirection | null;
  onSelect: (direction: ShotDirection) => void;
  onCancel?: () => void;
}

export function ShotDirectionModal({
  open,
  runsLabel,
  selectedDirection,
  onSelect,
  onCancel,
}: ShotDirectionModalProps) {
  const cx = 160;
  const cy = 160;
  const rInner = 34;
  const rOuter = 146;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel?.()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span>Shot Direction</span>
            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
              {runsLabel}
            </span>
          </DialogTitle>
          <DialogDescription>
            Tap where the ball was hit on the ground (one tap saves immediately).
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center my-1">
          <div className="flex w-full justify-between px-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
            <span>Leg Side</span>
            <span>Bowler End ↑</span>
            <span>Off Side</span>
          </div>

          <svg viewBox="0 0 320 320" className="w-full max-w-[300px] select-none touch-manipulation">
            {/* Outer boundary background */}
            <circle cx={cx} cy={cy} r={150} fill="#0A130F" stroke="#1F3B2E" strokeWidth="2" />
            {/* 30-yard circle */}
            <circle
              cx={cx}
              cy={cy}
              r={92}
              fill="none"
              stroke="#10B981"
              strokeOpacity="0.22"
              strokeDasharray="4 4"
            />

            {ZONES.map((z) => {
              const path = describeWedge(cx, cy, rInner, rOuter, z.startDeg, z.endDeg);
              const midDeg = (z.startDeg + z.endDeg) / 2;
              const labelPos = polarToCartesian(cx, cy, 108, midDeg);
              const isSelected = selectedDirection === z.id;
              return (
                <g
                  key={z.id}
                  onClick={() => onSelect(z.id)}
                  className="cursor-pointer group"
                >
                  <path
                    d={path}
                    fill={isSelected ? '#10B981' : '#13221B'}
                    fillOpacity={isSelected ? 0.35 : 0.78}
                    stroke="#243A30"
                    strokeWidth="1.5"
                    className="transition-colors hover:fill-emerald-500/30 active:fill-emerald-500/45"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={isSelected ? '#6EE7B7' : '#D4D4D8'}
                    fontSize="9.5"
                    fontWeight="700"
                    className="pointer-events-none tracking-tight"
                  >
                    {z.short}
                  </text>
                </g>
              );
            })}

            {/* Center Pitch */}
            <circle cx={cx} cy={cy} r={32} fill="#0E1418" stroke="#2D3748" strokeWidth="1.5" />
            <rect x={cx - 7} y={cy - 22} width="14" height="44" rx="2" fill="#927A5B" opacity="0.85" />
            <line x1={cx - 10} y1={cy - 14} x2={cx + 10} y2={cy - 14} stroke="#E4E4E7" strokeWidth="1" />
            <line x1={cx - 10} y1={cy + 14} x2={cx + 10} y2={cy + 14} stroke="#E4E4E7" strokeWidth="1" />
            <circle cx={cx} cy={cy + 10} r="3" fill="#10B981" />
          </svg>
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            className="flex-1 h-11"
            onClick={() => onSelect('skip')}
          >
            Skip / Unknown
          </Button>
          {onCancel && (
            <Button type="button" variant="outline" className="h-11" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
