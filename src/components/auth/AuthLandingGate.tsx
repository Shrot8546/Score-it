'use client';

import React from 'react';
import { BarChart3, ShieldCheck, Target, Zap } from 'lucide-react';
import { AuthFormsCard } from '@/components/auth/AuthFormsCard';

export function AuthLandingGate() {
  return (
    <div className="mx-auto max-w-4xl py-3 md:py-8">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        <section className="md:col-span-6 rounded-2xl border border-zinc-200 bg-white bg-dot-subtle p-5 space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 shadow-xs">
            <Zap className="h-3.5 w-3.5 text-emerald-600" />
            <span className="text-[11px] font-bold tracking-wide text-black">SCOREIT</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-black leading-tight">
            Sunday cricket,{' '}
            <span className="text-zinc-500">live &amp; tracked.</span>
          </h1>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 space-y-1.5">
              <Target className="h-4 w-4 text-emerald-600" />
              <p className="text-[11px] font-bold text-black leading-tight">Live Scoring</p>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-2.5 space-y-1.5">
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
              <p className="text-[11px] font-bold text-black leading-tight">Team Roles</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 space-y-1.5">
              <BarChart3 className="h-4 w-4 text-amber-600" />
              <p className="text-[11px] font-bold text-black leading-tight">Rankings</p>
            </div>
          </div>
        </section>

        <section className="md:col-span-6">
          <AuthFormsCard />
        </section>
      </div>
    </div>
  );
}
