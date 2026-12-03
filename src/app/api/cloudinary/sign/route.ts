import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { requireStaffOrAdmin } from '@/lib/auth/admin';
import { verifyCsrfOrigin } from '@/lib/csrf';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const csrfErr = verifyCsrfOrigin(request);
  if (csrfErr) return csrfErr;

  const authResult = await requireStaffOrAdmin();
  if (authResult instanceof NextResponse) return authResult;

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
