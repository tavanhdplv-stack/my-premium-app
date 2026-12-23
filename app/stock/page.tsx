'use client';

import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Lock, Share2 } from 'lucide-react';
import { fetchStockRows } from '../lib/orderFetch';
import { copyToClipboard } from '../lib/clipboard';
import { catalogUrl, shareCatalog } from '../lib/stockShare';
import { isStockCatalogAllowedForShop } from '../lib/authUtils';
import { EMPTY_SHOP_SETTINGS, StoreStorage, formatKip } from '../storefront/storeData';
import type { StorefrontProduct } from '../storefront/types';
import StoreHeader from '../storefront/components/StoreHeader';
import StoreBanner from '../storefront/components/StoreBanner';
import ProductGrid from '../storefront/components/ProductGrid';
import ProductDetailModal from '../storefront/components/ProductDetailModal';
import CartDrawer from '../storefront/components/CartDrawer';
import StoreBottomNav from '../storefront/components/StoreBottomNav';
import StoreContactModal from '../storefront/components/StoreContactModal';
import StoreFooter from '../storefront/components/StoreFooter';
import OrderTrackerModal from '../storefront/components/OrderTrackerModal';

interface StockRow {
  id: string;
  item_name: string;
  category: string;
  image_url: string;
  quantity: number;
  selling_price: number;
  ordering: boolean;
}

const all = 'ທັງໝົດ';

