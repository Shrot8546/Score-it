'use client';

import React from 'react';
import { BarChart3, ShieldCheck, Target, Zap } from 'lucide-react';
import { AuthFormsCard } from '@/components/auth/AuthFormsCard';

export function AuthLandingGate() {
  return (
    <div className="mx-auto max-w-4xl py-4 md:py-10">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        <section className="md:col-span-6 space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-100 px-3 py-1">
            <Zap className="h-3.5 w-3.5 text-black" />
            <span className="text-[11px] font-bold tracking-wide text-zinc-700">
              SCOREIT • COLONY CRICKET
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-black leading-tight">
              Every Sunday ball,{' '}
              <span className="text-zinc-500">scored &amp; tracked.</span>
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Sign in with your mobile number &amp; 4-digit PIN to watch live matches, track career
              ratings, and follow leaderboards.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 divide-y divide-zinc-200">
            <div className="flex items-center gap-3 px-3.5 py-2.5">
              <Target className="h-4 w-4 text-emerald-600 shrink-0" />
              <p className="text-xs text-zinc-700">Live ball-by-ball scoreboard &amp; wagon wheels</p>
            </div>
            <div className="flex items-center gap-3 px-3.5 py-2.5">
              <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0" />
              <p className="text-xs text-zinc-700">Admin match control &amp; scorer permissions</p>
            </div>
            <div className="flex items-center gap-3 px-3.5 py-2.5">
              <BarChart3 className="h-4 w-4 text-amber-500 shrink-0" />
              <p className="text-xs text-zinc-700">Permanent player IDs &amp; 0–100 career ratings</p>
            </div>
          </div>
        </section>

        <section className="md:col-span-6 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 px-1">
            Sign in to continue
          </p>
          <AuthFormsCard />
        </section>
      </div>
    </div>
  );
}
