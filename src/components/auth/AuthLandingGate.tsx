'use client';

import React from 'react';
import { BarChart3, ShieldCheck, Target, Zap } from 'lucide-react';
import { AuthFormsCard } from '@/components/auth/AuthFormsCard';

export function AuthLandingGate() {
  return (
    <div className="mx-auto max-w-4xl py-1 md:py-8">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 md:gap-5 items-start">
        {/* Compact Above-the-Fold Banner on Phone, Split Hero on Desktop */}
        <section className="md:col-span-6 rounded-2xl border border-zinc-200/90 bg-white bg-dot-subtle p-3.5 md:p-5 space-y-2.5 md:space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 shadow-xs">
              <Zap className="h-3.5 w-3.5 text-emerald-600" />
              <span className="text-[10px] font-extrabold tracking-wide text-black">SCOREIT</span>
            </div>
            <div className="flex md:hidden items-center gap-1.5 text-[10px] font-bold">
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-emerald-800">
                Live
              </span>
              <span className="rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-sky-800">
                Roles
              </span>
              <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-800">
                Stats
              </span>
            </div>
          </div>

          <h1 className="text-lg sm:text-2xl md:text-3xl font-extrabold tracking-tight text-black leading-tight">
            Sunday cricket,{' '}
            <span className="text-zinc-500">live &amp; tracked.</span>
          </h1>

          <div className="hidden md:grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 space-y-1.5">
              <Target className="h-4 w-4 text-emerald-600" />
              <p className="text-[11px] font-bold text-black leading-tight">Live Scoring</p>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 space-y-1.5">
              <ShieldCheck className="h-4 w-4 text-sky-600" />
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
