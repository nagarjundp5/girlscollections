'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useAuthSession } from '@/context/AuthContext';
import { Product } from '@/data/shopData';
import { useCartStore } from '@/lib/cartStore';
import { haptic } from '@/lib/haptics';
import { useToast } from '@/components/ToastContainer';

export interface CartItem {
  id: string; // unique cart item id: product.id + size + color
  product: Product;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
}

interface ShopContextType {
  cart: CartItem[];
  wishlist: string[]; // product IDs
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  quickViewProduct: Product | null;
  setQuickViewProduct: (product: Product | null) => void;
  addToCart: (product: Product, size: string, color?: string, quantity?: number) => void | Promise<void>;
  removeFromCart: (cartItemId: string) => void;
  updateQuantity: (cartItemId: string, newQty: number) => void;
  toggleWishlist: (productId: string) => void;
  isInWishlist: (productId: string) => boolean;
  cartSubtotal: number;
  cartCount: number;
  freeShippingThreshold: number;
  freeShippingProgress: number; // percentage 0 - 100
  amountNeededForFreeShipping: number;
  clearCart: () => void;
}

const FREE_SHIPPING_LIMIT = 1999; // ₹1,999 free shipping threshold
const GUEST_CART_KEY = 'tgc_cart_v2';
const LEGACY_GUEST_CART_KEY = 'tgc_cart';

function toCartStoreItems(cartItems: CartItem[], stockOverrides?: Record<string, number>) {
  return cartItems.map((item) => {
    const matchingSize = (item.product.sizes || []).find(
      (s: any) => (typeof s === 'string' ? s : s.size) === item.selectedSize
    ) as any;
    const unitPriceRupees = matchingSize?.price || item.product.price;
    const priceInPaise = unitPriceRupees > 10000 ? unitPriceRupees : unitPriceRupees * 100;
    const overrideStock = stockOverrides?.[`${item.product.id}::${item.selectedSize}`];
    const prodStock = ((item.product as any).stock_quantity as Record<string, number> | undefined)?.[item.selectedSize];
    const availableStock =
      overrideStock !== undefined
        ? overrideStock
        : prodStock !== undefined
        ? Number(prodStock)
        : matchingSize?.inStock !== false
        ? 10
        : 0;

    return {
      id: item.product.id,
      name: item.product.name,
      slug: item.product.slug,
      price: priceInPaise,
      image: item.product.images?.[0] || '',
      size: item.selectedSize,
      colour: item.selectedColor || 'Standard',
      gender: item.product.target || (item.product as any).gender,
      quantity: item.quantity,
      stock_quantity: { [item.selectedSize]: availableStock },
    };
  });
}

function neonItemsToShopCart(
  neonItems: Array<{
    productId: string;
    size: string;
    colour?: string;
    gender?: string;
    quantity: number;
    price: number;
    title: string;
    image: string;
    slug?: string;
  }>,
  stockMap?: Record<string, number>
): CartItem[] {
  return neonItems.map((ni) => {
    const colour = ni.colour || 'Standard';
    const available = stockMap?.[`${ni.productId}::${ni.size}`] ?? 10;
    return {
      id: `${ni.productId}-${ni.size}-${colour}`,
      selectedSize: ni.size,
      selectedColor: colour,
      quantity: ni.quantity,
      product: {
        id: ni.productId,
        name: ni.title,
        slug: ni.slug || ni.productId,
        description: '',
        price: ni.price, // in paise
        category: ni.gender || 'women',
        gender: ni.gender || 'women',
        images: ni.image ? [ni.image] : [],
        sizes: [ni.size],
        stock_quantity: { [ni.size]: available },
        is_featured: false,
      } as unknown as Product,
    };
  });
}

const ShopContext = createContext<ShopContextType | undefined>(undefined);