export default function StockCatalog() {
  const [shop, setShop] = useState('');
  const [settings, setSettings] = useState(EMPTY_SHOP_SETTINGS);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'locked'>('loading');
  const [category, setCategory] = useState(all);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [detail, setDetail] = useState<StorefrontProduct | null>(null);
  const [panel, setPanel] = useState<'cart' | 'tracker' | 'contact' | ''>('');
  const [quantities, setQuantities] = useState(new Map<string, number>());
  const [favorites, setFavorites] = useState<string[]>([]);
  const [likedOnly, setLikedOnly] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const slug = params.get('shop')?.trim().toLowerCase() || 'namfon';
    let active = true;
    function syncFavorites() {
      setFavorites(StoreStorage.getFavorites('stock:' + slug));
    }
    async function load() {
      const allowed = await isStockCatalogAllowedForShop(slug);
      if (!active) return;
      if (!allowed) {
        setState('locked');
        return;
      }
      const { data, error } = await fetchStockRows<StockRow>(slug);
      if (!active) return;
      if (error) throw error;
      const items = data
        .filter(row => row.ordering || Number(row.quantity) > 0)
        .map(row => ({
          id: String(row.id),
          name: row.item_name || 'ສິນຄ້າ',
          category: row.category || 'ອື່ນໆ',
          image: row.image_url || '/icon.png',
          price: Number(row.selling_price),
          description: row.ordering ? 'ກຳລັງສັ່ງ' : '',
          stockQty: row.ordering ? 0 : Math.max(0, Number(row.quantity)),
          inStock: !row.ordering && row.quantity > 0,
        }));
      setProducts(items);
      setDetail(items.find(item => item.id === params.get('prod')) || null);
      setState('ready');
    }
    setShop(slug);
    syncFavorites();
    window.addEventListener('storefront_favorites_updated', syncFavorites);
    void StoreStorage.fetchSettings(slug).then(value => {
      if (active) setSettings(value);
    }).catch(() => {});
    void load().catch(() => { if (active) setState('error'); });
    return () => {
      active = false;
      window.removeEventListener('storefront_favorites_updated', syncFavorites);
    };
  }, []);

  const categories = useMemo(() => Array.from(new Set([all, ...products.map(p => p.category)])), [products]);
  const shown = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return products.filter(p =>
      (!likedOnly || favorites.includes(p.id)) &&
      (category === all || p.category === category) &&
      (!q || p.name.toLowerCase().includes(q))
    );
  }, [products, likedOnly, favorites, category, deferredSearch]);
  const labels = new Map(products.filter(p => !p.inStock).map(p => [p.id, p.description || 'ສິນຄ້າໝົດ']));
  const cart = products.filter(p => quantities.has(p.id)).map(p => ({
    productId: p.id, name: p.name, image: p.image, price: p.price, quantity: quantities.get(p.id)!,
  }));
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);

  function update(id: string, quantity: number) {
    const product = products.find(p => p.id === id);
    if (!product?.inStock) return;
    setCopied(false);
    setQuantities(previous => {
      const next = new Map(previous);
      if (quantity <= 0) next.delete(id);
      else next.set(id, Math.min(quantity, product.stockQty));
      return next;
    });
  }

  function add(product: StorefrontProduct, amount: number) {
    if (!product.inStock) return;
    update(product.id, (quantities.get(product.id) || 0) + amount);
    setDetail(null);
  }

  function reset() {
    setCategory(all);
    setSearch('');
    setLikedOnly(false);
  }

  async function copyList() {
    const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const lines = cart.map(item => item.name + ' × ' + item.quantity + ' · ' +
      formatKip(item.price * item.quantity) + ' (#' + item.productId + ')');
    const message = ['ສົນໃຈສິນຄ້າ', ...lines, 'ລວມ ' + formatKip(total)].join('\n');
    if (await copyToClipboard(message)) setCopied(true);
    else window.prompt('ຄັດລອກລາຍການ', message);
  }

  const openCart = () => { setDetail(null); setPanel('cart'); };
  const openContact = () => { setDetail(null); setPanel('contact'); };
  const openTracker = () => setPanel('tracker');
  const close = () => setPanel('');

  if (state === 'locked') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4 font-lao">
        <div className="max-w-md w-full rounded-[28px] bg-slate-900/95 border border-white/10 p-7 text-center space-y-4 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-black text-white">
            ລິ້ງລາຍການສິນຄ້າໃນສາງຍັງບໍ່ໄດ້ເປີດໃຊ້ງານ
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            ຮ້ານຄ້າ <strong>@{shop}</strong> ຍັງບໍ່ໄດ້ເປີດສິດການແຊຣ໌ລິ້ງສິນຄ້າໃນສາງ ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ ຫຼື ຜູ້ດູແລລະບົບໂດຍກົງ
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-lao selection:bg-teal-500/30">
      <StoreHeader settings={settings} cartCount={count} searchQuery={search} onSearchChange={setSearch}
        favoritesCount={favorites.length} onOpenFavorites={() => { reset(); setLikedOnly(!likedOnly); }}
        onOpenCart={openCart} onOpenTracker={openTracker}/>
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-3 sm:py-5 space-y-4 sm:space-y-5 pb-2 sm:pb-4">
        <StoreBanner categories={categories} selectedCategory={category} onSelectCategory={setCategory}
          productCount={shown.length}/>
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-extrabold">
              {likedOnly ? 'ສິນຄ້າທີ່ມັກ' : category === all ? 'ສິນຄ້າໃນສາງ' : category}
              <span className="ml-2 text-sm text-teal-600">{shown.length}</span>
            </h2>
            <button disabled={!shop} onClick={() => shareCatalog(shop)}
              className="flex gap-2 items-center rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-2 text-white font-bold text-sm shadow-sm">
              <Share2 size={16}/> ແຊຣ໌ລິ້ງ
            </button>
          </div>
          {likedOnly && <button className="text-teal-600" onClick={reset}>← ເບິ່ງທັງໝົດ</button>}
          {state === 'error' ? <button onClick={() => location.reload()}>ໂຫຼດບໍ່ສຳເລັດ · ລອງໃໝ່</button>
            : state === 'loading' ? <p>ກຳລັງໂຫຼດ…</p> :
            <ProductGrid products={shown} stockLabels={labels} favorites={favorites}
              onSelectProduct={setDetail} onResetCategory={reset}
              onToggleFavorite={(p,e) => {
                e.stopPropagation();
                StoreStorage.toggleFavorite(p.id, 'stock:' + shop);
                setFavorites(StoreStorage.getFavorites('stock:' + shop));
              }}
              onQuickAddToCart={(p,e) => { e.stopPropagation(); add(p,1); }}/>}
        </section>
      </main>
      <StoreBottomNav cartCount={count} onOpenCart={openCart} onOpenTracker={openTracker}
        onOpenContact={openContact} onGoHome={() => { reset(); window.scrollTo(0,0); }}
        onSelectCategorySection={() => document.getElementById('store-categories')?.scrollIntoView()}/>
      {detail && <ProductDetailModal product={detail} settings={settings} shopId={'stock:' + shop}
        productLink={id => catalogUrl(shop) + '&prod=' + encodeURIComponent(id)}
        onClose={() => setDetail(null)} allProducts={products} onSelectProduct={setDetail}
        cartCount={count} onOpenCart={openCart} onOpenContact={openContact}
        onAddToCart={add} onBuyNow={(p,n) => { add(p,n); openCart(); }}/>}
      {panel === 'cart' && <CartDrawer isOpen onClose={close} items={cart} products={products}
        settings={settings} onUpdateQuantity={update} onRemoveItem={id => update(id,0)}
        onClearCart={() => { setQuantities(new Map()); setCopied(false); }}
        checkoutLabel={copied ? 'ຄັດລອກແລ້ວ · ສົ່ງໃຫ້ຮ້ານທາງແຊັດ' : 'ຄັດລອກລາຍການເພື່ອສົ່ງໃຫ້ຮ້ານ'}
        onProceedToCheckout={copyList}/>}
      {panel === 'contact' && <StoreContactModal isOpen onClose={close} settings={settings}/>}
      {panel === 'tracker' && <OrderTrackerModal isOpen onClose={close} settings={settings} shopId={shop}/>}
      <StoreFooter settings={settings} onOpenContact={openContact} onOpenTracker={openTracker}
        onOpenHowToOrder={() => window.alert('ເລືອກສິນຄ້າ → ເປີດກະຕ່າ → ຄັດລອກລາຍການແລ້ວສົ່ງໃຫ້ຮ້ານທາງແຊັດ')}/>
    </div>
  );
}
