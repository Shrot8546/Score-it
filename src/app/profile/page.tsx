'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Database,
  LogOut,
  KeyRound,
  ShieldCheck,
  RefreshCw,
  HelpCircle,
  Sparkles,
  Shield,
  Trash2,
  Lock,
  Radio,
  Trophy,
  Users,
  Cloud,
  User,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { getMatchScorerNames, isProtectedAdminProfile } from '@/lib/cricket/permissions';
import { useAppStore, usePlayerCareerStats } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SyncSettingsPanel } from '@/components/sync/SyncPanel';
import { AuthFormsCard } from '@/components/auth/AuthFormsCard';
import { CricketStyleEditor } from '@/components/players/CricketStyleEditor';
import { ScorerConfigCard } from '@/components/admin/ScorerConfigCard';
import { PinConfirmDeleteDialog } from '@/components/ui/PinConfirmDeleteDialog';
import type { MatchRecord, RegisteredPlayer } from '@/types/cricket';

export default function ProfilePage() {
  const {
    mode,
    state,
    activeProfile,
    activePlayer,
    setProfilePin,
    adminResetPlayerPin,
    signOut,
    setTourOpen,
    updateProfileRole,
    deleteMatch,
    deletePlayer,
    resetLocalDemoData,
  } = useAppStore();

  const career = usePlayerCareerStats(activePlayer?.id);

  const isAdmin = activeProfile?.role === 'admin';
  const [activeTab, setActiveTab] = useState<'account' | 'sync' | 'admin'>(() => {
    if (typeof window !== 'undefined') {
      if (window.location.hash === '#sync') return 'sync';
      if (window.location.hash === '#scorer-config') return 'admin';
    }
    return 'account';
  });

  const [newPin, setNewPin] = useState('');
  const [pinSavedMsg, setPinSavedMsg] = useState<string | null>(null);
  const [deletingPlayerTarget, setDeletingPlayerTarget] = useState<RegisteredPlayer | null>(null);
  const [deletingMatchTarget, setDeletingMatchTarget] = useState<MatchRecord | null>(null);
  const [adminActionMsg, setAdminActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAdminLists, setShowAdminLists] = useState(false);

  const pendingResetRequests = (state.pinResetRequests ?? []).filter(
    (r) => r.status === 'pending'
  );
  const nonProtectedProfiles = state.profiles.filter((p) => !isProtectedAdminProfile(p));
  const scorerProfiles = nonProtectedProfiles.filter((p) => p.role === 'scorer');
  const extraAdminProfiles = nonProtectedProfiles.filter((p) => p.role === 'admin');
  const assignableForScorer = nonProtectedProfiles.filter((p) => p.role !== 'scorer');
  const assignableForAdmin = nonProtectedProfiles.filter((p) => p.role !== 'admin');

  if (!activeProfile) {
    return (
      <div className="max-w-xl mx-auto">
        <AuthFormsCard />
      </div>
    );
  }

  return (
    <div className="space-y-3.5 max-w-2xl mx-auto">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-base font-extrabold text-black truncate">
            {activePlayer?.fullName ?? activeProfile.fullName}
          </h1>
          {activePlayer && (
            <Badge variant="sky" className="text-[10px]">
              {activePlayer.playerUid}
            </Badge>
          )}
          <Badge variant={isAdmin ? 'indigo' : 'outline'} className="uppercase text-[9px]">
            {activeProfile.role}
          </Badge>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Badge variant="secondary" className="text-[10px] gap-1">
            <Database className="h-3 w-3 text-teal-600" />
            {mode === 'supabase' ? 'Cloud' : 'Local'}
          </Badge>
          <Button size="sm" variant="outline" onClick={() => void signOut()} className="h-7 px-2.5">
            <LogOut className="h-3.5 w-3.5 text-red-600" />
          </Button>
        </div>
      </div>

      {/* Categorized Navigation Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'account' | 'sync' | 'admin')}
      >
        <TabsList>
          <TabsTrigger value="account">
            <User className="h-3.5 w-3.5 text-sky-500" />
            <span>Account</span>
          </TabsTrigger>
          <TabsTrigger value="sync" id="sync">
            <Cloud className="h-3.5 w-3.5 text-teal-500" />
            <span>Sync</span>
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="admin">
              <Shield className="h-3.5 w-3.5 text-indigo-500" />
              <span>Admin</span>
              {pendingResetRequests.length > 0 && (
                <span className="ml-0.5 h-2 w-2 rounded-full bg-amber-500" />
              )}
            </TabsTrigger>
          )}
        </TabsList>

        {/* CATEGORY 1: ACCOUNT & CAREER */}
        <TabsContent value="account" className="space-y-3">
          {/* PIN & Career Link */}
          <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 border border-amber-200">
                  <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                </span>
                <div>
                  <p className="text-xs font-bold text-black">4-Digit PIN</p>
                  <p className="text-[10px] text-zinc-500 tabular-nums">
                    {activeProfile.phone || activeProfile.username}
                  </p>
                </div>
              </div>
              <Badge variant={activeProfile.hasPin ? 'emerald' : 'amber'} className="text-[10px]">
                {activeProfile.hasPin ? 'Active' : 'Unset'}
              </Badge>
            </div>

            <div className="flex gap-2">
              <Input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="New PIN"
                className="font-mono tracking-widest text-center h-9"
              />
              <Button
                type="button"
                size="sm"
                className="h-9"
                onClick={async () => {
                  const res = await setProfilePin(newPin);
                  setPinSavedMsg(res.message);
                  if (res.ok) setNewPin('');
                }}
              >
                Save
              </Button>
            </div>
            {pinSavedMsg && <p className="text-[11px] text-zinc-700">{pinSavedMsg}</p>}
          </div>

          {/* Player Role & Styles */}
          {activePlayer && <CricketStyleEditor player={activePlayer} />}

          {/* Career Summary Tile */}
          {activePlayer && career && (
            <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-black inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" /> Career
                </span>
                <div className="flex items-center gap-2">
                  {career.rating !== null && (
                    <Badge variant="amber" className="tabular-nums text-[10px]">
                      {career.rating}/100
                    </Badge>
                  )}
                  <Link
                    href={`/players/${activePlayer.id}`}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    Full Stats →
                  </Link>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="rounded-lg bg-sky-50/60 border border-sky-200/80 py-1.5">
                  <p className="text-xs font-extrabold tabular-nums text-black">{career.matches}</p>
                  <p className="text-[9px] text-zinc-600">Mat</p>
                </div>
                <div className="rounded-lg bg-emerald-50/60 border border-emerald-200/80 py-1.5">
                  <p className="text-xs font-extrabold tabular-nums text-black">{career.runs}</p>
                  <p className="text-[9px] text-zinc-600">Runs</p>
                </div>
                <div className="rounded-lg bg-violet-50/60 border border-violet-200/80 py-1.5">
                  <p className="text-xs font-extrabold tabular-nums text-black">{career.wickets}</p>
                  <p className="text-[9px] text-zinc-600">Wkts</p>
                </div>
                <div className="rounded-lg bg-amber-50/60 border border-amber-200/80 py-1.5">
                  <p className="text-xs font-extrabold tabular-nums text-black">{career.strikeRate}</p>
                  <p className="text-[9px] text-zinc-600">SR</p>
                </div>
              </div>
            </div>
          )}

          {/* Quick Shortcuts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="rounded-xl border border-zinc-200 bg-white p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-black flex items-center gap-1.5">
                <HelpCircle className="h-4 w-4 text-sky-600" /> Walkthrough
              </span>
              <Button size="sm" variant="outline" onClick={() => setTourOpen(true)} className="h-7">
                <Sparkles className="h-3 w-3 text-amber-500" /> Tour
              </Button>
            </div>
            {mode === 'local_dev' && (
              <div className="rounded-xl border border-zinc-200 bg-white p-3 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-700">Demo Data</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void resetLocalDemoData()}
                  className="h-7"
                >
                  <RefreshCw className="h-3 w-3" /> Reset
                </Button>
              </div>
            )}
          </div>
        </TabsContent>

        {/* CATEGORY 2: SYNC & STORAGE */}
        <TabsContent value="sync">
          <SyncSettingsPanel />
        </TabsContent>

        {/* CATEGORY 3: ADMINISTRATION (ADMINS ONLY) */}
        {isAdmin && (
          <TabsContent value="admin" className="space-y-3">
            {errorMsg && <p className="text-[11px] font-medium text-red-600">{errorMsg}</p>}
            {adminActionMsg && <p className="text-[11px] font-medium text-zinc-800">{adminActionMsg}</p>}

            <ScorerConfigCard />

            {/* Pending PIN Reset Requests */}
            {pendingResetRequests.length > 0 && (
              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                <p className="text-[11px] font-bold text-amber-900">PIN Reset Requests</p>
                <div className="space-y-1.5">
                  {pendingResetRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-black truncate">{req.playerName}</p>
                        <p className="text-[10px] text-zinc-500">{req.phone}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          size="sm"
                          className="h-7 px-2 text-[11px]"
                          onClick={async () => {
                            setErrorMsg(null);
                            setAdminActionMsg(null);
                            try {
                              const res = await adminResetPlayerPin(req.profileId, req.id, false);
                              setAdminActionMsg(res.message);
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Failed to reset PIN.'
                              );
                            }
                          }}
                        >
                          Reset 1234
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px] text-zinc-500"
                          onClick={async () => {
                            setErrorMsg(null);
                            await adminResetPlayerPin(req.profileId, req.id, true);
                          }}
                        >
                          Dismiss
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Authorized Roles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold text-black inline-flex items-center gap-1.5">
                    <Radio className="h-3.5 w-3.5 text-emerald-600" /> Scorers
                  </span>
                  <select
                    value=""
                    disabled={assignableForScorer.length === 0}
                    onChange={async (e) => {
                      const pid = e.target.value;
                      if (!pid) return;
                      setErrorMsg(null);
                      setAdminActionMsg(null);
                      try {
                        await updateProfileRole(pid, 'scorer');
                        const prof = state.profiles.find((p) => p.id === pid);
                        setAdminActionMsg(`${prof?.fullName ?? 'Player'} granted Scorer role.`);
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Failed to assign Scorer.');
                      }
                    }}
                    className="h-7 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] text-black max-w-[130px]"
                    aria-label="Grant Scorer role"
                  >
                    <option value="">+ Add</option>
                    {assignableForScorer.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-1">
                  {scorerProfiles.length === 0 ? (
                    <span className="text-[10px] text-zinc-500">None assigned</span>
                  ) : (
                    scorerProfiles.map((sp) => (
                      <span
                        key={sp.id}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-[11px] text-black"
                      >
                        {sp.fullName}
                        <button
                          type="button"
                          onClick={() => void updateProfileRole(sp.id, 'player')}
                          className="text-zinc-400 hover:text-red-600 font-bold cursor-pointer"
                          aria-label={`Remove Scorer role from ${sp.fullName}`}
                        >
                          ×
                        </button>
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold text-black inline-flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-indigo-600" /> Admins
                  </span>
                  <select
                    value=""
                    disabled={assignableForAdmin.length === 0}
                    onChange={async (e) => {
                      const pid = e.target.value;
                      if (!pid) return;
                      setErrorMsg(null);
                      setAdminActionMsg(null);
                      try {
                        await updateProfileRole(pid, 'admin');
                        const prof = state.profiles.find((p) => p.id === pid);
                        setAdminActionMsg(`${prof?.fullName ?? 'Player'} granted Admin role.`);
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Failed to assign Admin.');
                      }
                    }}
                    className="h-7 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] text-black max-w-[130px]"
                    aria-label="Grant Admin role"
                  >
                    <option value="">+ Add</option>
                    {assignableForAdmin.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-1">
                  {state.profiles
                    .filter((p) => isProtectedAdminProfile(p))
                    .map((adminProf) => (
                      <Badge key={adminProf.id} variant="indigo" className="text-[10px]">
                        <Lock className="h-2.5 w-2.5 mr-1" /> {adminProf.fullName}
                      </Badge>
                    ))}
                  {extraAdminProfiles.map((ap) => (
                    <span
                      key={ap.id}
                      className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[11px] text-black"
                    >
                      {ap.fullName}
                      <button
                        type="button"
                        onClick={() => void updateProfileRole(ap.id, 'player')}
                        className="text-zinc-400 hover:text-red-600 font-bold cursor-pointer"
                        aria-label={`Remove Admin role from ${ap.fullName}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Expandable Match & Player Cleanup */}
            <button
              type="button"
              onClick={() => setShowAdminLists((v) => !v)}
              className="w-full flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700 hover:border-zinc-400 hover:text-black cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Trophy className="h-3.5 w-3.5 text-emerald-600" />
                <span>Matches ({state.matches.length})</span>
                <span className="text-zinc-300">•</span>
                <Users className="h-3.5 w-3.5 text-sky-600" />
                <span>Players ({state.players.length})</span>
              </span>
              {showAdminLists ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showAdminLists && (
              <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-3">
                <div className="space-y-1 max-h-44 overflow-y-auto">
                  {state.matches.map((m) => {
                    const scorers = getMatchScorerNames(m);
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/matches/${m.id}`}
                            className="font-semibold text-black hover:underline truncate block"
                          >
                            {m.matchName || 'Match'}
                          </Link>
                          <p className="text-[10px] text-zinc-500">
                            {m.status} • {m.deliveries.length}b •{' '}
                            {scorers.length > 0 ? scorers.join(', ') : 'Admin'}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-red-600 hover:bg-red-50 hover:text-red-700 shrink-0"
                          aria-label={`Delete match ${m.matchName || m.id}`}
                          onClick={() => setDeletingMatchTarget(m)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1 max-h-44 overflow-y-auto">
                  {state.players.map((pl) => (
                    <div
                      key={pl.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-black truncate">{pl.fullName}</p>
                        <p className="text-[10px] text-zinc-500">
                          {pl.playerUid} {pl.phone ? `• ${pl.phone}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {pl.profileId && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[10px]"
                            title={`Reset ${pl.fullName}'s PIN to 1234`}
                            onClick={async () => {
                              if (!pl.profileId) return;
                              setErrorMsg(null);
                              setAdminActionMsg(null);
                              try {
                                const res = await adminResetPlayerPin(pl.profileId, null, false);
                                setAdminActionMsg(res.message);
                              } catch (err) {
                                setErrorMsg(
                                  err instanceof Error ? err.message : 'Failed to reset PIN.'
                                );
                              }
                            }}
                          >
                            PIN 1234
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-red-600 hover:bg-red-50 hover:text-red-700 shrink-0"
                          aria-label={`Delete ${pl.fullName}`}
                          onClick={() => setDeletingPlayerTarget(pl)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>
        )}
      </Tabs>

      {isAdmin && (
        <>
          <PinConfirmDeleteDialog
            open={Boolean(deletingMatchTarget)}
            onOpenChange={(o) => !o && setDeletingMatchTarget(null)}
            title="Delete Match?"
            description={
              deletingMatchTarget
                ? `Permanently delete "${deletingMatchTarget.matchName || 'Match'}" (${deletingMatchTarget.status.toUpperCase()})? Enter Admin 4-digit PIN.`
                : ''
            }
            confirmLabel="Delete Match"
            onConfirm={async (pin) => {
              if (!deletingMatchTarget) return;
              await deleteMatch(deletingMatchTarget.id, pin);
              setDeletingMatchTarget(null);
            }}
          />
          <PinConfirmDeleteDialog
            open={Boolean(deletingPlayerTarget)}
            onOpenChange={(o) => !o && setDeletingPlayerTarget(null)}
            title={`Delete ${deletingPlayerTarget?.fullName ?? 'Player'}?`}
            description={`Removes ${deletingPlayerTarget?.playerUid ?? ''}. Enter Admin 4-digit PIN.`}
            confirmLabel="Delete Player"
            onConfirm={async (pin) => {
              if (!deletingPlayerTarget) return;
              await deletePlayer(deletingPlayerTarget.id, pin);
              setDeletingPlayerTarget(null);
            }}
          />
        </>
      )}
    </div>
  );
}
