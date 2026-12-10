'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { LiveScoringBoard } from '@/components/scoring/LiveScoringBoard';
import { Button } from '@/components/ui/button';

export default function MatchScorePage() {
  const params = useParams<{ id: string }>();
  const { state, isReady } = useAppStore();

  if (!isReady) {
    return (
      <div className="min-h-dvh bg-[#090B0E] p-4 flex items-center justify-center">
        <div className="h-8 w-8 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  const match = state.matches.find((m) => m.id === params.id);

  if (!match) {
    return (
      <div className="p-6 text-center space-y-3">
        <p className="text-sm text-zinc-300">Match not found.</p>
        <Button asChild>
          <Link href="/matches">Back to Matches</Link>
        </Button>
      </div>
    );
  }

  return <LiveScoringBoard match={match} />;
}
