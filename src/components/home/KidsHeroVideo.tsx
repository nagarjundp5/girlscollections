'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { CLOUDINARY_CLOUD_NAME, CLOUDINARY_KIDS_HERO_VIDEO_PATH } from '@/config/site';

const VIDEO_MP4_URL = `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/video/upload/f_auto,q_auto:good,vc_auto,w_720,c_limit/${CLOUDINARY_KIDS_HERO_VIDEO_PATH}.mp4`;
const VIDEO_WEBM_URL = `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/video/upload/f_webm,q_auto:good,w_720,c_limit/${CLOUDINARY_KIDS_HERO_VIDEO_PATH}.webm`;
const POSTER_URL = `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/video/upload/so_0,f_auto,q_auto,w_720/${CLOUDINARY_KIDS_HERO_VIDEO_PATH}.jpg`;

interface KidsHeroVideoProps {
  isActive: boolean;
  alt: string;
}

export const KidsHeroVideo: React.FC<KidsHeroVideoProps> = ({ isActive, alt }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isMobile, setIsMobile] = useState(false);
  const [saveDataOrError, setSaveDataOrError] = useState(false);
  const [canPlay, setCanPlay] = useState(false);
  const [isInView, setIsInView] = useState(true);
  const [isTabVisible, setIsTabVisible] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [hasBeenVisible, setHasBeenVisible] = useState(false);

  // Detect mobile viewport in JS so desktop never renders or downloads <video>
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);

    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) {
      setSaveDataOrError(true);
    }

    return () => mq.removeEventListener('change', update);
  }, []);

  // Track tab visibility
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => setIsTabVisible(document.visibilityState === 'visible');
    onVis();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // IntersectionObserver to pause when off-screen
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const visible = entry.isIntersecting && entry.intersectionRatio > 0.15;
          setIsInView(visible);
          if (visible) setHasBeenVisible(true);
        }
      },
      { threshold: [0, 0.15, 0.5] }
    );

    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const shouldPlay = isMobile && !saveDataOrError && isActive && isInView && isTabVisible;

  const tryPlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const promise = vid.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => {
        // iOS Safari may block autoplay until user gesture; retry handled below
      });
    }
  }, []);

  // Play / pause without unmounting
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    if (shouldPlay) {
      tryPlay();
    } else {
      vid.pause();
    }
  }, [shouldPlay, tryPlay]);

  // iOS Safari autoplay retry on first user interaction
  useEffect(() => {
    if (!isMobile || saveDataOrError) return;
    const handleInteraction = () => {
      if (shouldPlay && videoRef.current?.paused) {
        tryPlay();
      }
    };
    window.addEventListener('touchstart', handleInteraction, { passive: true, once: true });
    window.addEventListener('click', handleInteraction, { passive: true, once: true });
    return () => {
      window.removeEventListener('touchstart', handleInteraction);
      window.removeEventListener('click', handleInteraction);
    };
  }, [isMobile, saveDataOrError, shouldPlay, tryPlay]);

  const toggleMute = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid) return;
    const nextMuted = !isMuted;
    vid.muted = nextMuted;
    setIsMuted(nextMuted);
    if (vid.paused && shouldPlay) {
      tryPlay();
    }
  };

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden bg-[#240B1E]">
      {/* Instant Cloudinary frame-grab poster (plain <img>, never Vercel optimizer) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={POSTER_URL}
        alt={alt}
        className="absolute inset-0 w-full h-full object-cover object-center"
        loading="eager"
        decoding="async"
      />

      {/* Native <video> rendered ONLY on mobile (max-width: 767px) when saveData is off */}
      {isMobile && !saveDataOrError && (
        <>
          <video
            ref={videoRef}
            autoPlay
            muted={isMuted}
            loop
            playsInline
            preload={hasBeenVisible || isActive ? 'auto' : 'metadata'}
            poster={POSTER_URL}
            disablePictureInPicture
            onCanPlay={() => setCanPlay(true)}
            onError={() => setSaveDataOrError(true)}
            className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-500 ${
              canPlay ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <source src={VIDEO_WEBM_URL} type="video/webm" />
            <source src={VIDEO_MP4_URL} type="video/mp4" />
          </video>

          {/* Small mute/unmute toggle (default muted) */}
          {isActive && (
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute video' : 'Mute video'}
              className="pointer-events-auto absolute top-4 right-4 z-30 w-10 h-10 rounded-full bg-[#3A1530]/75 border border-[#C5A059]/60 text-[#FDFBF7] backdrop-blur-xs flex items-center justify-center shadow-md active:scale-95 transition-transform cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#E5C17B]" />}
            </button>
          )}
        </>
      )}
    </div>
  );
};
