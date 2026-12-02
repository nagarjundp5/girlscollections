import { NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/auth/getAuthUserId';
import { signGuestPhoneToken } from '@/lib/razorpay';
import { rateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

function normaliseTo10Digits(countryCode: string, phone: string): string {
  let cleanCc = (countryCode || '').replace(/\D/g, '');
  let cleanPhone = (phone || '').replace(/\D/g, '');

  if (!cleanCc) {
    if (cleanPhone.length === 12 && cleanPhone.startsWith('91')) {
      return cleanPhone.slice(2);
    }
    return cleanPhone.slice(-10);
  }

  if (cleanPhone.startsWith(cleanCc) && cleanPhone.length > 10) {
    cleanPhone = cleanPhone.slice(cleanCc.length);
  }

  return cleanPhone.slice(-10);
}

export async function POST(req: Request) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const rateCheck = await rateLimit(`auth:guest-phone-verify:ip:${ip}`, 15, 60000);
    if (!rateCheck.success) {
      return NextResponse.json({ error: 'Too many attempts. Please wait a minute.' }, { status: 429 });
    }

    const { user_json_url } = await req.json();
    if (!user_json_url || typeof user_json_url !== 'string') {
      return NextResponse.json({ error: 'Missing verification credential' }, { status: 400 });
    }

    // SSRF Guard
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(user_json_url);
    } catch {
      return NextResponse.json({ error: 'Invalid verification URL' }, { status: 400 });
    }

    const allowedHosts = ['user.phone.email', 'auth.phone.email'];
    if (!allowedHosts.includes(parsedUrl.hostname.toLowerCase()) || parsedUrl.protocol !== 'https:') {
      return NextResponse.json({ error: 'Untrusted verification provider' }, { status: 400 });
    }

    const phoneEmailRes = await fetch(user_json_url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!phoneEmailRes.ok) {
      return NextResponse.json({ error: 'Failed to verify mobile number' }, { status: 400 });
    }

    const payload = await phoneEmailRes.json();
    const rawPhone = payload.user_phone_number || payload.phone_no;
    const rawCc = payload.user_country_code || payload.country_code || '+91';

    if (!rawPhone) {
      return NextResponse.json({ error: 'No phone number found in verification response' }, { status: 400 });
    }

    const clean10 = normaliseTo10Digits(rawCc, rawPhone);
    if (!/^[6-9]\d{9}$/.test(clean10)) {
      return NextResponse.json({ error: 'Please verify a valid 10-digit Indian mobile number' }, { status: 400 });
    }

    const verifiedPhoneToken = signGuestPhoneToken(clean10);

    // Best-effort: if user is signed in and doesn't have a phone linked yet, link it silently
    try {
      const userId = await getAuthUserId(req);
      if (userId) {
        const { db } = await import('@/db');
        const schema = await import('@/db/schema');
        const { eq } = await import('drizzle-orm');
        const e164 = `+91${clean10}`;
        const [conflict] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(eq(schema.users.phone, e164))
          .limit(1);
        if (!conflict) {
          await db
            .update(schema.users)
            .set({ phone: e164, phone_verified: true, updated_at: new Date() })
            .where(eq(schema.users.id, userId));
        }
      }
    } catch {
      // Non-blocking for checkout
    }

    const response = NextResponse.json({
      success: true,
      phone: clean10,
      verifiedPhoneToken,
    });

    response.cookies.set('tgc_guest_phone', verifiedPhoneToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 2, // 2 hours
      path: '/',
    });

    return response;
  } catch (err) {
    console.error('[guest-phone-verify] Error:', err);
    return NextResponse.json({ error: 'Failed to verify mobile number' }, { status: 500 });
  }
}