export const ShopProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isSignedIn, isLoaded: authLoaded, user } = useAuthSession();
  const { addToast } = useToast();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLocalHydratedRef = useRef(false);
  const mergedForUserRef = useRef<string | null>(null);

  // 1. Hydrate guest cart & wishlist from localStorage BEFORE any write effect runs
  useEffect(() => {
    let initialCart: CartItem[] = [];
    try {
      const savedV2 = localStorage.getItem(GUEST_CART_KEY);
      const savedLegacy = !savedV2 ? localStorage.getItem(LEGACY_GUEST_CART_KEY) : null;
      const rawCart = savedV2 || savedLegacy;
      if (rawCart) {
        const parsed = JSON.parse(rawCart);
        if (Array.isArray(parsed)) {
          initialCart = parsed;
        }
      }

      // Fallback: if localStorage tgc_cart_v2 was empty, check Zustand persisted tgc-cart-storage
      if (initialCart.length === 0) {
        const zustandItems = useCartStore.getState().items;
        if (Array.isArray(zustandItems) && zustandItems.length > 0) {
          initialCart = zustandItems.map((zi) => ({
            id: `${zi.id}-${zi.size}-${zi.colour || 'Standard'}`,
            selectedSize: zi.size,
            selectedColor: zi.colour || 'Standard',
            quantity: zi.quantity,
            product: {
              id: zi.id,
              name: zi.name,
              slug: zi.slug,
              description: '',
              price: zi.price,
              category: zi.gender || 'women',
              gender: zi.gender || 'women',
              images: zi.image ? [zi.image] : [],
              sizes: [zi.size],
              stock_quantity: zi.stock_quantity || { [zi.size]: 10 },
              is_featured: false,
            } as unknown as Product,
          }));
        }
      }

      const savedWishlist = localStorage.getItem('tgc_wishlist');
      if (savedWishlist) {
        setWishlist(JSON.parse(savedWishlist));
      }
    } catch (e) {
      console.error('Failed to parse cart/wishlist from localStorage', e);
    }

    isLocalHydratedRef.current = true;
    setCart(initialCart);
    useCartStore.setState({
      items: toCartStoreItems(initialCart),
      hasHydrated: true,
    });
  }, []);

  // 2. Sync ShopContext cart -> localStorage (guest) + useCartStore + debounced Neon sync (signed in)
  useEffect(() => {
    if (!isLocalHydratedRef.current) return;

    try {
      const cartStoreItems = toCartStoreItems(cart);

      if (!isSignedIn) {
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cart));
      }

      useCartStore.setState({ items: cartStoreItems, hasHydrated: true });

      if (isSignedIn) {
        if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
        syncTimerRef.current = setTimeout(() => {
          const payloadItems = cartStoreItems.map((ci) => ({
            productId: ci.id,
            size: ci.size,
            colour: ci.colour || 'Standard',
            gender: ci.gender,
            quantity: ci.quantity,
            price: ci.price,
            title: ci.name,
            image: ci.image,
            slug: ci.slug,
          }));
          fetch('/api/cart', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: payloadItems }),
          }).catch(() => {});
        }, 800);
      }
    } catch (e) {
      console.error('Failed to sync cart', e);
    }
  }, [cart, isSignedIn]);

  // 3. On login: merge guest localStorage cart into Neon cart inside one transaction, then clear guest key
  useEffect(() => {
    if (!authLoaded || !isSignedIn || !user?.id) {
      if (authLoaded && !isSignedIn) {
        mergedForUserRef.current = null;
      }
      return;
    }
    if (mergedForUserRef.current === user.id) return;
    mergedForUserRef.current = user.id;

    let cancelled = false;
    (async () => {
      try {
        let guestShopItems: CartItem[] = [];
        try {
          const raw = localStorage.getItem(GUEST_CART_KEY) || localStorage.getItem(LEGACY_GUEST_CART_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) guestShopItems = parsed;
          }
        } catch {}

        const guestStorePayload = toCartStoreItems(guestShopItems).map((ci) => ({
          productId: ci.id,
          size: ci.size,
          colour: ci.colour || 'Standard',
          gender: ci.gender,
          quantity: ci.quantity,
          price: ci.price,
          title: ci.name,
          image: ci.image,
          slug: ci.slug,
        }));

        if (guestStorePayload.length > 0) {
          const res = await fetch('/api/cart/merge', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ guestItems: guestStorePayload }),
          });
          if (res.ok && !cancelled) {
            const data = await res.json();
            const mergedShopCart = neonItemsToShopCart(data.items || [], data.stockMap);
            setCart(mergedShopCart);
            useCartStore.setState({
              items: toCartStoreItems(mergedShopCart, data.stockMap),
              hasHydrated: true,
            });
            try {
              localStorage.removeItem(GUEST_CART_KEY);
              localStorage.removeItem(LEGACY_GUEST_CART_KEY);
            } catch {}
            if (Array.isArray(data.droppedItems) && data.droppedItems.length > 0) {
              addToast(`Removed out-of-stock item(s): ${data.droppedItems.join(', ')}`, 'error');
            }
          }
        } else {
          const res = await fetch('/api/cart');
          if (res.ok && !cancelled) {
            const data = await res.json();
            if (Array.isArray(data.items) && data.items.length > 0) {
              const loadedShopCart = neonItemsToShopCart(data.items);
              setCart(loadedShopCart);
              useCartStore.setState({
                items: toCartStoreItems(loadedShopCart),
                hasHydrated: true,
              });
            }
          }
        }
      } catch (err) {
        console.warn('[ShopContext] Cart merge/load warning:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoaded, isSignedIn, user?.id, addToast]);

  // Sync wishlist with Firestore when signed in (merge guest localStorage list then clear it)
  useEffect(() => {
    if (!authLoaded || !isSignedIn) return;
    let cancelled = false;
    (async () => {
      try {
        let localIds: string[] = [];
        try {
          const raw = localStorage.getItem('tgc_wishlist');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) localIds = parsed.filter((id) => typeof id === 'string');
          }
        } catch {}

        if (localIds.length > 0) {
          await fetch('/api/wishlist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productIds: localIds }),
          }).catch(() => {});
          try {
            localStorage.removeItem('tgc_wishlist');
          } catch {}
        }

        const res = await fetch('/api/wishlist?idsOnly=true');
        if (res.ok && !cancelled) {
          const data = await res.json();
          if (Array.isArray(data.productIds)) {
            setWishlist(data.productIds);
          }
        }
      } catch (err) {
        console.warn('[ShopContext] Wishlist sync note:', err);
      }
    })();
    return () => { cancelled = true; };
  }, [authLoaded, isSignedIn]);

  // Save guest wishlist to localStorage only when not signed in
  useEffect(() => {
    if (isSignedIn) return;
    try {
      localStorage.setItem('tgc_wishlist', JSON.stringify(wishlist));
    } catch (e) {
      console.error('Failed to save wishlist to localStorage', e);
    }
  }, [wishlist, isSignedIn]);

  const addToCart = async (product: Product, size: string, color?: string, quantity = 1) => {
    const selectedColor = color || (product.colors?.[0]?.name ?? 'Standard');
    const itemId = `${product.id}-${size}-${selectedColor}`;

    // Live Neon stock check on Add to Bag
    try {
      const res = await fetch(`/api/stock/check?productId=${encodeURIComponent(product.id)}&size=${encodeURIComponent(size)}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.inStock === false) {
          alert(`Sorry, "${product.name}" in size ${size} is currently out of stock.`);
          return;
        }
      }
    } catch (stockErr) {
      console.warn('[addToCart] Stock check warning:', stockErr);
    }

    const selectedVariantObj = Array.isArray(product.variants)
      ? product.variants.find((v) => v.colour_name === selectedColor)
      : undefined;
    const productForCart: Product =
      selectedVariantObj && Array.isArray(selectedVariantObj.images) && selectedVariantObj.images.length > 0
        ? { ...product, images: selectedVariantObj.images }
        : product;

    setCart((prev) => {
      const existing = prev.find((item) => item.id === itemId);
      if (existing) {
        return prev.map((item) =>
          item.id === itemId ? { ...item, quantity: item.quantity + quantity } : item
        );
      }
      return [
        ...prev,
        {
          id: itemId,
          product: productForCart,
          selectedSize: size,
          selectedColor,
          quantity,
        },
      ];
    });

    // Auto open cart drawer when adding item + haptic feedback
    haptic('success');
    setIsCartOpen(true);

    if (!isSignedIn && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tgc:guest-engagement', { detail: { type: 'bag' } }));
    }
  };

  const removeFromCart = (cartItemId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== cartItemId));
  };

  const updateQuantity = (cartItemId: string, newQty: number) => {
    if (newQty <= 0) {
      removeFromCart(cartItemId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => (item.id === cartItemId ? { ...item, quantity: newQty } : item))
    );
  };

  const toggleWishlist = (productId: string) => {
    const currentlyLiked = wishlist.includes(productId);
    const nextLiked = !currentlyLiked;

    // Optimistic update
    setWishlist((prev) =>
      currentlyLiked ? prev.filter((id) => id !== productId) : (prev.includes(productId) ? prev : [productId, ...prev])
    );

    if (!isSignedIn) {
      if (nextLiked && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tgc:guest-engagement', { detail: { type: 'wishlist' } }));
      }
      return;
    }

    // Sync immediately to Firestore API so navigating to /wishlist right after tapping never races
    (async () => {
      try {
        const res = await fetch('/api/wishlist', {
          method: nextLiked ? 'POST' : 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId }),
        });
        if (!res.ok) throw new Error('Wishlist sync failed');
      } catch {
        // Rollback optimistic update on failure
        setWishlist((prev) =>
          nextLiked ? prev.filter((id) => id !== productId) : (prev.includes(productId) ? prev : [productId, ...prev])
        );
        addToast('Could not update wishlist. Please try again.', 'error');
      }
    })();
  };

  const isInWishlist = (productId: string) => wishlist.includes(productId);

  const cartSubtotal = cart.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );

  const cartCount = cart.reduce((count, item) => count + item.quantity, 0);

  const amountNeededForFreeShipping = Math.max(0, FREE_SHIPPING_LIMIT - cartSubtotal);
  const freeShippingProgress = Math.min(
    100,
    Math.round((cartSubtotal / FREE_SHIPPING_LIMIT) * 100)
  );

  const clearCart = () => {
    setCart([]);
    useCartStore.getState().clearCart();
  };

  return (
    <ShopContext.Provider
      value={{
        cart,
        wishlist,
        isCartOpen,
        setIsCartOpen,
        isSearchOpen,
        setIsSearchOpen,
        quickViewProduct,
        setQuickViewProduct,
        addToCart,
        removeFromCart,
        updateQuantity,
        toggleWishlist,
        isInWishlist,
        cartSubtotal,
        cartCount,
        freeShippingThreshold: FREE_SHIPPING_LIMIT,
        freeShippingProgress,
        amountNeededForFreeShipping,
        clearCart,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
};

export const useShop = () => {
  const context = useContext(ShopContext);
  if (!context) {
    throw new Error('useShop must be used within a ShopProvider');
  }
  return context;
};
