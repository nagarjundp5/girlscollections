import React, { Suspense } from 'react';
import { PLPPageContent } from '@/components/plp/PLPPageContent';
import { getPlpData } from '@/lib/plp-cache';

interface ShopPageProps {
  searchParams: Record<string, string | string[] | undefined>;
}

export const revalidate = 300;

export default async function ShopPage({ searchParams }: ShopPageProps) {
  const { data } = await getPlpData(searchParams);

  const strParam = (val: string | string[] | undefined) =>
    Array.isArray(val) ? val[0] : val;

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FAF8F5] py-20 text-center text-[#1C1417] font-serif">Loading Collection...</div>}>
      <PLPPageContent
        initialCategory={strParam(searchParams.category)}
        initialTarget={strParam(searchParams.target)}
        initialSort={strParam(searchParams.sort)}
        initialQuery={strParam(searchParams.q)}
        initialProducts={data.products}
        initialHasMore={data.hasMore}
        initialData={data}
      />
    </Suspense>
  );
}
