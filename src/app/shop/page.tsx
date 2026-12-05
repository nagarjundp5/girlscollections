import React, { Suspense } from 'react';
import { PLPPageContent } from '@/components/plp/PLPPageContent';
import { getPlpData } from '@/lib/plp-cache';

export const revalidate = 120;

export default async function ShopPage() {
  const { data } = await getPlpData({});

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FAF8F5] py-20 text-center text-[#1C1417] font-serif">Loading Collection...</div>}>
      <PLPPageContent
        initialProducts={data.products}
        initialHasMore={data.hasMore}
        initialData={data}
      />
    </Suspense>
  );
}
