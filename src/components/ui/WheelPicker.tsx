'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';

interface WheelPickerProps {
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  unitLabel?: string;
  label?: string;
  className?: string;
}

const ITEM_HEIGHT = 36;
const VISIBLE_ROWS = 5;
const CONTAINER_HEIGHT = ITEM_HEIGHT * VISIBLE_ROWS;
const SPACER_HEIGHT = ITEM_HEIGHT * 2;

export function WheelPicker({
  min,
  max,
  value,
  onChange,
  unitLabel,
  label,
  className,
}: WheelPickerProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isUserScrollingRef = useRef(false);
  const scrollEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedRef = useRef(value);

  // Mouse click-and-drag support for desktop
  const dragStateRef = useRef<{ active: boolean; startY: number; startTop: number; moved: boolean }>({
    active: false,
    startY: 0,
    startTop: 0,
    moved: false,
  });

  const options = useMemo(() => {
    const arr: number[] = [];
    for (let n = min; n <= max; n++) arr.push(n);
    return arr;
  }, [min, max]);

  const clampedValue = Math.max(min, Math.min(max, value));
  const [scrollingIdx, setScrollingIdx] = useState<number | null>(null);

  // Sync external value changes to scroll position
  useEffect(() => {
    lastCommittedRef.current = clampedValue;
    const targetIdx = clampedValue - min;
    const el = scrollRef.current;
    if (!el || isUserScrollingRef.current) return;
    const targetTop = targetIdx * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      el.scrollTo({ top: targetTop, behavior: 'auto' });
    }
  }, [clampedValue, min]);

  const commitIndex = (idx: number) => {
    const boundedIdx = Math.max(0, Math.min(options.length - 1, idx));
    const nextVal = options[boundedIdx];
    setScrollingIdx(null);
    if (nextVal !== lastCommittedRef.current) {
      lastCommittedRef.current = nextVal;
      onChange(nextVal);
    }
  };

  const scrollToIdx = (idx: number) => {
    const boundedIdx = Math.max(0, Math.min(options.length - 1, idx));
    isUserScrollingRef.current = false;
    commitIndex(boundedIdx);
    scrollRef.current?.scrollTo({
      top: boundedIdx * ITEM_HEIGHT,
      behavior: 'smooth',
    });
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    isUserScrollingRef.current = true;
    const idx = Math.round(el.scrollTop / ITEM_HEIGHT);
    const boundedIdx = Math.max(0, Math.min(options.length - 1, idx));
    setScrollingIdx(boundedIdx);

    if (scrollEndTimerRef.current) clearTimeout(scrollEndTimerRef.current);
    scrollEndTimerRef.current = setTimeout(() => {
      isUserScrollingRef.current = false;
      commitIndex(boundedIdx);
    }, 90);
  };

  useEffect(() => {
    return () => {
      if (scrollEndTimerRef.current) clearTimeout(scrollEndTimerRef.current);
    };
  }, []);

  const currentIdx = scrollingIdx ?? clampedValue - min;

  return (
    <div
      className={cn(
        'relative rounded-xl border border-zinc-200 bg-zinc-50/70 p-2 select-none',
        className
      )}
      role="spinbutton"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clampedValue}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          e.preventDefault();
          scrollToIdx(currentIdx - 1);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
          e.preventDefault();
          scrollToIdx(currentIdx + 1);
        }
      }}
    >
      {/* Top / Bottom Step Controls for one-tap precision */}
      <div className="flex items-center justify-between px-1 pb-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
          {label ?? 'Select'}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={currentIdx <= 0}
            onClick={() => scrollToIdx(currentIdx - 1)}
            aria-label={`Decrease ${label ?? 'value'}`}
            className="flex h-6 w-6 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700 hover:text-black disabled:opacity-30 cursor-pointer"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={currentIdx >= options.length - 1}
            onClick={() => scrollToIdx(currentIdx + 1)}
            aria-label={`Increase ${label ?? 'value'}`}
            className="flex h-6 w-6 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700 hover:text-black disabled:opacity-30 cursor-pointer"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Alarm-Clock Drum Viewport */}
      <div className="relative overflow-hidden rounded-lg bg-white border border-zinc-200" style={{ height: CONTAINER_HEIGHT }}>
        {/* Center Highlight Selection Band */}
        <div
          className="pointer-events-none absolute inset-x-2 top-1/2 -translate-y-1/2 rounded-lg border border-black/15 bg-zinc-100/90 flex items-center justify-end pr-3 z-0"
          style={{ height: ITEM_HEIGHT }}
        >
          {unitLabel && (
            <span className="text-[11px] font-semibold text-zinc-500">{unitLabel}</span>
          )}
        </div>

        {/* Top & Bottom Fade Masks */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-white via-white/80 to-transparent z-20" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-white via-white/80 to-transparent z-20" />

        {/* Scrollable Drum List */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          onMouseDown={(e) => {
            const el = scrollRef.current;
            if (!el) return;
            dragStateRef.current = {
              active: true,
              startY: e.clientY,
              startTop: el.scrollTop,
              moved: false,
            };
          }}
          onMouseMove={(e) => {
            const ds = dragStateRef.current;
            const el = scrollRef.current;
            if (!ds.active || !el) return;
            const dy = e.clientY - ds.startY;
            if (Math.abs(dy) > 3) ds.moved = true;
            el.scrollTop = ds.startTop - dy;
          }}
          onMouseUp={() => {
            dragStateRef.current.active = false;
          }}
          onMouseLeave={() => {
            dragStateRef.current.active = false;
          }}
          className="relative z-10 h-full overflow-y-auto snap-y snap-mandatory touch-pan-y cursor-grab active:cursor-grabbing [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
        >
          <div style={{ height: SPACER_HEIGHT }} aria-hidden="true" />
          {options.map((num, idx) => {
            const dist = Math.abs(idx - currentIdx);
            const isCenter = dist === 0;
            return (
              <button
                key={num}
                type="button"
                onClick={() => {
                  if (dragStateRef.current.moved) return;
                  scrollToIdx(idx);
                }}
                style={{ height: ITEM_HEIGHT }}
                className={cn(
                  'w-full snap-center flex items-center justify-center tabular-nums transition-all duration-100 cursor-pointer',
                  unitLabel ? 'pr-8' : '',
                  isCenter
                    ? 'text-lg font-extrabold text-black scale-105'
                    : dist === 1
                      ? 'text-sm font-semibold text-zinc-500 scale-95'
                      : 'text-xs font-medium text-zinc-300 scale-90'
                )}
              >
                {num}
              </button>
            );
          })}
          <div style={{ height: SPACER_HEIGHT }} aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
