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
} from 'lucide-react';
import { SHOT_DIRECTIONS } from '@/lib/cricket/engine';
import { getMatchScorerNames, isProtectedAdminProfile } from '@/lib/cricket/permissions';
import { useAppStore, usePlayerCareerStats } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SyncSettingsPanel } from '@/components/sync/SyncPanel';
import { AuthFormsCard } from '@/components/auth/AuthFormsCard';
import { CricketStyleEditor } from '@/components/players/CricketStyleEditor';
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

  // Logged-in PIN update
  const [newPin, setNewPin] = useState('');
  const [pinSavedMsg, setPinSavedMsg] = useState<string | null>(null);
  const [deletingPlayerTarget, setDeletingPlayerTarget] = useState<RegisteredPlayer | null>(null);
  const [deletingMatchTarget, setDeletingMatchTarget] = useState<MatchRecord | null>(null);
  const [adminActionMsg, setAdminActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    <div className="space-y-4 max-w-2xl mx-auto">
      <div>
        <h1 className="text-xl font-extrabold text-white">ScoreIt Profile & Settings</h1>
        <p className="text-xs text-zinc-400">
          Mobile + 4-digit PIN sign-in, instant Player ID sign-up, career rating, sync & admin controls
        </p>
      </div>

      {/* Honest Environment Mode Banner */}
      <div
        className={`rounded-2xl border p-3.5 text-xs space-y-1.5 ${
          mode === 'supabase'
            ? 'border-emerald-500/35 bg-emerald-500/8 text-emerald-200'
            : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
        }`}
      >
        <div className="flex items-center gap-2 font-bold">
          <Database className="h-4 w-4 shrink-0" />
          <span>
            {mode === 'supabase'
              ? 'ScoreIt Cloud Mode (Supabase PostgreSQL + IndexedDB Cache)'
              : 'ScoreIt Local-First Dev Mode (IndexedDB + Persistent /api/sync Store)'}
          </span>
        </div>
        {mode === 'local_dev' && (
          <p className="text-amber-200/85 leading-relaxed">
            Deliveries persist immediately in browser IndexedDB (Dexie) and synchronize to the server-side{' '}
            <code>/api/sync</code> store.
          </p>
        )}
      </div>

      {activeProfile ? (
        <div className="space-y-4">
          {/* Account Card */}
          <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-white">
                  {activePlayer?.fullName ?? activeProfile.fullName}
                </h2>
                {activePlayer && <Badge>{activePlayer.playerUid}</Badge>}
                <Badge variant="outline" className="uppercase text-[10px]">
                  {activeProfile.role}
                </Badge>
              </div>
              <p className="text-xs text-zinc-400 tabular-nums">{activeProfile.phone}</p>
              {activeProfile.email && (
                <p className="text-xs text-zinc-500">{activeProfile.email}</p>
              )}
              {activePlayer && (
                <Link
                  href={`/players/${activePlayer.id}`}
                  className="inline-block text-xs font-semibold text-emerald-400 pt-1"
                >
                  Open Full Career Profile & Wagon Wheel →
                </Link>
              )}
            </div>
            <Button size="sm" variant="outline" onClick={() => void signOut()}>
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </Button>
          </div>

          {/* 4-Digit Sign-In PIN Card */}
          <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">4-Digit Quick Sign-In PIN</h3>
              </div>
              <Badge variant={activeProfile.hasPin ? 'default' : 'amber'}>
                {activeProfile.hasPin ? 'PIN Set' : 'No PIN Yet'}
              </Badge>
            </div>
            <p className="text-xs text-zinc-400">
              Sign in from any device with your mobile number + 4-digit PIN (default 1234 if added by Admin — change it anytime below).
            </p>
            <div className="flex gap-2">
              <Input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4-digit PIN (e.g. 1234)"
                className="font-mono tracking-widest text-center"
              />
              <Button
                type="button"
                size="sm"
                onClick={async () => {
                  const res = await setProfilePin(newPin);
                  setPinSavedMsg(res.message);
                  if (res.ok) setNewPin('');
                }}
              >
                Save PIN
              </Button>
            </div>
            {pinSavedMsg && <p className="text-xs text-emerald-300">{pinSavedMsg}</p>}
          </div>

          {/* Player Cricket Role & Styles */}
          {activePlayer && <CricketStyleEditor player={activePlayer} />}

          {/* Career Summary */}
          {career && (
            <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Career Summary</h3>
                </div>
                {career.rating !== null && (
                  <Badge className="tabular-nums">Rating: {career.rating}/100</Badge>
                )}
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2.5">
                  <p className="text-base font-bold tabular-nums text-white">{career.matches}</p>
                  <p className="text-[10px] text-zinc-400">Matches</p>
                </div>
                <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2.5">
                  <p className="text-base font-bold tabular-nums text-emerald-400">
                    {career.runs}
                  </p>
                  <p className="text-[10px] text-zinc-400">Runs</p>
                </div>
                <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2.5">
                  <p className="text-base font-bold tabular-nums text-amber-300">
                    {career.wickets}
                  </p>
                  <p className="text-[10px] text-zinc-400">Wickets</p>
                </div>
                <div className="rounded-xl bg-[#0B0E12] border border-[#1E242E] p-2.5">
                  <p className="text-base font-bold tabular-nums text-zinc-100">
                    {career.strikeRate}
                  </p>
                  <p className="text-[10px] text-zinc-400">Strike Rate</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SHOT_DIRECTIONS.filter((sd) => career.shotDirections[sd.id]?.count).map((sd) => {
                  const data = career.shotDirections[sd.id]!;
                  return (
                    <span
                      key={sd.id}
                      className="rounded-lg border border-[#252C38] bg-[#0B0E12] px-2.5 py-1 text-xs text-zinc-300"
                    >
                      {sd.label}: <strong className="text-emerald-400">{data.runs}r</strong>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <AuthFormsCard />
      )}

      {/* Sync Settings Panel */}
      <div id="sync">
        <SyncSettingsPanel />
      </div>

      {/* Help & Support — App Tour */}
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Help & Support</h3>
        </div>
        <p className="text-xs text-zinc-400">
          Need a quick refresher on ScoreIt navigation, scoring, or analytics?
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setTourOpen(true)}>
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" /> Take App Tour Again
          </Button>
        </div>
      </div>

      {/* Administration & Permissions Panel (Admins Only) */}
      {isAdmin && (
        <div className="rounded-2xl border border-emerald-500/30 bg-[#11151B] p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Administration & Permissions</h3>
            </div>
            {pendingResetRequests.length > 0 && (
              <Badge variant="amber" className="text-[10px]">
                {pendingResetRequests.length} PIN Request{pendingResetRequests.length > 1 ? 's' : ''}
              </Badge>
            )}
          </div>
          {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
          {adminActionMsg && <p className="text-xs text-emerald-300">{adminActionMsg}</p>}

          {/* PIN Reset Requests from Forgot PIN */}
          {pendingResetRequests.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
              <p className="text-xs font-semibold text-amber-300">
                Pending Forgot-PIN Reset Requests
              </p>
              <div className="space-y-1.5">
                {pendingResetRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#222834] bg-[#0B0E12] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-zinc-100 truncate">{req.playerName}</p>
                      <p className="text-[11px] text-zinc-400">{req.phone}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 px-2.5 text-[11px]"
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
                        Reset to 1234
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px] text-zinc-400"
                        onClick={async () => {
                          setErrorMsg(null);
                          try {
                            await adminResetPlayerPin(req.profileId, req.id, true);
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Failed to dismiss request.'
                            );
                          }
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

          {/* Role-by-Role Assignment (Role -> Select Player Dropdown) */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-zinc-300">Assign Roles to Players</p>

            {/* Role: Scorer */}
            <div className="rounded-xl border border-[#1E242E] bg-[#0B0E12] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-emerald-300">Scorer Role</p>
                  <p className="text-[11px] text-zinc-400">
                    Can score live matches when assigned to a team
                  </p>
                </div>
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
                      setAdminActionMsg(`${prof?.fullName ?? 'Player'} assigned Scorer role.`);
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error ? err.message : 'Failed to assign Scorer.'
                      );
                    }
                  }}
                  className="h-8 rounded-lg border border-[#2A313E] bg-[#141922] px-2.5 text-xs text-zinc-100 max-w-[180px]"
                  aria-label="Assign Scorer player"
                >
                  <option value="">
                    {assignableForScorer.length === 0
                      ? 'No players available'
                      : '+ Select player...'}
                  </option>
                  {assignableForScorer.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} {p.phone ? `(${p.phone.slice(-4)})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              {scorerProfiles.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {scorerProfiles.map((sp) => (
                    <span
                      key={sp.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-200"
                    >
                      {sp.fullName}
                      <button
                        type="button"
                        onClick={() => void updateProfileRole(sp.id, 'player')}
                        className="text-zinc-400 hover:text-red-300 font-bold cursor-pointer"
                        title={`Remove Scorer role from ${sp.fullName}`}
                        aria-label={`Remove Scorer role from ${sp.fullName}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500">No extra global scorers assigned.</p>
              )}
            </div>

            {/* Role: Admin */}
            <div className="rounded-xl border border-[#1E242E] bg-[#0B0E12] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-white">Admin Role</p>
                  <p className="text-[11px] text-zinc-400">
                    Full access to matches, players &amp; PIN resets
                  </p>
                </div>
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
                      setErrorMsg(
                        err instanceof Error ? err.message : 'Failed to assign Admin.'
                      );
                    }
                  }}
                  className="h-8 rounded-lg border border-[#2A313E] bg-[#141922] px-2.5 text-xs text-zinc-100 max-w-[180px]"
                  aria-label="Assign Admin player"
                >
                  <option value="">
                    {assignableForAdmin.length === 0
                      ? 'Only Admin present'
                      : '+ Select player...'}
                  </option>
                  {assignableForAdmin.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} {p.phone ? `(${p.phone.slice(-4)})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {state.profiles
                  .filter((p) => isProtectedAdminProfile(p))
                  .map((adminProf) => (
                    <Badge key={adminProf.id} className="text-[11px]">
                      <Lock className="h-3 w-3 mr-1" /> {adminProf.fullName} (@{adminProf.username || 'Shrot'})
                    </Badge>
                  ))}
                {extraAdminProfiles.map((ap) => (
                  <span
                    key={ap.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A313E] bg-[#141922] px-2.5 py-1 text-xs text-zinc-200"
                  >
                    {ap.fullName}
                    <button
                      type="button"
                      onClick={() => void updateProfileRole(ap.id, 'player')}
                      className="text-zinc-400 hover:text-red-300 font-bold cursor-pointer"
                      title={`Remove Admin role from ${ap.fullName}`}
                      aria-label={`Remove Admin role from ${ap.fullName}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-zinc-300">Manage Matches</p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {state.matches.map((m) => {
                const scorers = getMatchScorerNames(m);
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#1E242E] bg-[#0B0E12] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/matches/${m.id}`}
                        className="font-semibold text-zinc-100 hover:text-emerald-300 truncate block"
                      >
                        {m.matchName || 'Match'}
                      </Link>
                      <p className="text-[11px] text-zinc-400">
                        {m.status} • {m.deliveries.length} balls • Scorer:{' '}
                        <span className="text-emerald-300">
                          {scorers.length > 0 ? scorers.join(', ') : 'Admin Only'}
                        </span>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-red-400 hover:text-red-300 shrink-0"
                      aria-label={`Delete match ${m.matchName || m.id}`}
                      onClick={() => setDeletingMatchTarget(m)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-zinc-300">
              Manage Players ({state.players.length})
            </p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {state.players.map((pl) => (
                <div
                  key={pl.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#1E242E] bg-[#0B0E12] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-100 truncate">{pl.fullName}</p>
                    <p className="text-[11px] text-zinc-400">
                      {pl.playerUid} {pl.phone ? `• ${pl.phone}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {pl.profileId && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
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
                        Reset PIN
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-red-400 hover:text-red-300 shrink-0"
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
        </div>
      )}

      {isAdmin && (
        <>
          <PinConfirmDeleteDialog
            open={Boolean(deletingMatchTarget)}
            onOpenChange={(o) => !o && setDeletingMatchTarget(null)}
            title="Delete Match?"
            description={
              deletingMatchTarget
                ? `Permanently delete "${deletingMatchTarget.matchName || 'Match'}" (${deletingMatchTarget.status.toUpperCase()})? Enter your Admin 4-digit PIN to confirm.`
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
            description={`Removes ${deletingPlayerTarget?.playerUid ?? ''} from registered players. Enter your Admin 4-digit PIN to confirm.`}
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
        <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-zinc-200">Reset Local Demo Data</p>
            <p className="text-[11px] text-zinc-400">
              Restores initial 12 colony players and sample match in IndexedDB.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => void resetLocalDemoData()}>
            <RefreshCw className="h-3.5 w-3.5" /> Reset
          </Button>
        </div>
      )}
    </div>
  );
}
