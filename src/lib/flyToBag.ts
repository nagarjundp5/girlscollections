'use client';

/**
 * Lightweight Web Animations API fly-to-bag effect.
 * Animates only transform & opacity (GPU-composited) and removes the DOM node on completion.
 */
export function triggerAddToBagHaptic(): void {
  try {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([10, 30, 12]);
    }
  } catch {
    // Ignore unsupported devices
  }
}

export function flyToBag(options: {
  sourceEl?: HTMLElement | null;
  imageUrl?: string;
}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const dispatchBounce = () => {
    window.dispatchEvent(new Event('tgc-cart-bounce'));
  };

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion || !options.sourceEl || !options.imageUrl) {
    dispatchBounce();
    return;
  }

  // Find visible bag icon target
  const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target]'));
  const targetEl = targets.find((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });

  if (!targetEl || typeof HTMLElement.prototype.animate !== 'function') {
    dispatchBounce();
    return;
  }

  const srcRect = options.sourceEl.getBoundingClientRect();
  const dstRect = targetEl.getBoundingClientRect();

  const size = 44;
  const startX = srcRect.left + srcRect.width / 2 - size / 2;
  const startY = srcRect.top + srcRect.height / 2 - size / 2;
  const endX = dstRect.left + dstRect.width / 2 - size / 2;
  const endY = dstRect.top + dstRect.height / 2 - size / 2;

  // Curved arc apex above the higher of start/end
  const midX = startX + (endX - startX) * 0.48;
  const midY = Math.min(startY, endY) - 88;

  const flyer = document.createElement('img');
  flyer.src = options.imageUrl;
  flyer.alt = '';
  flyer.setAttribute('aria-hidden', 'true');
  flyer.width = size;
  flyer.height = size;
  flyer.style.cssText = [
    'position:fixed',
    'top:0',
    'left:0',
    `width:${size}px`,
    `height:${size}px`,
    'border-radius:9999px',
    'object-fit:cover',
    'object-position:top',
    'border:2px solid #B76E79',
    'box-shadow:0 8px 20px rgba(26,30,58,0.22)',
    'pointer-events:none',
    'z-index:9999',
    'will-change:transform,opacity',
    `transform:translate3d(${startX}px,${startY}px,0) scale(1)`,
  ].join(';');

  document.body.appendChild(flyer);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    flyer.remove();
    dispatchBounce();
  };

  try {
    const anim = flyer.animate(
      [
        {
          transform: `translate3d(${startX}px, ${startY}px, 0) scale(1)`,
          opacity: 1,
          offset: 0,
        },
        {
          transform: `translate3d(${midX}px, ${midY}px, 0) scale(0.75)`,
          opacity: 0.95,
          offset: 0.45,
        },
        {
          transform: `translate3d(${endX}px, ${endY}px, 0) scale(0.2)`,
          opacity: 0.15,
          offset: 1,
        },
      ],
      {
        duration: 700,
        easing: 'ease-in-out',
        fill: 'forwards',
      }
    );

    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
    setTimeout(cleanup, 800);
  } catch {
    cleanup();
  }
}
