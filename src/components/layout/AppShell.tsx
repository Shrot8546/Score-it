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
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { SyncStatusBadge } from '@/components/sync/SyncPanel';
import { ScoreItTour } from '@/components/tour/ScoreItTour';
import { AuthLandingGate } from '@/components/auth/AuthLandingGate';

const NAV_ITEMS = [
  { href: '/', label: 'Home', icon: Home, tourId: 'nav-home' },
  { href: '/matches', label: 'Matches', icon: Trophy, tourId: 'nav-matches' },
  { href: '/players', label: 'Players', icon: Users, tourId: 'nav-players' },
  { href: '/leaderboards', label: 'Leaders', icon: BarChart3, tourId: 'nav-leaders' },
  { href: '/profile', label: 'Profile', icon: UserCircle2, tourId: 'nav-profile' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { activePlayer, activeProfile, isReady, syncStatus } = useAppStore();

  const isScoringScreen = pathname?.includes('/score');

  if (!isReady) {
    return (
      <div className="min-h-dvh bg-[#090B0E] text-zinc-100 flex flex-col items-center justify-center gap-3 p-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/40">
          <Zap className="h-5 w-5 text-emerald-400 animate-pulse" />
        </div>
        <p className="text-xs font-semibold text-zinc-400">Loading ScoreIt...</p>
      </div>
    );
  }

  if (!activeProfile) {
    return (
      <div className="min-h-dvh bg-[#090B0E] text-zinc-100 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-[#1D222B] bg-[#090B0E]/92 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/40">
                <Zap className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="leading-tight">
                <span className="block text-sm font-extrabold tracking-tight text-white">
                  ScoreIt
                </span>
                <span className="block text-[10px] font-medium text-zinc-400">
                  Colony Cricket
                </span>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-zinc-400">Sign In Required</span>
          </div>
        </header>
        <main className="flex-1 mx-auto w-full max-w-5xl px-4 py-4">
          <AuthLandingGate />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#090B0E] text-zinc-100 flex flex-col">
      {!isScoringScreen && (
        <header className="sticky top-0 z-30 border-b border-[#1D222B] bg-[#090B0E]/92 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 gap-2">
            <Link href="/" className="flex items-center gap-2.5 shrink-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/40">
                <Zap className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="leading-tight">
                <span className="block text-sm font-extrabold tracking-tight text-white">
                  ScoreIt
                </span>
                <span className="block text-[10px] font-medium text-zinc-400">
                  Colony Cricket
                </span>
              </div>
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
                      'flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors',
                      active
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'text-zinc-400 hover:bg-[#14181F] hover:text-zinc-100'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5 shrink-0">
              {(syncStatus.pendingCount > 0 || syncStatus.failedCount > 0) && (
                <Link href="/profile#sync" className="hidden sm:inline-flex">
                  <SyncStatusBadge />
                </Link>
              )}

              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#272E3B] bg-[#12161E] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:border-[#343E4F]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span className="max-w-[76px] truncate">
                  {activePlayer?.fullName.split(' ')[0] ||
                    activeProfile?.fullName.split(' ')[0] ||
                    'Sign In'}
                </span>
              </Link>
            </div>
          </div>
        </header>
      )}

      <main
        className={cn(
          'flex-1 mx-auto w-full max-w-5xl',
          isScoringScreen ? 'px-0 py-0' : 'px-4 pt-4 pb-24 md:pb-10'
        )}
      >
        {children}
      </main>

      {!isScoringScreen && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#1D222B] bg-[#0B0E12]/95 backdrop-blur-md pb-safe">
          <div className="grid grid-cols-5 h-15">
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
                    'flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors',
                    active ? 'text-emerald-400' : 'text-zinc-500 hover:text-zinc-300'
                  )}
                >
                  <Icon className={cn('h-5 w-5', active && 'stroke-[2.25]')} />
                  <span>{item.label}</span>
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
