'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useSignIn, useAuth as useClerkAuth } from '@clerk/nextjs';
import { X, Lock, Smartphone, ShieldCheck, Truck, RotateCcw, Sparkles, Loader2, ArrowRight } from 'lucide-react';
import { useAuthSession } from '@/context/AuthContext';
import { useCartStore } from '@/lib/cartStore';
import { getOptimizedImageUrl } from '@/lib/cloudinary';
import { formatSizeLabel } from '@/lib/formatSizeLabel';
import { CartItem } from '@/types';

interface CheckoutAuthGateProps {
  isOpen: boolean;
  onClose?: () => void;
  returnTo?: string;
  featuredItem?: CartItem | null;
  dismissible?: boolean;
  onAuthenticated?: () => void;
}

function sanitizeInternalPath(path?: string): string {
  if (path && path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') && path !== '/cart') {
    return path;
  }
  return '/checkout';
}

export default function CheckoutAuthGate({
  isOpen,
  onClose,
  returnTo = '/checkout',
  featuredItem,
  dismissible = true,
  onAuthenticated,
}: CheckoutAuthGateProps) {
  const router = useRouter();
  const { refreshUser } = useAuthSession();
  const { items, getCartTotal } = useCartStore();
  const { signIn, isLoaded: clerkSignInLoaded } = useSignIn();
  const { isSignedIn: clerkIsSignedIn } = useClerkAuth();

  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [liveStock, setLiveStock] = useState<number | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inline "Almost done" step for new users without a name yet
  const [needsProfileStep, setNeedsProfileStep] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const activeItem = featuredItem || items[0] || null;
  const safeReturnTo = sanitizeInternalPath(returnTo);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const raf = requestAnimationFrame(() => setVisible(true));
      document.body.style.overflow = 'hidden';
      return () => {
        cancelAnimationFrame(raf);
        document.body.style.overflow = '';
      };
    } else {
      setVisible(false);
      document.body.style.overflow = '';
    }
  }, [isOpen]);

  // Fetch real DB stock for scarcity indicator (only show if 1 <= stock <= 3)
  useEffect(() => {
    if (!isOpen || !activeItem?.id || !activeItem?.size) {
      setLiveStock(null);
      return;
    }
    let cancelled = false;
    fetch(
      `/api/stock/check?productId=${encodeURIComponent(activeItem.id)}&size=${encodeURIComponent(activeItem.size)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.stock === 'number') {
          setLiveStock(data.stock);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeItem?.id, activeItem?.size]);

  const finishAndNavigate = useCallback(() => {
    if (onAuthenticated) {
      onAuthenticated();
    } else {
      onClose?.();
      router.push(safeReturnTo);
    }
  }, [onAuthenticated, onClose, router, safeReturnTo]);

  const handleVerifiedPhoneUrl = useCallback(
    async (userJsonUrl: string) => {
      setIsVerifying(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/auth/phone-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_json_url: userJsonUrl,
            returnTo: safeReturnTo,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setErrorMsg(data.message || data.error || 'Could not verify mobile number. Please retry.');
          setIsVerifying(false);
          return;
        }

        await refreshUser();

        if (data.needsProfile) {
          setNeedsProfileStep(true);
          setIsVerifying(false);
          return;
        }

        finishAndNavigate();
      } catch {
        setErrorMsg('Network error during verification. Please retry.');
        setIsVerifying(false);
      }
    },
    [safeReturnTo, refreshUser, finishAndNavigate]
  );

  // Listen for popup postMessage from /phone-callback
  useEffect(() => {
    if (!isOpen) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const url =
        event.data?.user_json_url ||
        (event.data?.access_token ? `https://user.phone.email/user_${event.data.access_token}.json` : null);
      if ((event.data?.type === 'PHONE_EMAIL_USER_JSON' || event.data?.type === 'PHONE_EMAIL_VERIFIED') && url) {
        void handleVerifiedPhoneUrl(url);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isOpen, handleVerifiedPhoneUrl]);

  const handleMobileLogin = () => {
    setErrorMsg(null);
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(12);
      }
    } catch {}

    // Persist returnTo in both sessionStorage and short-lived cookie before leaving for phone.email
    try {
      sessionStorage.setItem('tgc_auth_return_to', safeReturnTo);
      document.cookie = `tgc_auth_return_to=${encodeURIComponent(safeReturnTo)}; path=/; max-age=600; SameSite=Lax`;
    } catch {}

    const clientId = process.env.NEXT_PUBLIC_PHONE_EMAIL_CLIENT_ID || '19014171169408573674';
    const redirectUrl = `${window.location.origin}/phone-callback`;
    const authUrl = `https://auth.phone.email/log-in?client_id=${clientId}&redirect_url=${encodeURIComponent(redirectUrl)}`;

    const width = 460;
    const height = 580;
    const left = window.screen.width / 2 - width / 2;
    const top = window.screen.height / 2 - height / 2;

    const popup = window.open(
      authUrl,
      'phone_email_popup',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );

    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      window.location.href = authUrl;
    }
  };

  const handleGoogleLogin = async () => {
    if (!clerkSignInLoaded || !signIn) return;
    setErrorMsg(null);
    try {
      sessionStorage.setItem('tgc_auth_return_to', safeReturnTo);
      document.cookie = `tgc_auth_return_to=${encodeURIComponent(safeReturnTo)}; path=/; max-age=600; SameSite=Lax`;
      await signIn.authenticateWithRedirect({
        strategy: 'oauth_google',
        redirectUrl: '/sso-callback',
        redirectUrlComplete: safeReturnTo,
      });
    } catch (err: any) {
      setErrorMsg(err?.errors?.[0]?.message || 'Could not start Google login.');
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.');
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
        setErrorMsg(data.error || 'Failed to save your details.');
        setSavingProfile(false);
        return;
      }
      await refreshUser();
      setNeedsProfileStep(false);
      setSavingProfile(false);
      finishAndNavigate();
    } catch {
      setErrorMsg('Network error saving details. Please retry.');
      setSavingProfile(false);
    }
  };

  if (!mounted || !isOpen) return null;

  const isKids = (activeItem?.gender || '').toLowerCase() === 'kids';
  const baseTotalPaise = getCartTotal() || (activeItem ? activeItem.price * activeItem.quantity : 0);
  const tgc10SavingsRupees = Math.round((baseTotalPaise * 0.1) / 100);
  const stockToCheck = liveStock !== null ? liveStock : activeItem?.stock_quantity?.[activeItem.size];
  const showScarcity = typeof stockToCheck === 'number' && stockToCheck > 0 && stockToCheck <= 3;
  const googleReady = clerkSignInLoaded && !!signIn && !clerkIsSignedIn;

  return createPortal(
    <div
      className={`fixed inset-0 z-[100] flex items-end sm:items-center justify-center transition-opacity duration-200 ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-gate-heading"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-[#1C1417]/55 backdrop-blur-[2px]"
        onClick={dismissible ? onClose : undefined}
      />

      {/* Sheet / Modal */}
      <div
        className={`relative w-full sm:max-w-md bg-[#FDFBF7] border border-[#E6D5C3] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl transition-transform duration-200 ease-out will-change-transform ${
          visible ? 'translate-y-0 scale-100' : 'translate-y-6 sm:scale-95'
        }`}
      >
        {dismissible && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white border border-[#EADFD6] flex items-center justify-center text-[#1C1417]/70 hover:text-[#1C1417]"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {needsProfileStep ? (
          <form onSubmit={handleProfileSave} className="space-y-4 pt-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#8F6F1E] text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              Almost done
            </div>
            <div>
              <h2 id="checkout-gate-heading" className="text-xl font-serif font-bold text-[#1C1417]">
                Where should we address your order?
              </h2>
              <p className="text-sm text-[#6B6F85] mt-1">
                Add your name and email, then you&apos;ll go straight to checkout.
              </p>
            </div>
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {errorMsg}
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[#1C1417] block">Full Name *</label>
              <input
                type="text"
                required
                autoFocus
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="w-full h-12 px-4 rounded-xl border border-[#DFD2C4] bg-white text-base text-[#1C1417] focus:outline-none focus:border-[#C84B78]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[#1C1417] block">
                Email <span className="text-[#6B6F85] font-normal">(for order updates)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-12 px-4 rounded-xl border border-[#DFD2C4] bg-white text-base text-[#1C1417] focus:outline-none focus:border-[#C84B78]"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="w-full h-[52px] rounded-xl text-white font-bold text-base flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-60"
              style={{ backgroundColor: isKids ? '#4A8FE7' : 'var(--cta, #C84B78)' }}
            >
              {savingProfile ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <span>Continue to Checkout</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Headline */}
            <div className="pr-8">
              <h2 id="checkout-gate-heading" className="text-2xl font-serif font-bold text-[#1C1417] tracking-tight">
                Almost yours
              </h2>
            </div>

            {/* Product Preview */}
            {activeItem && (
              <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-white border border-[#EFE7E2]">
                {activeItem.image && (
                  <img
                    src={getOptimizedImageUrl(activeItem.image, 160)}
                    alt={activeItem.name}
                    className="w-16 h-20 object-cover rounded-xl shrink-0 bg-[#F5EFEA]"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-semibold text-[#1C1417] line-clamp-1">
                    {activeItem.name}
                  </p>
                  <p className="text-xs text-[#6B6F85]">
                    Size: <span className="font-semibold text-[#1C1417]">{formatSizeLabel(activeItem.size)}</span>
                    {activeItem.colour && activeItem.colour !== 'Standard' && (
                      <> · Colour: <span className="font-semibold text-[#1C1417]">{activeItem.colour}</span></>
                    )}
                  </p>
                  {showScarcity && (
                    <p className="text-xs font-semibold text-[#B45309]">
                      Only {stockToCheck} left in size {formatSizeLabel(activeItem.size)}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Rose-gold Offer Ribbon */}
            <div className="rounded-xl px-3.5 py-2.5 bg-gradient-to-r from-[#F9ECEF] via-[#FBF1EC] to-[#F7E6DA] border border-[#E5C3B3] flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-[#5A2438] leading-snug">
                First order? Get <span className="font-bold">10% off with TGC10</span> + free delivery
              </div>
              {tgc10SavingsRupees > 0 && (
                <span className="shrink-0 px-2.5 py-1 rounded-full bg-white/90 text-[#8F2D52] text-xs font-bold border border-[#E5C3B3]">
                  You save ₹{tgc10SavingsRupees.toLocaleString('en-IN')}
                </span>
              )}
            </div>

            {/* Error message */}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {/* Primary CTA */}
            <button
              type="button"
              onClick={handleMobileLogin}
              disabled={isVerifying}
              className="w-full h-[52px] rounded-xl text-white font-bold text-base shadow-md flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98] disabled:opacity-70 cursor-pointer"
              style={{ backgroundColor: isKids ? '#4A8FE7' : 'var(--cta, #C84B78)' }}
            >
              {isVerifying ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Verifying…</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <Smartphone className="w-4 h-4" />
                  <span>Sign up / Login with Mobile</span>
                </>
              )}
            </button>

            <p className="text-center text-xs text-[#6B6F85] leading-relaxed -mt-1">
              We&apos;ll only use your number for order updates on WhatsApp/SMS.
            </p>

            {/* Secondary Google link (only if Clerk Google is ready) */}
            {googleReady && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  className="text-sm font-medium text-[#1C1417]/75 hover:text-[#1C1417] underline underline-offset-4 py-1"
                >
                  Continue with Google
                </button>
              </div>
            )}

            {/* Trust Row */}
            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#EFE7E2] text-[11px] text-[#1C1417]/80 text-center">
              <div className="flex flex-col items-center gap-1">
                <ShieldCheck className="w-4 h-4 text-[#B78B4B]" />
                <span className="leading-tight">Secure OTP login</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <Truck className="w-4 h-4 text-[#B78B4B]" />
                <span className="leading-tight">COD available (₹200 advance)</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <RotateCcw className="w-4 h-4 text-[#B78B4B]" />
                <span className="leading-tight">Easy exchange</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
