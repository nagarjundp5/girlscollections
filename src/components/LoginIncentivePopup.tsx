'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { useAuthSession } from '@/context/AuthContext';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const DISMISS_KEY = 'login_incentive_dismissed_until';
const SESSION_KEY = 'login_incentive_dismissed';

export default function LoginIncentivePopup() {
  const { isSignedIn, isLoaded, startPhoneOTP, handleGoogleLogin } = useAuthSession();
  const pathname = usePathname();

  const [isOpen, setIsOpen] = useState(false);
  const [animateIn, setAnimateIn] = useState(false);
  const [envelopeOpen, setEnvelopeOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [phoneNum, setPhoneNum] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [reducedMotion, setReducedMotion] = useState(false);

  const shownRef = useRef(false);

  const isExcludedRoute =
    pathname?.startsWith('/checkout') ||
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/cart');

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined' && window.matchMedia) {
      setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
  }, []);

  // Auto-close if user signs in
  useEffect(() => {
    if (isSignedIn && isOpen) {
      setIsOpen(false);
      setAnimateIn(false);
    }
  }, [isSignedIn, isOpen]);

  const isDismissed = useCallback(() => {
    try {
      const dismissedUntil = localStorage.getItem(DISMISS_KEY);
      if (dismissedUntil && Date.now() < Number(dismissedUntil)) return true;
      if (sessionStorage.getItem(SESSION_KEY) === 'true') return true;
    } catch {
      /* ignore */
    }
    return false;
  }, []);

  const openPopup = useCallback(() => {
    if (shownRef.current || isSignedIn || isExcludedRoute || isDismissed()) return;
    shownRef.current = true;
    try {
      sessionStorage.setItem(SESSION_KEY, 'true');
    } catch {
      /* ignore */
    }
    setIsOpen(true);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setAnimateIn(true);
        setTimeout(() => setEnvelopeOpen(true), 120);
      });
    });
  }, [isSignedIn, isExcludedRoute, isDismissed]);

  // Preload /popup-gift.webp at 5s and trigger popup at 8s OR on guest wishlist/bag engagement
  useEffect(() => {
    if (!isLoaded || isSignedIn || isExcludedRoute || isDismissed()) return;

    const preloadTimer = setTimeout(() => {
      if (typeof window !== 'undefined') {
        const img = new window.Image();
        img.src = '/popup-gift.webp';
      }
    }, 5000);

    const openTimer = setTimeout(() => {
      openPopup();
    }, 8000);

    const handleEngagement = () => {
      openPopup();
    };

    window.addEventListener('tgc:guest-engagement', handleEngagement);

    return () => {
      clearTimeout(preloadTimer);
      clearTimeout(openTimer);
      window.removeEventListener('tgc:guest-engagement', handleEngagement);
    };
  }, [isLoaded, isSignedIn, isExcludedRoute, isDismissed, openPopup]);

  const handleDismiss = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + SEVEN_DAYS_MS));
      sessionStorage.setItem(SESSION_KEY, 'true');
    } catch {
      /* ignore */
    }
    setAnimateIn(false);
    setTimeout(() => {
      setIsOpen(false);
      setEnvelopeOpen(false);
    }, reducedMotion ? 0 : 250);
  }, [reducedMotion]);

  // Escape key dismiss
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleDismiss]);

  const handlePhoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phoneNum.replace(/\D/g, '');
    if (cleaned.length !== 10) {
      setPhoneError('Enter a valid 10-digit mobile number');
      return;
    }
    setPhoneError('');
    handleDismiss();
    startPhoneOTP();
  };

  const handleGoogleClick = () => {
    handleDismiss();
    handleGoogleLogin();
  };

  if (!mounted || !isOpen || isSignedIn || isExcludedRoute) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tgc-gift-popup-title"
      className="fixed inset-0 z-[99990] flex items-end md:items-center justify-center p-0 md:p-4"
      style={{
        backgroundColor: animateIn ? 'rgba(27, 42, 74, 0.45)' : 'rgba(27, 42, 74, 0)',
        transition: reducedMotion ? 'none' : 'background-color 280ms ease',
      }}
      onClick={handleDismiss}
    >
      {/* Bottom Sheet on mobile (above bottom nav) / Centered Card on desktop */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[420px] mx-2 md:mx-0 mb-[calc(72px+env(safe-area-inset-bottom,0px))] md:mb-0 bg-[#FAF6F1] text-[#1B2A4A] rounded-3xl overflow-hidden shadow-[0_20px_50px_rgba(27,42,74,0.22)] border border-[#E5D3C5]"
        style={{
          transform: animateIn ? 'translateY(0)' : 'translateY(32px)',
          opacity: animateIn ? 1 : 0,
          transition: reducedMotion
            ? 'none'
            : 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1), opacity 260ms ease',
        }}
      >
        {/* Close (X) button */}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Close gift offer"
          className="absolute top-3 right-3 z-30 w-8 h-8 rounded-full bg-[#FAF6F1]/90 text-[#1B2A4A] border border-[#E5D3C5] flex items-center justify-center shadow-sm hover:bg-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" strokeWidth={2.2} />
        </button>

        {/* Hero Image (~42-45% of sheet height) */}
        <div className="relative w-full h-[196px] sm:h-[216px] overflow-hidden bg-gradient-to-br from-[#F7E7CE] via-[#F2D9CC] to-[#FAF6F1] select-none">
          {!imgError && (
            <Image
              src="/popup-gift.webp"
              alt="The Girls Collections Welcome Gift"
              width={800}
              height={1000}
              quality={75}
              priority={isOpen}
              onError={() => setImgError(true)}
              className="w-full h-full object-cover object-top"
            />
          )}
          {/* Bottom gradient overlay blending into ivory #FAF6F1 */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(to bottom, rgba(250,246,241,0) 35%, rgba(250,246,241,0.72) 78%, #FAF6F1 100%)',
            }}
          />
        </div>

        {/* Animated Golden Envelope & Ticket overlapping lower edge of image */}
        <div className="relative z-20 -mt-11 flex justify-center pointer-events-none select-none">
          <div className="relative w-[210px] h-[66px]">
            {/* Ticket sliding out */}
            <div
              className="absolute left-3 right-3 top-1 h-[40px] rounded-lg bg-[#FFFDF9] border border-[#D4AF37] shadow-sm flex items-center justify-center px-3"
              style={{
                transform: envelopeOpen ? 'translateY(-18px)' : 'translateY(8px)',
                opacity: envelopeOpen ? 1 : 0,
                transition: reducedMotion
                  ? 'none'
                  : 'transform 600ms cubic-bezier(0.16, 1, 0.3, 1), opacity 400ms ease',
              }}
            >
              <span className="text-[11px] font-bold tracking-[0.14em] text-[#1B2A4A] uppercase whitespace-nowrap">
                10% OFF &middot; TGC10
              </span>
            </div>

            {/* Golden Envelope Body */}
            <div className="absolute bottom-0 inset-x-0 h-[44px] rounded-b-xl rounded-t-sm bg-gradient-to-b from-[#E7C675] to-[#C89D3C] border border-[#B88928] shadow-md overflow-hidden">
              {/* Envelope flap */}
              <div
                className="w-full h-6 origin-top bg-gradient-to-b from-[#F1D58B] to-[#D4AC4E] border-b border-[#B88928]/60"
                style={{
                  clipPath: 'polygon(0 0, 100% 0, 50% 100%)',
                  transform: envelopeOpen ? 'rotateX(160deg)' : 'rotateX(0deg)',
                  opacity: envelopeOpen ? 0.85 : 1,
                  transition: reducedMotion
                    ? 'none'
                    : 'transform 600ms cubic-bezier(0.16, 1, 0.3, 1), opacity 450ms ease',
                }}
              />
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="px-5 pt-2 pb-5 text-center space-y-3.5">
          <div className="space-y-1">
            <h2
              id="tgc-gift-popup-title"
              className="font-serif text-xl sm:text-2xl font-semibold text-[#1B2A4A] tracking-tight"
            >
              Your 10% gift is waiting
            </h2>
            <p className="text-xs text-[#4A5568] leading-relaxed">
              Free delivery on your first order &bull; Early access to new drops
            </p>
          </div>

          {/* Phone OTP Form */}
          <form onSubmit={handlePhoneSubmit} className="space-y-2.5 text-left">
            <div className="flex items-center bg-white border border-[#DEC9BA] focus-within:border-[#B76E79] rounded-xl overflow-hidden shadow-xs transition-colors">
              <span className="px-3.5 py-3 text-sm font-semibold text-[#1B2A4A] bg-[#F5ECE4] border-r border-[#DEC9BA] select-none">
                +91
              </span>
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                value={phoneNum}
                onChange={(e) => {
                  setPhoneNum(e.target.value.replace(/\D/g, ''));
                  if (phoneError) setPhoneError('');
                }}
                placeholder="Enter 10-digit mobile number"
                className="w-full bg-transparent px-3 py-3 text-sm text-[#1B2A4A] placeholder-[#8C96A6] focus:outline-none"
                aria-label="10-digit mobile number"
              />
            </div>
            {phoneError && (
              <p className="text-[11px] text-[#B76E79] font-medium px-1">{phoneError}</p>
            )}

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-[#B76E79] hover:bg-[#A35D68] active:scale-[0.99] text-white font-semibold text-sm tracking-wide shadow-sm transition-transform cursor-pointer"
            >
              Unlock my 10%
            </button>
          </form>

          {/* Secondary Google Link */}
          <div className="pt-0.5 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleGoogleClick}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B2A4A] hover:text-[#B76E79] underline underline-offset-4 transition-colors cursor-pointer"
            >
              Continue with Google
            </button>

            <p className="text-[10px] text-[#6B7280] leading-normal">
              By continuing you agree to our{' '}
              <Link href="/policies/terms-and-conditions" className="underline hover:text-[#1B2A4A]">
                Terms
              </Link>{' '}
              &amp;{' '}
              <Link href="/policies/privacy-policy" className="underline hover:text-[#1B2A4A]">
                Privacy
              </Link>
            </p>

            <button
              type="button"
              onClick={handleDismiss}
              className="text-xs text-[#6B7280] hover:text-[#1B2A4A] transition-colors cursor-pointer pt-0.5"
            >
              Maybe later
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
