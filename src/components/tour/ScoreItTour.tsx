'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';

interface TourStep {
  id: string;
  title: string;
  description: string;
  targetSelector: string;
  route?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'home',
    title: 'Home Dashboard',
    description:
      'Your Sunday match-day hub: start a new match, resume live scoring, view your career snapshot, and check recent results.',
    targetSelector: '[data-tour="nav-home"]',
    route: '/',
  },
  {
    id: 'matches',
    title: 'Matches & Setup',
    description:
      'Create T10–T20 or custom matches, check in registered and guest players, auto-balance teams, and configure gully rules.',
    targetSelector: '[data-tour="nav-matches"]',
    route: '/matches',
  },
  {
    id: 'live-scoring',
    title: 'Live Scoring & Rules',
    description:
      'One-handed scoring keypad saves every ball locally in IndexedDB first, records shot directions on the wagon wheel, and lets you edit deliveries or match rules mid-game.',
    targetSelector: '[data-tour="cta-new-match"]',
    route: '/',
  },
  {
    id: 'players',
    title: 'Players & Comparison',
    description:
      'Browse permanent Player UIDs, compare two or more players side-by-side, inspect career stats, and link guest identities later.',
    targetSelector: '[data-tour="nav-players"]',
    route: '/players',
  },
  {
    id: 'leaderboards',
    title: 'Leaderboards',
    description:
      'Filter 11 batting, bowling, fielding, and Player Rating rankings by All-time, Current Year, Last 30 Days, or Last 5/10 Matches.',
    targetSelector: '[data-tour="nav-leaders"]',
    route: '/leaderboards',
  },
  {
    id: 'profile',
    title: 'Player Profile & Sync',
    description:
      'Verify your email, match your permanent Player ID with your mobile number, view your 0–100 rating, configure sync, or replay this tour.',
    targetSelector: '[data-tour="nav-profile"]',
    route: '/profile',
  },
  {
    id: 'history',
    title: 'Match History & Analytics',
    description:
      'Open any completed match for full scorecards, partnerships, over-by-over run-rate charts, wagon wheels, and correction audit logs.',
    targetSelector: '[data-tour="nav-matches"]',
    route: '/matches',
  },
];

export function ScoreItTour() {
  const pathname = usePathname();
  const router = useRouter();
  const { tourOpen, completeTour } = useAppStore();
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const isScoringScreen = pathname?.includes('/score');

  const step = TOUR_STEPS[stepIdx];

  useEffect(() => {
    if (!tourOpen || isScoringScreen || !step) return;

    if (step.route && pathname !== step.route) {
      router.push(step.route);
    }

    const findTarget = () => {
      const candidates = Array.from(document.querySelectorAll(step.targetSelector));
      const visible = candidates.find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      if (visible) {
        setRect(visible.getBoundingClientRect());
      } else {
        setRect(null);
      }
    };

    const timer = window.setTimeout(findTarget, 120);
    window.addEventListener('resize', findTarget);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', findTarget);
    };
  }, [tourOpen, isScoringScreen, step, pathname, router]);

  // Never interrupt an active scoring session
  if (!tourOpen || isScoringScreen || !step) return null;

  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-50 pointer-events-auto">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-[1px]" />

      {/* Highlight ring around actual UI element */}
      {rect && (
        <div
          className="fixed rounded-xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] pointer-events-none transition-all duration-200"
          style={{
            top: Math.max(4, rect.top - 4),
            left: Math.max(4, rect.left - 4),
            width: rect.width + 8,
            height: rect.height + 8,
          }}
        />
      )}

      {/* Responsive Tour Card */}
      <div className="fixed inset-x-3 bottom-20 md:bottom-8 md:left-1/2 md:-translate-x-1/2 md:max-w-md rounded-2xl border border-emerald-500/40 bg-[#11161D] p-4 text-zinc-100 shadow-2xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              ScoreIt Tour • {stepIdx + 1} / {TOUR_STEPS.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void completeTour()}
            className="text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            Skip <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Progress dots */}
        <div className="flex gap-1">
          {TOUR_STEPS.map((s, i) => (
            <div
              key={s.id}
              className={`h-1 flex-1 rounded-full transition-colors ${
                i <= stepIdx ? 'bg-emerald-400' : 'bg-[#262E3B]'
              }`}
            />
          ))}
        </div>

        <div>
          <h3 className="text-base font-bold text-white">{step.title}</h3>
          <p className="text-xs text-zinc-300 mt-1 leading-relaxed">{step.description}</p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isFirst}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Previous
          </Button>

          {isLast ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setStepIdx(0);
                void completeTour();
              }}
            >
              Finish Tour
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
