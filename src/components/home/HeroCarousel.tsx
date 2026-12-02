'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import { DivisionPreference } from '@/lib/preference';
import PreferencePill from './PreferencePill';
import { KidsHeroVideo } from './KidsHeroVideo';
import { cl, clBlur } from '@/lib/cloudinary';

// For local /hero/* paths, skip Cloudinary transforms and use the path as-is
const heroSrc = (src: string, _opts?: object) =>
  src.startsWith('/') ? src : cl(src, _opts as any);
const heroBlur = (src: string) =>
  src.startsWith('/') ? 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' : clBlur(src);

export interface Slide {
  id: number;
  group?: 'women' | 'kids';
  image: string;
  mobileImage: string;
  objectPosition?: string;
  mobileObjectPosition?: string;
  eyebrow?: string;
  headline?: string;
  subline?: string;
  ctaLink: string;
}

const HERO_SLIDES: Slide[] = [
  // SLIDE 1: Women Banner 1
  {
    id: 1,
    group: 'women',
    image: '/hero/hero-new-3-d.webp',
    mobileImage: '/hero/dec3banner/women1.png',
    objectPosition: 'center',
    mobileObjectPosition: 'center top',
    eyebrow: 'THE TWINNING EDIT',
    headline: 'Festive Ethnic *Wear*',
    subline: 'Festive ethnic sets for mothers and little ones.',
    ctaLink: '/shop?target=women',
  },
  // SLIDE 2: Women Banner 2
  {
    id: 2,
    group: 'women',
    image: '/hero/hero-new-1-d.webp',
    mobileImage: '/hero/dec3banner/women2.png',
    objectPosition: 'center top',
    mobileObjectPosition: 'center top',
    eyebrow: 'NEW ARRIVALS',
    headline: 'Handcrafted *Kurtas*',
    subline: 'Handcrafted kurta sets in pure silk and zari weaves.',
    ctaLink: '/shop?target=women',
  },
  // SLIDE 3: Kids First Slide — Video
  {
    id: 3,
    group: 'kids',
    image: '/hero/hero-new-7-d.webp',
    mobileImage: '/hero/hero-new-6-m.webp',
    objectPosition: 'center',
    mobileObjectPosition: 'center top',
    eyebrow: 'LITTLE CELEBRATIONS',
    headline: 'Little *Celebrations*',
    subline: 'Pure silk handcrafted frocks and dhotis for joyful celebrations.',
    ctaLink: '/shop?target=kids',
  },
  // SLIDE 4: Kids Banner 1 (after video)
  {
    id: 4,
    group: 'kids',
    image: '/hero/hero-new-9.webp',
    mobileImage: '/hero/dec3banner/kids1.png',
    objectPosition: 'center',
    mobileObjectPosition: 'center top',
    eyebrow: 'PATTU COLLECTION',
    headline: 'Pure Silk *Pattu*',
    subline: 'Handcrafted festive ensembles designed for vibrant childhood memories.',
    ctaLink: '/shop?target=kids',
  },
  // SLIDE 5: Kids Banner 2 (after video)
  {
    id: 5,
    group: 'kids',
    image: '/hero/hero-new-7-d.webp',
    mobileImage: '/hero/dec3banner/kids2.png',
    objectPosition: 'center',
    mobileObjectPosition: 'center top',
    eyebrow: 'KIDS ETHNIC',
    headline: 'Festive Kids *Edit*',
    subline: 'Handcrafted ethnic styles for little ones.',
    ctaLink: '/shop?target=kids',
  },
  // SLIDE 6: Kids Offer Banner (after video)
  {
    id: 6,
    group: 'kids',
    image: '/hero/hero-new-9.webp',
    mobileImage: '/hero/dec3banner/kidsoffer.png',
    objectPosition: 'center',
    mobileObjectPosition: 'center top',
    eyebrow: 'FESTIVE OFFERS',
    headline: 'Kids Festive *Offers*',
    subline: 'Special offers on kids ethnic wear.',
    ctaLink: '/shop?target=kids',
  },
  // SLIDE 7: Women Banner 3
  {
    id: 7,
    group: 'women',
    image: '/hero/hero-new-11.webp',
    mobileImage: '/hero/dec3banner/women3.png',
    objectPosition: 'center',
    mobileObjectPosition: 'center top',
    eyebrow: 'FESTIVE COLLECTION',
    headline: 'Draped in *Silk*',
    subline: 'Zari, sequins and silk made for every festive evening.',
    ctaLink: '/shop?target=women',
  },
  // SLIDE 8: Women Offer Banner
  {
    id: 8,
    group: 'women',
    image: '/hero/hero-new-13.webp',
    mobileImage: '/hero/dec3banner/womenoffer.png',
    objectPosition: 'center',
    mobileObjectPosition: 'center top',
    eyebrow: 'SPECIAL OFFER',
    headline: 'Festive *Offers*',
    subline: 'Exquisite handloom silks and timeless embroidery for special occasions.',
    ctaLink: '/shop?target=women',
  },
];

