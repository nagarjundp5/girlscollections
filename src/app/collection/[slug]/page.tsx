import React, { Suspense } from 'react';
import { PLPPageContent } from '@/components/plp/PLPPageContent';
import { getPlpData } from '@/lib/plp-cache';

export const revalidate = 300;

interface CollectionPageProps {
  params: {
    slug: string;
  };
  searchParams?: Record<string, string | string[] | undefined>;
}

export default async function CollectionPage({ params, searchParams = {} }: CollectionPageProps) {
  const { data } = await getPlpData({
    ...searchParams,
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
