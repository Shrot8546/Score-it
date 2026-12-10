'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Calendar, Eye, Play, Trash2, Trophy, Zap } from 'lucide-react';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { MatchSetupWizard } from '@/components/matches/MatchSetupWizard';
import { ScorerAssignmentCard } from '@/components/matches/ScorerAssignmentCard';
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
    return <div className="h-40 rounded-2xl bg-[#11151B] animate-pulse" />;
  }

  const match = state.matches.find((m) => m.id === params.id);

  if (!match) {
    return (
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-zinc-200">Match not found</p>
        <Button asChild size="sm" variant="secondary">
          <Link href="/matches">Back to Matches</Link>
        </Button>
      </div>
    );
  }

  const isSetup = ['draft', 'attendance', 'teams', 'toss', 'rules'].includes(match.status);
  const isAdmin = canManageMatches(activeProfile);
  const canScore = canScoreMatch(match, activeProfile, activePlayer);
  const scorerNames = getMatchScorerNames(match);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Matches
        </Link>
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <Calendar className="h-3.5 w-3.5" />
          <span>{formatShortDate(match.completedAt ?? match.createdAt)}</span>
          <Badge variant={match.status === 'live' ? 'default' : 'secondary'}>
            {match.format} • {match.oversPerInnings} ov
          </Badge>
          {isAdmin && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setDeleteOpen(true)}
              className="h-7 px-2 text-red-400 hover:text-red-300 hover:bg-red-500/10"
              title="Delete Match"
              aria-label="Delete Match"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      <div>
        <h1 className="text-xl font-extrabold text-white">
          {match.matchName || `${match.teams[0]?.name} vs ${match.teams[1]?.name}`}
        </h1>
        <p className="text-xs text-zinc-400 mt-0.5">
          {match.teams[0]?.name} vs {match.teams[1]?.name}
        </p>
      </div>

      {isSetup ? (
        <MatchSetupWizard match={match} />
      ) : (
        <div className="space-y-4">
          {match.status === 'live' && (
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex items-center justify-between gap-3">
              <div>
                <Badge>LIVE IN PROGRESS</Badge>
                <p className="text-sm font-bold text-white mt-1">
                  Innings {match.currentInningsNumber}
                </p>
                <p className="text-xs text-zinc-300 mt-0.5">
                  Scorer: {scorerNames.length > 0 ? scorerNames.join(', ') : 'Admin Only'}
                </p>
              </div>
              <Button asChild variant={canScore ? 'default' : 'secondary'}>
                <Link href={`/matches/${match.id}/score`}>
                  {canScore ? (
                    <>
                      <Play className="h-4 w-4 fill-current" /> Open Scorer
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4" /> Watch Live (Spectate)
                    </>
                  )}
                </Link>
              </Button>
            </div>
          )}

          <ScorerAssignmentCard match={match} />

          {match.result && (
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Trophy className="h-5 w-5 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    {match.result.resultType === 'tied' ? 'Match Tied / Draw' : 'Final Result'}
                  </p>
                  <p className="text-sm font-bold text-white">{match.result.resultSummary}</p>
                </div>
              </div>
              {match.result.resultType === 'tied' && canScore && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setSuperOverOpen(true)}
                  className="bg-amber-500 text-zinc-950 hover:bg-amber-400 font-bold"
                >
                  <Zap className="h-4 w-4" /> Play Super Over
                </Button>
              )}
            </div>
          )}

          <ScorecardView match={match} />
          <MatchRulesSummaryCard rules={match.rules} />
        </div>
      )}

      {isAdmin && (
        <PinConfirmDeleteDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title="Delete Match?"
          description={`Permanently delete "${match.matchName || `${match.teams[0]?.name} vs ${match.teams[1]?.name}`}" (${match.status.toUpperCase()})? Enter your Admin 4-digit PIN to confirm.`}
          confirmLabel="Delete Match"
          onConfirm={async (pin) => {
            await deleteMatch(match.id, pin);
            router.push('/matches');
          }}
        />
      )}

      <SuperOverModal
        open={superOverOpen}
        onOpenChange={setSuperOverOpen}
        match={match}
        onConfirm={async (config) => {
          await startSuperOver(match.id, config);
          router.push(`/matches/${match.id}/score`);
        }}
      />
    </div>
  );
}
