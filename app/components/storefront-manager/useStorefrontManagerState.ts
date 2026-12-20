'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Upload, Settings, Search } from 'lucide-react';
import { copyToClipboard } from '@/app/lib/clipboard';
import {
  StorefrontProduct,
  StorefrontOrder,
  StorefrontSettings,
  ProductCategory,
  OrderStatus,
} from '@/app/storefront/types';
import {
  formatKip,
  formatPriceInput,
  StoreStorage,
  DEFAULT_SETTINGS,
  DEFAULT_CATEGORIES,
  VisitorLog,
  subscribeToStorefrontRealtime,
} from '@/app/storefront/storeData';
import { getCurrentShopSlug } from '@/app/lib/shopFilter';
import { uploadImageDirect, compressImageToDataUrl, deleteImagesByUrls } from '@/app/lib/uploadImage';
import Swal from 'sweetalert2';

export interface StorefrontManagerProps {
  onBackToMain?: () => void;
  isStandaloneRoute?: boolean;
}

export function useStorefrontManagerState({
  onBackToMain,
  isStandaloneRoute = false,
}: StorefrontManagerProps) {
  const [shopSlug, setShopSlug] = useState('namfon');
  const [activeTab, setActiveTab] = useState<'home' | 'products' | 'orders' | 'settings'>('home');
  const [orderFilter, setOrderFilter] = useState<'all' | OrderStatus>('all');
  const [loading, setLoading] = useState(true);

  // Standalone App Install States
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isStandaloneApp, setIsStandaloneApp] = useState(false);
  const [showInstallGuideModal, setShowInstallGuideModal] = useState(false);
  const [installGuideTab, setInstallGuideTab] = useState<'ios' | 'android'>('ios');
  const [copiedInstallLink, setCopiedInstallLink] = useState(false);

  // Search & Filters
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductCategory, setSelectedProductCategory] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'instock' | 'outofstock'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [showQrModal, setShowQrModal] = useState(false);

  // Data states
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [orders, setOrders] = useState<StorefrontOrder[]>([]);
  const [settings, setSettings] = useState<StorefrontSettings>(DEFAULT_SETTINGS);
  const [visitors, setVisitors] = useState<VisitorLog[]>([]);

  // Link copy state
  const [copiedLink, setCopiedLink] = useState(false);
  const [vipCustomerName, setVipCustomerName] = useState('');
  const [vipCustomerPhone, setVipCustomerPhone] = useState('');
  const [showVipSection, setShowVipSection] = useState(false);
  const [copiedVip, setCopiedVip] = useState(false);

  // Product Add / Edit Modal
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StorefrontProduct | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState<ProductCategory>('ເສື້ອຜ້າ');
  const [prodPrice, setProdPrice] = useState('0');
  const [prodOriginalPrice, setProdOriginalPrice] = useState('');
  const [prodStock, setProdStock] = useState('20');
  const [prodImage, setProdImage] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodSizes, setProdSizes] = useState('');
  const [prodColors, setProdColors] = useState('');
  const [prodColorImages, setProdColorImages] = useState<Record<string, string>>({});
  const [activePickingColor, setActivePickingColor] = useState<string | null>(null);
  const [colorUploadLoading, setColorUploadLoading] = useState<string | null>(null);
  const [prodVariantStock, setProdVariantStock] = useState<Record<string, number>>({});
  const [prodVariantMode, setProdVariantMode] = useState<'color' | 'size' | 'combo'>('color');
  const [prodRating, setProdRating] = useState('4.9');
  const [prodSoldCount, setProdSoldCount] = useState('128');
  const [prodIsNew, setProdIsNew] = useState(true);
  const [prodIsFeatured, setProdIsFeatured] = useState(false);
  const [prodGalleryList, setProdGalleryList] = useState<string[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [showProdUrlInput, setShowProdUrlInput] = useState(false);
  const [previewActiveIndex, setPreviewActiveIndex] = useState(0);

  // Settings state
  const [tempSettings, setTempSettings] = useState<StorefrontSettings>(DEFAULT_SETTINGS);
  const [uploadingQR, setUploadingQR] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');

  // Slip preview modal & viewport portal states
  const [slipModalOrder, setSlipModalOrder] = useState<StorefrontOrder | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as any).standalone === true;
      setIsStandaloneApp(isStandalone);

      const handleBeforeInstall = (e: Event) => {
        e.preventDefault();
        setDeferredPrompt(e);
      };

      window.addEventListener('beforeinstallprompt', handleBeforeInstall);
      return () => {
        window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      };
    }
  }, []);

  // Prevent background scroll when modals are active
  useEffect(() => {
    if (slipModalOrder || isProductModalOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [slipModalOrder, isProductModalOpen]);

  // Load shop data
  useEffect(() => {
    const slug = getCurrentShopSlug();
    setShopSlug(slug);
    loadAllData(slug);
  }, []);

  const loadAllData = async (slug: string) => {
    setLoading(true);
    try {
      const [prods, ords, sttngs, vis] = await Promise.all([
        StoreStorage.fetchProducts(slug),
        StoreStorage.fetchOrders(slug),
        StoreStorage.fetchSettings(slug),
        StoreStorage.fetchVisitors(slug),
      ]);
      setProducts(prods);
      setOrders(ords);
      setSettings(sttngs);
      setTempSettings(sttngs);
      setVisitors(vis);
    } catch (e) {
      console.error('Error loading storefront data:', e);
    } finally {
      setLoading(false);
    }
  };

  // Realtime subscription for incoming orders and live updates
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
        }
      },
      (payload) => {
        const { order } = payload || {};
        if (order && order.id) {
          // Broadcast payload intentionally omits PII/items — re-fetch complete order from server
          StoreStorage.fetchOrders(shopSlug || getCurrentShopSlug() || 'namfon')
            .then((fresh) => setOrders(fresh))
            .catch(() => {});
          Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'info',
            title: `🛒 ມີອໍເດີໃໝ່ເຂົ້າມາ! ${order.id}`,
            text: formatKip(Number(order.totalAmount) || 0),
            showConfirmButton: false,
            timer: 4500,
          });
        }
      },
      undefined,
      shopSlug || getCurrentShopSlug() || 'namfon'
    );

    return () => {
      unsubscribe();
    };
  }, [shopSlug]);

  const safeStoreSlug = (shopSlug || 'namfon').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'namfon';
  const storeUrl = `https://namfon-shop.firebaseapp.com?shop=${encodeURIComponent(safeStoreSlug)}`;

  const escapeHtml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const handleCopyLink = async () => {
    if (await copyToClipboard(storeUrl)) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
      Swal.fire({
        icon: 'success',
        title: 'ຄັດລອກລິ້ງສຳເລັດແລ້ວ! 🎉',
        html: `
          <div style="text-align: left; font-size: 13px; line-height: 1.6;">
            <p style="margin-bottom: 8px; color: #475569;"><b>ລິ້ງຮ້ານຄ້າສຳລັບສົ່ງໃຫ້ລູກຄ້າ:</b></p>
            <div style="padding: 8px 12px; background: #f1f5f9; border-radius: 8px; color: #0d9488; font-weight: bold; word-break: break-all; margin-bottom: 12px;">${escapeHtml(storeUrl)}</div>
            <p style="color: #64748b; font-size: 12px; margin: 0;">✨ ລູກຄ້າທີ່ກົດລິ້ງນີ້ຈະເຫັນສະເພາະໜ້າສັ່ງຊື້ສິນຄ້າ ແລະ <b>ບໍ່ສາມາດເຂົ້າເຖິງລະບົບຫຼັງບ້ານຂອງທ່ານໄດ້ 100%</b>.</p>
          </div>
        `,
        confirmButtonText: 'ຕົກລົງ',
        confirmButtonColor: '#0d9488',
        customClass: { popup: 'rounded-[24px]', confirmButton: 'rounded-xl px-6 py-2 font-bold' },
      });
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${settings.shopName} - ສັ່ງຊື້ສິນຄ້າອອນລາຍ`,
          text: `ເລືອກຊື້ສິນຄ້າ ແລະ ສັ່ງຊື້ອອນລາຍໄດ້ງ່າຍໆທີ່:`,
          url: storeUrl,
        });
      } catch (e) {}
    } else {
      handleCopyLink();
    }
  };

  const shopManagerAppUrl = typeof window !== 'undefined'
    ? `${window.location.origin.replace('.web.app', '.firebaseapp.com')}/shop-manager`
    : 'https://myshop-preorder.firebaseapp.com/shop-manager';

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choiceResult = await deferredPrompt.userChoice;
        if (choiceResult && choiceResult.outcome === 'accepted') {
          setDeferredPrompt(null);
          Swal.fire({
            icon: 'success',
            title: 'ກຳລັງຕິດຕັ້ງແອັບ! 🎉',
            text: 'ໄອຄອນແອັບຮ້ານຄ້າຈະປະກົດຢູ່ໜ້າຈໍມືຖືຂອງທ່ານທັນທີ',
            confirmButtonColor: '#0d9488',
          });
        }
      } catch (err) {
        setShowInstallGuideModal(true);
      }
    } else {
      setShowInstallGuideModal(true);
    }
  };

  const handleCopyInstallLink = async () => {
    if (await copyToClipboard(shopManagerAppUrl)) {
      setCopiedInstallLink(true);
      setTimeout(() => setCopiedInstallLink(false), 2500);
      Swal.fire({
        icon: 'success',
        title: 'ຄັດລອກລິ້ງແອັບສຳເລັດ! 📲',
        html: `
          <div style="text-align: left; font-size: 13px; line-height: 1.6;">
            <p style="margin-bottom: 8px; color: #475569;"><b>ລິ້ງຕິດຕັ້ງແອັບຮ້ານຄ້າ (ແຍກຕ່າງຫາກ):</b></p>
            <div style="padding: 8px 12px; background: #f0fdfa; border-radius: 8px; color: #0f766e; font-weight: bold; word-break: break-all; margin-bottom: 12px;">${shopManagerAppUrl}</div>
            <p style="color: #64748b; font-size: 12px; margin: 0;">✨ ສົ່ງລິ້ງນີ້ ຫຼື ເປີດໃນ Safari (iPhone) ຫຼື Chrome (Android) ແລ້ວກົດ <b>"Add to Home Screen"</b> ເພື່ອຕິດຕັ້ງເປັນແອັບແຍກຕ່າງຫາກໄດ້ເລີຍ!</p>
          </div>
        `,
        confirmButtonText: 'ຕົກລົງ',
        confirmButtonColor: '#0d9488',
        customClass: { popup: 'rounded-[24px]', confirmButton: 'rounded-xl px-6 py-2 font-bold' },
      });
    }
  };

  // Product Form Handlers
  const openAddProductModal = () => {
    setEditingProduct(null);
    setProdName('');
    setProdCategory('ເສື້ອຜ້າ');
    setProdPrice('0');
    setProdOriginalPrice('');
    setProdStock('20');
    setProdImage('');
    setProdDesc('');
    setProdSizes('S, M, L, XL');
    setProdColors('ຂາວ, ດຳ');
    setProdColorImages({});
    setActivePickingColor(null);
    setProdVariantStock({});
    setProdVariantMode('combo');
    setProdRating('4.9');
    setProdSoldCount('128');
    setProdIsNew(true);
    setProdIsFeatured(false);
    setProdGalleryList([]);
    setShowProdUrlInput(false);
    setPreviewActiveIndex(0);
    setIsProductModalOpen(true);
  };

  const openEditProductModal = (p: StorefrontProduct) => {
    setEditingProduct(p);
    setProdName(p.name);
    setProdCategory(p.category);
    setProdPrice(formatPriceInput(p.price));
    setProdOriginalPrice(p.originalPrice ? formatPriceInput(p.originalPrice) : '');
    setProdStock(String(p.stockQty));
    setProdImage(p.image);
    setProdDesc(p.description || '');
    setProdSizes(p.sizes ? p.sizes.join(', ') : '');
    setProdColors(p.colors ? p.colors.join(', ') : '');
    setProdColorImages(p.colorImages ? { ...p.colorImages } : {});
    setActivePickingColor(null);
    setProdVariantStock(p.variantStock ? { ...p.variantStock } : {});

    // Detect existing variant mode
    if (p.variantStock && Object.keys(p.variantStock).length > 0) {
      const keys = Object.keys(p.variantStock);
      const hasComboKey = keys.some((k) => k.includes('-'));
      const sizeList = p.sizes || [];
      if (hasComboKey) {
        setProdVariantMode('combo');
      } else if (sizeList.length > 0 && keys.some((k) => sizeList.includes(k))) {
        setProdVariantMode('size');
      } else {
        setProdVariantMode('color');
      }
    } else {
      const sizeList = p.sizes || [];
      const colorList = p.colors || [];
      if (colorList.length > 0 && sizeList.length > 0) {
        setProdVariantMode('combo');
      } else if (sizeList.length > 0) {
        setProdVariantMode('size');
      } else {
        setProdVariantMode('color');
      }
    }

    setProdRating(p.rating !== undefined ? String(p.rating) : '4.9');
    setProdSoldCount(p.soldCount !== undefined ? String(p.soldCount) : '0');
    setProdIsNew(p.isNew ?? false);
    setProdIsFeatured(p.isFeatured ?? false);
    setProdGalleryList(p.images && p.images.length > 1 ? p.images.slice(1) : []);
    setShowProdUrlInput(Boolean(p.image && p.image.startsWith('http')));
    setPreviewActiveIndex(0);
    setIsProductModalOpen(true);
  };

  const handleUploadFiles = async (files: FileList | null, isCoverUpload = false) => {
    if (!files || files.length === 0) return;
    setUploadingImage(true);
    try {
      const filesArr = Array.from(files);
      // 1. Instant client-side compression for 0.05s instant display
      const instantUrls = await Promise.all(
        filesArr.map((f) => compressImageToDataUrl(f, 900, 0.78))
      );
      const validInstants = instantUrls.filter(Boolean);
      if (validInstants.length === 0) return;

      let newCoverInstant = '';
      let newGalleryInstants: string[] = [];

      if (!prodImage || isCoverUpload) {
        newCoverInstant = validInstants[0];
        setProdImage(newCoverInstant);
        newGalleryInstants = validInstants.slice(1);
        if (newGalleryInstants.length > 0) {
          setProdGalleryList((prev) => [...prev, ...newGalleryInstants]);
        }
      } else {
        newGalleryInstants = validInstants;
        setProdGalleryList((prev) => [...prev, ...newGalleryInstants]);
      }

      // 2. Upload all to Supabase Storage concurrently
      const cdnUrls = await Promise.all(filesArr.map((f) => uploadImageDirect(f)));

      // 3. Replace instant Base64 data with permanent CDN URLs
      if (newCoverInstant) {
        const coverIdx = validInstants.indexOf(newCoverInstant);
        const cdnCover = cdnUrls[coverIdx];
        if (cdnCover) setProdImage(cdnCover);
      }

      if (newGalleryInstants.length > 0) {
        setProdGalleryList((prev) => {
          let updated = [...prev];
          newGalleryInstants.forEach((inst) => {
            const fileIdx = validInstants.indexOf(inst);
            const cdn = cdnUrls[fileIdx];
            if (cdn && cdn !== inst) {
              updated = updated.map((item) => (item === inst ? cdn : item));
            }
          });
          return updated;
        });
      }
    } catch (err) {
      console.warn('Upload error:', err);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleUploadColorImage = async (colorName: string, file: File) => {
    if (!file) return;
    setColorUploadLoading(colorName);
    try {
      // 1. Instant preview via data URL
      const instantUrl = await compressImageToDataUrl(file, 900, 0.78);
      if (instantUrl) {
        setProdColorImages((prev) => ({ ...prev, [colorName]: instantUrl }));
        // Also add to gallery if not present
        setProdGalleryList((prev) => (prev.includes(instantUrl) ? prev : [...prev, instantUrl]));
      }

      // 2. Upload to Supabase Storage
      const cdnUrl = await uploadImageDirect(file);
      if (cdnUrl) {
        setProdColorImages((prev) => ({ ...prev, [colorName]: cdnUrl }));
        if (instantUrl) {
          setProdGalleryList((prev) => prev.map((img) => (img === instantUrl ? cdnUrl : img)));
        } else {
          setProdGalleryList((prev) => (prev.includes(cdnUrl) ? prev : [...prev, cdnUrl]));
        }
      }
    } catch (err) {
      console.error('Error uploading color image:', err);
    } finally {
      setColorUploadLoading(null);
    }
  };

  const handleSelectColorImageFromGallery = (colorName: string, imgUrl: string) => {
    setProdColorImages((prev) => ({ ...prev, [colorName]: imgUrl }));
    setActivePickingColor(null);
  };

  const handleRemoveColorImage = (colorName: string) => {
    setProdColorImages((prev) => {
      const copy = { ...prev };
      delete copy[colorName];
      return copy;
    });
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) {
      alert('ກະລຸນາໃສ່ຊື່ສິນຄ້າ');
      return;
    }
    const priceNum = Number(String(prodPrice).replace(/\D/g, ''));
    if (!priceNum || priceNum <= 0) {
      alert('ກະລຸນາໃສ່ລາຄາຂາຍສິນຄ້າໃຫ້ຖືກຕ້ອງ (ລາຄາຕ້ອງຫຼາຍກວ່າ 0)');
      return;
    }

    if (uploadingImage) {
      Swal.fire({
        icon: 'info',
        title: 'ກຳລັງອັບໂຫລດຮູບພາບ...',
        text: 'ກະລຸນາລໍຖ້າການອັບໂຫລດຮູບພາບສຳເລັດ 1-2 ວິນາທີ ແລ້ວກົດບັນທຶກອີກຄັ້ງ',
        timer: 2000,
        showConfirmButton: false,
      });
      return;
    }

    setSavingProduct(true);
    try {
      const sizes = prodSizes
        ? prodSizes.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      const colors = prodColors
        ? prodColors.split(',').map((c) => c.trim()).filter(Boolean)
        : undefined;
      const gallery = prodGalleryList.map((u) => u.trim()).filter(Boolean);
      const mainImg =
        prodImage.trim() ||
        gallery[0] ||
        'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';
      const cleanGallery = gallery.filter((u) => u !== mainImg);
      const allImages = [mainImg, ...cleanGallery];

      const parsedRating = prodRating ? Math.min(5, Math.max(1, parseFloat(prodRating) || 5)) : 5;
      const parsedSoldCount = prodSoldCount ? Math.max(0, parseInt(prodSoldCount) || 0) : 0;

      // Clean up variant stock matching active colors, sizes, or color-size combos
      const cleanedVariantStock: Record<string, number> = {};
      const colorList = colors || [];
      const sizeList = sizes || [];

      const effectiveMode: 'combo' | 'color' | 'size' =
        (colorList.length > 0 && sizeList.length > 0)
          ? prodVariantMode
          : (colorList.length > 0 ? 'color' : 'size');

      if (effectiveMode === 'combo' && colorList.length > 0 && sizeList.length > 0) {
        colorList.forEach((c) => {
          sizeList.forEach((s) => {
            const k = `${c}-${s}`;
            if (prodVariantStock[k] !== undefined) {
              cleanedVariantStock[k] = Math.max(0, Number(prodVariantStock[k]) || 0);
            }
          });
        });
      } else if (effectiveMode === 'size' && sizeList.length > 0) {
        sizeList.forEach((s) => {
          if (prodVariantStock[s] !== undefined) {
            cleanedVariantStock[s] = Math.max(0, Number(prodVariantStock[s]) || 0);
          }
        });
      } else if (colorList.length > 0) {
        colorList.forEach((c) => {
          if (prodVariantStock[c] !== undefined) {
            cleanedVariantStock[c] = Math.max(0, Number(prodVariantStock[c]) || 0);
          }
        });
      }

      // Clean up color-to-image mapping for active colors
      const cleanedColorImages: Record<string, string> = {};
      if (colorList.length > 0) {
        colorList.forEach((c) => {
          if (prodColorImages[c] && prodColorImages[c].trim()) {
            cleanedColorImages[c] = prodColorImages[c].trim();
          }
        });
      }

      const hasVariantStock = Object.keys(cleanedVariantStock).length > 0;
      const calculatedStock = hasVariantStock
        ? Object.values(cleanedVariantStock).reduce((s, n) => s + n, 0)
        : (Number(prodStock) || 0);

      const newProd: StorefrontProduct = {
        id: editingProduct?.id || `prod-${Date.now()}`,
        name: prodName.trim(),
        category: prodCategory,
        price: priceNum,
        originalPrice: prodOriginalPrice ? Number(String(prodOriginalPrice).replace(/\D/g, '')) : undefined,
        stockQty: calculatedStock,
        inStock: calculatedStock > 0,
        variantStock: hasVariantStock ? cleanedVariantStock : undefined,
        image: mainImg,
        images: allImages,
        description: prodDesc.trim() || 'ສິນຄ້າຄຸນນະພາບດີ ພ້ອມຈັດສົ່ງ',
        sizes,
        colors,
        colorImages: Object.keys(cleanedColorImages).length > 0 ? cleanedColorImages : undefined,
        rating: parsedRating,
        soldCount: parsedSoldCount,
        isNew: prodIsNew,
        isFeatured: prodIsFeatured,
      };

      let updatedList: StorefrontProduct[];
      if (editingProduct) {
        updatedList = products.map((p) => (p.id === editingProduct.id ? newProd : p));
      } else {
        updatedList = [newProd, ...products];
      }

      setProducts(updatedList);
      await StoreStorage.saveProduct(newProd, shopSlug);
      setIsProductModalOpen(false);

      Swal.fire({
        icon: 'success',
        title: editingProduct ? 'ແກ້ໄຂສິນຄ້າສຳເລັດ!' : 'ເພີ່ມສິນຄ້າໃໝ່ສຳເລັດ!',
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (err: any) {
      alert('ເກີດຂໍ້ຜິດພາດ: ' + (err?.message || 'ບໍ່ສາມາດບັນທຶກໄດ້'));
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    const res = await Swal.fire({
      title: 'ຕ້ອງການລຶບສິນຄ້ານີ້ແທ້ບໍ່?',
      text: 'ສິນຄ້ານີ້ຈະຖືກລຶບອອກຈາກໜ້າຮ້ານອອນລາຍທັນທີ',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ລຶບສິນຄ້າ',
      cancelButtonText: 'ຍົກເລີກ',
    });

    if (res.isConfirmed) {
      const target = products.find((p) => p.id === id);
      const prevProducts = products;
      try {
        await StoreStorage.deleteProduct(id, shopSlug);
        setProducts(prevProducts.filter((p) => p.id !== id));
        if (target) {
          void deleteImagesByUrls([
            target.image,
            ...(target.images || []),
            ...Object.values(target.colorImages || {}),
          ]);
        }
        Swal.fire({ icon: 'success', title: 'ລຶບສິນຄ້າແລ້ວ!', timer: 1500, showConfirmButton: false });
      } catch (err: any) {
        Swal.fire({
          icon: 'error',
          title: 'ລຶບສິນຄ້າບໍ່ສຳເລັດ',
          text: err?.message || 'ກະລຸນາລອງໃໝ່',
        });
      }
    }
  };

  // Toggle in-stock
  const handleToggleStock = async (product: StorefrontProduct) => {
    const updatedProd = { ...product, inStock: !product.inStock };
    try {
      await StoreStorage.saveProduct(updatedProd, shopSlug);
      setProducts((prev) => prev.map((p) => (p.id === product.id ? updatedProd : p)));
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'ອັບເດດສະຕັອກບໍ່ສຳເລັດ',
        text: err?.message || 'ກະລຸນາລອງໃໝ່',
      });
    }
  };

  // Order status update
  const handleUpdateOrderStatus = async (orderId: string, status: OrderStatus) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    let noteToUpdate: string | undefined = undefined;

    if (status === 'preparing') {
      if (!targetOrder?.statusNote || targetOrder.statusNote.includes('ລໍຖ້າກວດສອບ')) {
        noteToUpdate = 'ກວດສອບບິນແລ້ວ (ກຳລັງກຽມເຄື່ອງ)';
      }
    } else if (status === 'shipping') {
      if (!targetOrder?.statusNote || targetOrder.statusNote.includes('ລໍຖ້າກວດສອບ')) {
        noteToUpdate = `ຈັດສົ່ງຜ່ານ ${targetOrder?.shippingCarrier || 'ຂົນສົ່ງ'}`;
      }
    } else if (status === 'completed') {
      if (!targetOrder?.statusNote || targetOrder.statusNote.includes('ລໍຖ້າກວດສອບ')) {
        noteToUpdate = 'ຈັດສົ່ງສຳເລັດຮຽບຮ້ອຍແລ້ວ';
      }
    }

    const updated = await StoreStorage.updateOrderStatus(orderId, status, noteToUpdate, shopSlug);
    setOrders(updated);
    Swal.fire({
      icon: 'success',
      title: 'ອັບເດດສະຖານະແລ້ວ!',
      text: status === 'preparing' ? 'ກວດສອບສະລິບຮຽບຮ້ອຍ ✅ ກຳລັງກຽມເຄື່ອງ' : undefined,
      timer: 1500,
      showConfirmButton: false,
    });
  };

  // Settings Save
  const handleQRFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingQR(true);
    try {
      const url = await uploadImageDirect(file);
      setTempSettings((prev) => ({ ...prev, bcelQrImage: url }));
    } catch (err: any) {
      alert('ອັບໂຫຼດຮູບ QR ບໍ່ສຳເລັດ: ' + err.message);
    } finally {
      setUploadingQR(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      setSettings(tempSettings);
      await StoreStorage.saveSettings(tempSettings, shopSlug);
      Swal.fire({
        icon: 'success',
        title: 'ບັນທຶກການຕັ້ງຄ່າໜ້າຮ້ານສຳເລັດ! 🎉',
        timer: 2000,
        showConfirmButton: false,
      });
    } catch (e: any) {
      alert('ບັນທຶກບໍ່ສຳເລັດ: ' + e.message);
    } finally {
      setSavingSettings(false);
    }
  };

  // Categories Computed List & Helpers
  const allStoreCategories = useMemo(() => {
    const list = Array.from(
      new Set([
        ...DEFAULT_CATEGORIES,
        ...(tempSettings.customCategories || []),
        ...products.map((p) => p.category),
      ])
    ).filter(Boolean);
    return list;
  }, [tempSettings.customCategories, products]);

  const handleToggleCategory = (categoryName: string) => {
    setTempSettings((prev) => {
      const currentEnabled = Array.isArray(prev.enabledCategories)
        ? prev.enabledCategories
        : DEFAULT_CATEGORIES;

      const isCurrentlyEnabled = currentEnabled.includes(categoryName);
      let nextEnabled: string[];
      if (isCurrentlyEnabled) {
        nextEnabled = currentEnabled.filter((c) => c !== categoryName);
      } else {
        nextEnabled = [...currentEnabled, categoryName];
      }
      return {
        ...prev,
        enabledCategories: nextEnabled,
      };
    });
  };

  const handleEnableAllCategories = () => {
    setTempSettings((prev) => ({
      ...prev,
      enabledCategories: [...allStoreCategories],
    }));
  };

  const handleDisableAllCategories = () => {
    setTempSettings((prev) => ({
      ...prev,
      enabledCategories: [],
    }));
  };

  const handleAddCustomCategory = () => {
    const trimmed = newCategoryInput.trim();
    if (!trimmed) return;
    if (allStoreCategories.includes(trimmed)) {
      Swal.fire({
        icon: 'info',
        title: 'ໝວດໝູ່ນີ້ມີຢູ່ແລ້ວ',
        timer: 1500,
        showConfirmButton: false,
      });
      return;
    }
    const currentEnabled = Array.isArray(tempSettings.enabledCategories)
      ? tempSettings.enabledCategories
      : DEFAULT_CATEGORIES;
    setTempSettings((prev) => ({
      ...prev,
      customCategories: [...(prev.customCategories || []), trimmed],
      enabledCategories: [...currentEnabled, trimmed],
    }));
    setNewCategoryInput('');
    Swal.fire({
      icon: 'success',
      title: `ເພີ່ມໝວດໝູ່ "${trimmed}" ສຳເລັດແລ້ວ!`,
      timer: 1500,
      showConfirmButton: false,
    });
  };

  const handleDeleteCustomCategory = (categoryName: string) => {
    const prodsInCat = products.filter((p) => p.category === categoryName).length;
    if (prodsInCat > 0) {
      Swal.fire({
        icon: 'warning',
        title: 'ບໍ່ສາມາດລຶບໄດ້',
        text: `ມີສິນຄ້າ ${prodsInCat} ລາຍການຢູ່ໃນໝວດນີ້. ກະລຸນາຍ້າຍສິນຄ້າໄປໝວດອື່ນກ່ອນ`,
      });
      return;
    }
    setTempSettings((prev) => ({
      ...prev,
      customCategories: (prev.customCategories || []).filter((c) => c !== categoryName),
      enabledCategories: (Array.isArray(prev.enabledCategories) ? prev.enabledCategories : DEFAULT_CATEGORIES).filter((c) => c !== categoryName),
    }));
  };

  // Metrics
  const totalRevenue = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const pendingOrdersCount = orders.filter((o) => o.status === 'pending').length;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayOrders = orders.filter((o) => new Date(o.createdAt) >= todayStart);
  const todayRevenue = todayOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const inStockCount = products.filter((p) => p.inStock).length;
  const outOfStockCount = products.filter((p) => !p.inStock).length;

  // Filtered products
  const filteredProducts = products.filter((p) => {
    if (selectedProductCategory !== 'all' && p.category !== selectedProductCategory) return false;
    if (stockFilter === 'instock' && !p.inStock) return false;
    if (stockFilter === 'outofstock' && p.inStock) return false;
    if (productSearch.trim()) {
      const q = productSearch.toLowerCase();
      return p.name.toLowerCase().includes(q) || (p.description && p.description.toLowerCase().includes(q));
    }
    return true;
  });



  return {
    activePickingColor,
    activeTab,
    allStoreCategories,
    colorUploadLoading,
    copiedInstallLink,
    copiedLink,
    copiedVip,
    deferredPrompt,
    editingProduct,
    filteredProducts,
    handleAddCustomCategory,
    handleCopyInstallLink,
    handleCopyLink,
    handleDeleteCustomCategory,
    handleDeleteProduct,
    handleDisableAllCategories,
    handleEnableAllCategories,
    handleInstallApp,
    handleQRFileChange,
    handleRemoveColorImage,
    handleSaveProduct,
    handleSaveSettings,
    handleSelectColorImageFromGallery,
    handleShare,
    handleToggleCategory,
    handleToggleStock,
    handleUpdateOrderStatus,
    handleUploadColorImage,
    handleUploadFiles,
    inStockCount,
    installGuideTab,
    isProductModalOpen,
    isStandaloneApp,
    isStandaloneRoute,
    loadAllData,
    loading,
    mounted,
    newCategoryInput,
    onBackToMain,
    openAddProductModal,
    openEditProductModal,
    orderFilter,
    orderSearch,
    orders,
    outOfStockCount,
    pendingOrdersCount,
    previewActiveIndex,
    prodCategory,
    prodColorImages,
    prodColors,
    prodDesc,
    prodGalleryList,
    prodImage,
    prodIsFeatured,
    prodIsNew,
    prodName,
    prodOriginalPrice,
    prodPrice,
    prodRating,
    prodSizes,
    prodSoldCount,
    prodStock,
    prodVariantMode,
    prodVariantStock,
    productSearch,
    products,
    savingProduct,
    savingSettings,
    selectedProductCategory,
    setActivePickingColor,
    setActiveTab,
    setCopiedVip,
    setInstallGuideTab,
    setIsProductModalOpen,
    setNewCategoryInput,
    setOrderFilter,
    setOrderSearch,
    setPreviewActiveIndex,
    setProdCategory,
    setProdColors,
    setProdDesc,
    setProdGalleryList,
    setProdImage,
    setProdIsFeatured,
    setProdIsNew,
    setProdName,
    setProdOriginalPrice,
    setProdPrice,
    setProdRating,
    setProdSizes,
    setProdSoldCount,
    setProdStock,
    setProdVariantMode,
    setProdVariantStock,
    setProductSearch,
    setSelectedProductCategory,
    setShowInstallGuideModal,
    setShowProdUrlInput,
    setShowQrModal,
    setShowVipSection,
    setSlipModalOrder,
    setStockFilter,
    setTempSettings,
    setVipCustomerName,
    setVipCustomerPhone,
    setVisitors,
    settings,
    shopManagerAppUrl,
    shopSlug,
    showInstallGuideModal,
    showProdUrlInput,
    showQrModal,
    showVipSection,
    slipModalOrder,
    stockFilter,
    storeUrl,
    tempSettings,
    todayOrders,
    todayRevenue,
    totalRevenue,
    uploadingImage,
    uploadingQR,
    vipCustomerName,
    vipCustomerPhone,
    visitors,
  };
}

export type StorefrontManagerCtx = ReturnType<typeof useStorefrontManagerState>;
