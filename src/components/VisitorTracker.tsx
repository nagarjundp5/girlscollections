'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

function getOrSetVisitorId(): string {
  if (typeof window === 'undefined') return '';

  const STORAGE_KEY = 'tgc_vid';
  let vid = '';

  const cookieMatch = document.cookie.match(new RegExp('(?:^|; )' + STORAGE_KEY + '=([^;]*)'));
  if (cookieMatch && cookieMatch[1]) {
    vid = decodeURIComponent(cookieMatch[1]);
  }

  if (!vid) {
    try {
      vid = localStorage.getItem(STORAGE_KEY) || '';
    } catch {}
  }

  if (!vid) {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      vid = 'vid_' + crypto.randomUUID().replace(/-/g, '');
    } else {
      vid = 'vid_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
    }
  }

  try {
    document.cookie = `${STORAGE_KEY}=${encodeURIComponent(vid)}; Path=/; Max-Age=31536000; SameSite=Lax`;
    localStorage.setItem(STORAGE_KEY, vid);
  } catch {}

  return vid;
}

const HEARTBEAT_INTERVAL_MS = 120 * 1000; // 120s while visible

export function VisitorTracker() {
  const pathname = usePathname();
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastSentRef = useRef<number>(0);

  const isExcluded = pathname?.startsWith('/admin');

  useEffect(() => {
    if (isExcluded) return;
    const vid = getOrSetVisitorId();
    if (!vid) return;

    const sendBeaconHeartbeat = (force = false) => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (!force && now - lastSentRef.current < 15000) return;
      lastSentRef.current = now;

      const payload = JSON.stringify({ vid });
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon('/api/visitors/heartbeat', blob);
      } else {
        fetch('/api/visitors/heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    };

    const startInterval = () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = setInterval(() => sendBeaconHeartbeat(false), HEARTBEAT_INTERVAL_MS);
    };

    const stopInterval = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    // Send once on page load & on route change
    const initialTimer = setTimeout(() => {
      sendBeaconHeartbeat(true);
    }, 800);

    if (document.visibilityState === 'visible') {
      startInterval();
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendBeaconHeartbeat(false);
        startInterval();
      } else {
        stopInterval();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearTimeout(initialTimer);
      stopInterval();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [pathname, isExcluded]);

  return null;
}
