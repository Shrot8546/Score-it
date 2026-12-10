'use client';

import React from 'react';
import { BarChart3, ShieldCheck, Target, Zap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { AuthFormsCard } from '@/components/auth/AuthFormsCard';

export function AuthLandingGate() {
  return (
    <div className="mx-auto max-w-4xl py-4 md:py-10 space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        {/* Landing Intro */}
        <section className="md:col-span-6 space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1">
            <Zap className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-[11px] font-bold tracking-wide text-emerald-300">
              SCOREIT • SUNDAY COLONY CRICKET
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
              Every Sunday ball,{' '}
              <span className="text-emerald-400">scored &amp; tracked.</span>
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Sign in with your mobile number &amp; 4-digit PIN to watch live matches, view
              wagon wheels, track your career rating, and follow Sunday leaderboards.
            </p>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex items-start gap-3 rounded-2xl border border-[#1E242E] bg-[#11151B] p-3">
              <Target className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-white">Live Match &amp; Wagon Wheel</p>
                <p className="text-[11px] text-zinc-400">
                  Real-time ball-by-ball scoreboard, partnerships, run-rate graphs &amp; shot zones.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-[#1E242E] bg-[#11151B] p-3">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-white">Admin Match Control &amp; Team Scorers</p>
                <p className="text-[11px] text-zinc-400">
                  Admin creates matches, sets custom rules, and assigns 1 scorer per team.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-[#1E242E] bg-[#11151B] p-3">
              <BarChart3 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-white">Permanent Player IDs &amp; Ratings</p>
                <p className="text-[11px] text-zinc-400">
                  Every innings, catch, boundary, and bowling spell builds your 0–100 career rating.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">Mobile-First</Badge>
            <Badge variant="outline">Offline IndexedDB</Badge>
            <Badge variant="outline">Supabase Live Sync</Badge>
          </div>
        </section>

        {/* Login / Sign-Up Gate */}
        <section className="md:col-span-6 space-y-2">
          <div className="flex items-center justify-between px-1">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Sign in to continue
            </p>
            <span className="text-[11px] text-zinc-500">Account required</span>
          </div>
          <AuthFormsCard />
        </section>
      </div>
    </div>
  );
}
