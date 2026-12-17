'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  Eye,
  Play,
  Radio,
  Trash2,
  Trophy,
  UserCog,
  Zap,
} from 'lucide-react';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { MatchSetupWizard } from '@/components/matches/MatchSetupWizard';
import { ScorecardView } from '@/components/scoring/ScorecardView';
import { SuperOverModal } from '@/components/scoring/SuperOverModal';
import { PinConfirmDeleteDialog } from '@/components/ui/PinConfirmDeleteDialog';
import { MatchRulesSummaryCard } from '@/components/rules/MatchRulesConfigurator';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { canManageMatches, canScoreMatch, getMatchScorerNames } from '@/lib/cricket/permissions';
import { formatShortDate } from '@/lib/utils';

export default function MatchDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { state, activeProfile, activePlayer, deleteMatch, startSuperOver, isReady } = useAppStore();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [superOverOpen, setSuperOverOpen] = useState(false);

  if (!isReady) {
    return <div className="h-40 rounded-2xl bg-white animate-pulse" />;
  }

  const match = state.matches.find((m) => m.id === params.id);

  if (!match) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center space-y-2.5">
        <p className="text-sm font-semibold text-zinc-800">Match not found</p>
        <Button asChild size="sm" variant="outline">
          <Link href="/matches">Back</Link>
        </Button>
      </div>
    );
  }

  const isSetup = ['draft', 'attendance', 'teams', 'toss', 'rules'].includes(match.status);
  const isAdmin = canManageMatches(activeProfile);
  const canScore = canScoreMatch(match, activeProfile, activePlayer);
  const scorerNames = getMatchScorerNames(match);

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" /> Matches
        </Link>
        <div className="flex items-center gap-1.5 text-xs text-zinc-500">
          <Calendar className="h-3.5 w-3.5 text-zinc-400" />
          <span>{formatShortDate(match.completedAt ?? match.createdAt)}</span>
          <Badge variant={match.status === 'live' ? 'emerald' : 'secondary'}>
            {match.format} • {match.oversPerInnings}ov
          </Badge>
          {isAdmin && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setDeleteOpen(true)}
              className="h-7 w-7 p-0 text-red-600 hover:text-red-600 hover:bg-red-50"
              title="Delete Match"
              aria-label="Delete Match"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-base font-extrabold text-black">
          {match.matchName || `${match.teams[0]?.name} vs ${match.teams[1]?.name}`}
        </h1>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
          <UserCog className="h-3 w-3" />
          {scorerNames.length > 0 ? scorerNames.join(', ') : 'Admin'}
        </span>
      </div>

      {isSetup ? (
        <MatchSetupWizard match={match} />
      ) : (
        <div className="space-y-3.5">
          {match.status === 'live' && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Radio className="h-4 w-4 text-emerald-600 animate-pulse" />
                <div>
                  <p className="text-xs font-extrabold text-black">
                    Live • Innings {match.currentInningsNumber}
                  </p>
                  <p className="text-[11px] text-zinc-600">
                    {match.teams[0]?.shortName} vs {match.teams[1]?.shortName}
                  </p>
                </div>
              </div>
              <Button asChild size="sm" variant={canScore ? 'default' : 'outline'}>
                <Link href={`/matches/${match.id}/score`}>
                  {canScore ? (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current text-emerald-400" /> Score
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Watch
                    </>
                  )}
                </Link>
              </Button>
            </div>
          )}

          {match.result && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <Trophy className="h-5 w-5 text-amber-500 shrink-0" />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                    {match.result.resultType === 'tied' ? 'Draw / Tied' : 'Result'}
                  </p>
                  <p className="text-sm font-bold text-black">{match.result.resultSummary}</p>
                </div>
              </div>
              {match.result.resultType === 'tied' && canScore && (
                <Button type="button" size="sm" onClick={() => setSuperOverOpen(true)}>
                  <Zap className="h-3.5 w-3.5 text-amber-400" /> Super Over
                </Button>
              )}
            </div>
          )}

          <ScorecardView match={match} />
          <MatchRulesSummaryCard rules={match.rules} />
        </div>
      )}

      <PinConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete Match?"
        description={`Permanently delete "${match.matchName || 'this match'}"? Enter Admin 4-digit PIN.`}
        confirmLabel="Delete Match"
        onConfirm={async (pin) => {
          await deleteMatch(match.id, pin);
          router.push('/matches');
        }}
      />

      <SuperOverModal
        open={superOverOpen}
        onOpenChange={setSuperOverOpen}
        match={match}
        onConfirm={async (cfg) => {
          await startSuperOver(match.id, cfg);
          router.push(`/matches/${match.id}/score`);
        }}
      />
    </div>
  );
}
