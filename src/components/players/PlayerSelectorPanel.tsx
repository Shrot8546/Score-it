'use client';

import React, { useMemo, useState } from 'react';
import { Search, UserPlus, Check, X, Users } from 'lucide-react';
import type { GuestPlayer, MatchAttendance, RegisteredPlayer } from '@/types/cricket';
import { cn, getInitials, maskPhone } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface PlayerSelectorPanelProps {
  players: RegisteredPlayer[];
  guestPlayers: GuestPlayer[];
  attendance: MatchAttendance[];
  onTogglePlayer: (target: { playerId?: string; guestPlayerId?: string }) => Promise<void>;
  onAddGuest: (input: { fullName: string; phone?: string; email?: string }) => Promise<{
    guest: GuestPlayer;
    deduplicated: boolean;
  }>;
}

export function PlayerSelectorPanel({
  players,
  guestPlayers,
  attendance,
  onTogglePlayer,
  onAddGuest,
}: PlayerSelectorPanelProps) {
  const [query, setQuery] = useState('');
  const [guestModalOpen, setGuestModalOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestError, setGuestError] = useState<string | null>(null);
  const [guestNotice, setGuestNotice] = useState<string | null>(null);
  const [submittingGuest, setSubmittingGuest] = useState(false);

  const selectedPlayerIds = useMemo(
    () => new Set(attendance.filter((a) => a.playerId).map((a) => a.playerId!)),
    [attendance]
  );
  const selectedGuestIds = useMemo(
    () => new Set(attendance.filter((a) => a.guestPlayerId).map((a) => a.guestPlayerId!)),
    [attendance]
  );

  const filteredPlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.playerUid.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q)
    );
  }, [players, query]);

  const selectedList = useMemo(() => {
    const reg = players
      .filter((p) => selectedPlayerIds.has(p.id))
      .map((p) => ({
        key: `p-${p.id}`,
        name: p.fullName,
        uid: p.playerUid,
        isGuest: false,
        toggle: () => onTogglePlayer({ playerId: p.id }),
      }));
    const guests = guestPlayers
      .filter((g) => selectedGuestIds.has(g.id))
      .map((g) => ({
        key: `g-${g.id}`,
        name: g.fullName,
        uid: g.guestUid,
        isGuest: true,
        toggle: () => onTogglePlayer({ guestPlayerId: g.id }),
      }));
    return [...reg, ...guests];
  }, [players, guestPlayers, selectedPlayerIds, selectedGuestIds, onTogglePlayer]);

  const handleCreateGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuestError(null);
    if (!guestName.trim()) {
      setGuestError('Guest player name is required.');
      return;
    }
    setSubmittingGuest(true);
    try {
      const res = await onAddGuest({
        fullName: guestName,
        phone: guestPhone || undefined,
        email: guestEmail || undefined,
      });
      setGuestNotice(
        res.deduplicated
          ? `Linked existing guest record ${res.guest.fullName} (${res.guest.guestUid}) to avoid duplicate.`
          : `Added guest ${res.guest.fullName} (${res.guest.guestUid}).`
      );
      setGuestName('');
      setGuestPhone('');
      setGuestEmail('');
      setGuestModalOpen(false);
    } catch (err) {
      setGuestError(err instanceof Error ? err.message : 'Failed to add guest.');
    } finally {
      setSubmittingGuest(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Search & Quick Add Guest */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, mobile, or PLY-ID..."
            className="pl-10"
          />
        </div>
        <Button
          type="button"
          variant="amber"
          onClick={() => {
            setGuestError(null);
            setGuestModalOpen(true);
          }}
          className="shrink-0"
        >
          <UserPlus className="h-4 w-4" /> Add Guest Player
        </Button>
      </div>

      {guestNotice && (
        <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <span>{guestNotice}</span>
          <button type="button" onClick={() => setGuestNotice(null)} className="text-amber-300">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Selected Players Live Strip */}
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-semibold text-zinc-100">
              Available Today ({selectedList.length})
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <span>{selectedPlayerIds.size} registered</span>
            <span>•</span>
            <span>{selectedGuestIds.size} guests</span>
          </div>
        </div>

        {selectedList.length === 0 ? (
          <p className="text-xs text-zinc-500 py-1">
            Tap players below or add a guest to mark who is playing today.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {selectedList.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={item.toggle}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  item.isGuest
                    ? 'border-amber-500/35 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
                    : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                )}
              >
                <span>{item.name}</span>
                <span className="text-[10px] opacity-70">{item.uid}</span>
                <X className="h-3 w-3 opacity-80" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Searchable Registered Players List */}
      <div className="rounded-2xl border border-[#222834] bg-[#11151B] divide-y divide-[#1B2029] overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#0E1217] flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Registered Colony Players ({filteredPlayers.length})
          </span>
        </div>

        {filteredPlayers.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-400">
            No registered players matched &ldquo;{query}&rdquo;. Use &ldquo;Add Guest Player&rdquo; if they are new today.
          </div>
        ) : (
          <div className="max-h-[340px] overflow-y-auto divide-y divide-[#1B2029]">
            {filteredPlayers.map((p) => {
              const isSelected = selectedPlayerIds.has(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onTogglePlayer({ playerId: p.id })}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer',
                    isSelected ? 'bg-emerald-500/10' : 'hover:bg-[#161B23]'
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        'h-9 w-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 border',
                        isSelected
                          ? 'bg-emerald-500 text-zinc-950 border-emerald-400'
                          : 'bg-[#181D26] text-zinc-300 border-[#293140]'
                      )}
                    >
                      {getInitials(p.fullName)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-zinc-100 truncate">{p.fullName}</p>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {p.playerUid}
                        </Badge>
                      </div>
                      <p className="text-xs text-zinc-400 tabular-nums mt-0.5">
                        {maskPhone(p.phone)}
                      </p>
                    </div>
                  </div>
                  <div
                    className={cn(
                      'h-6 w-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors',
                      isSelected
                        ? 'bg-emerald-500 border-emerald-400 text-zinc-950'
                        : 'border-[#333C4D] bg-[#0B0E12]'
                    )}
                  >
                    {isSelected && <Check className="h-4 w-4 stroke-[3]" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Add Guest Player Dialog */}
      <Dialog open={guestModalOpen} onOpenChange={setGuestModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Guest Player</DialogTitle>
            <DialogDescription>
              Guests get a temporary match identity and full scorecard stats without creating a duplicate permanent account.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateGuest} className="space-y-3 mt-2">
            <div>
              <Label htmlFor="guest-name" className="block mb-1.5">
                Full Name *
              </Label>
              <Input
                id="guest-name"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="e.g. Rahul Verma"
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="guest-phone" className="block mb-1.5">
                Mobile Number (optional — helps link later)
              </Label>
              <Input
                id="guest-phone"
                type="tel"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="e.g. 9876543210"
              />
            </div>
            <div>
              <Label htmlFor="guest-email" className="block mb-1.5">
                Email (optional)
              </Label>
              <Input
                id="guest-email"
                type="email"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                placeholder="e.g. rahul@example.com"
              />
            </div>
            {guestError && <p className="text-xs text-red-400">{guestError}</p>}
            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => setGuestModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={submittingGuest}>
                {submittingGuest ? 'Adding...' : 'Add & Check In'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
