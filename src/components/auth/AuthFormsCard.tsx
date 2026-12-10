'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  Link2,
  Shield,
  UserPlus,
} from 'lucide-react';
import type { GuestPlayer, RegisteredPlayer } from '@/types/cricket';
import { useAppStore } from '@/components/providers/AppStoreProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function AuthFormsCard() {
  const { signUpDirect, loginWithPhonePin, loginWithAdminPin, requestPinReset } = useAppStore();

  const [authTab, setAuthTab] = useState<'signin' | 'signup' | 'admin'>('signin');
  const [forgotMode, setForgotMode] = useState(false);

  // Returning Player Sign In (Phone + 4-digit PIN)
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPin, setLoginPin] = useState('');

  // Admin Login (Name + 4-digit Pass)
  const [adminName, setAdminName] = useState('');
  const [adminPin, setAdminPin] = useState('');

  // Instant Sign Up (No verification — Full Name + Mobile + Optional Email + 4-digit PIN)
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [signupPin, setSignupPin] = useState('1234');
  const [existingPlayer, setExistingPlayer] = useState<RegisteredPlayer | null>(null);
  const [existingHasPin, setExistingHasPin] = useState(false);
  const [matchingGuest, setMatchingGuest] = useState<GuestPlayer | null>(null);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handlePlayerPinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await loginWithPhonePin(loginPhone, loginPin);
      if (res.ok) {
        setStatusMsg(res.message);
        setLoginPin('');
      } else {
        setErrorMsg(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await loginWithAdminPin(adminName, adminPin);
      if (res.ok) {
        setStatusMsg(res.message);
        setAdminPin('');
      } else {
        setErrorMsg(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDirectSignUp = async (e: React.FormEvent, linkPlayerId?: string) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await signUpDirect({
        fullName,
        phone,
        email: email || undefined,
        pin: signupPin || '1234',
        linkExistingPlayerId: linkPlayerId,
      });

      if (res.ok) {
        setStatusMsg(res.message);
        setExistingPlayer(null);
        setExistingHasPin(false);
        setMatchingGuest(null);
        setFullName('');
        setPhone('');
        setEmail('');
        setSignupPin('1234');
      } else {
        setExistingPlayer(res.existingPlayer ?? null);
        setExistingHasPin(Boolean(res.hasPin));
        setMatchingGuest(res.matchingGuest ?? null);
        setErrorMsg(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#222834] bg-[#11151B] p-4 space-y-4">
      <Tabs
        value={authTab}
        onValueChange={(val) => {
          setErrorMsg(null);
          setStatusMsg(null);
          setAuthTab(val as 'signin' | 'signup' | 'admin');
        }}
      >
        <TabsList>
          <TabsTrigger value="signin">Sign In (PIN)</TabsTrigger>
          <TabsTrigger value="signup">Sign Up</TabsTrigger>
          <TabsTrigger value="admin">Admin Login</TabsTrigger>
        </TabsList>

        {/* TAB 1: RETURNING PLAYER SIGN IN */}
        <TabsContent value="signin" className="space-y-3 pt-1">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">
              {forgotMode ? 'Request Admin PIN Reset' : 'Sign In with Mobile & 4-Digit PIN'}
            </h2>
          </div>
          <p className="text-[11px] text-zinc-400">
            {forgotMode
              ? 'Enter your registered mobile number to ask Admin to reset your PIN back to default 1234.'
              : 'Added by Admin? Default PIN is '}
            {!forgotMode && (
              <>
                <strong className="text-emerald-300">1234</strong> — change it inside Profile after signing in.
              </>
            )}
          </p>
          {forgotMode ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                setStatusMsg(null);
                setBusy(true);
                try {
                  const res = await requestPinReset(loginPhone);
                  if (res.ok) {
                    setStatusMsg(res.message);
                    setForgotMode(false);
                  } else {
                    setErrorMsg(res.message);
                  }
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <Label htmlFor="gate-forgot-phone" className="block mb-1.5">
                  Registered Mobile Number *
                </Label>
                <Input
                  id="gate-forgot-phone"
                  type="tel"
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  placeholder="+919876543210"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    setForgotMode(false);
                    setErrorMsg(null);
                  }}
                >
                  Back to Sign In
                </Button>
                <Button type="submit" className="flex-1" disabled={busy}>
                  {busy ? 'Sending...' : 'Request Reset'}
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handlePlayerPinLogin(e)} className="space-y-3">
              <div>
                <Label htmlFor="gate-login-phone" className="block mb-1.5">
                  Mobile Number *
                </Label>
                <Input
                  id="gate-login-phone"
                  type="tel"
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  placeholder="+919876543210"
                />
              </div>
              <div>
                <Label htmlFor="gate-login-pin" className="block mb-1.5">
                  4-Digit PIN *
                </Label>
                <Input
                  id="gate-login-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={loginPin}
                  onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="text-center tracking-[0.5em] font-mono text-base"
                />
              </div>
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? 'Signing in...' : 'Sign In'}
              </Button>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(true);
                  setErrorMsg(null);
                  setStatusMsg(null);
                }}
                className="w-full text-center text-xs font-semibold text-emerald-400 hover:text-emerald-300 pt-1 cursor-pointer"
              >
                Forgot PIN? Request Admin to reset to 1234
              </button>
            </form>
          )}
        </TabsContent>

        {/* TAB 2: INSTANT SIGN UP */}
        <TabsContent value="signup" className="space-y-3 pt-1">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">Create Player Account</h2>
          </div>

          <form onSubmit={(e) => void handleDirectSignUp(e)} className="space-y-3">
            <div>
              <Label htmlFor="gate-reg-fullname" className="block mb-1.5">
                Full Name *
              </Label>
              <Input
                id="gate-reg-fullname"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
              />
            </div>

            <div>
              <Label htmlFor="gate-match-phone" className="block mb-1.5">
                Mobile Number *
              </Label>
              <Input
                id="gate-match-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setExistingPlayer(null);
                  setExistingHasPin(false);
                }}
                placeholder="+919876543210"
              />
            </div>

            <div>
              <Label htmlFor="gate-auth-email" className="block mb-1.5">
                Email (optional)
              </Label>
              <Input
                id="gate-auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <div>
              <Label htmlFor="gate-signup-pin" className="block mb-1.5">
                4-Digit Sign-In PIN *
              </Label>
              <Input
                id="gate-signup-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={signupPin}
                onChange={(e) => setSignupPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="1234"
                className="text-center tracking-[0.4em] font-mono text-base"
              />
            </div>

            {existingPlayer && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-2">
                <p className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5" />
                  Found Player ID: {existingPlayer.fullName} ({existingPlayer.playerUid})
                </p>
                {existingHasPin ? (
                  <>
                    <p className="text-[11px] text-zinc-300">
                      Already registered with a 4-digit PIN (default 1234 if created by Admin).
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      className="w-full"
                      onClick={() => {
                        setLoginPhone(phone);
                        setAuthTab('signin');
                        setErrorMsg(null);
                      }}
                    >
                      Switch to Sign In (PIN)
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="w-full"
                    onClick={(e) => void handleDirectSignUp(e, existingPlayer.id)}
                  >
                    Link Existing Player ID ({existingPlayer.playerUid})
                  </Button>
                )}
              </div>
            )}

            {matchingGuest && (
              <p className="text-[11px] text-amber-300">
                Found guest match history ({matchingGuest.guestUid}) — linked automatically!
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? 'Creating Account...' : 'Create Account & Sign In'}
            </Button>
          </form>
        </TabsContent>

        {/* TAB 3: ADMIN LOGIN */}
        <TabsContent value="admin" className="space-y-3 pt-1">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">Administrator Login</h2>
          </div>
          <form onSubmit={(e) => void handleAdminLogin(e)} className="space-y-3">
            <div>
              <Label htmlFor="gate-admin-name" className="block mb-1.5">
                Admin Name *
              </Label>
              <Input
                id="gate-admin-name"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Admin name"
              />
            </div>
            <div>
              <Label htmlFor="gate-admin-pass" className="block mb-1.5">
                4-Digit Passcode *
              </Label>
              <Input
                id="gate-admin-pass"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={adminPin}
                onChange={(e) => setAdminPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="text-center tracking-[0.5em] font-mono text-base"
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? 'Signing in...' : 'Sign In as Admin'}
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      {statusMsg && (
        <p className="text-xs text-emerald-300 flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{statusMsg}</span>
        </p>
      )}
      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
    </div>
  );
}
