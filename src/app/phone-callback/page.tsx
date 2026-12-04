'use client';

import React, { useEffect, useState, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, Loader2, ArrowLeft, RefreshCw, Sparkles, ArrowRight } from 'lucide-react';
import Link from 'next/link';

function getCookieReturnTo(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)tgc_auth_return_to=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function sanitizeReturnTo(raw: string | null | undefined, hasCartItems: boolean): string {
  if (raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\') && raw !== '/cart') {
    return raw;
  }
  return hasCartItems ? '/checkout' : '/';
}

function hasGuestCartItems(): boolean {
  try {
    const v2 = localStorage.getItem('tgc_cart_v2') || localStorage.getItem('tgc_cart');
    if (v2) {
      const parsed = JSON.parse(v2);
      if (Array.isArray(parsed) && parsed.length > 0) return true;
    }
    const zustand = localStorage.getItem('tgc-cart-storage');
    if (zustand) {
      const parsed = JSON.parse(zustand);
      if (Array.isArray(parsed?.state?.items) && parsed.state.items.length > 0) return true;
    }
  } catch {}
  return false;
}

function clearReturnToStorage() {
  try {
    sessionStorage.removeItem('tgc_auth_return_to');
    sessionStorage.removeItem('auth_flow_origin');
    document.cookie = 'tgc_auth_return_to=; path=/; max-age=0';
  } catch {}
}

function PhoneCallbackContent() {
  const searchParams = useSearchParams();

  const [status, setStatus] = useState<'verifying' | 'profile_step' | 'success' | 'error'>('verifying');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [resolvedReturnTo, setResolvedReturnTo] = useState('/checkout');
  const hasTriggeredRef = useRef(false);

  useEffect(() => {
    const safetyTimer = setTimeout(() => {
      if (status === 'verifying') {
        setStatus('error');
        setErrorMessage('Verification took longer than expected. Please try again.');
      }
    }, 15000);

    return () => clearTimeout(safetyTimer);
  }, [status]);

  useEffect(() => {
    if (hasTriggeredRef.current) return;

    const user_json_url = searchParams.get('user_json_url') || searchParams.get('auth_user_json_url');
    const access_token = searchParams.get('access_token');
    const rawReturnTo =
      (typeof window !== 'undefined' ? sessionStorage.getItem('tgc_auth_return_to') : null) ||
      getCookieReturnTo();
    const safeReturn = sanitizeReturnTo(rawReturnTo, hasGuestCartItems());
    setResolvedReturnTo(safeReturn);

    const resolvedUrl = user_json_url || (access_token ? `https://user.phone.email/user_${access_token}.json` : null);

    if (!resolvedUrl && !access_token) {
      setStatus('error');
      setErrorMessage('No verification credential received. Please try logging in again.');
      return;
    }

    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', '/phone-callback');
    }

    // If opened in a popup window, hand off credential to opener and close
    if (window.opener) {
      try {
        window.opener.postMessage(
          {
            type: 'PHONE_EMAIL_USER_JSON',
            user_json_url: resolvedUrl,
            access_token,
          },
          window.location.origin
        );
        window.close();
        return;
      } catch (e) {
        console.error('Failed to postMessage to opener:', e);
      }
    }

    // Direct in-tab login exchange
    hasTriggeredRef.current = true;

    async function executeLoginExchange() {
      try {
        const res = await fetch('/api/auth/phone-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_json_url: resolvedUrl,
            access_token,
            returnTo: safeReturn,
          }),
        });

        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.message || data.error || 'Failed to complete login');
        }

        const nextTarget = sanitizeReturnTo(data.returnTo || safeReturn, hasGuestCartItems());
        setResolvedReturnTo(nextTarget);

        if (data.needsProfile) {
          setStatus('profile_step');
        } else {
          setStatus('success');
          clearReturnToStorage();
          window.location.href = nextTarget;
        }
      } catch (err: any) {
        console.error('Phone login callback failed:', err);
        setStatus('error');
        setErrorMessage(err?.message || 'Login failed. Please retry.');
      }
    }

    executeLoginExchange();
  }, [searchParams]);

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    if (fullName.trim().length < 2) {
      setProfileError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setProfileError('Please enter a valid email address.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await fetch('/api/auth/update-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fullName.trim(),
          email: email.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save your details');
      }
      setStatus('success');
      clearReturnToStorage();
      window.location.href = resolvedReturnTo;
    } catch (err: any) {
      setProfileError(err?.message || 'Could not save your details. Please try again.');
      setSavingProfile(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FDFBF7] flex items-center justify-center p-4">
      <div className="bg-white border border-[#D4AF37]/30 rounded-3xl p-6 sm:p-8 max-w-sm w-full shadow-lg">
        {status === 'verifying' ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <Loader2 className="w-10 h-10 text-[#0F172A] animate-spin" />
            <h2 className="text-base font-serif font-bold text-[#0F172A]">Connecting Verified Account…</h2>
            <p className="text-xs text-gray-500">Please wait while we complete your secure login.</p>
          </div>
        ) : status === 'profile_step' ? (
          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[#9A7B2C] text-[11px] font-semibold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              Almost done
            </div>
            <div>
              <h2 className="text-xl font-serif font-bold text-[#0F172A]">Tell us your name</h2>
              <p className="text-xs text-gray-500 mt-1">
                Just one quick step before we take you to checkout.
              </p>
            </div>
            {profileError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                {profileError}
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#0F172A] block">Full Name *</label>
              <input
                type="text"
                required
                autoFocus
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Ananya Sharma"
                className="w-full h-12 px-4 rounded-xl border border-gray-200 bg-[#FDFBF7] text-sm text-[#0F172A] focus:outline-none focus:border-[#C84B78]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#0F172A] block">
                Email <span className="text-gray-400 font-normal">(for order receipt)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-12 px-4 rounded-xl border border-gray-200 bg-[#FDFBF7] text-sm text-[#0F172A] focus:outline-none focus:border-[#C84B78]"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="w-full h-[52px] rounded-xl bg-[var(--cta,#C84B78)] hover:opacity-95 text-white font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <><span>Continue to Checkout</span><ArrowRight className="w-4 h-4" /></>}
            </button>
          </form>
        ) : status === 'success' ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
            <h2 className="text-base font-serif font-bold text-[#0F172A]">Authenticated!</h2>
            <p className="text-xs text-gray-500">Taking you to checkout…</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-serif font-bold text-[#0F172A]">Verification Issue</h2>
            <p className="text-xs text-red-600 leading-relaxed">{errorMessage}</p>
            <div className="flex flex-col gap-2 w-full pt-2">
              <button
                onClick={() => {
                  hasTriggeredRef.current = false;
                  window.location.href = '/checkout';
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F172A] text-white rounded-xl text-xs font-semibold hover:bg-black transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Try Again
              </button>
              <Link
                href="/checkout"
                className="inline-flex items-center justify-center gap-2 px-4 py-2 border border-gray-200 text-gray-700 rounded-xl text-xs font-medium hover:bg-gray-50 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Checkout
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PhoneCallbackPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#FDFBF7] flex items-center justify-center p-4">
        <Loader2 className="w-8 h-8 animate-spin text-[#0F172A]" />
      </div>
    }>
      <PhoneCallbackContent />
    </Suspense>
  );
}
