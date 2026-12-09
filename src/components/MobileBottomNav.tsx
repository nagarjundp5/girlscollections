'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, LayoutGrid, Search, Heart, User } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { useAuthSession } from '@/context/AuthContext';

export default function MobileBottomNav() {
  const pathname = usePathname();
  const { wishlist, isSearchOpen, setIsSearchOpen } = useShop();
  const { isSignedIn, openAuthModal } = useAuthSession();

  const [isVisible, setIsVisible] = useState(true);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const [isBlobSliding, setIsBlobSliding] = useState(false);
  const lastScrollY = useRef(0);
  const prevActiveIndexRef = useRef<number | null>(null);
  const blobTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setPendingTab(null);
  }, [pathname]);

  const isExcluded = pathname?.startsWith('/admin') || pathname === '/checkout' || pathname?.startsWith('/checkout/');

  // Detect scroll direction for hide/show behavior (220ms ease)
  useEffect(() => {
    let ticking = false;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentY = window.scrollY || document.documentElement.scrollTop;
          const diff = currentY - lastScrollY.current;

          // Always visible near top or on cart/checkout
          if (currentY < 50 || pathname === '/cart' || pathname === '/checkout') {
            setIsVisible(true);
          } else if (diff > 8) {
            // Scrolling down -> hide
            setIsVisible(false);
          } else if (diff < -8) {
            // Scrolling up -> show
            setIsVisible(true);
          }

          lastScrollY.current = currentY;
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [pathname]);

  // Hide when keyboard is active on mobile devices
  useEffect(() => {
    const handleResize = () => {
      if (window.visualViewport) {
        const isKeyboard = window.visualViewport.height < window.innerHeight * 0.75;
        setIsKeyboardOpen(isKeyboard);
      }
    };

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleResize);
      return () => window.visualViewport?.removeEventListener('resize', handleResize);
    }
  }, []);

  const wishlistCount = wishlist.length;

  const tabs = [
    {
      id: 'home',
      label: 'Home',
      href: '/',
      icon: Home,
      isActive: pathname === '/' && !isSearchOpen,
    },
    {
      id: 'shop',
      label: 'Shop',
      href: '/shop',
      icon: LayoutGrid,
      isActive: (pathname === '/shop' || pathname?.startsWith('/shop/')) && !isSearchOpen,
    },
    {
      id: 'search',
      label: 'Search',
      icon: Search,
      isActive: isSearchOpen,
      onClick: (e: React.MouseEvent) => {
        e.preventDefault();
        setIsSearchOpen(true);
      },
    },
    {
      id: 'wishlist',
      label: 'Wishlist',
      href: '/wishlist',
      icon: Heart,
      badge: wishlistCount,
      isActive: pathname === '/wishlist' && !isSearchOpen,
    },
    {
      id: 'profile',
      label: 'Profile',
      href: isSignedIn ? '/profile/orders' : undefined,
      icon: User,
      isActive: (pathname?.startsWith('/profile') || pathname?.startsWith('/account') || pathname === '/sign-in') && !isSearchOpen,
      onClick: !isSignedIn
        ? (e: React.MouseEvent) => {
          e.preventDefault();
          openAuthModal('google');
        }
        : undefined,
    },
  ];

  // Hide nav when keyboard open or search overlay active
  const shouldHide = !isVisible || isKeyboardOpen || isSearchOpen;

  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => (pendingTab ? pendingTab === t.id : t.isActive))
  );

  useEffect(() => {
    if (isExcluded) return;
    if (prevActiveIndexRef.current !== null && prevActiveIndexRef.current !== activeIndex) {
      setIsBlobSliding(true);
      if (blobTimerRef.current) clearTimeout(blobTimerRef.current);
      blobTimerRef.current = setTimeout(() => setIsBlobSliding(false), 460);
    }
    prevActiveIndexRef.current = activeIndex;
  }, [activeIndex, isExcluded]);

  useEffect(() => {
    return () => {
      if (blobTimerRef.current) clearTimeout(blobTimerRef.current);
    };
  }, []);

  if (isExcluded) return null;

  const triggerTapFeedback = () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(8);
      }
    } catch { }
  };

  return (
    <nav
      className={`liquid-glass-nav fixed left-4 right-4 bottom-[calc(10px+env(safe-area-inset-bottom,0px))] z-[90] md:hidden rounded-full select-none transition-transform duration-[220ms] ease-out will-change-transform overflow-hidden ${shouldHide ? 'translate-y-[calc(100%+28px)]' : 'translate-y-0'
        }`}
      aria-label="Mobile Bottom Navigation"
    >
      {/* Subtle top specular gradient sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{
          background: 'linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.08) 42%, rgba(255,255,255,0) 100%)',
        }}
      />

      <div className="w-full h-[62px] grid grid-cols-5 items-center relative px-1.5">
        {/* Sliding Liquid Blob Indicator (translate3d + mid-move scaleX stretch) */}
        <div
          aria-hidden="true"
          className="absolute left-1.5 top-1.5 bottom-1.5 w-[calc((100%-12px)/5)] pointer-events-none transition-transform duration-[450ms] will-change-transform"
          style={{
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
            transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          <div
            className={`w-full h-full rounded-full bg-gradient-to-b from-[#F4E3DE]/95 to-[#EED5CE]/85 border border-white/55 shadow-[0_2px_12px_rgba(183,110,121,0.22)] will-change-transform ${isBlobSliding ? 'animate-blob-stretch' : ''
              }`}
          />
        </div>

        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = pendingTab ? pendingTab === tab.id : tab.isActive;

          const content = (
            <div
              className="relative z-10 w-full h-full flex flex-col items-center justify-center py-1 min-h-[48px] touch-manipulation active:scale-[0.94] transition-transform duration-200 will-change-transform"
              style={{ transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }}
            >
              <div
                className={`relative flex items-center justify-center mb-0.5 transition-transform duration-250 ease-out will-change-transform ${active ? '-translate-y-0.5 scale-110' : 'translate-y-0 scale-100'
                  }`}
              >
                <Icon
                  className={`w-[19px] h-[19px] transition-colors duration-200 ${active ? 'text-[#1A1E3A] stroke-[2.1]' : 'text-[#1A1E3A]/70 stroke-[1.7]'
                    }`}
                />

                {/* Badge Counter */}
                {!!tab.badge && tab.badge > 0 && (
                  <span className="absolute -top-1 -right-2 w-4 h-4 rounded-full bg-[#B76E79] text-white text-[10px] font-bold flex items-center justify-center shadow-xs font-sans">
                    {tab.badge}
                  </span>
                )}
              </div>

              <span
                className={`text-[11px] font-bold tracking-[0.01em] transition-colors duration-200 leading-tight whitespace-nowrap overflow-visible ${active ? 'text-[#1A1E3A]' : 'text-[#1A1E3A]/70'
                  }`}
              >
                {tab.label}
              </span>
            </div>
          );

          if (tab.onClick) {
            return (
              <button
                key={tab.id}
                onClick={(e) => {
                  triggerTapFeedback();
                  tab.onClick!(e);
                }}
                className="h-full flex items-center justify-center cursor-pointer focus:outline-none min-w-[44px] min-h-[48px]"
                style={{ WebkitTapHighlightColor: 'transparent' }}
                aria-label={tab.label}
              >
                {content}
              </button>
            );
          }

          return (
            <Link
              key={tab.id}
              href={tab.href!}
              prefetch={true}
              onClick={() => {
                triggerTapFeedback();
                setPendingTab(tab.id);
              }}
              className="h-full flex items-center justify-center focus:outline-none min-w-[44px] min-h-[48px]"
              style={{ WebkitTapHighlightColor: 'transparent' }}
              aria-label={tab.label}
            >
              {content}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
