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
  const lastScrollY = useRef(0);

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

  if (isExcluded) return null;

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

  const triggerTapFeedback = () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(8);
      }
    } catch {}
  };

  return (
    <nav
      className={`fixed left-4 right-4 bottom-[calc(12px+env(safe-area-inset-bottom,0px))] z-[90] md:hidden rounded-full bg-[#FAF6EE]/85 backdrop-blur-md border border-[#C9A093]/45 select-none transition-transform duration-[220ms] ease-out will-change-transform ${
        shouldHide ? 'translate-y-[calc(100%+24px)]' : 'translate-y-0'
      }`}
      style={{
        boxShadow: '0 10px 30px rgba(26, 30, 58, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.65)',
      }}
      aria-label="Mobile Bottom Navigation"
    >
      <div className="w-full h-[60px] grid grid-cols-5 items-center relative px-1.5">
        {/* Sliding Liquid Blob Indicator (transform-only, zero layout animation) */}
        <div
          aria-hidden="true"
          className="absolute left-1.5 top-1.5 bottom-1.5 w-[calc((100%-12px)/5)] pointer-events-none transition-transform duration-300 will-change-transform"
          style={{
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
            transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          <div className="w-full h-full rounded-full bg-gradient-to-b from-[#F4E3DE]/95 to-[#EED5CE]/85 border border-[#C9A093]/40 shadow-[0_2px_10px_rgba(183,110,121,0.18)]" />
        </div>

        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = pendingTab ? pendingTab === tab.id : tab.isActive;

          const content = (
            <div
              className={`relative z-10 w-full h-full flex flex-col items-center justify-center py-1 min-h-[48px] touch-manipulation active:scale-[0.92] transition-transform duration-150 ${
                active ? 'scale-[1.03]' : 'scale-100'
              }`}
            >
              <div className="relative flex items-center justify-center mb-0.5">
                <Icon
                  className={`w-[19px] h-[19px] transition-colors duration-200 ${
                    active ? 'text-[#1A1E3A] stroke-[2]' : 'text-[#1A1E3A]/60 stroke-[1.6]'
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
                className={`text-[10.5px] font-medium tracking-[0.01em] transition-colors duration-200 leading-tight ${
                  active ? 'text-[#1A1E3A] font-semibold' : 'text-[#1A1E3A]/65'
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
