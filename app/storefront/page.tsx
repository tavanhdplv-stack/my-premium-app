'use client';

import React, { useState, useEffect, useMemo, useRef, useDeferredValue } from 'react';
import StoreHeader from './components/StoreHeader';
import StoreBanner from './components/StoreBanner';
import ProductGrid from './components/ProductGrid';
import ProductDetailModal from './components/ProductDetailModal';
import CartDrawer from './components/CartDrawer';
import FavoritesDrawer from './components/FavoritesDrawer';
import CheckoutModal from './components/CheckoutModal';
import OrderSuccessModal from './components/OrderSuccessModal';
import OrderTrackerModal from './components/OrderTrackerModal';
import StoreBottomNav from './components/StoreBottomNav';
import StoreContactModal from './components/StoreContactModal';
import StoreFooter from './components/StoreFooter';
import StoreHowToOrderModal from './components/StoreHowToOrderModal';
import { catalogUrl } from '../lib/stockShare';
import { ShoppingBag } from 'lucide-react';
import {
  StorefrontProduct,
  StorefrontOrder,
  StorefrontSettings,
  CartItem,
  ProductCategory,
} from './types';
import {
  StoreStorage,
  EMPTY_SHOP_SETTINGS,
  subscribeToStorefrontRealtime,
} from './storeData';
import { isStorefrontAllowedForShop, isStockCatalogAllowedForShop } from '@/app/lib/authUtils';
import {
  ShoppingCart,
  PhoneCall,
  ShieldCheck,
  Heart,
  Package,
  PackageCheck,
  CheckCircle2,
  ArrowRight,
  Bell,
  Sparkles,
  Store,
  MessageSquare,
  QrCode,
  Banknote,
  Truck,
  CreditCard,
  Lock,
  X,
  Clock,
  XCircle,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { getReassuringStatusNote } from './components/OrderTrackerModal';

const CATEGORIES: ProductCategory[] = [
  'ທັງໝົດ',
  'ເສື້ອຜ້າ',
  'ເກີບ',
  'ກະເປົາ',
  'ອຸປະກອນໄອທີ',
  'ຄວາມງາມ',
  'ອື່ນໆ',
];

const STATUS_LABELS: Record<string, string> = {
  pending: 'ລໍຖ້າກວດສອບ',
  preparing: 'ຮ້ານກຳລັງກຽມເຄື່ອງ',
  shipping: 'ກຳລັງຈັດສົ່ງ',
  completed: 'ຈັດສົ່ງສຳເລັດແລ້ວ',
  cancelled: 'ຍົກເລີກແລ້ວ',
};

export default function StorefrontPage() {
  const [isClient, setIsClient] = useState(false);
  const [currentShop, setCurrentShop] = useState('namfon');
  const [storefrontAllowed, setStorefrontAllowed] = useState<boolean>(true);
  const [stockCatalogAllowed, setStockCatalogAllowed] = useState<boolean>(false);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [orders, setOrders] = useState<StorefrontOrder[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [settings, setSettings] = useState<StorefrontSettings>(EMPTY_SHOP_SETTINGS);

  // Filter & Search states
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory>('ທັງໝົດ');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);

  // Modals & Drawers
  const [selectedProduct, setSelectedProduct] = useState<StorefrontProduct | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isFavoritesOpen, setIsFavoritesOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [lastOrder, setLastOrder] = useState<StorefrontOrder | null>(null);
  const [isTrackerOpen, setIsTrackerOpen] = useState(false);
  const [trackerInitialId, setTrackerInitialId] = useState<string | undefined>(undefined);
  const [isContactOpen, setIsContactOpen] = useState(false);
  const [isHowToOrderOpen, setIsHowToOrderOpen] = useState(false);

  // Active navigation tab state
  const [activeNavTab, setActiveNavTab] = useState<'home' | 'categories' | 'orders' | 'cart' | 'contact'>('home');

  const currentActiveNavTab = useMemo(() => {
    if (isCartOpen) return 'cart';
    if (isTrackerOpen) return 'orders';
    if (isContactOpen) return 'contact';
    return activeNavTab;
  }, [isCartOpen, isTrackerOpen, isContactOpen, activeNavTab]);

  // Active customer order & live status alert
  const [activeCustomerOrder, setActiveCustomerOrder] = useState<StorefrontOrder | null>(null);
  const [liveOrderToast, setLiveOrderToast] = useState<{ id: string; statusText: string } | null>(null);
  const [isOrderCardHidden, setIsOrderCardHidden] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('namfon_order_card_hidden') === 'true';
      } catch (e) {
        return false;
      }
    }
    return false;
  });

  const handleToggleOrderCard = (hidden: boolean) => {
    setIsOrderCardHidden(hidden);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('namfon_order_card_hidden', hidden ? 'true' : 'false');
      } catch (e) {}
    }
  };

  // Toast feedback state & helper
  interface StoreToast {
    id: number;
    type: 'favorite' | 'unfavorite' | 'cart' | 'info';
    title: string;
    subtitle?: string;
    actionLabel?: string;
    onAction?: () => void;
  }
  const [toast, setToast] = useState<StoreToast | null>(null);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = (
    optionsOrMsg:
      | string
      | {
          type?: 'favorite' | 'unfavorite' | 'cart' | 'info';
          title: string;
          subtitle?: string;
          actionLabel?: string;
          onAction?: () => void;
          duration?: number;
        }
  ) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    let newToast: StoreToast;
    let dur = 1800;

    if (typeof optionsOrMsg === 'string') {
      newToast = {
        id: Date.now(),
        type: 'info',
        title: optionsOrMsg,
      };
      dur = 1600;
    } else {
      newToast = {
        id: Date.now(),
        type: optionsOrMsg.type || 'info',
        title: optionsOrMsg.title,
        subtitle: optionsOrMsg.subtitle,
        actionLabel: optionsOrMsg.actionLabel,
        onAction: optionsOrMsg.onAction,
      };
      dur = optionsOrMsg.duration ?? 1800;
    }

    setToast(newToast);
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.id === newToast.id ? null : prev));
    }, dur);
  };

  // Load from independent storage & Supabase on mount
  useEffect(() => {
    setIsClient(true);
    if (typeof document !== 'undefined') {
      document.documentElement.style.fontSize = '16px';
      document.documentElement.classList.remove('dark');
      try {
        localStorage.setItem('theme', 'light');
      } catch (e) {}
    }
    const params = new URLSearchParams(window.location.search);
    const shop = params.get('shop') || 'namfon';
    setCurrentShop(shop);
    setCart(StoreStorage.getCart(shop));
    setFavorites(StoreStorage.getFavorites(shop));

    // Direct tracking link support: ?track=ORD-... or ?order=ORD-...
    const trackParam = params.get('track') || params.get('order') || params.get('orderId');
    if (trackParam) {
      setTrackerInitialId(trackParam);
      setIsTrackerOpen(true);

      // Clean query parameter from browser address bar immediately so subsequent sharing/copying is 100% clean
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('track');
        cleanUrl.searchParams.delete('order');
        cleanUrl.searchParams.delete('orderId');
        cleanUrl.searchParams.delete('c_phone');
        cleanUrl.searchParams.delete('phone');
        cleanUrl.searchParams.delete('c_name');
        cleanUrl.searchParams.delete('name');
        window.history.replaceState({}, document.title, cleanUrl.toString());
      } catch (e) {}
    }

    // Direct product link support: ?prod=... or ?product=...
    const prodParam = params.get('prod') || params.get('product') || params.get('p');

    const loadInitialData = async () => {
      const [allowed, stockAllowed] = await Promise.all([
        isStorefrontAllowedForShop(shop),
        isStockCatalogAllowedForShop(shop),
      ]);
      setStorefrontAllowed(allowed);
      setStockCatalogAllowed(stockAllowed);
      if (!allowed) return;

      const [prods, sttngs] = await Promise.all([
        StoreStorage.fetchProducts(shop),
        StoreStorage.fetchSettings(shop),
      ]);
      const localOrders = StoreStorage.getOrders(shop);
      setProducts(prods);
      setOrders(localOrders);
      setSettings(sttngs);

      // If a shared product link was opened, automatically show the product detail
      if (prodParam && prods.length > 0) {
        const target = prods.find((p) => p.id === prodParam);
        if (target) {
          setSelectedProduct(target);
        }
      }

      // Record anonymous visitor session
      StoreStorage.recordVisitor(shop);
    };

    loadInitialData();
  }, []);

  // Sync active customer order from storage & orders state - STRICTLY ISOLATED TO THIS DEVICE / CUSTOMER
  useEffect(() => {
    if (!isClient) return;
    const myOrderIds = StoreStorage.getMyOrderIds();
    const savedPhone = typeof window !== 'undefined' ? (localStorage.getItem('store_customer_phone') || '').replace(/\D/g, '') : '';

    if ((!myOrderIds || myOrderIds.length === 0) && (!savedPhone || savedPhone.length < 7)) {
      setActiveCustomerOrder(null);
      return;
    }

    // Match the latest order placed on THIS specific device or account
    let matched = myOrderIds.length > 0 ? orders.find((o) => o.id === myOrderIds[0]) : null;
    if (!matched && savedPhone && savedPhone.length >= 7) {
      matched = orders.find((o) => (o.customerPhone || '').replace(/\D/g, '').includes(savedPhone));
    }

    if (matched) {
      setActiveCustomerOrder(matched);
    } else if (myOrderIds[0] && savedPhone && savedPhone.length >= 7) {
      StoreStorage.trackOrder(currentShop, myOrderIds[0], savedPhone).then((res) => {
        if (res) {
          setActiveCustomerOrder(res);
          setOrders((prev) => (prev.some((o) => o.id === res.id) ? prev : [res, ...prev]));
        }
      });
    }
  }, [orders, isClient, currentShop]);

  const activeCustomerOrderIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeCustomerOrderIdRef.current = activeCustomerOrder?.id || null;
  }, [activeCustomerOrder]);

  // Supabase Realtime synchronization for storefront orders (Singleton Broadcast)
  useEffect(() => {
    const unsubscribe = subscribeToStorefrontRealtime(
      (payload) => {
        const { orderId, status, note, updatedAt } = payload || {};
        if (orderId) {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    status: status !== undefined ? status : o.status,
                    statusNote: note !== undefined ? note : o.statusNote,
                    updatedAt: updatedAt || new Date().toISOString(),
                  }
                : o
            )
          );

          // If this order belongs to THIS specific device
          const isMyDeviceOrder =
            StoreStorage.isMyOrder(orderId) ||
            (activeCustomerOrderIdRef.current !== null && activeCustomerOrderIdRef.current === orderId);

          if (isMyDeviceOrder) {
            // Update activeCustomerOrder state immediately so the banner stepper changes color in real-time
            setActiveCustomerOrder((prev) => {
              if (!prev || prev.id !== orderId) return prev;
              return {
                ...prev,
                status: status !== undefined ? status : prev.status,
                statusNote: note !== undefined ? note : prev.statusNote,
                updatedAt: updatedAt || new Date().toISOString(),
              };
            });

            const statusLabel = STATUS_LABELS[status || ''] || status || 'ອັບເດດສະຖານະແລ້ວ';
            setLiveOrderToast({ id: orderId, statusText: statusLabel });

            // Haptic feedback vibration on mobile devices
            if (typeof navigator !== 'undefined' && navigator.vibrate) {
              try { navigator.vibrate([150, 80, 150]); } catch {}
            }

            setTimeout(() => {
              setLiveOrderToast(null);
            }, 7000);
          }
        }
      },
      undefined,
      (newSettings) => {
        if (newSettings) {
          setSettings(newSettings);
        }
      },
      currentShop
    );

    // Also listen to local window events for instant same-browser updates
    const handleLocalOrderUpdate = (e: any) => {
      const { orderId, status, note, updatedAt } = e.detail || {};
      if (orderId) {
        setActiveCustomerOrder((prev) => {
          if (!prev || prev.id !== orderId) return prev;
          return {
            ...prev,
            status: status !== undefined ? status : prev.status,
            statusNote: note !== undefined ? note : prev.statusNote,
            updatedAt: updatedAt || new Date().toISOString(),
          };
        });
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: status !== undefined ? status : o.status,
                  statusNote: note !== undefined ? note : o.statusNote,
                  updatedAt: updatedAt || new Date().toISOString(),
                }
              : o
          )
        );
      }
    };

    const handleFavoritesUpdated = (e: any) => {
      const { favorites: updatedFavs } = e.detail || {};
      if (Array.isArray(updatedFavs)) {
        setFavorites(updatedFavs);
      }
    };

    window.addEventListener('storefront_order_updated', handleLocalOrderUpdate);
    window.addEventListener('storefront_favorites_updated', handleFavoritesUpdated);

    return () => {
      unsubscribe();
      window.removeEventListener('storefront_order_updated', handleLocalOrderUpdate);
      window.removeEventListener('storefront_favorites_updated', handleFavoritesUpdated);
    };
  }, [currentShop]);

  // Filter products by category & search query
  const filteredProducts = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchCategory =
        selectedCategory === 'ທັງໝົດ' || p.category === selectedCategory;
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchCategory && matchSearch;
    });
  }, [products, selectedCategory, deferredSearchQuery]);

  // Only display categories that are enabled in settings AND have products (plus 'ທັງໝົດ')
  const availableCategories = useMemo<ProductCategory[]>(() => {
    const enabled = Array.isArray(settings.enabledCategories)
      ? settings.enabledCategories
      : CATEGORIES.filter((c) => c !== 'ທັງໝົດ');

    if (!products || products.length === 0) return ['ທັງໝົດ'];
    const activeCats = new Set(products.map((p) => p.category));
    const validCats = enabled.filter((c) => activeCats.has(c));
    return ['ທັງໝົດ', ...validCats];
  }, [products, settings.enabledCategories]);

  // Favorites Handlers
  const handleToggleFavorite = (product: StorefrontProduct, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const nextIsFav = StoreStorage.toggleFavorite(product.id, currentShop);
    const updated = StoreStorage.getFavorites(currentShop);
    setFavorites(updated);
    if (nextIsFav) {
      showToast({
        type: 'favorite',
        title: 'ບັນທຶກໃສ່ທີ່ຖືກໃຈແລ້ວ',
        subtitle: product.name,
        actionLabel: 'ເບິ່ງທີ່ຖືກໃຈ',
        onAction: () => setIsFavoritesOpen(true),
        duration: 1800,
      });
    } else {
      showToast({
        type: 'unfavorite',
        title: 'ເອົາອອກຈາກທີ່ຖືກໃຈແລ້ວ',
        subtitle: product.name,
        duration: 1300,
      });
    }
  };

  const handleRemoveFavorite = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    StoreStorage.toggleFavorite(productId, currentShop);
    setFavorites(StoreStorage.getFavorites(currentShop));
    if (prod) {
      showToast({
        type: 'unfavorite',
        title: 'ເອົາອອກຈາກທີ່ຖືກໃຈແລ້ວ',
        subtitle: prod.name,
        duration: 1300,
      });
    }
  };

  const handleClearAllFavorites = () => {
    StoreStorage.saveFavorites([], currentShop);
    setFavorites([]);
    showToast({
      type: 'info',
      title: 'ລ້າງລາຍການທີ່ຖືກໃຈທັງໝົດແລ້ວ',
      duration: 1400,
    });
  };

  // Cart Handlers
  const handleAddToCart = (
    product: StorefrontProduct,
    quantity: number,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    const prod = products.find((p) => p.id === product.id) || product;
    let maxStock = prod.stockQty || 99;
    if (prod.variantStock) {
      if (selectedColor && prod.variantStock[selectedColor] !== undefined) {
        maxStock = prod.variantStock[selectedColor];
      } else if (selectedSize && prod.variantStock[selectedSize] !== undefined) {
        maxStock = prod.variantStock[selectedSize];
      }
    }

    if (maxStock <= 0) {
      showToast({
        type: 'info',
        title: 'ສິນຄ້າຕົວເລືອກນີ້ໝົດແລ້ວ',
        subtitle: `${product.name} ${selectedColor ? `(${selectedColor})` : ''}`,
        duration: 1800,
      });
      return;
    }

    const existingIndex = cart.findIndex(
      (item) =>
        item.productId === product.id &&
        item.selectedSize === selectedSize &&
        item.selectedColor === selectedColor
    );

    const variantImg = (selectedColor && prod.colorImages?.[selectedColor]) || prod.image;
    let updatedCart: CartItem[];
    if (existingIndex > -1) {
      updatedCart = [...cart];
      const newQty = Math.min(maxStock, updatedCart[existingIndex].quantity + quantity);
      updatedCart[existingIndex].quantity = newQty;
      if (variantImg) {
        updatedCart[existingIndex].image = variantImg;
      }
    } else {
      const newItem: CartItem = {
        productId: product.id,
        name: product.name,
        price: product.price,
        image: variantImg,
        quantity: Math.min(maxStock, quantity),
        selectedSize,
        selectedColor,
      };
      updatedCart = [...cart, newItem];
    }

    setCart(updatedCart);
    StoreStorage.saveCart(updatedCart, currentShop);
    const variantDesc = [
      selectedSize ? `ໄຊສ໌: ${selectedSize}` : '',
      selectedColor ? `ສີ: ${selectedColor}` : '',
    ].filter(Boolean).join(', ');

    showToast({
      type: 'cart',
      title: 'ເພີ່ມໃສ່ກະຕ່າແລ້ວ!',
      subtitle: product.name + (variantDesc ? ` (${variantDesc})` : ''),
      actionLabel: 'ເບິ່ງກະຕ່າ',
      onAction: () => setIsCartOpen(true),
      duration: 2000,
    });
  };

  const handleQuickAddToCart = (product: StorefrontProduct, e: React.MouseEvent) => {
    e.stopPropagation();
    // If product has sizes or colors, user MUST choose variants first
    if ((product.sizes && product.sizes.length > 0) || (product.colors && product.colors.length > 0)) {
      setSelectedProduct(product);
      return;
    }
    handleAddToCart(product, 1, undefined, undefined);
  };

  const handleBuyNow = (
    product: StorefrontProduct,
    quantity: number,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    handleAddToCart(product, quantity, selectedSize, selectedColor);
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  const handleUpdateQuantity = (
    productId: string,
    quantity: number,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    const prod = products.find((p) => p.id === productId);
    let maxStock = prod?.stockQty || 99;
    if (prod?.variantStock) {
      if (selectedColor && prod.variantStock[selectedColor] !== undefined) {
        maxStock = prod.variantStock[selectedColor];
      } else if (selectedSize && prod.variantStock[selectedSize] !== undefined) {
        maxStock = prod.variantStock[selectedSize];
      }
    }
    const safeQty = Math.max(1, Math.min(quantity, maxStock));

    const updated = cart.map((item) => {
      if (
        item.productId === productId &&
        item.selectedSize === selectedSize &&
        item.selectedColor === selectedColor
      ) {
        return { ...item, quantity: safeQty };
      }
      return item;
    });
    setCart(updated);
    StoreStorage.saveCart(updated, currentShop);
  };

  const handleUpdateCartItemVariants = (
    oldItem: CartItem,
    newSize?: string,
    newColor?: string,
    newQuantity?: number
  ) => {
    const qty = newQuantity !== undefined ? newQuantity : oldItem.quantity;

    const oldIndex = cart.findIndex(
      (c) =>
        c.productId === oldItem.productId &&
        c.selectedSize === oldItem.selectedSize &&
        c.selectedColor === oldItem.selectedColor
    );
    if (oldIndex === -1) return;

    // Check if target item already exists
    const existingTargetIndex = cart.findIndex(
      (c, idx) =>
        idx !== oldIndex &&
        c.productId === oldItem.productId &&
        c.selectedSize === newSize &&
        c.selectedColor === newColor
    );

    const prod = products.find((p) => p.id === oldItem.productId);
    const variantImg = (newColor && prod?.colorImages?.[newColor]) || prod?.image || oldItem.image;

    let updatedCart: CartItem[];
    if (existingTargetIndex > -1) {
      updatedCart = cart
        .filter((_, idx) => idx !== oldIndex)
        .map((c, idx) => {
          const actualTargetIdx =
            existingTargetIndex > oldIndex ? existingTargetIndex - 1 : existingTargetIndex;
          if (idx === actualTargetIdx) {
            return {
              ...c,
              image: variantImg,
              quantity: c.quantity + qty,
            };
          }
          return c;
        });
    } else {
      updatedCart = cart.map((c, idx) => {
        if (idx === oldIndex) {
          return {
            ...c,
            image: variantImg,
            selectedSize: newSize,
            selectedColor: newColor,
            quantity: qty,
          };
        }
        return c;
      });
    }

    setCart(updatedCart);
    StoreStorage.saveCart(updatedCart, currentShop);
    showToast({
      type: 'cart',
      title: 'ອັບເດດຕົວເລືອກສິນຄ້າສຳເລັດແລ້ວ!',
      actionLabel: 'ເບິ່ງກະຕ່າ',
      onAction: () => setIsCartOpen(true),
      duration: 1600,
    });
  };

  const handleRemoveFromCart = (
    productId: string,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    const updated = cart.filter(
      (item) =>
        !(
          item.productId === productId &&
          item.selectedSize === selectedSize &&
          item.selectedColor === selectedColor
        )
    );
    setCart(updated);
    StoreStorage.saveCart(updated, currentShop);
  };

  const handleClearCart = () => {
    setCart([]);
    StoreStorage.clearCart(currentShop);
  };

  const handleProceedToCheckout = () => {
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  const handleOrderSuccess = async (order: StorefrontOrder) => {
    setIsCheckoutOpen(false);
    setCart([]);
    StoreStorage.recordMyOrder(order.id, order.customerPhone);
    const ords = StoreStorage.getOrders(currentShop);
    setOrders(ords.some((o) => o.id === order.id) ? ords : [order, ...ords]);
    setLastOrder(order);
    setActiveCustomerOrder(order);
    handleToggleOrderCard(false);
  };

  const handleTrackFromSuccess = (orderId: string) => {
    setLastOrder(null);
    setTrackerInitialId(orderId);
    setIsTrackerOpen(true);
  };

  const totalCartCount = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.quantity, 0);
  }, [cart]);

  const handleGoHome = () => {
    setActiveNavTab('home');
    setSelectedCategory('ທັງໝົດ');
    setSearchQuery('');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectCategorySection = () => {
    setActiveNavTab('categories');
    if (typeof document !== 'undefined') {
      const el = document.getElementById('store-categories');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  if (!isClient) {
    return null; // Prevents hydration mismatch
  }

  if (!storefrontAllowed) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4 font-lao">
        <div className="max-w-md w-full rounded-[28px] bg-slate-900/95 border border-white/10 p-7 text-center space-y-4 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-black text-white">
            ໜ້າຮ້ານອອນລາຍນີ້ຍັງບໍ່ໄດ້ເປີດໃຊ້ງານ
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            ຮ້ານຄ້າ <strong>@{currentShop}</strong> ຍັງບໍ່ໄດ້ເປີດໃຊ້ງານລະບົບໜ້າຮ້ານອອນລາຍ ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ ຫຼື ຜູ້ດູແລລະບົບໂດຍກົງ
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-lao selection:bg-teal-500/30">
      {/* Live Order Realtime Notification Toast */}
      {liveOrderToast && (
        <div
          onClick={() => {
            setTrackerInitialId(liveOrderToast.id);
            setIsTrackerOpen(true);
            setLiveOrderToast(null);
          }}
          className="fixed top-4 inset-x-4 sm:inset-x-auto sm:right-6 sm:w-96 z-50 p-4 rounded-3xl bg-slate-900/95 text-white shadow-2xl border-2 border-teal-400 backdrop-blur-md cursor-pointer animate-in slide-in-from-top-4 duration-300 flex items-center justify-between"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-teal-500 text-slate-950 flex items-center justify-center font-bold text-lg animate-bounce">
              <Bell className="w-5 h-5 text-slate-950 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-teal-400 text-slate-950">
                  ອັບເດດສົດ
                </span>
                <span className="font-mono text-xs text-teal-300 font-bold">{liveOrderToast.id}</span>
              </div>
              <p className="text-xs font-bold text-white mt-0.5">
                ສະຖານະປ່ຽນເປັນ: <span className="text-teal-400 underline">{liveOrderToast.statusText}</span>
              </p>
            </div>
          </div>
          <span className="text-xs font-black text-teal-300 ml-2">ກົດເບິ່ງ ›</span>
        </div>
      )}

      {/* Modern Dynamic Island Floating Pill Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 sm:top-5 left-1/2 -translate-x-1/2 z-[100] max-w-[94vw] sm:max-w-md animate-in fade-in slide-in-from-top-4 zoom-in-95 duration-200 pointer-events-auto"
        >
          <div className="flex items-center gap-2.5 sm:gap-3 pl-2.5 pr-2 py-2 sm:pl-3.5 sm:pr-2.5 sm:py-2.5 rounded-full bg-slate-950/92 dark:bg-slate-900/95 text-white backdrop-blur-xl border border-white/15 shadow-[0_12px_35px_rgba(0,0,0,0.45)] ring-1 ring-white/10">
            {/* Status Icon Badge */}
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                toast.type === 'favorite'
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                  : toast.type === 'unfavorite'
                  ? 'bg-slate-800 text-slate-400 border border-slate-700'
                  : toast.type === 'cart'
                  ? 'bg-teal-500/20 text-teal-400 border border-teal-500/40'
                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
              }`}
            >
              {toast.type === 'favorite' && (
                <Heart className="w-4 h-4 fill-rose-500 text-rose-500 animate-pulse" />
              )}
              {toast.type === 'unfavorite' && (
                <Heart className="w-4 h-4 text-slate-400 stroke-[2]" />
              )}
              {toast.type === 'cart' && (
                <ShoppingCart className="w-4 h-4 text-teal-300" />
              )}
              {toast.type === 'info' && (
                <Sparkles className="w-4 h-4 text-amber-300" />
              )}
            </div>

            {/* Content Text */}
            <div className="flex flex-col min-w-0 pr-1">
              <span className="text-xs sm:text-[13px] font-bold text-white tracking-tight leading-tight whitespace-nowrap">
                {toast.title}
              </span>
              {toast.subtitle && (
                <span className="text-[11px] text-slate-300/90 truncate max-w-[130px] sm:max-w-[200px] leading-snug">
                  {toast.subtitle}
                </span>
              )}
            </div>

            {/* Optional Context-Aware Action Button */}
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setToast(null);
                  toast.onAction?.();
                }}
                className={`px-3 py-1.5 rounded-full text-white text-[11px] sm:text-xs font-bold shadow-sm active:scale-95 transition-all flex items-center gap-1 cursor-pointer shrink-0 ${
                  toast.type === 'favorite'
                    ? 'bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 shadow-rose-950/50'
                    : 'bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 shadow-teal-950/50'
                }`}
              >
                <span>{toast.actionLabel}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}

            {/* Quick Dismiss Button */}
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 ml-0.5"
              aria-label="ປິດ"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <StoreHeader
        settings={settings}
        cartCount={totalCartCount}
        favoritesCount={favorites.length}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenFavorites={() => setIsFavoritesOpen(true)}
        onOpenTracker={() => {
          setTrackerInitialId(undefined);
          setIsTrackerOpen(true);
        }}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-3 sm:py-5 space-y-4 sm:space-y-5 pb-2 sm:pb-4">
        {stockCatalogAllowed && (
          <a href={catalogUrl(currentShop)} className="group flex items-center gap-3 rounded-2xl bg-gradient-to-r from-teal-950 to-teal-700 p-4 text-white shadow-sm">
            <ShoppingBag className="rounded-xl bg-white/15 p-2" size={42}/>
            <span className="flex-1 font-bold">ສິນຄ້າໃນສາງ</span>
            <span className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-teal-900">
              ເບິ່ງທັງໝົດ <ArrowRight size={16}/>
            </span>
          </a>
        )}

        {/* Banner & Category filters */}
        <StoreBanner
          categories={availableCategories}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          productCount={filteredProducts.length}
          showCategories={settings.showCategories !== false}
        />

        {/* Active Customer Order Status Widget (Live Realtime on Home Page) */}
        {activeCustomerOrder && !isOrderCardHidden && (
          <section className="relative rounded-3xl bg-white dark:bg-slate-900 border-2 border-teal-500/25 dark:border-teal-500/30 shadow-xl shadow-teal-900/8 dark:shadow-none overflow-hidden transition-all animate-in fade-in slide-in-from-top-2 duration-300">
            {/* Top Header Banner Ribbon */}
            <div className="bg-gradient-to-r from-emerald-500 via-teal-500 to-teal-600 px-3.5 py-2.5 sm:px-5 sm:py-3 text-white flex items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-black uppercase tracking-wider bg-black/15 text-white backdrop-blur-xs border border-white/25 shadow-2xs">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-200 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
                  </span>
                  <span>ອໍເດີຂອງທ່ານ (ອັບເດດສົດ)</span>
                </span>
                <span className="font-mono text-xs sm:text-sm font-black bg-white/20 backdrop-blur-md px-2.5 py-0.5 rounded-lg border border-white/30 text-white shadow-2xs">
                  {activeCustomerOrder.id}
                </span>
              </div>

              {/* Hide / Collapse Button */}
              <button
                type="button"
                onClick={() => handleToggleOrderCard(true)}
                className="h-7 px-2.5 rounded-xl bg-white/20 hover:bg-white/30 active:scale-95 text-white text-[11px] font-bold flex items-center gap-1 backdrop-blur-md border border-white/25 transition-all cursor-pointer shadow-2xs shrink-0"
                title="ຊ່ອນການແຈ້ງເຕືອນອໍເດີ"
              >
                <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>ຊ່ອນ</span>
              </button>
            </div>

            {/* Card Body */}
            <div className="p-4 sm:p-5 space-y-4">
              {/* Main Status & Action Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  {/* Status Icon Badge */}
                  {activeCustomerOrder.status === 'pending' && (
                    <div className="w-11 h-11 rounded-2xl bg-amber-500/15 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 shadow-xs">
                      <Clock className="w-5 h-5 stroke-[2.4]" />
                    </div>
                  )}
                  {activeCustomerOrder.status === 'preparing' && (
                    <div className="w-11 h-11 rounded-2xl bg-teal-500/15 dark:bg-teal-950/50 border border-teal-300 dark:border-teal-700 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0 shadow-xs">
                      <Package className="w-5 h-5 stroke-[2.4]" />
                    </div>
                  )}
                  {activeCustomerOrder.status === 'shipping' && (
                    <div className="w-11 h-11 rounded-2xl bg-blue-500/15 dark:bg-blue-950/50 border border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 shadow-xs">
                      <Truck className="w-5 h-5 stroke-[2.4]" />
                    </div>
                  )}
                  {activeCustomerOrder.status === 'completed' && (
                    <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 shadow-xs">
                      <CheckCircle2 className="w-5 h-5 stroke-[2.4]" />
                    </div>
                  )}
                  {activeCustomerOrder.status === 'cancelled' && (
                    <div className="w-11 h-11 rounded-2xl bg-rose-500/15 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 shadow-xs">
                      <XCircle className="w-5 h-5 stroke-[2.4]" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight">
                      {activeCustomerOrder.status === 'pending' && 'ລໍຖ້າກວດສອບອໍເດີ'}
                      {activeCustomerOrder.status === 'preparing' && 'ຮ້ານກຳລັງກຽມແພັກເຄື່ອງ'}
                      {activeCustomerOrder.status === 'shipping' && 'ກຳລັງຈັດສົ່ງ (ມອບໃຫ້ຂົນສົ່ງແລ້ວ)'}
                      {activeCustomerOrder.status === 'completed' && 'ຈັດສົ່ງສຳເລັດແລ້ວ'}
                      {activeCustomerOrder.status === 'cancelled' && 'ອໍເດີຍົກເລີກແລ້ວ'}
                    </h3>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {getReassuringStatusNote(activeCustomerOrder)}
                    </p>
                  </div>
                </div>

                {/* Action Button: กดติดตามละเอียด */}
                <div className="shrink-0 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setTrackerInitialId(activeCustomerOrder.id);
                      setIsTrackerOpen(true);
                    }}
                    className="w-full sm:w-auto h-10 px-5 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-xs sm:text-sm shadow-md shadow-emerald-500/25 flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                  >
                    <Package className="w-4 h-4 stroke-[2.2]" />
                    <span>ກົດຕິດຕາມລະອຽດ</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.4]" />
                  </button>
                </div>
              </div>

              {/* Stepper Progress Bar (Enclosed in an inset track for rich depth & contrast) */}
              {activeCustomerOrder.status !== 'cancelled' && (() => {
                const stepIndex =
                  activeCustomerOrder.status === 'pending'
                    ? 0
                    : activeCustomerOrder.status === 'preparing'
                    ? 1
                    : activeCustomerOrder.status === 'shipping'
                    ? 2
                    : 3;

                const BANNER_STEPS = [
                  { key: 'pending', stepNum: 1, label: 'ໄດ້ຮັບອໍເດີ', icon: ShoppingCart },
                  { key: 'preparing', stepNum: 2, label: 'ກຽມເຄື່ອງ', icon: PackageCheck },
                  { key: 'shipping', stepNum: 3, label: 'ກຳລັງສົ່ງ', icon: Truck },
                  { key: 'completed', stepNum: 4, label: 'ສຳເລັດ', icon: CheckCircle2 },
                ];

                return (
                  <div className="p-3 sm:p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60">
                    <div className="relative text-center">
                      {/* Background Connector Lines Layer */}
                      <div className="absolute top-0 left-0 w-full h-11 pointer-events-none z-0">
                        {[0, 1, 2].map((idx) => {
                          const isSegDone = stepIndex > idx;
                          const leftPercent = 25 + idx * 25; // 25%, 50%, 75%

                          return (
                            <div
                              key={idx}
                              className="absolute top-5.5 -translate-y-1/2 -translate-x-1/2 flex items-center justify-between w-10 sm:w-14 pointer-events-none"
                              style={{
                                left: `${leftPercent}%`,
                              }}
                            >
                              {[0, 1, 2, 3].map((d) => (
                                <span
                                  key={d}
                                  className={`h-[3px] w-[6px] sm:w-[8px] rounded-full transition-colors duration-500 ${
                                    isSegDone
                                      ? 'bg-teal-500 dark:bg-teal-400 shadow-xs'
                                      : 'bg-slate-200 dark:bg-slate-700'
                                  }`}
                                />
                              ))}
                            </div>
                          );
                        })}
                      </div>

                      {/* Step Circles and Labels */}
                      <div className="grid grid-cols-4 gap-0 relative z-10">
                        {BANNER_STEPS.map((st, idx) => {
                          const isDone = stepIndex >= idx;
                          const isCurrent = stepIndex === idx;
                          const StepIcon = st.icon;

                          return (
                            <div key={st.key} className="relative flex flex-col items-center">
                              {/* Circle Container */}
                              <div className="relative w-full h-11 flex items-center justify-center">
                                <div className="relative z-10">
                                  {/* Step Number Badge */}
                                  <span
                                    className={`absolute -top-1 -left-1 w-4 h-4 rounded-full text-[9px] font-black flex items-center justify-center border shadow-xs z-20 ${
                                      isDone
                                        ? 'bg-white text-teal-700 border-teal-500 font-black shadow-2xs'
                                        : 'bg-slate-200 text-slate-500 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                                    }`}
                                  >
                                    {st.stepNum}
                                  </span>

                                  {/* Circle */}
                                  <div
                                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                                      isDone
                                        ? 'bg-gradient-to-tr from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/30 ring-2 ring-white dark:ring-slate-800'
                                        : 'bg-white dark:bg-slate-800 text-slate-400 border-2 border-slate-200 dark:border-slate-700 shadow-2xs'
                                    } ${isCurrent ? 'ring-4 ring-teal-400/40 scale-105 shadow-md' : ''}`}
                                  >
                                    <StepIcon className="w-4.5 h-4.5 stroke-[2.3]" />
                                  </div>
                                </div>
                              </div>

                              {/* Step Label */}
                              <span
                                className={`text-[10px] sm:text-xs mt-1.5 font-bold leading-tight ${
                                  isDone
                                    ? 'text-teal-700 dark:text-teal-300 font-extrabold'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              >
                                {st.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </section>
        )}

        {/* Minimized Order Banner (When hidden by customer) */}
        {activeCustomerOrder && isOrderCardHidden && (
          <div className="p-3 px-4 rounded-2xl bg-white dark:bg-slate-800 border-2 border-teal-500/30 dark:border-slate-700 shadow-md shadow-teal-500/5 flex items-center justify-between gap-2.5 transition-all animate-in fade-in duration-200">
            <div className="flex items-center gap-2 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
              </span>
              <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                ອໍເດີ <span className="font-mono text-teal-600 dark:text-teal-400 font-extrabold">{activeCustomerOrder.id}</span>
              </span>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate hidden xs:inline">
                · {activeCustomerOrder.status === 'pending' && 'ລໍຖ້າກວດສອບ'}
                  {activeCustomerOrder.status === 'preparing' && 'ກຳລັງກຽມເຄື່ອງ'}
                  {activeCustomerOrder.status === 'shipping' && 'ກຳລັງຈັດສົ່ງ'}
                  {activeCustomerOrder.status === 'completed' && 'ສຳເລັດ'}
                  {activeCustomerOrder.status === 'cancelled' && 'ຍົກເລີກ'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setTrackerInitialId(activeCustomerOrder.id);
                  setIsTrackerOpen(true);
                }}
                className="text-xs font-black text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 px-2 py-1 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
              >
                ຕິດຕາມ
              </button>
              <button
                type="button"
                onClick={() => handleToggleOrderCard(false)}
                className="h-7 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-[11px] font-black flex items-center gap-1 shadow-xs hover:from-emerald-600 hover:to-teal-700 transition-all active:scale-95 cursor-pointer"
                title="ສະແດງລາຍລະອຽດອໍເດີ"
              >
                <span>ສະແດງ</span>
                <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </div>
          </div>
        )}

        {/* Product Catalog Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              {selectedCategory === 'ທັງໝົດ'
                ? 'ລາຍການສິນຄ້າທັງໝົດ'
                : `ສິນຄ້າໝວດໝູ່ "${selectedCategory}"`}
            </h2>
            {searchQuery && (
              <span className="text-xs text-teal-600 dark:text-teal-400">
                ຜົນການຄົ້ນຫາ "{searchQuery}"
              </span>
            )}
          </div>

          <ProductGrid
            products={filteredProducts}
            onSelectProduct={(p) => setSelectedProduct(p)}
            onQuickAddToCart={handleQuickAddToCart}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onResetCategory={() => setSelectedCategory('ທັງໝົດ')}
          />
        </section>
      </main>

      {/* Mobile Bottom Navigation Bar with Quick Checkout */}
      <StoreBottomNav
        cartCount={totalCartCount}
        activeTab={currentActiveNavTab}
        hasActiveOrder={Boolean(activeCustomerOrder)}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenTracker={() => {
          setTrackerInitialId(undefined);
          setIsTrackerOpen(true);
        }}
        onOpenContact={() => setIsContactOpen(true)}
        onGoHome={handleGoHome}
        onSelectCategorySection={handleSelectCategorySection}
      />

      {/* Modals & Drawers - Conditionally Mounted to guarantee clean hook life-cycles */}
      {selectedProduct && (
        <ProductDetailModal
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={handleAddToCart}
          onBuyNow={handleBuyNow}
          allProducts={products}
          onSelectProduct={(p) => setSelectedProduct(p)}
          cartCount={cart.reduce((sum, item) => sum + item.quantity, 0)}
          onOpenCart={() => setIsCartOpen(true)}
          onOpenContact={() => setIsContactOpen(true)}
          settings={settings}
          shopId={currentShop}
        />
      )}

      {isCartOpen && (
        <CartDrawer
          isOpen={isCartOpen}
          onClose={() => setIsCartOpen(false)}
          items={cart}
          onUpdateQuantity={handleUpdateQuantity}
          onRemoveItem={handleRemoveFromCart}
          onClearCart={handleClearCart}
          onProceedToCheckout={handleProceedToCheckout}
          settings={settings}
          products={products}
          onUpdateItemVariants={handleUpdateCartItemVariants}
        />
      )}

      {isFavoritesOpen && (
        <FavoritesDrawer
          isOpen={isFavoritesOpen}
          onClose={() => setIsFavoritesOpen(false)}
          favorites={favorites}
          products={products}
          onSelectProduct={(p) => {
            setIsFavoritesOpen(false);
            setSelectedProduct(p);
          }}
          onAddToCart={handleAddToCart}
          onBuyNow={handleBuyNow}
          onProceedToCheckout={() => {
            setIsFavoritesOpen(false);
            setIsCheckoutOpen(true);
          }}
          onRemoveFavorite={handleRemoveFavorite}
          onClearAllFavorites={handleClearAllFavorites}
          onOpenCart={() => setIsCartOpen(true)}
          cartCount={cart.reduce((sum, item) => sum + item.quantity, 0)}
        />
      )}

      {isCheckoutOpen && (
        <CheckoutModal
          isOpen={isCheckoutOpen}
          onClose={() => setIsCheckoutOpen(false)}
          items={cart}
          settings={settings}
          onOrderSuccess={handleOrderSuccess}
          shopId={currentShop}
        />
      )}

      {lastOrder && (
        <OrderSuccessModal
          order={lastOrder}
          onClose={() => setLastOrder(null)}
          onTrackOrder={handleTrackFromSuccess}
        />
      )}

      {isTrackerOpen && (
        <OrderTrackerModal
          isOpen={isTrackerOpen}
          onClose={() => setIsTrackerOpen(false)}
          initialOrderId={trackerInitialId}
          shopId={currentShop}
          settings={settings}
        />
      )}

      {isContactOpen && (
        <StoreContactModal
          isOpen={isContactOpen}
          onClose={() => setIsContactOpen(false)}
          settings={settings}
        />
      )}

      {/* Sleek Modern Storefront Footer (Matching Beauty First reference) */}
      <StoreFooter
        settings={settings}
        onOpenTracker={() => {
          setTrackerInitialId(activeCustomerOrder?.id || undefined);
          setIsTrackerOpen(true);
        }}
        onOpenContact={() => setIsContactOpen(true)}
        onOpenHowToOrder={() => setIsHowToOrderOpen(true)}
      />

      <StoreHowToOrderModal
        isOpen={isHowToOrderOpen}
        onClose={() => setIsHowToOrderOpen(false)}
      />
    </div>
  );
}
