'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { SignUp } from '@clerk/nextjs';
import { useSearchParams } from 'next/navigation';
import { PushConsentCheckbox } from '@/components/PushConsentCheckbox';

function sanitizeReturnTo(raw: string | null): string {
  if (!raw) return '/onboarding';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/onboarding';
  return trimmed;
}

function SignUpInner() {
  const searchParams = useSearchParams();
  const [pushOptIn, setPushOptIn] = useState(true);
  const rawReturn = searchParams.get('returnTo') || searchParams.get('redirect_url');
  const returnTo = sanitizeReturnTo(rawReturn);

  useEffect(() => {
    if (rawReturn && returnTo !== '/onboarding') {
      try {
        sessionStorage.setItem('tgc_auth_return_to', returnTo);
      } catch {}
    }
  }, [rawReturn, returnTo]);

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const btn = target.closest('button');
    if (btn && typeof window !== 'undefined') {
      try {
        localStorage.setItem('tgc_push_consent', pushOptIn ? '1' : '0');
      } catch {}
    }
  };

  const signInHref =
    rawReturn && returnTo !== '/onboarding'
      ? `/sign-in?returnTo=${encodeURIComponent(returnTo)}`
      : '/sign-in';

  return (
    <div
      onClickCapture={handleContainerClick}
      className="flex min-h-screen flex-col items-center justify-center bg-[#FBF8F4] py-12 px-4 sm:px-6 lg:px-8 gap-4"
    >
      <SignUp signInUrl={signInHref} forceRedirectUrl={returnTo} />
      <div className="w-full max-w-[400px]">
        <PushConsentCheckbox checked={pushOptIn} onChange={setPushOptIn} />
      </div>
    </div>
  );
}

export default function SignUpPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FBF8F4]" />}>
      <SignUpInner />
    </Suspense>
  );
}
