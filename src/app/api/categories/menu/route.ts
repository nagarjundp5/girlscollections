import { NextResponse } from 'next/server';
import { getCachedSlimCatalogue } from '@/lib/catalogue';
import { ALL_CATEGORIES } from '@/data/categoryTaxonomy';
import { redis } from '@/lib/redis';

export const revalidate = 300;

const MENU_CACHE_KEY = 'cache:categories:menu:v1';
const MENU_CACHE_TTL = 300; // 5 minutes

export interface LiveMenuCategory {
  id: string;
  slug: string;
  name: string;
  group: 'women' | 'kids';
  count: number;
  href: string;
}

function formatSlugTitle(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export async function GET() {
  try {
    try {
      const cached = await redis.get<string | { women: LiveMenuCategory[]; kids: LiveMenuCategory[] }>(MENU_CACHE_KEY);
      if (cached) {
        const data = typeof cached === 'string' ? JSON.parse(cached) : cached;
        return NextResponse.json(data, {
          headers: {
            'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
            'X-Cache': 'HIT',
          },
        });
      }
    } catch {
      // Redis fallback
    }

    const catalogue = await getCachedSlimCatalogue();

    const metaBySlug = new Map<string, { name: string; image: string | null }>();
    for (const c of ALL_CATEGORIES) {
      metaBySlug.set(c.slug.toLowerCase(), { name: c.name, image: c.image });
    }

    const counts: Record<'women' | 'kids', Map<string, number>> = {
      women: new Map(),
      kids: new Map(),
    };

    for (const p of catalogue) {
      if (!p.in_stock) continue;
      const g: 'women' | 'kids' = (p.gender || '').toLowerCase() === 'kids' ? 'kids' : 'women';
      const slug = (p.category || '').trim().toLowerCase();
      if (!slug) continue;
      counts[g].set(slug, (counts[g].get(slug) || 0) + 1);
    }

    const buildList = (g: 'women' | 'kids'): LiveMenuCategory[] => {
      const list: LiveMenuCategory[] = [];
      counts[g].forEach((count, slug) => {
        if (count < 1) return;
        const meta = metaBySlug.get(slug);
        list.push({
          id: slug,
          slug,
          name: meta?.name || formatSlugTitle(slug),
          group: g,
          count,
          href: `/shop?category=${encodeURIComponent(slug)}&target=${g}`,
        });
      });
      return list.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    };

    const payload = {
      women: buildList('women'),
      kids: buildList('kids'),
    };

    try {
      await redis.set(MENU_CACHE_KEY, JSON.stringify(payload), { ex: MENU_CACHE_TTL });
    } catch {
      // Non-critical
    }

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        'X-Cache': 'MISS',
      },
    });
  } catch (error) {
    console.error('[Menu Categories API Error]:', error);
    return NextResponse.json({ women: [], kids: [] }, { status: 500 });
  }
}
