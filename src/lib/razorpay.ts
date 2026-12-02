import Razorpay from 'razorpay';
import crypto from 'crypto';

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  mode: 'live' | 'test' | 'unconfigured';
  isTestInProd: boolean;
  isConfigured: boolean;
}

let hasLoggedMode = false;

export function getRazorpayConfig(): RazorpayConfig {
  const keyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

  const isPlaceholder =
    !keyId ||
    !keySecret ||
    keyId.includes('placeholder') ||
    keySecret.includes('placeholder');

  const mode: 'live' | 'test' | 'unconfigured' = isPlaceholder
    ? 'unconfigured'
    : keyId.startsWith('rzp_live_')
    ? 'live'
    : keyId.startsWith('rzp_test_')
    ? 'test'
    : 'unconfigured';

  const isTestInProd = process.env.NODE_ENV === 'production' && keyId.startsWith('rzp_test_');

  if (!hasLoggedMode) {
    hasLoggedMode = true;
    const prefix = keyId ? `${keyId.slice(0, 12)}...` : 'none';
    if (isTestInProd) {
      console.error(
        `[Razorpay CRITICAL] NODE_ENV=production but key starts with rzp_test_ (prefix: ${prefix}). Blocking live payments.`
      );
    } else {
      console.log(`[Razorpay] Mode: ${mode.toUpperCase()} (key prefix: ${prefix})`);
    }
  }

  return {
    keyId: isPlaceholder ? '' : keyId,
    keySecret: isPlaceholder ? '' : keySecret,
    mode,
    isTestInProd,
    isConfigured: !isPlaceholder && !isTestInProd,
  };
}

export function getRazorpayClient(): Razorpay | null {
  const cfg = getRazorpayConfig();
  if (!cfg.isConfigured) return null;
  return new Razorpay({
    key_id: cfg.keyId,
    key_secret: cfg.keySecret,
  });
}

export const razorpay = getRazorpayClient();

/**
 * Signs a short-lived guest phone verification token (HMAC-SHA256)
 * so guests can verify their mobile number inline without logging in.
 */
function getGuestTokenSecret(): string {
  return (
    process.env.JWT_SECRET ||
    process.env.RAZORPAY_KEY_SECRET ||
    process.env.CLERK_SECRET_KEY ||
    'tgc-fallback-guest-secret'
  );
}

export function signGuestPhoneToken(phone10: string): string {
  const exp = Date.now() + 2 * 60 * 60 * 1000; // 2 hours
  const payload = `${phone10}.${exp}`;
  const sig = crypto
    .createHmac('sha256', getGuestTokenSecret())
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

export function verifyGuestPhoneToken(token: string, expectedPhone10?: string): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [phone10, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!phone10 || !Number.isFinite(exp) || Date.now() > exp) return null;
  if (expectedPhone10 && phone10 !== expectedPhone10) return null;

  const expectedSig = crypto
    .createHmac('sha256', getGuestTokenSecret())
    .update(`${phone10}.${expStr}`)
    .digest('hex');

  try {
    const a = Buffer.from(sig, 'utf-8');
    const b = Buffer.from(expectedSig, 'utf-8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return phone10;
  } catch {
    return null;
  }
}
