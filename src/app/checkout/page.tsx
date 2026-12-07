'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import Script from 'next/script';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Check,
  CheckCircle2,
  MapPin,
  Navigation,
  Loader2,
  Lock,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import { useCartStore } from '@/lib/cartStore';
import { getOptimizedImageUrl } from '@/lib/cloudinary';
import { useToast } from '@/components/ToastContainer';
import { useAuthSession } from '@/context/AuthContext';
import CheckoutAuthGate from '@/components/CheckoutAuthGate';
import { ButterflyMotif } from '@/components/ui/Motifs';
import { useLocationAutofill } from '@/hooks/useLocationAutofill';
import { siteConfig } from '@/lib/siteConfig';
import { getSizeLabel } from '@/data/masterSizes';
import { formatSizeLabel } from '@/lib/formatSizeLabel';
import { buildWhatsAppUrl } from '@/config/site';

const CHECKOUT_STORAGE_KEY = 'tgc_checkout_form';

interface CheckoutFormData {
  name: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
}

const EMPTY_FORM: CheckoutFormData = {
  name: '',
  email: '',
  phone: '',
  line1: '',
  line2: '',
  landmark: '',
  city: '',
  state: '',
  pincode: '',
};

type FieldName = keyof CheckoutFormData;

function isGibberishText(str: string): boolean {
  const clean = str.trim().toLowerCase();
  if (clean.length < 5) return true;
  if (/^(.)\1+$/.test(clean)) return true;
  const mashPatterns = ['asdf', 'sdfg', 'dfgh', 'fghj', 'ghjk', 'hjkl', 'qwert', 'werty', 'zxcv', 'test', 'aaaa', 'bbbb'];
  for (const pat of mashPatterns) {
    if (clean.includes(pat) && clean.length < 12) return true;
  }
  const words = clean.split(/[\s,.-]+/).filter((w) => w.length > 0);
  return words.length < 2;
}

function validateField(name: FieldName, value: string): string | null {
  const v = value.trim();
  switch (name) {
    case 'name':
      if (!v) return 'Enter your full name';
      if (v.length < 2) return 'Name must be at least 2 characters';
      return null;
    case 'email':
      if (!v) return 'Enter your email address';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter a valid email address';
      return null;
    case 'phone':
      if (!v) return 'Enter your 10-digit mobile number';
      if (!/^[6-9]\d{9}$/.test(v)) return 'Enter a valid 10-digit Indian mobile number';
      return null;
    case 'line1':
      if (!v) return 'Enter your house or flat number and building';
      if (isGibberishText(v)) return 'Enter a complete house/flat address (e.g. 12, Rose Apartments)';
      return null;
    case 'city':
      if (!v) return 'Enter your city';
      if (v.length < 2) return 'Enter a valid city name';
      return null;
    case 'state':
      if (!v) return 'Enter your state';
      if (v.length < 2) return 'Enter a valid state name';
      return null;
    case 'pincode':
      if (!v) return 'Enter your 6-digit pincode';
      if (!/^\d{6}$/.test(v)) return 'Pincode must be 6 digits';
      return null;
    default:
      return null;
  }
}

