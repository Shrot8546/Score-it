'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Trophy,
  Users,
  BarChart3,
  UserCircle2,
  Zap,
  ShieldCheck,
  Radio,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { SyncStatusBadge } from '@/components/sync/SyncPanel';
import { ScoreItTour } from '@/components/tour/ScoreItTour';
import { AuthLandingGate } from '@/components/auth/AuthLandingGate';

const NAV_ITEMS = [
  { href: '/', label: 'Home', icon: Home, tourId: 'nav-home', accent: 'text-black', activePill: 'bg-zinc-100' },
  { href: '/matches', label: 'Matches', icon: Trophy, tourId: 'nav-matches', accent: 'text-emerald-600', activePill: 'bg-emerald-50' },
  { href: '/players', label: 'Players', icon: Users, tourId: 'nav-players', accent: 'text-sky-600', activePill: 'bg-sky-50' },
  { href: '/leaderboards', label: 'Leaders', icon: BarChart3, tourId: 'nav-leaders', accent: 'text-amber-600', activePill: 'bg-amber-50' },
  { href: '/profile', label: 'Profile', icon: UserCircle2, tourId: 'nav-profile', accent: 'text-indigo-600', activePill: 'bg-indigo-50' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { activePlayer, activeProfile, isReady, syncStatus } = useAppStore();

  const isScoringScreen = pathname?.includes('/score');

  if (!isReady) {
    return (
      <div className="min-h-dvh bg-white text-zinc-950 flex flex-col items-center justify-center gap-2.5 p-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-black text-white">
          <Zap className="h-5 w-5 animate-pulse" />
        </div>
        <p className="text-xs font-semibold text-zinc-500">Loading...</p>
      </div>
    );
  }

  if (!activeProfile) {
    return (
      <div className="min-h-dvh bg-white text-zinc-950 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-12 max-w-5xl items-center justify-between px-4">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-black text-white">
                <Zap className="h-3.5 w-3.5" />
              </div>
              <span className="text-sm font-extrabold tracking-tight text-black">ScoreIt</span>
            </div>
            <span className="text-[11px] font-semibold text-zinc-500">Sign In</span>
          </div>
        </header>
        <main className="flex-1 mx-auto w-full max-w-5xl px-4 py-4">
          <AuthLandingGate />
        </main>
      </div>
    );
  }

  const showSyncBadge =
    syncStatus.pendingCount > 0 || syncStatus.failedCount > 0 || Boolean(syncStatus.lastError);

  return (
    <div className="min-h-dvh bg-zinc-50/75 text-zinc-950 flex flex-col">
      {!isScoringScreen && (
        <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-xl">
          <div className="mx-auto flex h-12 max-w-5xl items-center justify-between px-4 gap-2">
            <Link href="/" className="flex items-center gap-2 shrink-0 active:scale-95 transition-transform" aria-label="Home">
              <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-black text-white shadow-xs">
                <Zap className="h-3.5 w-3.5" />
              </div>
              <span className="text-sm font-extrabold tracking-tight text-black">ScoreIt</span>
            </Link>

            {/* Desktop navigation */}
            <nav className="hidden md:flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname?.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    data-tour={item.tourId}
                    className={cn(
                      'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                      active
                        ? 'bg-black text-white'
                        : 'text-zinc-600 hover:bg-zinc-100 hover:text-black'
                    )}
                  >
                    <Icon className={cn('h-3.5 w-3.5', !active && item.accent)} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5 shrink-0">
              {showSyncBadge && (
                <Link href="/profile#sync" className="inline-flex">
                  <SyncStatusBadge />
                </Link>
              )}

              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-semibold text-zinc-900 hover:border-zinc-400"
                title={`Signed in as ${activeProfile.fullName} (${activeProfile.role})`}
              >
                {activeProfile.role === 'admin' ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
                ) : activeProfile.role === 'scorer' ? (
                  <Radio className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />
                )}
                <span className="max-w-[76px] truncate">
                  {activePlayer?.fullName.split(' ')[0] || activeProfile.fullName.split(' ')[0]}
                </span>
              </Link>
            </div>
          </div>
        </header>
      )}

      <main
        className={cn(
          'flex-1 mx-auto w-full max-w-5xl',
          isScoringScreen ? 'px-0 py-0' : 'px-4 pt-3 pb-20 md:pb-8'
        )}
      >
        {children}
      </main>

      {!isScoringScreen && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-zinc-200/80 bg-white/92 backdrop-blur-xl pb-safe shadow-[0_-2px_12px_rgba(0,0,0,0.04)]">
          <div className="grid grid-cols-5 h-15 px-1">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === '/'
                  ? pathname === '/'
                  : pathname?.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-tour={item.tourId}
                  className={cn(
                    'flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-transform active:scale-90',
                    active ? 'text-black' : 'text-zinc-400 hover:text-zinc-700'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
                      active ? item.activePill : 'bg-transparent'
                    )}
                  >
                    <Icon className={cn('h-4 w-4', active ? `${item.accent} stroke-[2.3]` : '')} />
                  </span>
                  <span className={active ? 'font-bold text-black' : ''}>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      <ScoreItTour />
    </div>
  );
}
