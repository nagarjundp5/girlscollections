'use client';

import React, { useRef, useState, useEffect, useCallback } from 'react';

interface DualRangeSliderProps {
  min: number;
  max: number;
  step?: number;
  value: [number, number];
  onChange: (next: [number, number]) => void;
  onCommit?: (next: [number, number]) => void;
}

export const DualRangeSlider: React.FC<DualRangeSliderProps> = ({
  min,
  max,
  step = 100,
  value,
  onChange,
  onCommit,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<'min' | 'max' | null>(null);
  const latestValueRef = useRef<[number, number]>(value);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  const safeSpan = Math.max(step, max - min);
  const clampedMin = Math.max(min, Math.min(value[0], max - step));
  const clampedMax = Math.min(max, Math.max(value[1], clampedMin + step));

  const minPercent = ((clampedMin - min) / safeSpan) * 100;
  const maxPercent = ((clampedMax - min) / safeSpan) * 100;

  const clientXToValue = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return min;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = min + ratio * safeSpan;
      const snapped = Math.round(raw / step) * step;
      return Math.max(min, Math.min(max, snapped));
    },
    [min, max, safeSpan, step]
  );

  const updateThumb = useCallback(
    (thumb: 'min' | 'max', clientX: number) => {
      const nextRaw = clientXToValue(clientX);
      const [curMin, curMax] = latestValueRef.current;
      let nextPair: [number, number];

      if (thumb === 'min') {
        const nextMin = Math.min(nextRaw, curMax - step);
        nextPair = [Math.max(min, nextMin), curMax];
      } else {
        const nextMax = Math.max(nextRaw, curMin + step);
        nextPair = [curMin, Math.min(max, nextMax)];
      }

      if (nextPair[0] !== curMin || nextPair[1] !== curMax) {
        latestValueRef.current = nextPair;
        onChange(nextPair);
      }
    },
    [clientXToValue, max, min, onChange, step]
  );

  const handleThumbPointerDown =
    (thumb: 'min' | 'max') => (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(thumb);
      updateThumb(thumb, e.clientX);
    };

  const handleThumbPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    e.preventDefault();
    updateThumb(dragging, e.clientX);
  };

  const handleThumbPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    e.preventDefault();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(null);
    onCommit?.(latestValueRef.current);
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const clickedVal = clientXToValue(e.clientX);
    const [curMin, curMax] = latestValueRef.current;
    const distMin = Math.abs(clickedVal - curMin);
    const distMax = Math.abs(clickedVal - curMax);
    const targetThumb: 'min' | 'max' = distMin <= distMax ? 'min' : 'max';

    let nextPair: [number, number];
    if (targetThumb === 'min') {
      nextPair = [Math.min(clickedVal, curMax - step), curMax];
    } else {
      nextPair = [curMin, Math.max(clickedVal, curMin + step)];
    }
    latestValueRef.current = nextPair;
    onChange(nextPair);
    onCommit?.(nextPair);
  };

  return (
    <div className="w-full select-none space-y-3">
      {/* Live ₹min – ₹max label */}
      <div className="flex items-center justify-between text-[13px] font-medium text-[#3A1530]">
        <span>
          ₹{clampedMin.toLocaleString('en-IN')} – ₹{clampedMax.toLocaleString('en-IN')}
        </span>
      </div>

      {/* Track + Thumbs */}
      <div
        ref={trackRef}
        onPointerDown={handleTrackPointerDown}
        style={{ touchAction: 'none' }}
        className="relative h-8 flex items-center cursor-pointer"
      >
        {/* Base rail */}
        <div className="w-full h-1.5 rounded-full bg-neutral-200 relative overflow-hidden">
          {/* Active range fill */}
          <div
            className="absolute top-0 bottom-0 bg-[#B8924A] rounded-full"
            style={{
              left: `${minPercent}%`,
              right: `${100 - maxPercent}%`,
            }}
          />
        </div>

        {/* Min Thumb */}
        <button
          type="button"
          role="slider"
          aria-label="Minimum price"
          aria-valuemin={min}
          aria-valuemax={clampedMax - step}
          aria-valuenow={clampedMin}
          onPointerDown={handleThumbPointerDown('min')}
          onPointerMove={handleThumbPointerMove}
          onPointerUp={handleThumbPointerUp}
          onPointerCancel={handleThumbPointerUp}
          style={{
            left: `${minPercent}%`,
            touchAction: 'none',
          }}
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[#3A1530] border-2 border-[#FDFBF7] shadow-md cursor-grab active:cursor-grabbing focus:outline-none focus:ring-2 focus:ring-[#B8924A] transition-transform ${
            dragging === 'min' ? 'scale-110 z-20' : 'z-10'
          }`}
        />

        {/* Max Thumb */}
        <button
          type="button"
          role="slider"
          aria-label="Maximum price"
          aria-valuemin={clampedMin + step}
          aria-valuemax={max}
          aria-valuenow={clampedMax}
          onPointerDown={handleThumbPointerDown('max')}
          onPointerMove={handleThumbPointerMove}
          onPointerUp={handleThumbPointerUp}
          onPointerCancel={handleThumbPointerUp}
          style={{
            left: `${maxPercent}%`,
            touchAction: 'none',
          }}
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[#3A1530] border-2 border-[#FDFBF7] shadow-md cursor-grab active:cursor-grabbing focus:outline-none focus:ring-2 focus:ring-[#B8924A] transition-transform ${
            dragging === 'max' ? 'scale-110 z-20' : 'z-10'
          }`}
        />
      </div>
    </div>
  );
};
