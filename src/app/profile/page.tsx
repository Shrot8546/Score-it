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
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { getMatchScorerNames, isProtectedAdminProfile } from '@/lib/cricket/permissions';
import { useAppStore, usePlayerCareerStats } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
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

  const [newPin, setNewPin] = useState('');
  const [pinSavedMsg, setPinSavedMsg] = useState<string | null>(null);
  const [deletingPlayerTarget, setDeletingPlayerTarget] = useState<RegisteredPlayer | null>(null);
  const [deletingMatchTarget, setDeletingMatchTarget] = useState<MatchRecord | null>(null);
  const [adminActionMsg, setAdminActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAdminLists, setShowAdminLists] = useState(false);

  const isAdmin = activeProfile?.role === 'admin';
  const pendingResetRequests = (state.pinResetRequests ?? []).filter(
    (r) => r.status === 'pending'
  );
  const nonProtectedProfiles = state.profiles.filter((p) => !isProtectedAdminProfile(p));
  const scorerProfiles = nonProtectedProfiles.filter((p) => p.role === 'scorer');
  const extraAdminProfiles = nonProtectedProfiles.filter((p) => p.role === 'admin');
  const assignableForScorer = nonProtectedProfiles.filter((p) => p.role !== 'scorer');
  const assignableForAdmin = nonProtectedProfiles.filter((p) => p.role !== 'admin');

  return (
    <div className="space-y-3.5 max-w-2xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-base font-extrabold text-black">Settings</h1>
          <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-semibold text-zinc-600">
            <Database className="h-3 w-3 text-slate-600" />
            {mode === 'supabase' ? 'Cloud' : 'Local'}
          </span>
        </div>
        {activeProfile && (
          <Button size="sm" variant="outline" onClick={() => void signOut()}>
            <LogOut className="h-3.5 w-3.5 text-red-600" /> Sign Out
          </Button>
        )}
      </div>

      {activeProfile ? (
        <div className="space-y-3.5">
          {/* Account Summary Row */}
          <div className="rounded-xl border border-zinc-200 bg-white p-3.5 flex items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-bold text-black truncate">
                  {activePlayer?.fullName ?? activeProfile.fullName}
                </span>
                {activePlayer && <Badge className="text-[10px]">{activePlayer.playerUid}</Badge>}
                <Badge variant="outline" className="uppercase text-[9px]">
                  {activeProfile.role}
                </Badge>
              </div>
              <p className="text-[11px] text-zinc-500 tabular-nums truncate">
                {activeProfile.phone || activeProfile.username}
                {activeProfile.email ? ` • ${activeProfile.email}` : ''}
              </p>
            </div>
            {activePlayer && (
              <Link
                href={`/players/${activePlayer.id}`}
                className="text-xs font-semibold text-zinc-600 hover:text-black shrink-0"
              >
                Career →
              </Link>
            )}
          </div>

          {/* 4-Digit Sign-In PIN Card */}
          <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-600" />
                <span className="text-xs font-bold text-black">4-Digit Sign-In PIN</span>
              </div>
              <Badge variant={activeProfile.hasPin ? 'default' : 'amber'} className="text-[10px]">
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
                placeholder="New 4-digit PIN"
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
                Save PIN
              </Button>
            </div>
            {pinSavedMsg && <p className="text-[11px] text-zinc-700">{pinSavedMsg}</p>}
          </div>

          {/* Player Cricket Role & Styles */}
          {activePlayer && <CricketStyleEditor player={activePlayer} />}

          {/* Career Snapshot */}
          {career && career.matches > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-sky-600" />
                  <span className="text-xs font-bold text-black">Stats</span>
                </div>
                {career.rating !== null && (
                  <Badge className="tabular-nums text-[10px]">{career.rating}/100</Badge>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="rounded-lg bg-zinc-50 border border-zinc-200 py-1.5">
                  <p className="text-xs font-extrabold tabular-nums text-black">{career.matches}</p>
                  <p className="text-[9px] text-zinc-500">Mat</p>
                </div>
                <div className="rounded-lg bg-zinc-50 border border-zinc-200 py-1.5">
                  <p className="text-xs font-extrabold tabular-nums text-black">{career.runs}</p>
                  <p className="text-[9px] text-zinc-500">Runs</p>
                </div>
                <div className="rounded-lg bg-zinc-50 border border-zinc-200 py-1.5">
                  <p className="text-xs font-extrabold tabular-nums text-black">{career.wickets}</p>
                  <p className="text-[9px] text-zinc-500">Wkts</p>
                </div>
                <div className="rounded-lg bg-zinc-50 border border-zinc-200 py-1.5">
                  <p className="text-xs font-extrabold tabular-nums text-black">{career.strikeRate}</p>
                  <p className="text-[9px] text-zinc-500">SR</p>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <AuthFormsCard />
      )}

      {/* Administration & Permissions Panel (Admins Only) */}
      {isAdmin && (
        <div className="rounded-xl border border-zinc-300 bg-white p-3.5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-indigo-600" />
              <h2 className="text-xs font-bold text-black uppercase tracking-wider">
                Administration
              </h2>
            </div>
            {pendingResetRequests.length > 0 && (
              <Badge variant="amber" className="text-[10px]">
                {pendingResetRequests.length} PIN Req
              </Badge>
            )}
          </div>

          {errorMsg && <p className="text-[11px] font-medium text-red-600">{errorMsg}</p>}
          {adminActionMsg && <p className="text-[11px] font-medium text-zinc-800">{adminActionMsg}</p>}

          {/* Admin-Controlled Default Scorer & Granular Capabilities */}
          <ScorerConfigCard />

          {/* Pending PIN Reset Requests */}
          {pendingResetRequests.length > 0 && (
            <div className="space-y-2 rounded-xl border border-zinc-300 bg-zinc-50 p-3">
              <p className="text-[11px] font-bold text-black">Forgot-PIN Requests</p>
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

          {/* Authorized Roles (Scorer & Admin) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold text-black inline-flex items-center gap-1">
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
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-black"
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

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold text-black inline-flex items-center gap-1">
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
                    <Badge key={adminProf.id} className="text-[10px]">
                      <Lock className="h-2.5 w-2.5 mr-1" /> {adminProf.fullName}
                    </Badge>
                  ))}
                {extraAdminProfiles.map((ap) => (
                  <span
                    key={ap.id}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-black"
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

          {/* Expandable Match & Player Management */}
          <button
            type="button"
            onClick={() => setShowAdminLists((v) => !v)}
            className="w-full flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-700 hover:text-black cursor-pointer"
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
            <div className="space-y-3 pt-1">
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
                              setErrorMsg(err instanceof Error ? err.message : 'Failed to reset PIN.');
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
        </div>
      )}

      {/* Sync Settings Panel */}
      <div id="sync">
        <SyncSettingsPanel />
      </div>

      {/* App Tour Shortcut */}
      <div className="rounded-xl border border-zinc-200 bg-white p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-sky-600" />
          <span className="text-xs font-bold text-black">App Walkthrough</span>
        </div>
        <Button size="sm" variant="outline" onClick={() => setTourOpen(true)}>
          <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Replay Tour
        </Button>
      </div>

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

      {mode === 'local_dev' && (
        <div className="rounded-xl border border-zinc-200 bg-white p-3 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-zinc-700">Local Demo Data</span>
          <Button size="sm" variant="outline" onClick={() => void resetLocalDemoData()}>
            <RefreshCw className="h-3.5 w-3.5" /> Reset
          </Button>
        </div>
      )}
    </div>
  );
}
