'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Link2,
  Search,
  UserCheck,
  UserPlus,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import type {
  BowlingAction,
  BowlingArm,
  GuestPlayer,
  PlayerCricketRole,
  RegisteredPlayer,
} from '@/types/cricket';
import { computePlayerCareerStats } from '@/lib/cricket/engine';
import { getInitials, maskPhone } from '@/lib/utils';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PinConfirmDeleteDialog } from '@/components/ui/PinConfirmDeleteDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export default function PlayersPage() {
  const {
    state,
    activeProfile,
    registerPlayer,
    linkGuestToPlayer,
    promoteGuestToPermanent,
    deletePlayer,
    deleteGuestPlayer,
  } = useAppStore();
  const isAdmin = activeProfile?.role === 'admin';
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const [deletingPlayer, setDeletingPlayer] = useState<RegisteredPlayer | null>(null);
  const [deletingGuest, setDeletingGuest] = useState<GuestPlayer | null>(null);

  const [promotingGuest, setPromotingGuest] = useState<GuestPlayer | null>(null);
  const [promoteName, setPromoteName] = useState('');
  const [promotePhone, setPromotePhone] = useState('');
  const [promoteEmail, setPromoteEmail] = useState('');
  const [promotePin, setPromotePin] = useState('1234');
  const [promoteRole, setPromoteRole] = useState<PlayerCricketRole>('all_rounder');
  const [promoteBatting, setPromoteBatting] = useState<'right_hand' | 'left_hand'>('right_hand');
  const [promoteArm, setPromoteArm] = useState<BowlingArm>('right_arm');
  const [promoteAction, setPromoteAction] = useState<BowlingAction>('medium');
  const [promoteWk, setPromoteWk] = useState(false);
  const [promoteBusy, setPromoteBusy] = useState(false);
  const [promoteError, setPromoteError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateAlert, setDuplicateAlert] = useState<RegisteredPlayer | null>(null);
  const [matchingGuestAlert, setMatchingGuestAlert] = useState<{
    guest: GuestPlayer;
    newPlayer: RegisteredPlayer;
  } | null>(null);

  const [linkingGuest, setLinkingGuest] = useState<GuestPlayer | null>(null);
  const [linkTargetPlayerId, setLinkTargetPlayerId] = useState('');

  const filteredPlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = state.players.filter((p) => !p.isArchived);
    if (!q) return list;
    return list.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.playerUid.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q)
    );
  }, [state.players, query]);

  const unlinkedGuests = useMemo(
    () => state.guestPlayers.filter((g) => !g.linkedPlayerId),
    [state.guestPlayers]
  );

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setDuplicateAlert(null);

    if (!fullName.trim() || !phone.trim()) {
      setFormError('Full name and mobile number are mandatory.');
      return;
    }

    try {
      const res = await registerPlayer({
        fullName,
        phone,
        email: email || undefined,
        pin: '1234',
      });

      if (res.status === 'duplicate_player') {
        setDuplicateAlert(res.player);
        return;
      }

      if (res.matchingGuest) {
        setMatchingGuestAlert({ guest: res.matchingGuest, newPlayer: res.player });
      }

      setFullName('');
      setPhone('');
      setEmail('');
      setAddOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to register player.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-white">Players</h1>
          <p className="text-xs text-zinc-400">
            Permanent ScoreIt Player IDs, ratings, comparisons & guest linking
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href="/players/compare">
              <ArrowLeftRight className="h-3.5 w-3.5" /> Compare
            </Link>
          </Button>
          {isAdmin && (
            <Button
              size="sm"
              onClick={() => {
                setFormError(null);
                setDuplicateAlert(null);
                setAddOpen(true);
              }}
            >
              <UserPlus className="h-4 w-4" /> Add Player
            </Button>
          )}
        </div>
      </div>

      {matchingGuestAlert && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-xs text-amber-100">
            <p className="font-semibold">
              Guest match found: {matchingGuestAlert.guest.fullName} (
              {matchingGuestAlert.guest.guestUid})
            </p>
            <p className="text-amber-200/80">
              Link their guest match stats to {matchingGuestAlert.newPlayer.fullName} (
              {matchingGuestAlert.newPlayer.playerUid})?
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button
              size="sm"
              onClick={async () => {
                await linkGuestToPlayer(
                  matchingGuestAlert.guest.id,
                  matchingGuestAlert.newPlayer.id
                );
                setMatchingGuestAlert(null);
              }}
            >
              Link Stats
            </Button>
            <Button size="sm" variant="outline" onClick={() => setMatchingGuestAlert(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      <Tabs defaultValue="registered">
        <TabsList>
          <TabsTrigger value="registered">Registered ({filteredPlayers.length})</TabsTrigger>
          <TabsTrigger value="guests">Guests ({unlinkedGuests.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="registered" className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, mobile, or PLY-ID..."
              className="pl-10"
            />
          </div>

          <div className="rounded-2xl border border-[#222834] bg-[#11151B] divide-y divide-[#1B2029] overflow-hidden">
            {filteredPlayers.map((p) => {
              const linkedGuests = new Set(
                state.guestPlayers.filter((g) => g.linkedPlayerId === p.id).map((g) => g.id)
              );
              const stats = computePlayerCareerStats(p.id, state.matches, linkedGuests);
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-[#161B23] transition-colors"
                >
                  <Link
                    href={`/players/${p.id}`}
                    className="flex-1 min-w-0 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-full bg-[#181E27] border border-[#2B3342] flex items-center justify-center text-xs font-bold text-emerald-300 shrink-0">
                        {getInitials(p.fullName)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-semibold text-white truncate">{p.fullName}</p>
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 whitespace-nowrap shrink-0">
                            {p.playerUid}
                          </Badge>
                          {stats.rating !== null && (
                            <Badge className="text-[10px] px-1.5 py-0 tabular-nums whitespace-nowrap shrink-0">
                              {stats.rating}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 tabular-nums mt-0.5">
                          {maskPhone(p.phone)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        <p className="text-xs font-bold text-emerald-400">{stats.runs} runs</p>
                        <p className="text-[11px] text-zinc-400">
                          {stats.wickets} wkts • {stats.matches}m
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-zinc-600" />
                    </div>
                  </Link>
                  {isAdmin && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 text-red-400 hover:text-red-300 shrink-0"
                      aria-label={`Delete ${p.fullName}`}
                      onClick={() => setDeletingPlayer(p)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="guests" className="space-y-3">
          {state.guestPlayers.length === 0 ? (
            <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-6 text-center text-xs text-zinc-400">
              No guest players recorded yet.
            </div>
          ) : (
            <div className="space-y-2">
              {state.guestPlayers.map((g) => {
                const linkedTo = g.linkedPlayerId
                  ? state.players.find((p) => p.id === g.linkedPlayerId)
                  : null;
                return (
                  <div
                    key={g.id}
                    className="rounded-2xl border border-[#222834] bg-[#11151B] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-white truncate">{g.fullName}</p>
                        <Badge variant="amber" className="text-[10px] whitespace-nowrap shrink-0">
                          {g.guestUid}
                        </Badge>
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {g.phone ? maskPhone(g.phone) : 'No phone provided'}
                      </p>
                      {linkedTo && (
                        <p className="text-xs text-emerald-400 flex items-center gap-1 mt-1">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Linked to {linkedTo.fullName} ({linkedTo.playerUid})
                        </p>
                      )}
                    </div>
                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {!linkedTo && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => {
                                setPromoteError(null);
                                setPromotingGuest(g);
                                setPromoteName(g.fullName);
                                setPromotePhone(g.phone ?? '');
                                setPromoteEmail(g.email ?? '');
                                setPromotePin('1234');
                                setPromoteRole('all_rounder');
                                setPromoteBatting('right_hand');
                                setPromoteArm('right_arm');
                                setPromoteAction('medium');
                                setPromoteWk(false);
                              }}
                            >
                              <UserCheck className="h-3.5 w-3.5" /> Make Permanent
                            </Button>
                            {state.players.length > 0 && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setLinkingGuest(g);
                                  setLinkTargetPlayerId(state.players[0]?.id ?? '');
                                }}
                              >
                                <Link2 className="h-3.5 w-3.5" /> Link
                              </Button>
                            )}
                          </>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-red-400 hover:text-red-300"
                          aria-label={`Delete guest ${g.fullName}`}
                          onClick={() => setDeletingGuest(g)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Register Player Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Register ScoreIt Player</DialogTitle>
            <DialogDescription>
              Creates a permanent Player UID and a login profile with default 4-digit PIN{' '}
              <strong className="text-emerald-300">1234</strong> (player can change it after signing in).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddPlayer} className="space-y-3 mt-2">
            <div>
              <Label htmlFor="reg-name" className="block mb-1.5">
                Full Name *
              </Label>
              <Input
                id="reg-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Rohan Sharma"
              />
            </div>
            <div>
              <Label htmlFor="reg-phone" className="block mb-1.5">
                Mobile Number *
              </Label>
              <Input
                id="reg-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 9876543210"
              />
            </div>
            <div>
              <Label htmlFor="reg-email" className="block mb-1.5">
                Email (optional)
              </Label>
              <Input
                id="reg-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. rohan@example.com"
              />
            </div>

            {formError && <p className="text-xs text-red-400">{formError}</p>}

            {duplicateAlert && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Duplicate Account Prevented</span>
                </div>
                <p className="text-xs text-zinc-200">
                  {duplicateAlert.fullName} ({duplicateAlert.playerUid}) is already registered with{' '}
                  {maskPhone(duplicateAlert.phone)}.
                </p>
                <Button asChild size="sm" variant="secondary">
                  <Link href={`/players/${duplicateAlert.id}`}>Open Existing Profile</Link>
                </Button>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" className="flex-1">
                Register Player
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Link Guest to Registered Player Dialog */}
      <Dialog open={Boolean(linkingGuest)} onOpenChange={(o) => !o && setLinkingGuest(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Link Guest to Registered Player</DialogTitle>
            <DialogDescription>
              Merges {linkingGuest?.fullName} ({linkingGuest?.guestUid}) match stats into the chosen permanent player account.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <div className="max-h-60 overflow-y-auto space-y-1.5">
              {state.players.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setLinkTargetPlayerId(p.id)}
                  className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                    linkTargetPlayerId === p.id
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                      : 'border-[#252C38] bg-[#0B0E12] text-zinc-300'
                  }`}
                >
                  <span>{p.fullName}</span>
                  <span className="text-zinc-400">{p.playerUid}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => setLinkingGuest(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="flex-1"
                disabled={!linkTargetPlayerId}
                onClick={async () => {
                  if (linkingGuest && linkTargetPlayerId) {
                    await linkGuestToPlayer(linkingGuest.id, linkTargetPlayerId);
                    setLinkingGuest(null);
                  }
                }}
              >
                Confirm Link
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Player Dialog with Admin 4-Digit PIN */}
      <PinConfirmDeleteDialog
        open={Boolean(deletingPlayer)}
        onOpenChange={(open) => {
          if (!open) setDeletingPlayer(null);
        }}
        title={`Delete ${deletingPlayer?.fullName ?? 'Player'}?`}
        description={`Removes ${deletingPlayer?.playerUid ?? ''} from the registered players roster. Past match scorecards remain intact. Enter your Admin 4-digit PIN to confirm.`}
        confirmLabel="Confirm Delete"
        onConfirm={async (pin) => {
          if (!deletingPlayer) return;
          await deletePlayer(deletingPlayer.id, pin);
          setDeletingPlayer(null);
        }}
      />

      {/* Shift Guest to Permanent Player Dialog */}
      <Dialog
        open={Boolean(promotingGuest)}
        onOpenChange={(open) => {
          if (!open) setPromotingGuest(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Shift Guest to Permanent Player</DialogTitle>
            <DialogDescription>
              Converts <strong className="text-zinc-200">{promotingGuest?.fullName}</strong> (
              {promotingGuest?.guestUid}) into a permanent registered ScoreIt player with their own login PIN and career profile.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!promotingGuest) return;
              setPromoteError(null);
              setPromoteBusy(true);
              try {
                await promoteGuestToPermanent(promotingGuest.id, {
                  fullName: promoteName,
                  phone: promotePhone,
                  email: promoteEmail || null,
                  pin: promotePin || '1234',
                  playerRole: promoteRole,
                  battingStyle: promoteBatting,
                  bowlingArm: promoteRole === 'batter' ? null : promoteArm,
                  bowlingAction: promoteRole === 'batter' ? null : promoteAction,
                  isWicketkeeper: promoteWk,
                });
                setPromotingGuest(null);
              } catch (err) {
                setPromoteError(
                  err instanceof Error ? err.message : 'Failed to shift guest to permanent player.'
                );
              } finally {
                setPromoteBusy(false);
              }
            }}
            className="space-y-3 mt-1"
          >
            <div>
              <Label htmlFor="promote-name" className="block mb-1">Full Name *</Label>
              <Input
                id="promote-name"
                value={promoteName}
                onChange={(e) => setPromoteName(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="promote-phone" className="block mb-1">Mobile Number *</Label>
                <Input
                  id="promote-phone"
                  type="tel"
                  value={promotePhone}
                  onChange={(e) => setPromotePhone(e.target.value)}
                  placeholder="10-digit mobile"
                  required
                />
              </div>
              <div>
                <Label htmlFor="promote-pin" className="block mb-1">4-Digit Login PIN</Label>
                <Input
                  id="promote-pin"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={promotePin}
                  onChange={(e) => setPromotePin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="font-mono tracking-widest text-center"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="promote-email" className="block mb-1">Email (optional)</Label>
              <Input
                id="promote-email"
                type="email"
                value={promoteEmail}
                onChange={(e) => setPromoteEmail(e.target.value)}
                placeholder="optional@email.com"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="block mb-1">Role</Label>
                <select
                  value={promoteRole}
                  onChange={(e) => setPromoteRole(e.target.value as PlayerCricketRole)}
                  className="h-9 w-full rounded-lg border border-[#2A313E] bg-[#0B0E12] px-2 text-xs text-zinc-100"
                >
                  <option value="batter">Batter</option>
                  <option value="bowler">Bowler</option>
                  <option value="all_rounder">All-Rounder</option>
                </select>
              </div>
              <div>
                <Label className="block mb-1">Batting Style</Label>
                <select
                  value={promoteBatting}
                  onChange={(e) => setPromoteBatting(e.target.value as 'right_hand' | 'left_hand')}
                  className="h-9 w-full rounded-lg border border-[#2A313E] bg-[#0B0E12] px-2 text-xs text-zinc-100"
                >
                  <option value="right_hand">Right-Hand</option>
                  <option value="left_hand">Left-Hand</option>
                </select>
              </div>
            </div>
            {promoteRole !== 'batter' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="block mb-1">Bowling Arm</Label>
                  <select
                    value={promoteArm}
                    onChange={(e) => setPromoteArm(e.target.value as BowlingArm)}
                    className="h-9 w-full rounded-lg border border-[#2A313E] bg-[#0B0E12] px-2 text-xs text-zinc-100"
                  >
                    <option value="right_arm">Right Arm</option>
                    <option value="left_arm">Left Arm</option>
                  </select>
                </div>
                <div>
                  <Label className="block mb-1">Bowling Action</Label>
                  <select
                    value={promoteAction}
                    onChange={(e) => setPromoteAction(e.target.value as BowlingAction)}
                    className="h-9 w-full rounded-lg border border-[#2A313E] bg-[#0B0E12] px-2 text-xs text-zinc-100"
                  >
                    <option value="fast">Fast</option>
                    <option value="medium">Medium Pace</option>
                    <option value="off_spin">Off Spin</option>
                    <option value="leg_spin">Leg Spin</option>
                    <option value="orthodox">Orthodox Spin</option>
                    <option value="wrist_spin">Wrist / Chinaman</option>
                  </select>
                </div>
              </div>
            )}
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={promoteWk}
                onChange={(e) => setPromoteWk(e.target.checked)}
                className="rounded border-zinc-600"
              />
              Wicketkeeper
            </label>

            {promoteError && (
              <p className="text-xs text-red-400 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{promoteError}</span>
              </p>
            )}

            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                disabled={promoteBusy}
                onClick={() => setPromotingGuest(null)}
              >
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={promoteBusy}>
                {promoteBusy ? 'Converting...' : 'Shift to Permanent'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Guest Player Dialog with Admin 4-Digit PIN */}
      <PinConfirmDeleteDialog
        open={Boolean(deletingGuest)}
        onOpenChange={(open) => {
          if (!open) setDeletingGuest(null);
        }}
        title={`Delete Guest ${deletingGuest?.fullName ?? ''}?`}
        description={`Permanently deletes guest ${deletingGuest?.guestUid ?? ''} and clears any unused setup entries. Enter your Admin 4-digit PIN to confirm.`}
        confirmLabel="Delete Guest"
        onConfirm={async (pin) => {
          if (!deletingGuest) return;
          await deleteGuestPlayer(deletingGuest.id, pin);
          setDeletingGuest(null);
        }}
      />
    </div>
  );
}
