'use client';

import React, { useState, useEffect, useLayoutEffect, useTransition, useCallback, useMemo, useRef } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ChevronRight } from 'lucide-react';
import { Product } from '@/data/shopData';
import { ShopToolbar } from './ShopToolbar';
import { ActiveFilterChips } from './ActiveFilterChips';
import { ProductGrid } from './ProductGrid';
import { DraftFilters, EMPTY_DRAFT_FILTERS } from './FilterDrawerPortal';
import { SORT_OPTIONS } from './SortSheetModal';
import { PlpCacheValue } from '@/lib/plp-cache';
import { toShopProduct, SlimCatalogueProduct } from '@/lib/catalogue';
import { getOptimizedImageUrl } from '@/lib/cloudinary';

// Dynamic import for drawer & modal only when opened
const FilterDrawerPortal = dynamic(
  () => import('./FilterDrawerPortal').then((m) => m.FilterDrawerPortal),
  { ssr: false }
);

const SortSheetModal = dynamic(
  () => import('./SortSheetModal').then((m) => m.SortSheetModal),
  { ssr: false }
);

const SHOP_STATE_PREFIX = 'tgc_shop_state:';
const SHOP_STATE_TTL_MS = 30 * 60 * 1000;

let lastPopstateAt = 0;
if (typeof window !== 'undefined') {
  const w = window as unknown as { __tgcPopstateBound?: boolean };
  if (!w.__tgcPopstateBound) {
    w.__tgcPopstateBound = true;
    window.addEventListener('popstate', () => {
      lastPopstateAt = Date.now();
    });
  }
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface PLPPageContentProps {
  initialCategory?: string;
  initialTarget?: string;
  initialSort?: string;
  initialOccasion?: string;
  initialQuery?: string;
  initialProducts?: Product[];
  initialNextCursor?: string | null;
  initialHasMore?: boolean;
  initialData?: PlpCacheValue;
  allProducts?: Product[];
}

export const PLPPageContent: React.FC<PLPPageContentProps> = ({
  initialCategory,
  initialTarget,
  initialSort,
  initialOccasion,
  initialQuery,
  initialProducts,
  initialNextCursor,
  initialHasMore,
  initialData,
  allProducts,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  // Grid view column toggles (persisted in localStorage after mount to prevent hydration mismatch)
  const [mobileColumns, setMobileColumns] = useState<1 | 2>(2);
  const [desktopColumns, setDesktopColumns] = useState<3 | 4>(4);

  useEffect(() => {
    try {
      const savedMob = localStorage.getItem('tgc_plp_mobile_cols');
      if (savedMob === '1' || savedMob === '2') setMobileColumns(Number(savedMob) as 1 | 2);
      const savedDesk = localStorage.getItem('tgc_plp_desktop_cols');
      if (savedDesk === '3' || savedDesk === '4') setDesktopColumns(Number(savedDesk) as 3 | 4);
    } catch {}
  }, []);

  const handleSetMobileColumns = useCallback((cols: 1 | 2) => {
    setMobileColumns(cols);
    try {
      localStorage.setItem('tgc_plp_mobile_cols', String(cols));
    } catch {}
  }, []);

  const handleSetDesktopColumns = useCallback((cols: 3 | 4) => {
    setDesktopColumns(cols);
    try {
      localStorage.setItem('tgc_plp_desktop_cols', String(cols));
    } catch {}
  }, []);

  // Modal / Drawer open states
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [sortModalOpen, setSortModalOpen] = useState(false);

  // Products and page-based pagination state
  // If URL already has query params on first render (e.g. /shop?category=...),
  // start with [] + loading skeleton so we NEVER flash the unfiltered default list.
  const hasInitialUrlQuery = Boolean(searchParams.toString());
  const [products, setProducts] = useState<Product[]>(
    hasInitialUrlQuery ? [] : (initialProducts || allProducts || initialData?.products || [])
  );
  const [page, setPage] = useState<number>(initialData?.page || 1);
  const [totalCount, setTotalCount] = useState<number>(
    hasInitialUrlQuery ? 0 : (initialData?.total ?? (initialProducts || allProducts || initialData?.products || []).length)
  );
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore ?? initialData?.hasMore ?? false);
  const [isLoadingMore, setIsLoadingMore] = useState(hasInitialUrlQuery);

  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const loadMoreReqIdRef = useRef(0);
  const prefetchedPageRef = useRef<{ pageKey: string; data: any } | null>(null);
  const prefetchingKeyRef = useRef<string | null>(null);
  const restoredKeyRef = useRef<string | null>(null);

  const searchKey = searchParams.toString();

  // Save current shop scroll + loaded items before navigating to a product
  const saveShopState = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      const fullUrl = `${window.location.pathname}${window.location.search}`;
      const payload = {
        scrollY: window.scrollY || document.documentElement.scrollTop || 0,
        filters: window.location.search,
        page,
        products,
        totalCount,
        hasMore,
        timestamp: Date.now(),
      };
      sessionStorage.setItem(`${SHOP_STATE_PREFIX}${fullUrl}`, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [page, products, totalCount, hasMore]);

  // Restore scroll + state on back/forward navigation before paint (no skeleton/flash)
  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined') return;

    const prevRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';

    const fullUrl = `${window.location.pathname}${window.location.search}`;
    const storageKey = `${SHOP_STATE_PREFIX}${fullUrl}`;

    let isBackNav = Date.now() - lastPopstateAt < 3000;
    if (!isBackNav && typeof performance !== 'undefined' && performance.getEntriesByType) {
      const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      if (navEntry?.type === 'back_forward') {
        isBackNav = true;
      }
    }

    let rafId = 0;
    let cancelled = false;

    if (isBackNav) {
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          const saved = JSON.parse(raw);
          const isExpired = !saved?.timestamp || Date.now() - saved.timestamp > SHOP_STATE_TTL_MS;
          if (isExpired) {
            sessionStorage.removeItem(storageKey);
          } else if (Array.isArray(saved.products) && saved.products.length > 0) {
            restoredKeyRef.current = searchKey;
            lastPopstateAt = 0;
            setProducts(saved.products);
            setPage(saved.page || 1);
            setTotalCount(typeof saved.totalCount === 'number' ? saved.totalCount : saved.products.length);
            setHasMore(Boolean(saved.hasMore));
            setIsLoadingMore(false);

            const targetY = typeof saved.scrollY === 'number' ? saved.scrollY : 0;
            let attempts = 0;
            const restoreScroll = () => {
              if (cancelled) return;
              attempts += 1;
              const docHeight = document.documentElement.scrollHeight;
              if (docHeight >= targetY + window.innerHeight * 0.4 || attempts >= 20) {
                window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
                return;
              }
              rafId = window.requestAnimationFrame(restoreScroll);
            };
            rafId = window.requestAnimationFrame(restoreScroll);
          }
        }
      } catch {
        // Ignore corrupt storage
      }
    }

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.history.scrollRestoration = prevRestoration || 'auto';
    };
  }, []);

  const priceBounds = useMemo(
    () => initialData?.priceBounds || { min: 500, max: 35000 },
    [initialData?.priceBounds]
  );

  // Sync state on server re-render (e.g. filter or sort navigation)
  useEffect(() => {
    if (loadMoreAbortRef.current) {
      loadMoreAbortRef.current.abort();
      loadMoreAbortRef.current = null;
    }
    loadMoreReqIdRef.current += 1;
    if (searchParams.toString()) return;
    if (restoredKeyRef.current === searchKey) return;
    setIsLoadingMore(false);

    if (initialData?.products) {
      setProducts(initialData.products);
      setPage(initialData.page || 1);
      setTotalCount(initialData.total ?? initialData.products.length);
      setHasMore(initialData.hasMore ?? false);
    } else if (initialProducts) {
      setProducts(initialProducts);
      setPage(1);
      setTotalCount(initialProducts.length);
      setHasMore(initialHasMore ?? false);
    }
  }, [initialData, initialProducts, initialHasMore]);

  // Because /shop and /collection/[slug] are statically cached via ISR, fetch filtered/sorted
  // results from cached /api/products/plp whenever URL searchParams are present, and add noindex.
  useEffect(() => {
    const isFiltered =
      searchParams.has('sort') ||
      searchParams.has('filter') ||
      searchParams.has('page') ||
      searchParams.has('category') ||
      searchParams.has('categories') ||
      searchParams.has('target') ||
      searchParams.has('sizes') ||
      searchParams.has('colours') ||
      searchParams.has('fabrics') ||
      searchParams.has('occasions') ||
      searchParams.has('minPrice') ||
      searchParams.has('maxPrice') ||
      searchParams.has('discount') ||
      searchParams.has('inStock') ||
      searchParams.has('q');

    let metaEl = document.querySelector('meta[name="robots"][data-plp-noindex]') as HTMLMetaElement | null;
    if (isFiltered) {
      if (!metaEl) {
        metaEl = document.createElement('meta');
        metaEl.name = 'robots';
        metaEl.setAttribute('data-plp-noindex', 'true');
        document.head.appendChild(metaEl);
      }
      metaEl.content = 'noindex, follow';
    } else if (metaEl) {
      metaEl.remove();
    }

    if (!searchKey) return;
    if (restoredKeyRef.current === searchKey) {
      restoredKeyRef.current = null;
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams(searchKey);
    if (initialCategory && !params.has('category') && !params.has('categories')) {
      params.set('category', initialCategory);
    }
    if (!params.has('limit')) params.set('limit', '24');

    setIsLoadingMore(true);
    fetch(`/api/products/plp?${params.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.products)) return;
        setProducts(data.products);
        setPage(data.page || 1);
        if (typeof data.total === 'number') setTotalCount(data.total);
        setHasMore(Boolean(data.hasMore));
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') console.warn('[PLP filter fetch]:', err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingMore(false);
      });

    return () => controller.abort();
  }, [searchKey, initialCategory, searchParams]);

  // Parse filters from URL
  const currentFilters: DraftFilters = useMemo(() => {
    const targetParam = searchParams.get('target');
    const catParam = searchParams.get('category');
    const catsParam = searchParams.get('categories');
    const sizesParam = searchParams.get('sizes');
    const coloursParam = searchParams.get('colours');
    const fabricsParam = searchParams.get('fabrics');
    const occasionsParam = searchParams.get('occasions');
    const minPriceParam = searchParams.get('minPrice');
    const maxPriceParam = searchParams.get('maxPrice');
    const discParam = searchParams.get('discount');
    const inStockParam = searchParams.get('inStock');

    const categories: string[] = [];
    if (catParam) categories.push(catParam.toLowerCase());
    if (catsParam) {
      catsParam.split(',').forEach((c) => {
        const clean = c.trim().toLowerCase();
        if (clean && !categories.includes(clean)) categories.push(clean);
      });
    }

    const targets: string[] = [];
    if (targetParam && targetParam !== 'all') {
      targets.push(targetParam.toLowerCase());
    }

    const occasions: string[] = [];
    if (initialOccasion) occasions.push(initialOccasion);
    if (occasionsParam) {
      occasionsParam.split(',').forEach((o) => {
        const clean = o.trim();
        if (clean && !occasions.includes(clean)) occasions.push(clean);
      });
    }

    return {
      target: targets,
      categories,
      minPrice: minPriceParam ? Number(minPriceParam) : priceBounds.min,
      maxPrice: maxPriceParam ? Number(maxPriceParam) : priceBounds.max,
      sizes: sizesParam ? sizesParam.split(',').filter(Boolean) : [],
      colours: coloursParam ? coloursParam.split(',').filter(Boolean) : [],
      fabrics: fabricsParam ? fabricsParam.split(',').filter(Boolean) : [],
      occasions,
      discount: discParam ? Number(discParam) : 0,
      inStockOnly: inStockParam === 'true',
    };
  }, [searchParams, initialOccasion, priceBounds.min, priceBounds.max]);

  const currentSort = searchParams.get('sort') || 'featured';

  // Selected Category Name for Title (if any)
  const selectedCategoryName = useMemo(() => {
    if (currentFilters.categories.length > 0) {
      return currentFilters.categories[0].replace(/-/g, ' ');
    }
    if (initialCategory) {
      return initialCategory.replace(/-/g, ' ');
    }
    return '';
  }, [currentFilters.categories, initialCategory]);

  const computedFacets = initialData?.facets || {};

  // Apply filters by writing to URL once (SQL filters server-side)
  const handleApplyFilters = (newFilters: DraftFilters) => {
    restoredKeyRef.current = null;
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(`${SHOP_STATE_PREFIX}${window.location.pathname}${window.location.search}`);
      } catch {}
    }
    startTransition(() => {
      const params = new URLSearchParams();

      if (newFilters.target.length > 0) params.set('target', newFilters.target.join(','));
      if (newFilters.categories.length > 0) {
        if (newFilters.categories.length === 1) {
          params.set('category', newFilters.categories[0]);
        } else {
          params.set('categories', newFilters.categories.join(','));
        }
      }
      if (newFilters.sizes.length > 0) params.set('sizes', newFilters.sizes.join(','));
      if (newFilters.colours.length > 0) params.set('colours', newFilters.colours.join(','));
      if (newFilters.fabrics.length > 0) params.set('fabrics', newFilters.fabrics.join(','));
      if (newFilters.occasions.length > 0) params.set('occasions', newFilters.occasions.join(','));
      if (newFilters.minPrice > priceBounds.min) params.set('minPrice', String(newFilters.minPrice));
      if (newFilters.maxPrice < priceBounds.max) params.set('maxPrice', String(newFilters.maxPrice));
      if (newFilters.discount > 0) params.set('discount', String(newFilters.discount));
      if (newFilters.inStockOnly) params.set('inStock', 'true');
      if (currentSort) params.set('sort', currentSort);

      router.push(`${pathname}?${params.toString()}`, { scroll: false });
    });
  };

  // Remove individual filter chip
  const handleRemoveFilter = (key: keyof DraftFilters, value?: string) => {
    const updated = { ...currentFilters };
    if (key === 'discount') {
      updated.discount = 0;
    } else if (key === 'inStockOnly') {
      updated.inStockOnly = false;
    } else if (key === 'minPrice' || key === 'maxPrice') {
      updated.minPrice = priceBounds.min;
      updated.maxPrice = priceBounds.max;
    } else if (value && Array.isArray(updated[key])) {
      (updated[key] as string[]) = (updated[key] as string[]).filter((x) => x !== value);
    }
    handleApplyFilters(updated);
  };

  // Clear all filters
  const handleClearAllFilters = () => {
    handleApplyFilters({
      ...EMPTY_DRAFT_FILTERS,
      minPrice: priceBounds.min,
      maxPrice: priceBounds.max,
    });
  };

  // Select Sort (SQL sorts server-side)
  const handleSelectSort = (sortVal: string) => {
    restoredKeyRef.current = null;
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(`${SHOP_STATE_PREFIX}${window.location.pathname}${window.location.search}`);
      } catch {}
    }
    startTransition(() => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('sort', sortVal);
      router.push(`${pathname}?${params.toString()}`, { scroll: false });
    });
  };

  // Preload next page JSON + first 8 images when near bottom
  const handleNearBottom = useCallback(async () => {
    if (!hasMore || isLoadingMore) return;
    const nextPage = page + 1;
    const params = new URLSearchParams(searchParams.toString());
    params.set('page', String(nextPage));
    params.set('limit', '24');
    if (initialCategory && !params.has('category') && !params.has('categories')) {
      params.set('category', initialCategory);
    }
    if (initialTarget && !params.has('target')) {
      params.set('target', initialTarget);
    }
    if (initialQuery && !params.has('q')) {
      params.set('q', initialQuery);
    }
    const pageKey = params.toString();
    if (prefetchedPageRef.current?.pageKey === pageKey || prefetchingKeyRef.current === pageKey) {
      return;
    }
    prefetchingKeyRef.current = pageKey;
    try {
      const res = await fetch(`/api/products/plp?${pageKey}`);
      if (!res.ok) return;
      const data = await res.json();
      prefetchedPageRef.current = { pageKey, data };
      if (Array.isArray(data.products)) {
        data.products.slice(0, 8).forEach((p: Product) => {
          const raw = p?.images?.[0];
          if (!raw) return;
          const img = new window.Image();
          img.src = getOptimizedImageUrl(raw, 600);
        });
      }
    } catch {
    } finally {
      if (prefetchingKeyRef.current === pageKey) prefetchingKeyRef.current = null;
    }
  }, [hasMore, isLoadingMore, page, searchParams, initialCategory, initialTarget, initialQuery]);

  // Load more trigger: fetches the next 24 products with the SAME active filters & sort
  const handleLoadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;

    if (loadMoreAbortRef.current) {
      loadMoreAbortRef.current.abort();
    }
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    const reqId = ++loadMoreReqIdRef.current;

    setIsLoadingMore(true);
    try {
      const nextPage = page + 1;
      const params = new URLSearchParams(searchParams.toString());
      params.set('page', String(nextPage));
      params.set('limit', '24');
      if (initialCategory && !params.has('category') && !params.has('categories')) {
        params.set('category', initialCategory);
      }
      if (initialTarget && !params.has('target')) {
        params.set('target', initialTarget);
      }
      if (initialQuery && !params.has('q')) {
        params.set('q', initialQuery);
      }

      const pageKey = params.toString();
      let data: any = null;
      if (prefetchedPageRef.current?.pageKey === pageKey) {
        data = prefetchedPageRef.current.data;
        prefetchedPageRef.current = null;
      } else {
        const res = await fetch(`/api/products/plp?${pageKey}`, {
          signal: controller.signal,
        });
        if (!res.ok || reqId !== loadMoreReqIdRef.current) return;
        data = await res.json();
      }
      if (reqId !== loadMoreReqIdRef.current) return;

      if (Array.isArray(data?.products)) {
        // Preload first 8 newly appended images immediately
        data.products.slice(0, 8).forEach((p: Product) => {
          const raw = p?.images?.[0];
          if (raw) {
            const img = new window.Image();
            img.src = getOptimizedImageUrl(raw, 600);
          }
        });
        setProducts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const uniqueNext = data.products.filter((p: Product) => !seen.has(p.id));
          return [...prev, ...uniqueNext];
        });
        setPage(data.page || nextPage);
        if (typeof data.total === 'number') setTotalCount(data.total);
        setHasMore(Boolean(data.hasMore));
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.error('Failed to load more products:', err);
      }
    } finally {
      if (reqId === loadMoreReqIdRef.current) {
        setIsLoadingMore(false);
      }
    }
  }, [isLoadingMore, hasMore, page, searchParams, initialCategory, initialTarget, initialQuery]);

  // Active filter count for toolbar badge
  const activeFilterCount = useMemo(() => {
    return (
      currentFilters.target.length +
      currentFilters.categories.length +
      currentFilters.sizes.length +
      currentFilters.colours.length +
      currentFilters.fabrics.length +
      currentFilters.occasions.length +
      (currentFilters.discount > 0 ? 1 : 0) +
      (currentFilters.inStockOnly ? 1 : 0) +
      (currentFilters.minPrice > priceBounds.min || currentFilters.maxPrice < priceBounds.max ? 1 : 0)
    );
  }, [currentFilters, priceBounds.min, priceBounds.max]);

  const currentSortLabel = SORT_OPTIONS.find((s) => s.value === currentSort)?.label;

  return (
    <div className="w-full bg-[#FAF8F5] text-[#1C1417] min-h-screen select-none font-sans">
      {/* Small Breadcrumb (Desktop Only) */}
      <div className="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-1 hidden md:flex items-center space-x-1.5 text-xs text-neutral-500 font-sans">
        <Link href="/" className="hover:text-black transition-colors">
          Home
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
        <Link href="/shop" className="hover:text-black transition-colors">
          Shop
        </Link>
        {selectedCategoryName && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
            <span className="text-[#1C1417] font-medium uppercase">
              {selectedCategoryName}
            </span>
          </>
        )}
      </div>

      {/* Selected Category or Search Query Title Above Toolbar */}
      {(selectedCategoryName || searchParams?.get('q') || initialQuery) && (
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-2">
          <h1 className="text-[18px] font-normal tracking-[0.04em] uppercase text-[#1C1417] leading-tight truncate">
            {searchParams?.get('q') || initialQuery
              ? `Results for '${searchParams?.get('q') || initialQuery}'`
              : selectedCategoryName}
          </h1>
        </div>
      )}

      {/* ONE Sticky Toolbar */}
      <ShopToolbar
        productCount={totalCount}
        activeFilterCount={activeFilterCount}
        onOpenFilter={() => setFilterDrawerOpen(true)}
        onOpenSort={() => setSortModalOpen(true)}
        mobileColumns={mobileColumns}
        setMobileColumns={handleSetMobileColumns}
        desktopColumns={desktopColumns}
        setDesktopColumns={handleSetDesktopColumns}
        currentSortLabel={currentSortLabel}
      />

      {/* Active Filter Removable Chips Row */}
      <ActiveFilterChips
        filters={currentFilters}
        priceBounds={priceBounds}
        onRemove={handleRemoveFilter}
        onClearAll={handleClearAllFilters}
      />

      {/* Product Grid Stage */}
      <main
        className="w-full"
        onClickCapture={(e) => {
          const anchor = (e.target as HTMLElement | null)?.closest('a[href^="/shop/"]');
          if (anchor) {
            saveShopState();
          }
        }}
      >
        <ProductGrid
          products={products}
          isLoading={isLoadingMore || isPending}
          hasMore={hasMore}
          onLoadMore={handleLoadMore}
          onNearBottom={handleNearBottom}
          mobileColumns={mobileColumns}
          desktopColumns={desktopColumns}
          target={searchParams?.get('target') || initialTarget || 'women'}
        />
      </main>

      {/* Filter Drawer Portal */}
      {filterDrawerOpen && (
        <FilterDrawerPortal
          isOpen={filterDrawerOpen}
          onClose={() => setFilterDrawerOpen(false)}
          appliedFilters={currentFilters}
          onApply={handleApplyFilters}
          facetCounts={computedFacets}
          priceBounds={priceBounds}
          totalCount={totalCount}
        />
      )}

      {/* Sort Modal Portal */}
      {sortModalOpen && (
        <SortSheetModal
          isOpen={sortModalOpen}
          onClose={() => setSortModalOpen(false)}
          currentSort={currentSort}
          onSelectSort={handleSelectSort}
        />
      )}
    </div>
  );
};
