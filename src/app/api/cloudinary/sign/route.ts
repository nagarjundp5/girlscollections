import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { auth, clerkClient } from '@clerk/nextjs/server';
import { requireStaffOrAdmin } from '@/lib/auth/admin';

export const dynamic = 'force-dynamic';

const ALLOWED_ADMIN_EMAILS = new Set([
  'nagarjundp256@gmail.com',
  'admin@tgc.in',
  'nnvh2608@gmail.com',
  'nnvg2608@gmail.com',
  'thegirlscollections0@gmail.com',
  'chethansc47@gmail.com',
]);

async function isAuthorizedViaClerkFallback(): Promise<boolean> {
  try {
    const { userId, sessionClaims } = await auth();
    if (!userId) return false;

    const claimEmail = String((sessionClaims as any)?.email || (sessionClaims as any)?.primary_email || '')
      .toLowerCase()
      .trim();
    if (claimEmail && ALLOWED_ADMIN_EMAILS.has(claimEmail)) return true;

    // Fallback 1: check Neon users / system_roles by userId
    try {
      const { dbHttp } = await import('@/db');
      const schema = await import('@/db/schema');
      const { eq } = await import('drizzle-orm');
      const [u] = await dbHttp
        .select({ email: schema.users.email })
        .from(schema.users)
        .where(eq(schema.users.id, userId))
        .limit(1);
      const dbEmail = String(u?.email || '').toLowerCase().trim();
      if (dbEmail && ALLOWED_ADMIN_EMAILS.has(dbEmail)) return true;
    } catch {}

    // Fallback 2: Clerk backend user lookup
    try {
      const client = await clerkClient();
      const clerkUser = await client.users.getUser(userId);
      const primaryEmail = String(
        clerkUser.primaryEmailAddress?.emailAddress || clerkUser.emailAddresses?.[0]?.emailAddress || ''
      )
        .toLowerCase()
        .trim();
      if (primaryEmail && ALLOWED_ADMIN_EMAILS.has(primaryEmail)) return true;
      const role = (clerkUser.publicMetadata as any)?.role;
      if (role === 'admin' || role === 'staff') return true;
    } catch {}

    return false;
  } catch {
    return false;
  }
}

export async function POST() {
  const authResult = await requireStaffOrAdmin();
  if (authResult instanceof NextResponse) {
    const ok = await isAuthorizedViaClerkFallback();
    if (!ok) return authResult;
  }

  try {
    const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || '').trim();
    const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
    const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

    if (!apiSecret || !apiKey || !cloudName) {
      return NextResponse.json(
        { error: 'Cloudinary credentials are not properly configured on server' },
        { status: 500 }
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'tgc/products';

    // Parameters sorted alphabetically for Cloudinary SHA-1 signature
    const stringToSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(stringToSign).digest('hex');

    return NextResponse.json({
      signature,
      timestamp,
      apiKey,
      cloudName,
      folder,
    });
  } catch (error: any) {
    console.error('Cloudinary sign route error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate upload signature' },
      { status: 500 }
    );
  }
}
