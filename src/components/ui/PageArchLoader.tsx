'use client';

import React, { useEffect, useState } from 'react';
import { ArchLoader } from './ArchLoader';

/**
 * Page-level Temple Arch loader with:
 * - 300ms delay before appearing (prevents flash on fast navigations)
 * - 8s hard timeout that swaps to a friendly Retry state
 */
export const PageArchLoader: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const showTimer = setTimeout(() => setVisible(true), 300);
    const timeoutTimer = setTimeout(() => {
      setVisible(true);
      setTimedOut(true);
    }, 8000);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(timeoutTimer);
    };
  }, []);

  if (!visible) {
    return <div className="min-h-[70vh] bg-[#FAF6EE]" aria-busy="true" />;
  }

  if (timedOut) {
    return (
      <div className="min-h-[70vh] bg-[#FAF6EE] text-[#1A1E3A] flex flex-col items-center justify-center px-6 text-center space-y-4">
        <p className="font-serif text-lg font-semibold">
          Taking longer than expected
        </p>
        <p className="text-sm text-[#1A1E3A]/70 max-w-sm">
          Please check your connection and try loading the page again.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#1A1E3A] text-[#FAF6EE] text-xs font-semibold uppercase tracking-[0.16em] cursor-pointer hover:opacity-90 transition-opacity"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-[70vh] w-full flex items-center justify-center bg-[#FAF6EE]" aria-busy="true">
      <ArchLoader size="page" className="min-h-[70vh]" />
    </div>
  );
};