function renderHeadline(text: string) {
  const parts = text.split(/(\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={i} className="italic font-normal">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

interface HeroCarouselProps {
  filter: DivisionPreference;
  onFilterChange: (pref: DivisionPreference) => void;
}

export const HeroCarousel: React.FC<HeroCarouselProps> = ({
  filter,
  onFilterChange,
}) => {
  // Infer division from group or link, only count visible slides
  const activeSlides = useMemo(() => {
    if (filter === 'all') return HERO_SLIDES;
    return HERO_SLIDES.filter((s) => {
      const division = s.group || (s.ctaLink.includes('target=women') ? 'women' : s.ctaLink.includes('target=kids') ? 'kids' : undefined);
      return !division || division === filter;
    });
  }, [filter]);

  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [autoplayReady, setAutoplayReady] = useState(false);
  const touchStartX = useRef<number | null>(null);

  // Defer hero autoplay until after idle to protect initial LCP / main thread
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const start = () => setAutoplayReady(true);
    if ('requestIdleCallback' in window) {
      const handle = (window as any).requestIdleCallback(start, { timeout: 4000 });
      return () => (window as any).cancelIdleCallback(handle);
    } else {
      const timer = setTimeout(start, 2500);
      return () => clearTimeout(timer);
    }
  }, []);

  // Reset to first slide on filter change
  useEffect(() => {
    setCurrentSlide(0);
  }, [filter]);

  // Tab visibility listener
  useEffect(() => {
    const handleVisibility = () => {
      setIsPaused(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // 5s autoplay after idle, pause on touch, hover, or hidden tab
  useEffect(() => {
    if (!autoplayReady || isPaused || activeSlides.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % activeSlides.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [autoplayReady, isPaused, activeSlides.length]);

  const slide = activeSlides[currentSlide] || activeSlides[0];

  const handleNext = () => {
    setCurrentSlide((prev) => (prev + 1) % activeSlides.length);
  };

  const handlePrev = () => {
    setCurrentSlide((prev) => (prev - 1 + activeSlides.length) % activeSlides.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsPaused(true);
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    setIsPaused(false);
    if (touchStartX.current === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX.current - touchEndX;
    if (Math.abs(diff) > 35) {
      if (diff > 0) handleNext();
      else handlePrev();
    }
    touchStartX.current = null;
  };

  if (!slide) return null;

  const currentCtaLink = filter === 'kids' ? '/shop?target=kids' : (filter === 'women' ? '/shop?target=women' : slide.ctaLink);

  return (
    <section
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-label="Featured Showcase"
      className="relative w-full bg-[#FAF8F5] select-none p-0 m-0"
      style={{ height: 'var(--hero-h)' }}
    >
      <style jsx>{`
        @keyframes heroTextFadeUp {
          from {
            opacity: 0;
            transform: translateY(16px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes heroKenBurns {
          from {
            transform: scale(1);
          }
          to {
            transform: scale(1.06);
          }
        }
        .animate-hero-eyebrow {
          animation: heroTextFadeUp 600ms cubic-bezier(0.16, 1, 0.3, 1) 0ms both;
        }
        .animate-hero-headline {
          animation: heroTextFadeUp 600ms cubic-bezier(0.16, 1, 0.3, 1) 80ms both;
        }
        .animate-hero-subline {
          animation: heroTextFadeUp 600ms cubic-bezier(0.16, 1, 0.3, 1) 160ms both;
        }
        .animate-hero-cta {
          animation: heroTextFadeUp 600ms cubic-bezier(0.16, 1, 0.3, 1) 240ms both;
        }
        .animate-hero-ken-burns {
          animation: heroKenBurns 10s ease-out forwards;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-hero-eyebrow,
          .animate-hero-headline,
          .animate-hero-subline,
          .animate-hero-cta,
          .animate-hero-ken-burns {
            animation: none !important;
            transform: none !important;
            opacity: 1 !important;
          }
        }
      `}</style>

      {/* Full-bleed clickable slide stack (keeps Kids video mounted across slide changes) */}
      <Link
        href={currentCtaLink}
        prefetch={true}
        className="absolute inset-0 z-0 block cursor-pointer w-full h-full overflow-hidden"
        aria-label={slide.headline || 'Explore Collection'}
      >
        {activeSlides.map((s, idx) => {
          const isCurrent = idx === currentSlide;
          const isKidsVideoSlide = s.id === 3;
          return (
            <div
              key={s.id}
              aria-hidden={!isCurrent}
              className={`absolute inset-0 w-full h-full transition-opacity duration-700 ease-out ${
                isCurrent ? 'opacity-100 z-[1]' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              {/* Mobile View */}
              <div className="block sm:hidden absolute inset-0 w-full h-full">
                {isKidsVideoSlide ? (
                  <KidsHeroVideo
                    isActive={isCurrent}
                    alt={s.headline || 'Little Celebrations Kids Collection'}
                  />
                ) : (
                  <Image
                    src={heroSrc(s.mobileImage || s.image, { w: 800, q: 'auto:good' })}
                    alt={s.headline || 'Hero banner'}
                    fill
                    priority={idx === 0}
                    loading={idx === 0 ? 'eager' : 'lazy'}
                    fetchPriority={idx === 0 ? 'high' : 'low'}
                    placeholder="blur"
                    blurDataURL={heroBlur(s.mobileImage || s.image)}
                    className={`object-cover ${isCurrent ? 'animate-hero-ken-burns' : ''}`}
                    style={{ objectPosition: s.mobileObjectPosition || 'center' }}
                    sizes="100vw"
                  />
                )}
              </div>

              {/* Desktop View (images & content preserved) */}
              <div className="hidden sm:block absolute inset-0 w-full h-full">
                <Image
                  src={heroSrc(s.image, { w: 1920, q: 'auto:good' })}
                  alt={s.headline || 'Hero banner'}
                  fill
                  priority={idx === 0}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  fetchPriority={idx === 0 ? 'high' : 'low'}
                  placeholder="blur"
                  blurDataURL={heroBlur(s.image)}
                  className={`object-cover ${isCurrent ? 'animate-hero-ken-burns' : ''}`}
                  style={{ objectPosition: s.objectPosition || 'center' }}
                  sizes="100vw"
                />
              </div>
            </div>
          );
        })}

        {/* Luxury Text Overlay with Soft Dark-Plum Gradient Scrim */}
        <div
          key={`overlay-${slide.id}-${currentSlide}`}
          className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-end sm:justify-center"
        >
          {/* Mobile dark-plum scrim at bottom: keeps model faces clear at top, ensures crisp text contrast */}
          <div
            className="sm:hidden absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(to top, rgba(26, 7, 20, 0.94) 0%, rgba(42, 14, 34, 0.74) 34%, rgba(58, 21, 48, 0.24) 58%, transparent 80%)',
            }}
          />
          {/* Desktop dark-plum scrim on left: refined boutique readability */}
          <div
            className="hidden sm:block absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(to right, rgba(26, 7, 20, 0.88) 0%, rgba(42, 14, 34, 0.64) 34%, rgba(58, 21, 48, 0.22) 56%, transparent 74%)',
            }}
          />

          {/* Text Content Container: aligned with header logo padding */}
          <div className="relative z-10 max-w-[1440px] mx-auto w-full px-5 sm:px-8 lg:px-12 pb-20 sm:pb-0">
            <div className="max-w-[500px] flex flex-col items-start text-left">
              {/* Eyebrow with thin gold line detail (desktop only; mobile uses one simple line) */}
              {slide.eyebrow && (
                <div className="animate-hero-eyebrow hidden sm:flex items-center mb-3.5">
                  <span className="w-10 h-[1px] bg-[#C5A059] mr-3 shrink-0" aria-hidden="true" />
                  <span className="font-sans uppercase text-[12px] tracking-[0.28em] text-[#E5C17B] font-semibold">
                    {slide.eyebrow}
                  </span>
                </div>
              )}

              {/* Headline (one simple line on mobile) */}
              {slide.headline && (
                <h2 className="animate-hero-headline font-serif font-medium text-[#FDFBF7] text-[24px] sm:text-[clamp(40px,4.2vw,66px)] leading-[1.15] sm:leading-[1.12] tracking-tight mb-3 sm:mb-4 line-clamp-1 sm:line-clamp-none drop-shadow-xs">
                  {renderHeadline(slide.headline)}
                </h2>
              )}

              {/* Subline (desktop only) */}
              {slide.subline && (
                <p className="animate-hero-subline hidden sm:block font-sans text-[17px] text-[#F5EFE6]/90 tracking-[0.015em] leading-relaxed max-w-[440px] line-clamp-2 mb-7">
                  {slide.subline}
                </p>
              )}

              {/* Thin gold accent rule + CTA Button */}
              <div className="animate-hero-cta flex flex-col items-start gap-4">
                <span className="w-12 h-[1px] bg-[#C5A059]/60" aria-hidden="true" />
                <span className="pointer-events-auto inline-flex items-center justify-center gap-2.5 py-3.5 px-8 sm:py-4 sm:px-9 bg-[#FDFBF7] text-[#3A1530] border border-[#C5A059]/50 font-sans text-[12px] sm:text-[13px] font-semibold tracking-[0.22em] uppercase rounded-full shadow-[0_4px_18px_rgba(0,0,0,0.28)] hover:bg-[#F5EFE6] hover:border-[#C5A059] transition-all duration-300 min-h-[48px] group">
                  <span>SHOP NOW</span>
                  <ArrowRight className="w-4 h-4 text-[#B8903A] transition-transform duration-300 group-hover:translate-x-1.5" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </Link>

      {/* Desktop-only Navigation Arrows in bottom-right corner (hidden on mobile; never covers text) */}
      {activeSlides.length > 1 && (
        <div className="hidden sm:flex items-center gap-2.5 absolute bottom-8 right-8 z-20 pointer-events-none">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handlePrev();
            }}
            className="pointer-events-auto w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#3A1530]/70 hover:bg-[#3A1530] text-[#FDFBF7] border border-[#C5A059]/50 backdrop-blur-xs shadow-md transition-all flex items-center justify-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C5A059]"
            aria-label="Previous slide"
          >
            <ChevronLeft className="w-5 h-5 stroke-[1.75]" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleNext();
            }}
            className="pointer-events-auto w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#3A1530]/70 hover:bg-[#3A1530] text-[#FDFBF7] border border-[#C5A059]/50 backdrop-blur-xs shadow-md transition-all flex items-center justify-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C5A059]"
            aria-label="Next slide"
          >
            <ChevronRight className="w-5 h-5 stroke-[1.75]" />
          </button>
        </div>
      )}

      {/* 
        Slide Dots: ≥44px touch area (with p-3.5 padding) to pass WCAG / Lighthouse mobile accessibility
      */}
      {activeSlides.length > 1 && (
        <div className="absolute bottom-9 inset-x-0 z-20 flex items-center justify-center pointer-events-auto">
          <div className="flex items-center space-x-1 bg-black/30 backdrop-blur-xs px-2 py-0.5 rounded-full">
            {activeSlides.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCurrentSlide(idx);
                }}
                className="p-3 min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer focus:outline-none"
                aria-label={`Go to slide ${idx + 1}`}
              >
                <span
                  className={`block rounded-full transition-all duration-300 ${
                    idx === currentSlide
                      ? 'w-5 h-1.5 bg-white'
                      : 'w-1.5 h-1.5 bg-white/60 hover:bg-white'
                  }`}
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Floating Switch Pill: Centred and overlapping bottom edge (half on image, half below) */}
      <PreferencePill
        preference={filter}
        onPreferenceChange={onFilterChange}
      />
    </section>
  );
};

export default HeroCarousel;
