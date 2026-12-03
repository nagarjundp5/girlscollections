import { NextResponse } from 'next/server';
import { redis, isRedisConfigured } from '@/lib/redis';
import { db } from '@/db';
import * as schema from '@/db/schema';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const vid = typeof body.vid === 'string' ? body.vid.trim() : null;

    if (!vid || vid.length < 8 || vid.length > 128) {
      return NextResponse.json({ error: 'Invalid visitor ID' }, { status: 400 });
    }

    const now = new Date();
    const nowSec = Math.floor(now.getTime() / 1000);
    const monthStr = now.toISOString().slice(0, 7); // 'YYYY-MM'

    // 1. Batched single pipeline request in Upstash Redis when configured
    if (isRedisConfigured()) {
      try {
        const pipe = redis.pipeline();
        pipe.zadd('analytics:live_visitors', { score: nowSec, member: vid });
        pipe.pfadd(`analytics:visitors:${monthStr}`, vid);
        pipe.pfadd('analytics:visitors:overall', vid);
        await pipe.exec();
      } catch (redisErr) {
        console.warn('[heartbeat] Redis pipeline warning:', redisErr);
      }
    }

    // 2. Upsert into PostgreSQL unique_visitors so stats always work even without Redis
    try {
      await db
        .insert(schema.uniqueVisitors)
        .values({
          visitor_id: vid,
          first_seen_at: now,
          last_seen_at: now,
          created_month: monthStr,
        })
        .onConflictDoUpdate({
          target: schema.uniqueVisitors.visitor_id,
          set: { last_seen_at: now },
        });
    } catch (dbErr) {
      console.warn('[heartbeat] DB unique_visitors upsert warning:', dbErr);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
