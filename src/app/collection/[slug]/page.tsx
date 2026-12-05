import React, { Suspense } from 'react';
import { PLPPageContent } from '@/components/plp/PLPPageContent';
import { getPlpData } from '@/lib/plp-cache';

export const revalidate = 300;
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const { dbHttp } = await import('@/db');
    const schema = await import('@/db/schema');
    const rows = await dbHttp
      .select({ slug: schema.categories.slug })
      .from(schema.categories);
    return rows.map((r: { slug: string }) => ({ slug: r.slug }));
  } catch {
    return [];
  }
}

interface CollectionPageProps {
  params: {
    slug: string;
  };
}

export default async function CollectionPage({ params }: CollectionPageProps) {
  const { data } = await getPlpData({
    category: params.slug,
  });

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FAF8F5] py-20 text-center text-[#1C1417] font-serif">Loading Collection...</div>}>
      <PLPPageContent
        initialCategory={params.slug}
        initialProducts={data.products}
        initialHasMore={data.hasMore}
        initialData={data}
      />
    </Suspense>
  );
}