export default function CheckoutPage() {
  const router = useRouter();
  const { items, getCartTotal, discountCode, applyDiscount, clearCart, hasHydrated } = useCartStore();
  const { addToast } = useToast();
  const { isSignedIn, isLoaded, user, openAuthModal } = useAuthSession();
  const { detectLocation, lookupPincode, detecting: detectingLocation, errorMsg: locationError, setErrorMsg: setLocationError } = useLocationAutofill();

  const [mounted, setMounted] = useState(false);
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const [razorpayScriptReady, setRazorpayScriptReady] = useState(false);
  const [razorpayScriptError, setRazorpayScriptError] = useState(false);

  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [showSignInOptions, setShowSignInOptions] = useState(false);
  const [showSavedAddressPicker, setShowSavedAddressPicker] = useState(false);

  const [formData, setFormData] = useState<CheckoutFormData>(EMPTY_FORM);
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});

  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(null);
  const [verifiedPhoneToken, setVerifiedPhoneToken] = useState<string | null>(null);
  const [isVerifyingPhone, setIsVerifyingPhone] = useState(false);

  const [termsAccepted, setTermsAccepted] = useState(true);
  const [shippingProvider, setShippingProvider] = useState<'standard' | 'express'>('standard');
  const [paymentMethod, setPaymentMethod] = useState<'razorpay' | 'cod'>('razorpay');
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);

  const [checkoutEligibility, setCheckoutEligibility] = useState<{
    borzoEligible: boolean;
    extraCharge: number;
    shiprocketAvailable: boolean;
    estimatedStandardDays: number;
  } | null>(null);
  const [checkingEligibility, setCheckingEligibility] = useState(false);

  const [storeConfig, setStoreConfig] = useState({
    razorpayActive: true,
    borzoFreeThreshold: 149900,
  });

  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const draftIdRef = useRef<string>('');
  const idempotencyKeyRef = useRef<string>('');

  const normalisePhone = (raw: string | null | undefined): string => {
    if (!raw) return '';
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
    if (digits.length > 10) return digits.slice(-10);
    return digits;
  };

  // Generate/refresh idempotency key when cart items change
  useEffect(() => {
    const cartSig = items.map((i) => `${i.id}:${i.size}:${i.quantity}`).join('|');
    idempotencyKeyRef.current = `ck_${Date.now()}_${btoa(unescape(encodeURIComponent(cartSig))).slice(0, 16)}`;
  }, [items]);

  // Restore saved checkout form from sessionStorage on mount
  useEffect(() => {
    setMounted(true);
    try {
      const saved = sessionStorage.getItem(CHECKOUT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.formData) {
          setFormData((prev) => ({ ...prev, ...parsed.formData }));
        }
        if (parsed.verifiedPhone) setVerifiedPhone(parsed.verifiedPhone);
        if (parsed.verifiedPhoneToken) setVerifiedPhoneToken(parsed.verifiedPhoneToken);
        if (parsed.shippingProvider) setShippingProvider(parsed.shippingProvider);
        if (parsed.paymentMethod) setPaymentMethod(parsed.paymentMethod);
      }

      let existingDraftId = sessionStorage.getItem('tgc_draft_checkout_id');
      if (!existingDraftId) {
        existingDraftId = `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        sessionStorage.setItem('tgc_draft_checkout_id', existingDraftId);
      }
      draftIdRef.current = existingDraftId;
    } catch {}
  }, []);

  // Persist checkout form to sessionStorage
  useEffect(() => {
    if (!mounted) return;
    try {
      sessionStorage.setItem(
        CHECKOUT_STORAGE_KEY,
        JSON.stringify({
          formData,
          verifiedPhone,
          verifiedPhoneToken,
          shippingProvider,
          paymentMethod,
        })
      );
    } catch {}
  }, [mounted, formData, verifiedPhone, verifiedPhoneToken, shippingProvider, paymentMethod]);

  // Scroll to top & focus step heading on route entry and every step change
  useEffect(() => {
    if (!mounted) return;
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    const t = setTimeout(() => {
      stepHeadingRef.current?.focus({ preventScroll: true });
    }, 50);
    return () => clearTimeout(t);
  }, [mounted, currentStep]);

  // Empty cart redirect to /cart (wait for auth & cart hydration, never show false-alarm toast)
  useEffect(() => {
    if (mounted && hasHydrated && isLoaded && items.length === 0 && currentStep !== 3) {
      router.replace('/cart');
    }
  }, [mounted, hasHydrated, isLoaded, items.length, currentStep, router]);

  // Fetch store config (cached in sessionStorage for 5 min)
  useEffect(() => {
    try {
      const cached = sessionStorage.getItem('tgc_store_config_v1');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.ts && Date.now() - parsed.ts < 5 * 60 * 1000 && parsed.data) {
          setStoreConfig({
            razorpayActive: !!parsed.data.razorpayActive,
            borzoFreeThreshold: parsed.data.borzoFreeThreshold ?? 149900,
          });
          if (!parsed.data.razorpayActive) setPaymentMethod('cod');
          return;
        }
      }
    } catch {}
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          try {
            sessionStorage.setItem('tgc_store_config_v1', JSON.stringify({ ts: Date.now(), data }));
          } catch {}
          setStoreConfig({
            razorpayActive: !!data.razorpayActive,
            borzoFreeThreshold: data.borzoFreeThreshold ?? 149900,
          });
          if (!data.razorpayActive) setPaymentMethod('cod');
        }
      })
      .catch(() => {});
  }, []);

  // Pre-fill signed-in user details & saved addresses
  useEffect(() => {
    if (isLoaded && isSignedIn && user) {
      const cleanPhone = normalisePhone(user.phone);
      setFormData((prev) => ({
        ...prev,
        name: prev.name || user.name || '',
        email: prev.email || user.email || '',
        phone: prev.phone || cleanPhone,
      }));
      if (user.phoneVerified && cleanPhone) {
        setVerifiedPhone(cleanPhone);
        setVerifiedPhoneToken('session_verified_phone');
      }

      fetch('/api/user/addresses')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.addresses?.length > 0) {
            setSavedAddresses(data.addresses);
            const defaultAddr = data.addresses.find((a: any) => a.is_default) || data.addresses[0];
            if (defaultAddr) {
              setSelectedAddressId(defaultAddr.id);
              setFormData((prev) => ({
                ...prev,
                name: prev.name || defaultAddr.name || '',
                phone: prev.phone || normalisePhone(defaultAddr.phone),
                line1: prev.line1 || defaultAddr.line1 || '',
                line2: prev.line2 || defaultAddr.line2 || '',
                landmark: prev.landmark || defaultAddr.landmark || '',
                city: prev.city || defaultAddr.city || '',
                state: prev.state || defaultAddr.state || '',
                pincode: prev.pincode || defaultAddr.pincode || '',
              }));
            }
          }
        })
        .catch(() => {});
    }
  }, [isLoaded, isSignedIn, user]);

  // Verify phone credential via /api/auth/guest-phone-verify (works for guests & signed-in users)
  const completePhoneVerification = useCallback(
    async (userJsonUrl: string) => {
      setIsVerifyingPhone(true);
      try {
        const res = await fetch('/api/auth/guest-phone-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_json_url: userJsonUrl }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          const clean = normalisePhone(data.phone);
          setVerifiedPhone(clean);
          setVerifiedPhoneToken(data.verifiedPhoneToken);
          setFormData((prev) => ({ ...prev, phone: clean }));
          setFieldErrors((prev) => {
            const next = { ...prev };
            delete next.phone;
            return next;
          });
          setTouched((prev) => ({ ...prev, phone: true }));
          addToast('Mobile number verified', 'success');
        } else {
          addToast(data.error || 'Could not verify mobile number', 'error');
        }
      } catch {
        addToast('Network error verifying mobile number. Please retry.', 'error');
      } finally {
        setIsVerifyingPhone(false);
      }
    },
    [addToast]
  );

  // Handle same-tab fallback return from /phone-callback
  useEffect(() => {
    if (!mounted) return;
    try {
      const pendingUrl = sessionStorage.getItem('tgc_pending_phone_json_url');
      if (pendingUrl) {
        sessionStorage.removeItem('tgc_pending_phone_json_url');
        void completePhoneVerification(pendingUrl);
      }
    } catch {}
  }, [mounted, completePhoneVerification]);

  // Handle popup postMessage from /phone-callback
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const userJsonUrl =
        event.data?.user_json_url ||
        (event.data?.accessToken ? `https://user.phone.email/user_${event.data.accessToken}.json` : null);
      if ((event.data?.type === 'PHONE_EMAIL_USER_JSON' || event.data?.type === 'PHONE_EMAIL_VERIFIED') && userJsonUrl) {
        void completePhoneVerification(userJsonUrl);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [completePhoneVerification]);

  const startPhoneVerification = () => {
    const phoneToVerify = formData.phone.trim();
    const phoneErr = validateField('phone', phoneToVerify);
    if (phoneErr) {
      setTouched((prev) => ({ ...prev, phone: true }));
      setFieldErrors((prev) => ({ ...prev, phone: phoneErr }));
      document.getElementById('checkout-phone')?.focus();
      return;
    }

    const clientId = process.env.NEXT_PUBLIC_PHONE_EMAIL_CLIENT_ID || '19014171169408573674';
    const redirectUrl = `${window.location.origin}/phone-callback`;
    const authUrl = `https://auth.phone.email/log-in?client_id=${clientId}&redirect_url=${encodeURIComponent(redirectUrl)}`;

    try {
      sessionStorage.setItem('auth_flow_origin', 'checkout');
      sessionStorage.setItem('tgc_auth_return_to', '/checkout');
    } catch {}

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
      // Popup blocked on mobile -> same-tab redirect; form state is preserved in sessionStorage
      window.location.href = authUrl;
    }
  };

  // Pincode serviceability & city/state autofill
  const triggerEligibilityCheck = useCallback(async (pin: string) => {
    if (!/^\d{6}$/.test(pin)) return;
    setCheckingEligibility(true);
    try {
      const res = await fetch(`/api/shipping/serviceability?pincode=${pin}`);
      if (res.ok) {
        const data = await res.json();
        setCheckoutEligibility(data);
        if (!data.borzoEligible) setShippingProvider('standard');
      } else {
        setCheckoutEligibility(null);
      }
    } catch {
      setCheckoutEligibility(null);
    } finally {
      setCheckingEligibility(false);
    }
  }, []);

  useEffect(() => {
    if (formData.pincode && /^\d{6}$/.test(formData.pincode)) {
      void triggerEligibilityCheck(formData.pincode);
    } else {
      setCheckoutEligibility(null);
    }
  }, [formData.pincode, triggerEligibilityCheck]);

  const handlePincodeChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
    setFormData((prev) => ({ ...prev, pincode: val }));
    if (touched.pincode) {
      const err = validateField('pincode', val);
      setFieldErrors((prev) => ({ ...prev, pincode: err || undefined }));
    }
    if (val.length === 6) {
      void triggerEligibilityCheck(val);
      const res = await lookupPincode(val);
      if (res) {
        setFormData((prev) => ({
          ...prev,
          city: prev.city || res.city || '',
          state: prev.state || res.state || '',
        }));
      }
    }
  };

  const handleCheckoutDetectLocation = async () => {
    setLocationError(null);
    const loc = await detectLocation();
    if (loc) {
      setFormData((prev) => ({
        ...prev,
        pincode: loc.pincode || prev.pincode,
        city: loc.city || prev.city,
        state: loc.state || prev.state,
        line2: loc.area || prev.line2,
      }));
      setFieldErrors((prev) => {
        const next = { ...prev };
        if (loc.pincode) delete next.pincode;
        if (loc.city) delete next.city;
        if (loc.state) delete next.state;
        return next;
      });
      if (loc.pincode) {
        void triggerEligibilityCheck(loc.pincode);
      }
      addToast('Location detected', 'success');
    } else {
      addToast('Could not detect location. Please enter your pincode manually.', 'error');
    }
  };

  const handleFieldChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    const field = name as FieldName;
    const cleaned = field === 'phone' ? value.replace(/\D/g, '').slice(0, 10) : value;
    setFormData((prev) => ({ ...prev, [field]: cleaned }));
    if (touched[field]) {
      const err = validateField(field, cleaned);
      setFieldErrors((prev) => ({ ...prev, [field]: err || undefined }));
    }
  };

  const handleFieldBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const field = e.target.name as FieldName;
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field, formData[field]);
    setFieldErrors((prev) => ({ ...prev, [field]: err || undefined }));
  };

  const calculateTotalBreakdown = () => {
    const subtotal = getCartTotal();
    let discount = 0;
    if (discountCode) {
      if (discountCode.discount_type === 'percent') {
        discount = Math.round(subtotal * (discountCode.discount_value / 100));
      } else {
        discount = discountCode.discount_value;
      }
    }
    const discountedSubtotal = Math.max(0, subtotal - discount);
    const expressAvailable = !!checkoutEligibility?.borzoEligible;
    const expressCharge = expressAvailable
      ? discountedSubtotal >= (storeConfig.borzoFreeThreshold ?? 149900)
        ? 0
        : (checkoutEligibility?.extraCharge ?? 150) * 100
      : 0;
    const shippingCharge = shippingProvider === 'express' && expressAvailable ? expressCharge : 0;

    return {
      subtotal,
      discount,
      shippingCharge,
      expressAvailable,
      expressCharge,
      total: discountedSubtotal + shippingCharge,
    };
  };

  const syncDraftCheckout = (stepNum: number, completed: boolean) => {
    if (!draftIdRef.current || items.length === 0) return;
    fetch('/api/checkout/draft-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        draftId: draftIdRef.current,
        customerInfo: {
          name: formData.name.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          address: {
            line1: formData.line1,
            line2: formData.line2,
            landmark: formData.landmark,
            city: formData.city,
            state: formData.state,
            pincode: formData.pincode,
          },
        },
        items: items.map((i) => ({
          productId: i.id,
          name: i.name,
          size: i.size,
          color: (i as any).color || (i as any).selectedColor || undefined,
          quantity: i.quantity,
          price: i.price,
        })),
        subtotal: getCartTotal(),
        verifiedPhone: verifiedPhone || null,
        step: stepNum,
        isCompleted: completed,
      }),
    }).catch(() => {});
  };

  const handleContinueToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const requiredFields: FieldName[] = ['name', 'email', 'phone', 'line1', 'pincode', 'city', 'state'];
    const newErrors: Partial<Record<FieldName, string>> = {};
    const newTouched: Partial<Record<FieldName, boolean>> = {};
    let firstInvalidId: string | null = null;

    for (const f of requiredFields) {
      newTouched[f] = true;
      const err = validateField(f, formData[f]);
      if (err) {
        newErrors[f] = err;
        if (!firstInvalidId) firstInvalidId = `checkout-${f}`;
      }
    }

    setTouched((prev) => ({ ...prev, ...newTouched }));
    setFieldErrors(newErrors);

    if (firstInvalidId) {
      const el = document.getElementById(firstInvalidId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus();
      return;
    }

    const cleanPhone = formData.phone.trim();
    if (!verifiedPhone || normalisePhone(verifiedPhone) !== cleanPhone) {
      const phoneEl = document.getElementById('checkout-phone');
      phoneEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      phoneEl?.focus();
      addToast('Please verify your mobile number before continuing.', 'error');
      return;
    }

    if (!termsAccepted) {
      addToast('Please accept the terms and exchange policy to continue.', 'error');
      return;
    }

    if (isSignedIn) {
      fetch('/api/user/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.name.trim(),
          phone: formData.phone.trim(),
          line1: formData.line1.trim(),
          line2: formData.line2.trim() || undefined,
          landmark: formData.landmark.trim() || undefined,
          city: formData.city.trim(),
          state: formData.state.trim(),
          pincode: formData.pincode.trim(),
          is_default: savedAddresses.length === 0,
        }),
      }).catch(() => {});
    }

    syncDraftCheckout(2, false);
    setCurrentStep(2);
  };

  const ensureRazorpayLoaded = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && (window as any).Razorpay) {
        resolve(true);
        return;
      }
      const existing = document.querySelector('script[src*="checkout.razorpay.com"]') as HTMLScriptElement | null;
      if (existing) {
        existing.addEventListener('load', () => resolve(true), { once: true });
        existing.addEventListener('error', () => resolve(false), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => {
        setRazorpayScriptReady(true);
        setRazorpayScriptError(false);
        resolve(true);
      };
      script.onerror = () => {
        setRazorpayScriptError(true);
        resolve(false);
      };
      document.body.appendChild(script);
    });
  };

  const handlePayNow = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15_000);

      let res: Response;
      try {
        res = await fetch('/api/orders/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            idempotencyKey: idempotencyKeyRef.current,
            items: items.map((i) => ({
              productId: i.id,
              size: i.size,
              color: (i as any).color || (i as any).selectedColor || undefined,
              quantity: i.quantity,
            })),
            discountCode: discountCode?.code || undefined,
            paymentMethod,
            fulfillmentType: 'delivery',
            shippingProvider,
            verifiedPhone: verifiedPhone || undefined,
            verifiedPhoneToken: verifiedPhoneToken || undefined,
            customerInfo: {
              name: formData.name.trim(),
              email: formData.email.trim(),
              phone: formData.phone.trim(),
              address: {
                line1: formData.line1.trim(),
                line2: formData.line2.trim() || undefined,
                landmark: formData.landmark.trim() || undefined,
                city: formData.city.trim(),
                state: formData.state.trim(),
                pincode: formData.pincode.trim(),
              },
            },
          }),
        });
      } catch (fetchErr: any) {
        if (fetchErr?.name === 'AbortError') {
          throw new Error('Request timed out. Please try again.');
        }
        throw new Error('Network error. Please check your connection and try again.');
      } finally {
        clearTimeout(timeoutId);
      }

      const orderData = await res.json();
      if (!res.ok) {
        throw new Error(orderData.error || 'Could not start payment. Please try again.');
      }

      if (orderData.razorpayOrderId && orderData.key_id) {
        const sdkOk = razorpayScriptReady || (await ensureRazorpayLoaded());
        if (!sdkOk || !(window as any).Razorpay) {
          throw new Error('Payment window failed to load. Please check your connection and tap Retry.');
        }

        const isCodDeposit = paymentMethod === 'cod';
        const options = {
          key: orderData.key_id,
          amount: orderData.amount,
          currency: 'INR',
          name: 'The Girls Collections',
          description: isCodDeposit ? 'The Girls Collections — ₹200 COD Advance' : 'The Girls Collections',
          image: `${window.location.origin}/logo-120.webp`,
          order_id: orderData.razorpayOrderId,
          prefill: {
            name: formData.name.trim(),
            email: formData.email.trim(),
            contact: `+91${formData.phone.trim()}`,
          },
          theme: {
            color: '#4A111E',
          },
          config: {
            display: {
              blocks: {
                upi: {
                  name: 'Pay via UPI',
                  instruments: [{ method: 'upi' }],
                },
                other: {
                  name: 'Cards, NetBanking & Wallets',
                  instruments: [
                    { method: 'card' },
                    { method: 'netbanking' },
                    { method: 'wallet' },
                  ],
                },
              },
              sequence: ['block.upi', 'block.other'],
              preferences: {
                show_default_blocks: false,
              },
            },
          },
          handler: async function (response: any) {
            setIsProcessing(true);
            try {
              const verifyRes = await fetch('/api/orders/verify-payment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                  orderId: orderData.orderId,
                }),
              });

              const verifyData = await verifyRes.json();
              if (!verifyRes.ok || !verifyData.success) {
                throw new Error(verifyData.error || 'Payment verification failed');
              }

              syncDraftCheckout(3, true);
              try {
                sessionStorage.removeItem(CHECKOUT_STORAGE_KEY);
                sessionStorage.removeItem('tgc_draft_checkout_id');
              } catch {}
              clearCart();
              setCurrentStep(3);
              router.push(`/order-confirmation/${orderData.orderId}`);
            } catch (err: any) {
              addToast(err?.message || 'Could not verify payment. Please contact support.', 'error');
              setIsProcessing(false);
            }
          },
          modal: {
            ondismiss: function () {
              setIsProcessing(false);
              if (orderData?.orderId) {
                fetch('/api/orders/cancel-pending', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ orderId: orderData.orderId, reason: 'cancelled' }),
                }).catch(() => {});
              }
              idempotencyKeyRef.current = `ck_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
              addToast('Payment not completed, you can try again', 'error');
            },
          },
        };

        const rzp = new (window as any).Razorpay(options);
        rzp.on('payment.failed', function (resp: any) {
          setIsProcessing(false);
          if (orderData?.orderId) {
            fetch('/api/orders/cancel-pending', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId: orderData.orderId, reason: 'payment_failed' }),
            }).catch(() => {});
          }
          idempotencyKeyRef.current = `ck_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
          addToast(
            `Payment failed: ${resp?.error?.description || 'Please try another payment method.'}`,
            'error'
          );
        });
        rzp.open();
        return;
      }

      throw new Error('Payment gateway is unavailable right now. Please try again shortly.');
    } catch (err: any) {
      addToast(err?.message || 'Something went wrong. Please try again.', 'error');
      setIsProcessing(false);
    }
  };

  // Loading skeleton while hydrating
  if (!mounted || !hasHydrated || !isLoaded) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] px-4 py-8">
        <div className="max-w-5xl mx-auto space-y-6 animate-pulse">
          <div className="h-10 w-48 bg-[#E8DCC8]/60 rounded-lg" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-4">
              <div className="h-64 bg-white rounded-2xl border border-[#EADFD6]" />
              <div className="h-72 bg-white rounded-2xl border border-[#EADFD6]" />
            </div>
            <div className="lg:col-span-5 h-80 bg-white rounded-2xl border border-[#EADFD6]" />
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0 && currentStep !== 3) {
    return null;
  }

  // Guard: guests never see the checkout form; show the mobile login gate
  if (!isSignedIn && currentStep !== 3) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] px-4 py-8">
        <CheckoutAuthGate
          isOpen={true}
          dismissible={false}
          returnTo="/checkout"
          onAuthenticated={() => {
            router.refresh();
          }}
        />
      </div>
    );
  }

  const { subtotal, discount, shippingCharge, expressAvailable, expressCharge, total } =
    calculateTotalBreakdown();
  const formattedTotal = (total / 100).toLocaleString('en-IN');
  const deliveryEstimateText = checkoutEligibility
    ? shippingProvider === 'express' && expressAvailable
      ? 'Same-day or next-day express delivery'
      : `Estimated delivery in ${checkoutEligibility.estimatedStandardDays || 4}–${(checkoutEligibility.estimatedStandardDays || 4) + 2} business days`
    : 'Estimated delivery in 3–6 business days';

  const inputBaseClass = (field: FieldName) => {
    const hasError = !!fieldErrors[field];
    const isValid = touched[field] && !hasError && formData[field].trim().length > 0;
    return `w-full min-h-[46px] bg-white border ${
      hasError
        ? 'border-rose-500 focus:ring-rose-500/20'
        : isValid
        ? 'border-emerald-500/70 focus:ring-emerald-500/20'
        : 'border-[#D9CFC4] focus:border-[#4A111E] focus:ring-[#4A111E]/20'
    } text-[#1C1417] px-3.5 py-2.5 text-[16px] rounded-xl font-sans focus:outline-none focus:ring-2 transition-colors`;
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6EE] text-[#1C1417] font-sans">
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        strategy="lazyOnload"
        onLoad={() => {
          setRazorpayScriptReady(true);
          setRazorpayScriptError(false);
        }}
        onError={() => setRazorpayScriptError(true)}
      />

      {/* Minimal Distraction-Free Checkout Header */}
      <header className="bg-white border-b border-[#EADFD6] sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {currentStep === 2 ? (
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="inline-flex items-center gap-1 text-sm font-medium text-[#1C1417] hover:text-[#4A111E] min-h-[44px] px-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            ) : (
              <Link
                href="/cart"
                className="inline-flex items-center gap-1 text-sm font-medium text-[#1C1417] hover:text-[#4A111E] min-h-[44px] px-1"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Bag</span>
              </Link>
            )}
          </div>

          <Link href="/" className="flex items-center gap-2">
            <Image
              src="/logo-120.webp"
              alt="The Girls Collections"
              width={40}
              height={40}
              className="w-9 h-9 object-contain rounded-full"
            />
            <span className="font-serif text-base sm:text-lg font-bold text-[#1C1417]">
              The Girls Collections
            </span>
          </Link>

          <div className="w-12 sm:w-16 text-right">
            <Lock className="w-4 h-4 text-[#6B6F85] inline-block" aria-hidden="true" />
          </div>
        </div>
      </header>

      {/* Mobile Collapsible Order Summary (Top) */}
      <div className="lg:hidden bg-[#F5EFE6] border-b border-[#EADFD6]">
        <button
          type="button"
          onClick={() => setMobileSummaryOpen((o) => !o)}
          className="w-full px-4 py-3.5 flex items-center justify-between text-sm font-medium text-[#1C1417] min-h-[48px]"
          aria-expanded={mobileSummaryOpen}
        >
          <span className="inline-flex items-center gap-1.5 text-[#4A111E] font-semibold">
            {mobileSummaryOpen ? 'Hide order summary' : 'Show order summary'}
            {mobileSummaryOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
          <span className="font-bold text-base text-[#1C1417]">₹{formattedTotal}</span>
        </button>

        {mobileSummaryOpen && (
          <div className="px-4 pb-4 space-y-3 border-t border-[#EADFD6]/70 pt-3 bg-white">
            {items.map((item) => {
              const rawImg = item.image || (item as any).images?.[0] || '';
              const displayImg = rawImg ? getOptimizedImageUrl(rawImg, 160) : '';
              return (
                <div key={`${item.id}-${item.size}`} className="flex items-center gap-3">
                  <div className="w-12 h-14 bg-[#FAF6EE] rounded-lg overflow-hidden shrink-0 relative border border-[#EADFD6] flex items-center justify-center">
                    {displayImg ? (
                      <img src={displayImg} alt={item.name} className="w-full h-full object-cover object-top" />
                    ) : (
                      <ButterflyMotif className="w-5 h-5 text-[#B8924A]/50" />
                    )}
                    <span className="absolute -top-1 -right-1 bg-[#1C1417] text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                      {item.quantity}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[#1C1417] truncate">{item.name}</p>
                    <p className="text-xs text-[#6B6F85]">{item.gender === 'kids' || /^k\d+$/i.test(item.size) ? 'Age' : 'Size'}: {item.gender === 'kids' || /^k\d+$/i.test(item.size) ? formatSizeLabel(item.size, true) : getSizeLabel(item.size)}</p>
                  </div>
                  <span className="text-sm font-semibold text-[#1C1417]">
                    ₹{((item.price * item.quantity) / 100).toLocaleString('en-IN')}
                  </span>
                </div>
              );
            })}

            <div className="border-t border-[#EADFD6] pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between text-[#6B6F85]">
                <span>Subtotal</span>
                <span className="text-[#1C1417] font-medium">₹{(subtotal / 100).toLocaleString('en-IN')}</span>
              </div>
              {discount > 0 && discountCode && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({discountCode.code})</span>
                  <span className="font-medium">–₹{(discount / 100).toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex justify-between text-[#6B6F85]">
                <span>Shipping</span>
                <span className="text-emerald-700 font-medium">
                  {shippingCharge === 0 ? 'Free' : `₹${(shippingCharge / 100).toLocaleString('en-IN')}`}
                </span>
              </div>
              <div className="flex justify-between font-bold text-base text-[#1C1417] pt-2 border-t border-[#EADFD6]">
                <span>Total</span>
                <span>₹{formattedTotal}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 lg:pb-12">
        {/* Page Title + 3-Step Indicator */}
        <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <h1
            ref={stepHeadingRef}
            tabIndex={-1}
            className="font-serif text-2xl sm:text-3xl font-bold text-[#1C1417] outline-none"
          >
            {currentStep === 1 ? 'Checkout' : currentStep === 2 ? 'Payment' : 'Confirmation'}
          </h1>

          {/* Compact 3-Step Indicator (1 Details  2 Payment  3 Confirmation) */}
          <nav aria-label="Checkout progress" className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm whitespace-nowrap overflow-x-auto">
            {[
              { num: 1, label: 'Details' },
              { num: 2, label: 'Payment' },
              { num: 3, label: 'Confirmation' },
            ].map((step, idx) => {
              const isCompleted = currentStep > step.num;
              const isCurrent = currentStep === step.num;
              return (
                <React.Fragment key={step.num}>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                        isCompleted
                          ? 'bg-emerald-600 text-white'
                          : isCurrent
                          ? 'bg-[#4A111E] text-white'
                          : 'bg-[#EADFD6] text-[#6B6F85]'
                      }`}
                    >
                      {isCompleted ? <Check className="w-3.5 h-3.5" /> : step.num}
                    </span>
                    <span
                      className={
                        isCurrent
                          ? 'font-semibold text-[#1C1417]'
                          : isCompleted
                          ? 'font-medium text-emerald-700'
                          : 'text-[#6B6F85]'
                      }
                    >
                      {step.label}
                    </span>
                  </div>
                  {idx < 2 && <span className="text-[#D9CFC4]" aria-hidden="true">/</span>}
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column */}
          <div className="lg:col-span-7 space-y-6">
            {/* Collapsed Optional Sign-In Link for Guests */}
            {!isSignedIn && currentStep === 1 && (
              <div className="text-sm text-[#6B6F85]">
                <span>Already have an account? </span>
                <button
                  type="button"
                  onClick={() => setShowSignInOptions((s) => !s)}
                  className="text-[#4A111E] font-semibold underline hover:text-[#380C16] cursor-pointer"
                >
                  Sign in
                </button>
                {showSignInOptions && (
                  <div className="mt-2.5 p-3.5 bg-white border border-[#EADFD6] rounded-xl flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => openAuthModal('google')}
                      className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D9CFC4] bg-white hover:bg-[#FAF6EE] text-sm font-medium text-[#1C1417] cursor-pointer"
                    >
                      Continue with Google
                    </button>
                    <Link
                      href="/sign-in?returnTo=/checkout"
                      className="min-h-[44px] inline-flex items-center px-4 py-2 rounded-lg bg-[#4A111E] text-white text-sm font-medium hover:bg-[#380C16]"
                    >
                      Sign in with email or phone
                    </Link>
                  </div>
                )}
              </div>
            )}

            {currentStep === 1 && (
              <form id="checkout-details-form" onSubmit={handleContinueToPayment} noValidate className="space-y-6">
                {/* Contact Details */}
                <section className="bg-white border border-[#EADFD6] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EADFD6]/70">
                    <h2 className="text-base font-semibold text-[#1C1417]">Contact details</h2>
                    {verifiedPhone && normalisePhone(verifiedPhone) === formData.phone.trim() ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                        <Check className="w-3.5 h-3.5" /> Verified
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-[#6B6F85] bg-[#FAF6EE] border border-[#EADFD6] px-2.5 py-0.5 rounded-full">
                        Verify your number
                      </span>
                    )}
                  </div>

                  {/* Full Name */}
                  <div className="space-y-1.5">
                    <label htmlFor="checkout-name" className="block text-[14px] font-medium text-[#1C1417]">
                      Full name <span className="text-[#6B6F85]">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="checkout-name"
                        type="text"
                        name="name"
                        autoComplete="name"
                        required
                        placeholder="Your full name"
                        value={formData.name}
                        onChange={handleFieldChange}
                        onBlur={handleFieldBlur}
                        className={inputBaseClass('name')}
                      />
                      {touched.name && !fieldErrors.name && formData.name.trim() && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      )}
                    </div>
                    {fieldErrors.name && (
                      <p className="text-xs text-rose-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {fieldErrors.name}
                      </p>
                    )}
                  </div>

                  {/* Email */}
                  <div className="space-y-1.5">
                    <label htmlFor="checkout-email" className="block text-[14px] font-medium text-[#1C1417]">
                      Email <span className="text-[#6B6F85]">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="checkout-email"
                        type="email"
                        name="email"
                        inputMode="email"
                        autoComplete="email"
                        required
                        placeholder="you@example.com"
                        value={formData.email}
                        onChange={handleFieldChange}
                        onBlur={handleFieldBlur}
                        className={inputBaseClass('email')}
                      />
                      {touched.email && !fieldErrors.email && formData.email.trim() && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      )}
                    </div>
                    {fieldErrors.email && (
                      <p className="text-xs text-rose-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  {/* Mobile Number + Inline Verification */}
                  <div className="space-y-1.5">
                    <label htmlFor="checkout-phone" className="block text-[14px] font-medium text-[#1C1417]">
                      Mobile number <span className="text-[#6B6F85]">*</span>
                    </label>

                    {verifiedPhone && normalisePhone(verifiedPhone) === formData.phone.trim() ? (
                      <div className="min-h-[46px] bg-emerald-50/80 border border-emerald-300 px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[15px] font-medium text-emerald-900">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>+91 {formData.phone}</span>
                        </div>
                        {user?.authProvider !== 'phone' && (
                          <button
                            type="button"
                            onClick={() => {
                              setVerifiedPhone(null);
                              setVerifiedPhoneToken(null);
                            }}
                            className="text-xs font-medium text-[#4A111E] underline min-h-[36px] px-2 cursor-pointer"
                          >
                            Change
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <div className="flex flex-1 min-w-0">
                          <span className="bg-[#FAF6EE] border border-r-0 border-[#D9CFC4] text-[#1C1417] px-3 flex items-center text-[15px] font-medium rounded-l-xl select-none">
                            +91
                          </span>
                          <input
                            id="checkout-phone"
                            type="tel"
                            name="phone"
                            inputMode="numeric"
                            autoComplete="tel-national"
                            required
                            maxLength={10}
                            placeholder="10-digit mobile number"
                            value={formData.phone}
                            onChange={handleFieldChange}
                            onBlur={handleFieldBlur}
                            className={`w-full min-h-[46px] bg-white border ${
                              fieldErrors.phone ? 'border-rose-500' : 'border-[#D9CFC4] focus:border-[#4A111E]'
                            } text-[#1C1417] px-3.5 py-2.5 text-[16px] rounded-r-xl font-sans focus:outline-none focus:ring-2 focus:ring-[#4A111E]/20`}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={startPhoneVerification}
                          disabled={isVerifyingPhone}
                          className="min-h-[46px] px-4 rounded-xl bg-[#4A111E] hover:bg-[#380C16] text-white text-sm font-medium transition-colors shrink-0 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          {isVerifyingPhone ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Verifying</span>
                            </>
                          ) : (
                            <span>Verify</span>
                          )}
                        </button>
                      </div>
                    )}
                    <p className="text-xs text-[#6B6F85]">
                      We&apos;ll send order updates on WhatsApp and SMS.
                    </p>
                    {fieldErrors.phone && (
                      <p className="text-xs text-rose-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {fieldErrors.phone}
                      </p>
                    )}
                  </div>
                </section>

                {/* Delivery Address */}
                <section className="bg-white border border-[#EADFD6] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EADFD6]/70">
                    <h2 className="text-base font-semibold text-[#1C1417]">Delivery address</h2>
                    {savedAddresses.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowSavedAddressPicker((v) => !v)}
                        className="text-xs font-semibold text-[#4A111E] underline cursor-pointer min-h-[36px] px-1"
                      >
                        {showSavedAddressPicker ? 'Hide saved' : 'Change'}
                      </button>
                    )}
                  </div>

                  {savedAddresses.length > 0 && showSavedAddressPicker && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pb-2">
                      {savedAddresses.map((addr) => {
                        const isSelected = selectedAddressId === addr.id;
                        return (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => {
                              setSelectedAddressId(addr.id);
                              setFormData((prev) => ({
                                ...prev,
                                name: addr.name || prev.name,
                                phone: normalisePhone(addr.phone) || prev.phone,
                                line1: addr.line1 || '',
                                line2: addr.line2 || '',
                                landmark: addr.landmark || '',
                                city: addr.city || '',
                                state: addr.state || '',
                                pincode: addr.pincode || '',
                              }));
                              setShowSavedAddressPicker(false);
                            }}
                            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                              isSelected ? 'border-[#4A111E] bg-[#FAF6EE]' : 'border-[#EADFD6] hover:border-[#4A111E]/50'
                            }`}
                          >
                            <p className="text-sm font-semibold text-[#1C1417]">{addr.name}</p>
                            <p className="text-xs text-[#6B6F85] truncate">{addr.line1}</p>
                            <p className="text-xs text-[#6B6F85]">
                              {addr.city}, {addr.pincode}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      onClick={handleCheckoutDetectLocation}
                      disabled={detectingLocation}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9CFC4] bg-[#FAF6EE] text-[#1C1417] text-sm font-medium hover:bg-[#F2EAE0] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {detectingLocation ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#4A111E]" />
                          <span>Detecting location…</span>
                        </>
                      ) : (
                        <>
                          <Navigation className="w-4 h-4 text-[#4A111E]" />
                          <span>Use my current location</span>
                        </>
                      )}
                    </button>
                    {locationError && (
                      <p className="text-xs text-rose-600 mt-1.5">{locationError}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* House / Flat */}
                    <div className="space-y-1.5 sm:col-span-2">
                      <label htmlFor="checkout-line1" className="block text-[14px] font-medium text-[#1C1417]">
                        House / Flat, Building <span className="text-[#6B6F85]">*</span>
                      </label>
                      <input
                        id="checkout-line1"
                        type="text"
                        name="line1"
                        autoComplete="address-line1"
                        required
                        placeholder="Flat / house no., building name"
                        value={formData.line1}
                        onChange={handleFieldChange}
                        onBlur={handleFieldBlur}
                        className={inputBaseClass('line1')}
                      />
                      {fieldErrors.line1 && (
                        <p className="text-xs text-rose-600 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {fieldErrors.line1}
                        </p>
                      )}
                    </div>

                    {/* Area / Street */}
                    <div className="space-y-1.5 sm:col-span-2">
                      <label htmlFor="checkout-line2" className="block text-[14px] font-medium text-[#1C1417]">
                        Area, Street, Sector
                      </label>
                      <input
                        id="checkout-line2"
                        type="text"
                        name="line2"
                        autoComplete="address-line2"
                        placeholder="Street, colony, locality"
                        value={formData.line2}
                        onChange={handleFieldChange}
                        className={inputBaseClass('line2')}
                      />
                    </div>

                    {/* Landmark (optional) */}
                    <div className="space-y-1.5 sm:col-span-2">
                      <label htmlFor="checkout-landmark" className="block text-[14px] font-medium text-[#1C1417]">
                        Landmark (optional)
                      </label>
                      <input
                        id="checkout-landmark"
                        type="text"
                        name="landmark"
                        placeholder="Near temple, opposite bank..."
                        value={formData.landmark}
                        onChange={handleFieldChange}
                        className={inputBaseClass('landmark')}
                      />
                    </div>

                    {/* Pincode */}
                    <div className="space-y-1.5">
                      <label htmlFor="checkout-pincode" className="block text-[14px] font-medium text-[#1C1417]">
                        Pincode <span className="text-[#6B6F85]">*</span>
                      </label>
                      <input
                        id="checkout-pincode"
                        type="text"
                        name="pincode"
                        inputMode="numeric"
                        autoComplete="postal-code"
                        required
                        maxLength={6}
                        placeholder="6-digit pincode"
                        value={formData.pincode}
                        onChange={handlePincodeChange}
                        onBlur={handleFieldBlur}
                        className={inputBaseClass('pincode')}
                      />
                      {checkingEligibility && (
                        <p className="text-xs text-[#6B6F85]">Checking delivery availability…</p>
                      )}
                      {!checkingEligibility && checkoutEligibility && formData.pincode.length === 6 && (
                        <p className="text-xs text-emerald-700 font-medium">
                          Delivery available • {deliveryEstimateText}
                        </p>
                      )}
                      {fieldErrors.pincode && (
                        <p className="text-xs text-rose-600 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {fieldErrors.pincode}
                        </p>
                      )}
                    </div>

                    {/* City */}
                    <div className="space-y-1.5">
                      <label htmlFor="checkout-city" className="block text-[14px] font-medium text-[#1C1417]">
                        City <span className="text-[#6B6F85]">*</span>
                      </label>
                      <input
                        id="checkout-city"
                        type="text"
                        name="city"
                        autoComplete="address-level2"
                        required
                        placeholder="City"
                        value={formData.city}
                        onChange={handleFieldChange}
                        onBlur={handleFieldBlur}
                        className={inputBaseClass('city')}
                      />
                      {fieldErrors.city && (
                        <p className="text-xs text-rose-600 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {fieldErrors.city}
                        </p>
                      )}
                    </div>

                    {/* State */}
                    <div className="space-y-1.5 sm:col-span-2">
                      <label htmlFor="checkout-state" className="block text-[14px] font-medium text-[#1C1417]">
                        State <span className="text-[#6B6F85]">*</span>
                      </label>
                      <input
                        id="checkout-state"
                        type="text"
                        name="state"
                        autoComplete="address-level1"
                        required
                        placeholder="State"
                        value={formData.state}
                        onChange={handleFieldChange}
                        onBlur={handleFieldBlur}
                        className={inputBaseClass('state')}
                      />
                      {fieldErrors.state && (
                        <p className="text-xs text-rose-600 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {fieldErrors.state}
                        </p>
                      )}
                    </div>
                  </div>
                </section>

                {/* Delivery Speed (if Express is available for pincode) */}
                {expressAvailable && (
                  <section className="bg-white border border-[#EADFD6] rounded-2xl p-5 sm:p-6 space-y-3">
                    <h2 className="text-base font-semibold text-[#1C1417]">Delivery option</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label
                        className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer ${
                          shippingProvider === 'standard' ? 'border-[#4A111E] bg-[#FAF6EE]' : 'border-[#EADFD6]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="shippingProvider"
                          checked={shippingProvider === 'standard'}
                          onChange={() => setShippingProvider('standard')}
                          className="mt-1 accent-[#4A111E]"
                        />
                        <div className="text-sm">
                          <span className="font-medium text-[#1C1417] block">Standard delivery</span>
                          <span className="text-xs text-emerald-700 font-medium">Free • 3–5 business days</span>
                        </div>
                      </label>
                      <label
                        className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer ${
                          shippingProvider === 'express' ? 'border-[#4A111E] bg-[#FAF6EE]' : 'border-[#EADFD6]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="shippingProvider"
                          checked={shippingProvider === 'express'}
                          onChange={() => setShippingProvider('express')}
                          className="mt-1 accent-[#4A111E]"
                        />
                        <div className="text-sm">
                          <span className="font-medium text-[#1C1417] block">Bengaluru Express</span>
                          <span className="text-xs text-[#6B6F85]">
                            {expressCharge === 0 ? 'Free' : `₹${Math.round(expressCharge / 100)}`} • Same/next day
                          </span>
                        </div>
                      </label>
                    </div>
                  </section>
                )}

                {/* Exchange Policy & Terms */}
                <div className="bg-white border border-[#EADFD6] rounded-2xl p-4 sm:p-5 space-y-2.5">
                  <p className="text-xs text-[#6B6F85] leading-relaxed">
                    Exchange within 7 days of delivery, after a quality check. For returns, please contact us at{' '}
                    <a href={`mailto:${siteConfig.email}`} className="underline text-[#1C1417]">
                      {siteConfig.email}
                    </a>{' '}
                    or{' '}
                    <a href={`tel:${siteConfig.telLink}`} className="underline text-[#1C1417]">
                      {siteConfig.phone}
                    </a>
                    .
                  </p>
                  <div className="flex items-start gap-2.5 pt-1">
                    <input
                      type="checkbox"
                      id="checkout-terms"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-0.5 h-5 w-5 rounded border-[#D9CFC4] accent-[#4A111E] cursor-pointer"
                    />
                    <label htmlFor="checkout-terms" className="text-sm text-[#1C1417] cursor-pointer select-none">
                      I agree to the{' '}
                      <Link href="/terms-and-conditions" target="_blank" className="underline font-medium">
                        Terms &amp; Conditions
                      </Link>{' '}
                      and{' '}
                      <Link href="/returns-and-exchange" target="_blank" className="underline font-medium">
                        Exchange Policy
                      </Link>
                      .
                    </label>
                  </div>
                </div>

                {/* Desktop Continue Button */}
                <div className="hidden lg:block">
                  <button
                    type="submit"
                    className="w-full min-h-[48px] bg-[#D94F7E] hover:bg-[#C23F6D] text-white py-3.5 rounded-xl font-semibold text-base transition-colors cursor-pointer"
                  >
                    Continue to payment
                  </button>
                </div>
              </form>
            )}

            {currentStep === 2 && (
              <div className="space-y-6">
                {/* Delivery Summary Strip */}
                <section className="bg-white border border-[#EADFD6] rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-3">
                  <div className="text-sm space-y-1">
                    <p className="font-semibold text-[#1C1417] flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#4A111E]" />
                      Delivering to {formData.name}
                    </p>
                    <p className="text-[#6B6F85]">
                      {formData.line1}
                      {formData.line2 ? `, ${formData.line2}` : ''}
                      {formData.landmark ? ` (${formData.landmark})` : ''}, {formData.city}, {formData.state} -{' '}
                      {formData.pincode}
                    </p>
                    <p className="text-xs text-emerald-700 font-medium">{deliveryEstimateText}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="text-xs font-semibold text-[#4A111E] underline shrink-0 min-h-[36px] px-2 cursor-pointer"
                  >
                    Edit
                  </button>
                </section>

                {/* Payment Options on One Screen */}
                <section className="bg-white border border-[#EADFD6] rounded-2xl p-5 sm:p-6 space-y-4">
                  <h2 className="text-base font-semibold text-[#1C1417] pb-2 border-b border-[#EADFD6]/70">
                    Choose payment method
                  </h2>

                  <div className="space-y-3">
                    <label
                      className={`flex items-start gap-3.5 p-4 rounded-xl border cursor-pointer transition-colors ${
                        paymentMethod === 'razorpay' ? 'border-[#4A111E] bg-[#FAF6EE]' : 'border-[#EADFD6]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment_method"
                        checked={paymentMethod === 'razorpay'}
                        onChange={() => setPaymentMethod('razorpay')}
                        className="mt-1 accent-[#4A111E]"
                      />
                      <div className="flex-1">
                        <span className="text-sm font-semibold text-[#1C1417] block">
                          UPI (GPay, PhonePe, Paytm), Cards, NetBanking
                        </span>
                        <span className="text-xs text-[#6B6F85] mt-0.5 block">
                          Pay ₹{formattedTotal} online. Instant confirmation.
                        </span>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-3.5 p-4 rounded-xl border cursor-pointer transition-colors ${
                        paymentMethod === 'cod' ? 'border-[#4A111E] bg-[#FAF6EE]' : 'border-[#EADFD6]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment_method"
                        checked={paymentMethod === 'cod'}
                        onChange={() => setPaymentMethod('cod')}
                        className="mt-1 accent-[#4A111E]"
                      />
                      <div className="flex-1">
                        <span className="text-sm font-semibold text-[#1C1417] block">
                          Cash on Delivery (₹200 advance)
                        </span>
                        <span className="text-xs text-[#6B6F85] mt-0.5 block">
                          Pay ₹200 now via UPI/Card and ₹{Math.max(0, Math.round((total - 20000) / 100)).toLocaleString('en-IN')} on delivery.
                        </span>
                      </div>
                    </label>
                  </div>

                  {razorpayScriptError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
                      <span>Payment script failed to load.</span>
                      <button
                        type="button"
                        onClick={() => void ensureRazorpayLoaded()}
                        className="font-semibold underline cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </section>

                {/* Desktop Pay Button */}
                <div className="hidden lg:block space-y-2.5">
                  <button
                    type="button"
                    onClick={handlePayNow}
                    disabled={isProcessing}
                    className="w-full min-h-[48px] bg-[#D94F7E] hover:bg-[#C23F6D] text-white py-3.5 rounded-xl font-semibold text-base transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Processing…</span>
                      </>
                    ) : paymentMethod === 'cod' ? (
                      <span>Pay ₹200 advance</span>
                    ) : (
                      <span>Pay ₹{formattedTotal}</span>
                    )}
                  </button>
                  <div className="flex items-center justify-center text-xs text-[#6B6F85] pt-1">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#4A111E]" /> Secure payment by Razorpay
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Desktop Order Summary Sidebar */}
          <aside className="hidden lg:block lg:col-span-5 sticky top-24">
            <div className="bg-white border border-[#EADFD6] rounded-2xl p-6 space-y-5">
              <h2 className="text-base font-semibold text-[#1C1417] pb-3 border-b border-[#EADFD6]/70">
                Order summary
              </h2>

              <div className="space-y-3.5 max-h-[38vh] overflow-y-auto pr-1">
                {items.map((item) => {
                  const rawImg = item.image || (item as any).images?.[0] || '';
                  const displayImg = rawImg ? getOptimizedImageUrl(rawImg, 180) : '';
                  return (
                    <div key={`${item.id}-${item.size}`} className="flex items-center gap-3.5">
                      <div className="w-14 h-16 bg-[#FAF6EE] rounded-xl overflow-hidden shrink-0 relative border border-[#EADFD6] flex items-center justify-center">
                        {displayImg ? (
                          <img src={displayImg} alt={item.name} className="w-full h-full object-cover object-top" />
                        ) : (
                          <ButterflyMotif className="w-6 h-6 text-[#B8924A]/50" />
                        )}
                        <span className="absolute top-1 right-1 bg-[#1C1417] text-white w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold">
                          {item.quantity}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#1C1417] truncate">{item.name}</p>
                        <p className="text-xs text-[#6B6F85]">{item.gender === 'kids' || /^k\d+$/i.test(item.size) ? 'Age' : 'Size'}: {item.gender === 'kids' || /^k\d+$/i.test(item.size) ? formatSizeLabel(item.size, true) : getSizeLabel(item.size)}</p>
                      </div>
                      <span className="text-sm font-semibold text-[#1C1417]">
                        ₹{((item.price * item.quantity) / 100).toLocaleString('en-IN')}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-[#EADFD6] pt-4 space-y-2.5 text-sm">
                <div className="flex justify-between text-[#6B6F85]">
                  <span>Subtotal</span>
                  <span className="font-medium text-[#1C1417]">₹{(subtotal / 100).toLocaleString('en-IN')}</span>
                </div>

                {discount > 0 && discountCode ? (
                  <div className="flex items-center justify-between text-emerald-700 bg-emerald-50 px-3 py-2 rounded-lg">
                    <span className="text-xs font-medium">
                      Discount ({discountCode.code})
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">–₹{(discount / 100).toLocaleString('en-IN')}</span>
                      <button
                        type="button"
                        onClick={() => applyDiscount(null)}
                        className="text-xs underline hover:text-rose-700 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-[#6B6F85]">
                    Have a coupon?{' '}
                    <Link href="/cart" className="underline text-[#1C1417]">
                      Apply in your bag
                    </Link>
                  </div>
                )}

                <div className="flex justify-between text-[#6B6F85]">
                  <span>Shipping</span>
                  <span className="font-medium text-emerald-700">
                    {shippingCharge === 0 ? 'Free' : `₹${(shippingCharge / 100).toLocaleString('en-IN')}`}
                  </span>
                </div>

                <div className="pt-3 border-t border-[#EADFD6] flex justify-between items-center">
                  <span className="font-semibold text-base text-[#1C1417]">Total</span>
                  <span className="font-bold text-xl text-[#1C1417]">₹{formattedTotal}</span>
                </div>

                <p className="text-xs text-[#6B6F85] pt-1">
                  Free shipping over ₹1,999
                </p>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Minimal Checkout Footer */}
      <footer className="border-t border-[#EADFD6] bg-white py-5 px-4 text-center text-xs text-[#6B6F85] mb-20 lg:mb-0">
        Need help?{' '}
        <a
          href={buildWhatsAppUrl('Hi, I need help with my checkout.')}
          target="_blank"
          rel="noopener noreferrer"
          className="underline text-[#1C1417] font-medium"
        >
          WhatsApp
        </a>{' '}
        or{' '}
        <a href={`mailto:${siteConfig.email}`} className="underline text-[#1C1417] font-medium">
          {siteConfig.email}
        </a>
      </footer>

      {/* Mobile Sticky Bottom CTA Bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-[#EADFD6] px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] text-[#6B6F85]">Total</p>
            <p className="text-base font-bold text-[#1C1417]">₹{formattedTotal}</p>
          </div>

          {currentStep === 1 ? (
            <button
              type="submit"
              form="checkout-details-form"
              className="flex-1 min-h-[48px] bg-[#D94F7E] hover:bg-[#C23F6D] text-white px-5 py-3 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
            >
              Continue to payment
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePayNow}
              disabled={isProcessing}
              className="flex-1 min-h-[48px] bg-[#D94F7E] hover:bg-[#C23F6D] text-white px-5 py-3 rounded-xl font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing…</span>
                </>
              ) : paymentMethod === 'cod' ? (
                <span>Pay ₹200 advance</span>
              ) : (
                <span>Pay ₹{formattedTotal}</span>
              )}
            </button>
          )}
        </div>
        {currentStep === 2 && (
          <p className="text-center text-[11px] text-[#6B6F85] mt-1.5">
            Secure payment by Razorpay
          </p>
        )}
      </div>
    </div>
  );
}
