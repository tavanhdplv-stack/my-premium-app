'use client';

import React, { useState } from 'react';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import {
  X,
  CreditCard,
  Truck,
  Upload,
  CheckCircle,
  AlertCircle,
  QrCode,
  Banknote,
  ShieldCheck,
  User,
  Phone,
  MapPin,
  Copy,
  Check,
  RotateCcw,
  ChevronDown,
  Download,
  Maximize2,
  ZoomIn,
  Camera,
  ArrowLeft,
  ArrowRight,
  Edit2,
  ShoppingBag,
  ShoppingCart,
  CheckCircle2,
  Store,
} from 'lucide-react';
import { CartItem, StorefrontOrder, StorefrontSettings } from '../types';
import { formatKip, LAO_PROVINCES, LAO_DISTRICTS, SHIPPING_CARRIERS, StoreStorage } from '../storeData';
import { uploadImageDirect } from '@/app/lib/uploadImage';
import { copyToClipboard } from '@/app/lib/clipboard';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  settings: StorefrontSettings;
  onOrderSuccess: (order: StorefrontOrder) => void;
  shopId?: string;
}

export default function CheckoutModal({
  isOpen,
  onClose,
  items,
  settings,
  onOrderSuccess,
  shopId = 'namfon',
}: CheckoutModalProps) {
  const subtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const shippingFee = 0;
  const totalAmount = subtotal;

  // COD Deposit constants
  const COD_DEPOSIT_AMOUNT = 20000;
  const codDepositAmount = Math.min(totalAmount, COD_DEPOSIT_AMOUNT);
  const remainingCodAmount = Math.max(0, totalAmount - codDepositAmount);

  // Form states (declared strictly unconditionally before early return)
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [province, setProvince] = useState(LAO_PROVINCES[0]);
  const defaultDistricts = LAO_DISTRICTS[LAO_PROVINCES[0]] || [];
  const [district, setDistrict] = useState(defaultDistricts[4] || defaultDistricts[0] || 'ນາຊາຍທອງ');
  const [isCustomDistrict, setIsCustomDistrict] = useState(false);
  const [customDistrict, setCustomDistrict] = useState('');
  const [village, setVillage] = useState('');
  const [notes, setNotes] = useState('');
  const [isNoteOpen, setIsNoteOpen] = useState(false);
  const [isCartSummaryOpen, setIsCartSummaryOpen] = useState(false);
  const [villageAndDetails, setVillageAndDetails] = useState('');
  const [shippingCarrier, setShippingCarrier] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'bcel_qr' | 'cod'>('bcel_qr');
  const [slipImage, setSlipImage] = useState<string | null>(null);
  const [slipFile, setSlipFile] = useState<File | null>(null);
  const [uploadedSlipUrl, setUploadedSlipUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSlipError, setIsSlipError] = useState(false);
  const slipSectionRef = React.useRef<HTMLDivElement>(null);
  const submittingRef = React.useRef(false);
  const idempotencyKeyRef = React.useRef<string>('');
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [isQrFullscreen, setIsQrFullscreen] = useState(false);
  const [isDownloadingQr, setIsDownloadingQr] = useState(false);

  // Auto-dismiss top toast after 7s
  React.useEffect(() => {
    if (!errorMessage) return;
    const timer = setTimeout(() => {
      setErrorMessage('');
    }, 7000);
    return () => clearTimeout(timer);
  }, [errorMessage]);

  // Multi-step Checkout Wizard: 1 = Address, 2 = Carrier & Review, 3 = Payment & Confirm
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  React.useEffect(() => {
    if (isOpen) {
      if (typeof document !== 'undefined') {
        document.documentElement.style.fontSize = '16px';
      }
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `sf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setCurrentStep(1);
      setErrorMessage('');
      setIsSlipError(false);
      setShippingCarrier('');
      setSlipImage(null);
      setSlipFile(null);
      setUploadedSlipUrl(null);
    }
  }, [isOpen]);

  const handleProvinceChange = (newProv: string) => {
    setProvince(newProv);
    const districts = LAO_DISTRICTS[newProv] || [];
    if (districts.length > 0) {
      setDistrict(districts[0]);
      setIsCustomDistrict(false);
      setCustomDistrict('');
    } else {
      setDistrict('__OTHER__');
      setIsCustomDistrict(true);
      setCustomDistrict('');
    }
  };

  const handleDistrictChange = (val: string) => {
    if (val === '__OTHER__') {
      setIsCustomDistrict(true);
      setDistrict('__OTHER__');
    } else {
      setIsCustomDistrict(false);
      setDistrict(val);
    }
  };

  const validateStep1 = () => {
    setErrorMessage('');
    if (!customerName.trim()) {
      setErrorMessage('ກະລຸນາປ້ອນຊື່ຂອງທ່ານ');
      return false;
    }
    if (!customerPhone.trim() || customerPhone.trim().length < 8) {
      setErrorMessage('ກະລຸນາປ້ອນເບີໂທລະສັບ');
      return false;
    }
    const finalDistrict = isCustomDistrict ? customDistrict.trim() : district.trim();
    if (!finalDistrict || finalDistrict === '__OTHER__') {
      setErrorMessage('ກະລຸນາເລືອກເມືອງ');
      return false;
    }
    if (!village.trim()) {
      setErrorMessage('ກະລຸນາໃສ່ທີ່ຢູ່ບ້ານ');
      return false;
    }

    const combinedVillage = [
      village.trim(),
      notes.trim() ? `(ໝາຍເຫດ: ${notes.trim()})` : null,
    ]
      .filter(Boolean)
      .join(' ');

    setDistrict(finalDistrict);
    setVillageAndDetails(combinedVillage);
    return true;
  };

  const handleNextToStep2 = () => {
    if (validateStep1()) {
      setErrorMessage('');
      // Save customer details early to guarantee they are never lost
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('store_customer_name', customerName.trim());
          localStorage.setItem('store_customer_phone', customerPhone.trim());
          localStorage.setItem('store_customer_province', province);
          localStorage.setItem('store_customer_district', isCustomDistrict ? customDistrict.trim() : district.trim());
          localStorage.setItem('store_customer_village', village.trim());
        } catch (e) {}
      }
      setCurrentStep(2);
    }
  };

  const handleNextToStep3 = () => {
    if (!shippingCarrier) {
      setErrorMessage('ກະລຸນາເລືອກບໍລິສັດຂົນສົ່ງ');
      return;
    }
    setErrorMessage('');
    setCurrentStep(3);
  };

  const goToStep = (target: 1 | 2 | 3) => {
    if (target === 1) {
      setErrorMessage('');
      setCurrentStep(1);
    } else if (target === 2) {
      if (validateStep1()) {
        setErrorMessage('');
        setCurrentStep(2);
      }
    } else if (target === 3) {
      if (validateStep1()) {
        if (!shippingCarrier) {
          setErrorMessage('ກະລຸນາເລືອກບໍລິສັດຂົນສົ່ງ');
          setCurrentStep(2);
          return;
        }
        setErrorMessage('');
        setCurrentStep(3);
      }
    }
  };

  const activeTransferAmount = paymentMethod === 'cod' ? codDepositAmount : totalAmount;

  // Auto-fill remembered customer info from localStorage or URL params
  React.useEffect(() => {
    if (typeof window !== 'undefined' && isOpen) {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const urlName = urlParams.get('c_name') || urlParams.get('name') || '';
        const urlPhone = urlParams.get('c_phone') || urlParams.get('phone') || '';

        const savedName = localStorage.getItem('store_customer_name') || '';
        const savedPhone = localStorage.getItem('store_customer_phone') || '';
        const savedProvince = localStorage.getItem('store_customer_province') || '';
        const savedDistrict = localStorage.getItem('store_customer_district') || '';
        const savedVillage = localStorage.getItem('store_customer_village') || '';

        if (urlName) setCustomerName(urlName);
        else if (savedName) setCustomerName(savedName);

        if (urlPhone) setCustomerPhone(urlPhone);
        else if (savedPhone) setCustomerPhone(savedPhone);

        if (savedProvince && LAO_PROVINCES.includes(savedProvince)) {
          setProvince(savedProvince);
          const provDistricts = LAO_DISTRICTS[savedProvince] || [];
          if (savedDistrict) {
            if (provDistricts.includes(savedDistrict)) {
              setDistrict(savedDistrict);
              setIsCustomDistrict(false);
            } else {
              setDistrict('__OTHER__');
              setIsCustomDistrict(true);
              setCustomDistrict(savedDistrict);
            }
          }
        } else if (savedDistrict) {
          setDistrict(savedDistrict);
        }

        if (savedVillage) {
          setVillageAndDetails(savedVillage);
          const noteMatch = savedVillage.match(/\(ໝາຍເຫດ:\s*(.*?)\)/);
          if (noteMatch) {
            setNotes(noteMatch[1]);
            setVillage(savedVillage.replace(/\(ໝາຍເຫດ:\s*(.*?)\)/, '').trim());
            setIsNoteOpen(true);
          } else {
            setVillage(savedVillage);
          }
        }
      } catch (e) {
        // Ignore localStorage error
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopyAccount = async () => {
    if (!settings.bcelAccountNumber) return;
    if (await copyToClipboard(settings.bcelAccountNumber)) {
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2200);
    }
  };

  const handleCopyAmount = async () => {
    if (await copyToClipboard(activeTransferAmount.toString())) {
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 2200);
    }
  };

  // Download QR with amount stamped on a beautiful payment card
  const handleDownloadQr = async () => {
    if (isDownloadingQr) return;
    setIsDownloadingQr(true);
    const qrSrc =
      settings.bcelQrImage ||
      'https://images.unsplash.com/photo-1595079672139-bf120d939a31?auto=format&fit=crop&w=600&q=80';

    const fallbackDirectDownload = async () => {
      try {
        const res = await fetchWithTimeout(qrSrc, { mode: 'cors' }, 15_000);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `QR-${paymentMethod === 'cod' ? 'Deposit-20000' : 'Payment-' + totalAmount}.jpg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch {
        window.open(qrSrc, '_blank');
      }
    };

    try {
      const canvas = document.createElement('canvas');
      const width = 800;
      const height = 1060;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No canvas context');

      // 1. Background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      // 2. Header gradient
      const grad = ctx.createLinearGradient(0, 0, width, 160);
      if (paymentMethod === 'cod') {
        grad.addColorStop(0, '#b45309'); // amber-700
        grad.addColorStop(1, '#d97706'); // amber-600
      } else {
        grad.addColorStop(0, '#0f766e'); // teal-700
        grad.addColorStop(1, '#059669'); // emerald-600
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, 160);

      // 3. Header Text
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 36px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(
        paymentMethod === 'cod'
          ? 'ໃບຊຳລະຄ່າມັດຈຳ COD (20,000 ₭)'
          : 'ໃບຊຳລະເງິນຜ່ານ QR (BCEL One)',
        width / 2,
        70
      );

      ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillText(
        paymentMethod === 'cod'
          ? 'ໂອນມັດຈຳເພື່ອຢືນຢັນການຈັດສົ່ງສິນຄ້າ'
          : 'ສະແກນເພື່ອໂອນເງິນ ຫຼື ບັນທຶກໄປສະແກນໃນແອັບ',
        width / 2,
        115
      );

      // 4. Shop info
      const shopDisplayName = settings.bcelAccountName || settings.shopName || 'ຮ້ານຄ້າ';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(`ຊື່ບັນຊີ: ${shopDisplayName}`, width / 2, 220);

      if (settings.bcelAccountNumber) {
        ctx.fillStyle = '#475569';
        ctx.font = '600 24px monospace';
        ctx.fillText(`ເລກບັນຊີ: ${settings.bcelAccountNumber}`, width / 2, 260);
      }

      // 5. Load and draw QR code
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = qrSrc;

      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        setTimeout(() => reject(new Error('Timeout loading QR image')), 4000);
      });

      const qrSize = 460;
      const qrX = (width - qrSize) / 2;
      const qrY = settings.bcelAccountNumber ? 285 : 255;

      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 4;
      ctx.strokeRect(qrX - 12, qrY - 12, qrSize + 24, qrSize + 24);
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

      // 6. Highlight Amount Box
      const amtBoxY = qrY + qrSize + 30;
      const boxHeight = 130;
      ctx.fillStyle = paymentMethod === 'cod' ? '#fffbeb' : '#ecfdf5';
      ctx.fillRect(60, amtBoxY, width - 120, boxHeight);
      ctx.strokeStyle = paymentMethod === 'cod' ? '#f59e0b' : '#10b981';
      ctx.lineWidth = 3;
      ctx.strokeRect(60, amtBoxY, width - 120, boxHeight);

      ctx.fillStyle = paymentMethod === 'cod' ? '#92400e' : '#065f46';
      ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(
        paymentMethod === 'cod' ? 'ຍອດໂອນຄ່າມັດຈຳ (Deposit)' : 'ຍອດເງິນທີ່ຕ້ອງໂອນ',
        width / 2,
        amtBoxY + 45
      );

      ctx.fillStyle = paymentMethod === 'cod' ? '#d97706' : '#059669';
      ctx.font = '900 48px monospace';
      ctx.fillText(formatKip(activeTransferAmount), width / 2, amtBoxY + 102);

      // 7. Footer note
      ctx.fillStyle = '#64748b';
      ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(
        paymentMethod === 'cod'
          ? `ສ່ວນທີ່ເຫຼືອອີກ ${formatKip(remainingCodAmount)} ແມ່ນຊຳລະເງິນສົດປາຍທາງ`
          : 'ກະລຸນາແນບໃບໂອນເງິນ (Slip) ຫຼັງຈາກຊຳລະຮຽບຮ້ອຍແລ້ວ',
        width / 2,
        height - 35
      );

      canvas.toBlob((blob) => {
        if (!blob) {
          fallbackDirectDownload();
          setIsDownloadingQr(false);
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `QR-${paymentMethod === 'cod' ? 'Deposit-20000' : 'Payment-' + totalAmount}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        setIsDownloadingQr(false);
      }, 'image/png');
    } catch (e) {
      console.warn('Canvas export failed, using direct download:', e);
      await fallbackDirectDownload();
      setIsDownloadingQr(false);
    }
  };

  // Fast Client-Side Image Compression using Canvas (Takes < 40ms, shrinks 10MB -> 70KB)
  const compressSlipImageFast = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 900;
          const MAX_HEIGHT = 1400;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height = Math.round((height * MAX_WIDTH) / width);
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width = Math.round((width * MAX_HEIGHT) / height);
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            // 0.72 quality JPEG gives clear QR & text, and reduces 5-10MB down to ~70KB
            const compressed = canvas.toDataURL('image/jpeg', 0.72);
            resolve(compressed);
          } else {
            resolve(e.target?.result as string);
          }
        };
        img.onerror = () => resolve(e.target?.result as string);
        img.src = e.target?.result as string;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  // Handle Slip Upload with Instant Compression
  const handleSlipChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage('ກະລຸນາເລືອກໄຟລ໌ຮູບພາບເທົ່ານັ້ນ (JPG, PNG)');
      return;
    }

    setSlipFile(file);
    setUploadedSlipUrl(null);
    try {
      const compressedDataUrl = await compressSlipImageFast(file);
      setSlipImage(compressedDataUrl);
      setErrorMessage('');
      setIsSlipError(false);
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        setSlipImage(reader.result as string);
        setErrorMessage('');
        setIsSlipError(false);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isSubmitting) return;
    setErrorMessage('');
    setIsSlipError(false);

    if (!customerName.trim()) {
      setErrorMessage('ກະລຸນາປ້ອນຊື່ຂອງທ່ານ');
      return;
    }
    if (!customerPhone.trim() || customerPhone.trim().length < 8) {
      setErrorMessage('ກະລຸນາປ້ອນເບີໂທລະສັບ');
      return;
    }
    if (!district.trim()) {
      setErrorMessage('ກະລຸນາເລືອກເມືອງ');
      return;
    }
    if (!villageAndDetails.trim()) {
      setErrorMessage('ກະລຸນາໃສ່ທີ່ຢູ່ບ້ານ');
      return;
    }
    if (!shippingCarrier) {
      setErrorMessage('ກະລຸນາເລືອກບໍລິສັດຂົນສົ່ງ');
      setCurrentStep(2);
      return;
    }

    if ((paymentMethod === 'bcel_qr' || paymentMethod === 'cod') && !slipImage && !uploadedSlipUrl) {
      setErrorMessage('ກະລຸນາແນບຮູບໃບໂອນ (Slip)');
      setIsSlipError(true);
      setTimeout(() => {
        slipSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 50);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      // 1. Upload slip image to R2 (/upload-public) before saving order so retries reuse uploaded URL
      let finalSlipUrl = uploadedSlipUrl || undefined;
      if (!finalSlipUrl && slipFile) {
        finalSlipUrl = await uploadImageDirect(slipFile, shopId);
        setUploadedSlipUrl(finalSlipUrl);
      }

      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const orderId = `ORD-${dateStr}-${randomSuffix}`;
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = orderId;
      }

      const newOrder: StorefrontOrder = {
        id: orderId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        province,
        district: district.trim(),
        villageAndDetails: villageAndDetails.trim(),
        shippingCarrier,
        paymentMethod,
        paymentSlipUrl: finalSlipUrl,
        items: [...items],
        subtotal,
        shippingFee,
        totalAmount,
        status: 'pending',
        statusNote:
          paymentMethod === 'bcel_qr'
            ? 'ລໍຖ້າກວດສອບສະລິບໂອນເຕັມຈຳນວນ'
            : `ໂອນມັດຈຳ ${formatKip(codDepositAmount)} (ເກັບປາຍທາງ ${formatKip(remainingCodAmount)})`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // 2. Persist atomically on server (throws if DB save fails!)
      const savedOrder = await StoreStorage.addOrder(newOrder, shopId, idempotencyKeyRef.current);

      // 3. ONLY clear cart & notify success AFTER server confirms persistence!
      StoreStorage.clearCart(shopId);

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('store_customer_name', customerName.trim());
          localStorage.setItem('store_customer_phone', customerPhone.trim());
          localStorage.setItem('store_customer_province', province);
          localStorage.setItem('store_customer_district', district.trim());
          localStorage.setItem('store_customer_village', villageAndDetails.trim());
        } catch {}
      }

      idempotencyKeyRef.current = '';
      onOrderSuccess(savedOrder);
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'ບໍ່ສາມາດບັນທຶກອໍເດີໄດ້ ກະລຸນາກວດສອບອິນເຕີເນັດແລ້ວກົດລອງໃໝ່ (ຕະກ້າສິນຄ້າຍັງຄົງຢູ່ຄົບ)'
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 flex flex-col overflow-hidden font-lao animate-in fade-in duration-200">
      {/* Floating Top Alert Toast - Compact, Single-line, No awkward wrapping */}
      {errorMessage && (
        <div
          onClick={() => {
            if (currentStep === 3 && !slipImage) {
              slipSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }}
          className="fixed top-3 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[380px] z-[100] px-3.5 py-2.5 rounded-2xl bg-rose-600/95 text-white shadow-2xl shadow-rose-950/40 border border-white/30 backdrop-blur-md animate-in slide-in-from-top-3 duration-200 flex items-center justify-between gap-2.5 cursor-pointer select-none"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-6 h-6 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
              <AlertCircle className="w-4 h-4 text-white stroke-[2.5]" />
            </div>
            <p className="text-xs sm:text-sm font-black text-white truncate leading-none">
              {errorMessage}
            </p>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setErrorMessage('');
              setIsSlipError(false);
            }}
            className="w-6 h-6 rounded-lg bg-black/20 hover:bg-black/30 text-white flex items-center justify-center text-xs font-black transition-all cursor-pointer shrink-0 active:scale-90"
            title="ປິດ"
          >
            ✕
          </button>
        </div>
      )}

      <div
        className="relative w-full h-full flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Brand Row Matching Professional App Reference with Logo & Shop Name */}
        <div className="border-b border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 shadow-xs">
          <div className="max-w-3xl mx-auto w-full px-3 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between gap-2.5 sm:gap-3">
            {/* Logo & Shop Name */}
            <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 hover:text-slate-900 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0 active:scale-95"
                title="ກັບຄືນ"
              >
                <ArrowLeft className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
              </button>

              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-gradient-to-tr from-teal-500 via-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/30 shrink-0 ring-2 ring-emerald-400/25 overflow-hidden">
                {settings.shopLogo ? (
                  <img
                    src={settings.shopLogo}
                    alt={settings.shopName || 'Shop Logo'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Store className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.3]" />
                )}
              </div>

              <div className="min-w-0 flex-1 pr-1">
                <span className="text-sm sm:text-lg font-black text-slate-900 dark:text-white truncate tracking-tight block leading-tight">
                  {settings.shopName || 'ຮ້ານ ນ້ຳຝົນ - NAMFON SHOP'}
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-emerald-600 dark:text-emerald-400 block whitespace-nowrap">
                  ✓ ຮ້ານຄ້າທາງການ (Official Store)
                </span>
              </div>
            </div>

            {/* Right side: Cart with Badge & Close (Lao flag removed as requested) */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="relative p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer active:scale-95"
                title="ເບິ່ງກະຕ່າສິນຄ້າ"
              >
                <ShoppingCart className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
                <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-emerald-500 text-white text-[11px] font-black flex items-center justify-center shadow-md">
                  {items.reduce((s, i) => s + i.quantity, 0)}
                </span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center transition-colors cursor-pointer active:scale-95"
                title="ປິດ"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
              </button>
            </div>
          </div>
        </div>

        {/* Title & Step Indicator Matching Beauty First Sizing */}
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
          <div className="max-w-3xl mx-auto w-full px-3.5 sm:px-6 pt-4 pb-3.5">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white leading-tight">
              ດຳເນີນການສັ່ງຊື້
            </h2>
            <div className="flex items-center gap-2 mt-1.5 text-sm sm:text-base font-bold">
              <span className="text-emerald-600 dark:text-emerald-400 font-black">
                {currentStep === 1
                  ? 'ຂັ້ນຕອນ 1/3'
                  : currentStep === 2
                  ? 'ຂັ້ນຕອນ 2/3'
                  : 'ຂັ້ນຕອນ 3/3'}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                · {currentStep === 1
                  ? 'ທີ່ຢູ່ຈັດສົ່ງ'
                  : currentStep === 2
                  ? 'ການຈັດສົ່ງ & ກວດສອບສິນຄ້າ'
                  : 'ການຊຳລະເງິນ & ຢືນຢັນ'}
              </span>
            </div>

            {/* 3 Horizontal Segment Progress Bars (Thick, rounded, beautiful) */}
            <div className="grid grid-cols-3 gap-2.5 mt-3.5">
              <button
                type="button"
                onClick={() => goToStep(1)}
                className={`h-2.5 sm:h-3 rounded-full transition-all cursor-pointer ${
                  currentStep >= 1
                    ? 'bg-gradient-to-r from-teal-500 to-emerald-500 shadow-sm shadow-emerald-500/30'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
                title="ຂັ້ນຕອນ 1: ທີ່ຢູ່ຈັດສົ່ງ"
              />
              <button
                type="button"
                onClick={() => goToStep(2)}
                className={`h-2.5 sm:h-3 rounded-full transition-all cursor-pointer ${
                  currentStep >= 2
                    ? 'bg-gradient-to-r from-teal-500 to-emerald-500 shadow-sm shadow-emerald-500/30'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
                title="ຂັ້ນຕອນ 2: ການຈັດສົ່ງ"
              />
              <button
                type="button"
                onClick={() => goToStep(3)}
                className={`h-2.5 sm:h-3 rounded-full transition-all cursor-pointer ${
                  currentStep >= 3
                    ? 'bg-gradient-to-r from-teal-500 to-emerald-500 shadow-sm shadow-emerald-500/30'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
                title="ຂັ້ນຕອນ 3: ຊຳລະເງິນ"
              />
            </div>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto">
          <form onSubmit={handleSubmit} className="max-w-3xl mx-auto w-full px-2.5 sm:px-6 py-4 space-y-4">
          {/* Error Alert */}
          {errorMessage && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-bold flex items-center gap-2.5 animate-in shake">
              <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Order Summary Bar - Only in Step 1 so Carrier & QR take priority in Steps 2 & 3 */}
          {currentStep === 1 && (
            <div className="rounded-2xl bg-teal-50/80 dark:bg-slate-800/80 border border-teal-200/70 dark:border-slate-700 overflow-hidden shadow-xs">
              <div
                onClick={() => setIsCartSummaryOpen(!isCartSummaryOpen)}
                className="px-4 py-3 sm:py-3.5 flex items-center justify-between cursor-pointer select-none"
              >
                <span className="font-black text-slate-900 dark:text-white text-xs sm:text-sm">
                  {items.reduce((s, i) => s + i.quantity, 0)} ຊິ້ນ · {formatKip(totalAmount)}
                </span>
                <div className="flex items-center gap-1.5 text-xs font-black text-teal-600 dark:text-teal-400">
                  <span>{isCartSummaryOpen ? 'ເຊື່ອງລາຍລະອຽດ' : 'ເບິ່ງລາຍລະອຽດ'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 stroke-[2.5] ${
                      isCartSummaryOpen ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </div>

              {/* Expandable Cart Items list */}
              {isCartSummaryOpen && (
                <div className="px-4 pb-3.5 pt-1 border-t border-teal-100 dark:border-slate-700 max-h-60 overflow-y-auto space-y-2.5 divide-y divide-teal-100/60 dark:divide-slate-700/60 animate-in fade-in">
                  {items.map((item, idx) => (
                    <div key={`${item.productId}-${idx}`} className="flex items-center justify-between gap-3 pt-2.5 first:pt-0 text-sm">
                      <div className="flex items-center gap-3 min-w-0">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name}
                            className="w-12 h-12 rounded-xl object-cover border border-teal-200 dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-teal-100 dark:bg-slate-800 flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
                            <ShoppingCart className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-slate-100 truncate text-sm">{item.name}</p>
                          {(item.selectedSize || item.selectedColor) && (
                            <span className="text-xs text-slate-400 block truncate">
                              {[item.selectedSize ? `ຂະໜາດ: ${item.selectedSize}` : null, item.selectedColor ? `ສີ: ${item.selectedColor}` : null]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                          <span className="text-xs text-slate-500 font-mono">
                            {item.quantity} x {formatKip(item.price)}
                          </span>
                        </div>
                      </div>

                      <span className="font-mono font-black text-slate-900 dark:text-white shrink-0 text-sm">
                        {formatKip(item.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= STEP 1: Customer Info & Delivery Address ================= */}
          {currentStep === 1 && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="p-4 sm:p-7 rounded-3xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md space-y-4 sm:space-y-5">
                {/* Field 1: Name */}
                <div>
                  <label className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-200 block mb-2">
                    ຊື່: <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="ຊື່ ແລະ ນາມສະກຸນ"
                    className="w-full h-14 sm:h-16 px-4 sm:px-5 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-base sm:text-lg font-bold placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 transition-all shadow-xs"
                  />
                </div>

                {/* Field 2: Phone with WhatsApp Icon */}
                <div>
                  <label className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-200 block mb-2">
                    ເບີໂທ: <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 flex items-center justify-center pointer-events-none">
                      <div className="w-10 h-10 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-md">
                        <svg viewBox="0 0 24 24" className="w-5.5 h-5.5 fill-current">
                          <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
                        </svg>
                      </div>
                    </div>
                    <input
                      type="tel"
                      inputMode="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="20xxxxxxxx ຫຼື 020xxxxxxxx"
                      className="w-full h-14 sm:h-16 pl-16 pr-4 sm:pr-5 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-base sm:text-lg font-bold font-mono placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 transition-all shadow-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-2">
                    <span>💬</span>
                    <span>ແນະນຳເບີທີ່ມີ WhatsApp · ບໍ່ບັງຄັບ</span>
                  </div>
                </div>

                {/* Field 3: Province */}
                <div>
                  <label className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-200 block mb-2">
                    ແຂວງ: <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={province}
                      onChange={(e) => handleProvinceChange(e.target.value)}
                      className="w-full h-14 sm:h-16 px-4 sm:px-5 pr-12 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-base sm:text-lg font-bold outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 transition-all appearance-none cursor-pointer shadow-xs"
                    >
                      {LAO_PROVINCES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-6 h-6 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.5]" />
                  </div>
                </div>

                {/* Field 4: District */}
                <div>
                  <label className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-200 block mb-2">
                    ເມືອງ: <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={isCustomDistrict ? '__OTHER__' : district}
                      onChange={(e) => handleDistrictChange(e.target.value)}
                      className="w-full h-14 sm:h-16 px-4 sm:px-5 pr-12 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-base sm:text-lg font-bold outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 transition-all appearance-none cursor-pointer shadow-xs"
                    >
                      {(LAO_DISTRICTS[province] || []).map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                      <option value="__OTHER__">ອື່ນໆ (ພິມເອງ)</option>
                    </select>
                    <ChevronDown className="w-6 h-6 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.5]" />
                  </div>

                  {isCustomDistrict && (
                    <input
                      type="text"
                      required
                      value={customDistrict}
                      onChange={(e) => setCustomDistrict(e.target.value)}
                      placeholder="ພິມຊື່ເມືອງຂອງທ່ານ"
                      className="w-full h-13 sm:h-14 px-4 sm:px-5 mt-2.5 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-base sm:text-lg font-bold outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 transition-all shadow-xs animate-in fade-in"
                    />
                  )}
                </div>

                {/* Field 5: Village */}
                <div>
                  <label className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-200 block mb-2">
                    ບ້ານ: <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    placeholder="ບ້ານຂອງທ່ານ"
                    className="w-full h-14 sm:h-16 px-4 sm:px-5 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-base sm:text-lg font-bold placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 transition-all shadow-xs"
                  />
                </div>

                {/* Notice Banner */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900/40 text-teal-800 dark:text-teal-200 text-xs sm:text-sm font-bold text-center leading-relaxed">
                  ກະລຸນາໃສ່ທີ່ຢູ່ຂອງທ່ານໃຫ້ຖືກຕ້ອງ.
                </div>

                {/* Field 6: Note Link */}
                <div>
                  {!isNoteOpen ? (
                    <button
                      type="button"
                      onClick={() => setIsNoteOpen(true)}
                      className="text-sm sm:text-base font-black text-teal-600 dark:text-teal-400 hover:text-teal-700 hover:underline cursor-pointer flex items-center gap-1.5 pt-1"
                    >
                      <span>+ ເພີ່ມໝາຍເຫດ (ບໍ່ບັງຄັບ)</span>
                    </button>
                  ) : (
                    <div className="space-y-2 pt-1 animate-in fade-in">
                      <div className="flex items-center justify-between">
                        <label className="text-xs sm:text-sm font-black text-slate-700 dark:text-slate-300">
                          ໝາຍເຫດເພີ່ມເຕີມ / ຈຸດສັງເກດ (ບໍ່ບັງຄັບ):
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setIsNoteOpen(false);
                            setNotes('');
                          }}
                          className="text-xs font-bold text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          ຍົກເລີກ
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="ຕົວຢ່າງ: ຮ່ອມ 5, ໃກ້ກັບວັດ ຫຼື ລະບຸຮັບຢູ່ສາຂາຂົນສົ່ງ..."
                        className="w-full p-3.5 sm:p-4 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm sm:text-base font-medium outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 transition-all resize-none shadow-xs"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Main Button */}
              <button
                type="button"
                onClick={handleNextToStep2}
                className="w-full h-12 sm:h-14 rounded-xl sm:rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-sm sm:text-base shadow-lg shadow-emerald-500/25 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <span>ຕໍ່ໄປ: ເລືອກຂົນສົ່ງ & ກວດສອບ</span>
                <ArrowRight className="w-4.5 h-4.5 stroke-[2.5]" />
              </button>

              {/* Back to Cart Link */}
              <button
                type="button"
                onClick={onClose}
                className="text-xs sm:text-sm font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer text-center block w-full py-1.5 transition-colors"
              >
                ← ກັບຄືນຫາກະຕ່າສິນຄ້າ
              </button>
            </div>
          )}

          {/* ================= STEP 2: Carrier Selection & Order Review ================= */}
          {currentStep === 2 && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* Section 1: Carrier Selection on Top (ຢູ່ເທິງສຸດລະດັບທຳອິດ) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Truck className="w-5 h-5 text-teal-600 dark:text-teal-400 stroke-[2.3]" />
                    <span>ເລືອກບໍລິສັດຂົນສົ່ງທີ່ຕ້ອງການ</span>
                    <span className="text-rose-500 font-bold">*</span>
                  </label>
                  {!shippingCarrier && (
                    <span className="text-[10px] sm:text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-800 px-2.5 py-0.5 rounded-full flex items-center gap-1 animate-pulse">
                      <span>⚠️</span>
                      <span>ຈຳເປັນຕ້ອງເລືອກ</span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  {SHIPPING_CARRIERS.map((carrier) => {
                    const isSelected = shippingCarrier === carrier.name;
                    return (
                      <div
                        key={carrier.id}
                        onClick={() => {
                          setShippingCarrier(carrier.name);
                          setErrorMessage('');
                        }}
                        className={`relative flex flex-col items-center p-3.5 sm:p-4 rounded-2xl cursor-pointer transition-all active:scale-[0.98] select-none text-center ${
                          isSelected
                            ? 'border-2 border-emerald-500 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100 shadow-md ring-2 ring-emerald-500/25'
                            : 'border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 shadow-2xs'
                        }`}
                      >
                        {/* Selected Check Badge */}
                        {isSelected && (
                          <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs animate-in zoom-in-75">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                        )}

                        {/* Large, Prominent Carrier Logo Box */}
                        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                          {carrier.id === 'hal' ? (
                            <div className="w-full h-full rounded-2xl bg-[#E51A22] border border-red-600/50 flex items-center justify-center overflow-hidden">
                              <img
                                src="/hal_logo_official.jpg?v=6"
                                alt="ຮຸ່ງອາລຸນ"
                                className="w-full h-full object-cover scale-110"
                              />
                            </div>
                          ) : carrier.id === 'anousith' ? (
                            <div className="w-full h-full rounded-2xl bg-white border border-slate-200/90 dark:border-slate-700 flex items-center justify-center overflow-hidden p-1.5 sm:p-2">
                              <img
                                src="/anousith_logo.png?v=1"
                                alt="ອານຸສິດ"
                                className="w-full h-full object-contain"
                              />
                            </div>
                          ) : (
                            <Truck className="w-8 h-8 stroke-[2.2]" />
                          )}
                        </div>

                        {/* Clean Lao Name Only */}
                        <span className="text-sm sm:text-base font-black tracking-tight mt-2.5 text-slate-900 dark:text-white truncate max-w-full">
                          {carrier.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Section 2: Address Summary Card with Instant Edit Button (ຢູ່ດ້ານລຸ່ມ) */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 flex items-start justify-between gap-3 shadow-2xs">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0 mt-0.5">
                    <MapPin className="w-4.5 h-4.5 stroke-[2.3]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black text-sm text-slate-900 dark:text-white">
                        {customerName}
                      </span>
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 font-mono">
                        ({customerPhone})
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-medium mt-0.5 leading-normal">
                      {villageAndDetails}, ເມືອງ {district}, ແຂວງ {province}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => goToStep(1)}
                  className="px-2.5 py-1.5 rounded-xl border border-teal-300 dark:border-teal-700 bg-teal-50/60 dark:bg-slate-800 text-teal-700 dark:text-teal-300 text-xs font-black hover:bg-teal-100 dark:hover:bg-slate-700 flex items-center gap-1 shrink-0 cursor-pointer transition-colors shadow-2xs"
                  title="ແກ້ໄຂທີ່ຢູ່ຈັດສົ່ງ"
                >
                  <Edit2 className="w-3 h-3 stroke-[2.5]" />
                  <span>ແກ້ໄຂທີ່ຢູ່</span>
                </button>
              </div>

              {/* Section 3: Order Items Review */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between text-xs sm:text-sm font-black text-slate-700 dark:text-slate-300">
                  <div className="flex items-center gap-1.5">
                    <ShoppingCart className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>ລາຍການສິນຄ້າ ({items.reduce((s, i) => s + i.quantity, 0)} ຊິ້ນ)</span>
                  </div>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400 font-black">
                    {formatKip(totalAmount)}
                  </span>
                </div>

                <div className="max-h-44 overflow-y-auto space-y-2 pr-1 divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((item, idx) => (
                    <div key={`${item.productId}-${idx}`} className="flex items-center justify-between gap-3 pt-2 first:pt-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name}
                            className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                            <ShoppingCart className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {item.name}
                          </h4>
                          {(item.selectedSize || item.selectedColor) && (
                            <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400 block truncate">
                              {[
                                item.selectedSize ? `ຂະໜາດ: ${item.selectedSize}` : null,
                                item.selectedColor ? `ສີ: ${item.selectedColor}` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400 block">
                            {item.quantity} x {formatKip(item.price)}
                          </span>
                        </div>
                      </div>

                      <span className="text-xs font-mono font-black text-slate-800 dark:text-slate-200 shrink-0">
                        {formatKip(item.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================= STEP 3: Payment Method, QR Code, Slip & Confirmation ================= */}
          {currentStep === 3 && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* 1. Payment Method Segmented Control on Top (Compact & Direct) */}
              <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('bcel_qr')}
                  className={`py-2 px-2 sm:px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    paymentMethod === 'bcel_qr'
                      ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <QrCode className="w-4 h-4 stroke-[2.3] shrink-0" />
                  <span className="truncate">ໂອນເຕັມ QR ({formatKip(totalAmount)})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('cod')}
                  className={`py-2 px-2 sm:px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    paymentMethod === 'cod'
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Banknote className="w-4 h-4 stroke-[2.3] shrink-0" />
                  <span className="truncate">ເກັບປາຍທາງ COD (ມັດຈຳ 20k)</span>
                </button>
              </div>

              {/* 2. QR Code Box (Immediately at the Top as requested!) */}
              <div
                className={`p-4 sm:p-5 rounded-3xl border-2 space-y-4 transition-colors ${
                  paymentMethod === 'cod'
                    ? 'bg-amber-50/50 dark:bg-slate-800/80 border-amber-300/80 dark:border-amber-700/60'
                    : 'bg-teal-50/60 dark:bg-slate-800/80 border-teal-200 dark:border-teal-800/60'
                }`}
              >
                {/* Transfer Amount Banner */}
                <div
                  className={`w-full p-3 rounded-2xl border-2 flex items-center justify-between gap-2 shadow-2xs ${
                    paymentMethod === 'cod'
                      ? 'bg-amber-500/10 border-amber-500/40 text-amber-950 dark:text-amber-100'
                      : 'bg-gradient-to-r from-teal-500/15 via-emerald-500/15 to-teal-500/15 border-teal-500/30 text-teal-900 dark:text-teal-200'
                  }`}
                >
                  <div className="text-left min-w-0">
                    <span className="text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 block">
                      {paymentMethod === 'cod' ? 'ຍອດໂອນມັດຈຳ (Deposit):' : 'ຍອດໂອນທີ່ຖືກຕ້ອງ:'}
                    </span>
                    <span
                      className={`text-xl sm:text-2xl font-black font-mono truncate block ${
                        paymentMethod === 'cod'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {formatKip(activeTransferAmount)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyAmount}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1 active:scale-90 transition-all cursor-pointer shadow-2xs shrink-0"
                  >
                    {copiedAmount ? <Check className="w-3.5 h-3.5 text-emerald-500 stroke-[3]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedAmount ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກ'}</span>
                  </button>
                </div>

                {/* COD Explanation Notice Banner (If COD) */}
                {paymentMethod === 'cod' && (
                  <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-950 dark:text-amber-100 text-xs font-medium leading-relaxed">
                    💡 ໂອນມັດຈຳ <strong className="font-black text-amber-600 dark:text-amber-400">20,000 ₭</strong> ເພື່ອຢືນຢັນຈັດສົ່ງ, ສ່ວນທີ່ເຫຼືອອີກ <strong className="font-black text-emerald-600 dark:text-emerald-400">{formatKip(remainingCodAmount)}</strong> ແມ່ນຈ່າຍເງິນສົດປາຍທາງຕອນຮັບເຄື່ອງ.
                  </div>
                )}

                {/* QR Code Container */}
                <div className="flex flex-col items-center text-center space-y-3">
                  <div
                    onClick={() => setIsQrFullscreen(true)}
                    className="relative p-2.5 bg-white rounded-3xl shadow-lg border-2 border-slate-200 dark:border-slate-700 cursor-zoom-in group active:scale-95 transition-transform"
                    title="ກົດເພື່ອເບິ່ງຮູບ QR ຂະໜາດໃຫຍ່ເຕັມຈໍ"
                  >
                    <img
                      src={
                        settings.bcelQrImage ||
                        'https://images.unsplash.com/photo-1595079672139-bf120d939a31?auto=format&fit=crop&w=600&q=80'
                      }
                      alt="Payment QR Code"
                      className="w-44 h-44 sm:w-52 sm:h-52 object-contain rounded-2xl group-hover:opacity-95 transition-opacity"
                    />

                    {/* Zoom Badge Overlay */}
                    <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-xl bg-black/75 hover:bg-black/90 text-white text-[11px] font-black flex items-center gap-1 shadow-md backdrop-blur-md transition-transform group-hover:scale-105 pointer-events-none">
                      <Maximize2 className="w-3 h-3 stroke-[2.5]" />
                      <span>ກົດຂະຫຍາຍ</span>
                    </div>
                  </div>

                  {/* Account Name & Account Number Card (Centered & Adjacent) */}
                  <div className="w-full max-w-[320px] sm:max-w-xs p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-xs space-y-2 text-center">
                    {/* ຊື່ບັນຊີ */}
                    <div className="flex items-center justify-center gap-1.5 text-xs sm:text-sm">
                      <span className="font-bold text-slate-500 dark:text-slate-400">ຊື່ບັນຊີ:</span>
                      <span className="font-black text-slate-900 dark:text-white">
                        {settings.bcelAccountName || settings.shopName}
                      </span>
                    </div>

                    {/* ເລກບັນຊີ */}
                    {settings.bcelAccountNumber && (
                      <div className="flex items-center justify-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ເລກບັນຊີ:</span>
                        <span className="font-mono font-black text-sm text-slate-900 dark:text-white">
                          {settings.bcelAccountNumber}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyAccount}
                          className="px-2 py-0.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-[11px] font-black text-teal-700 dark:text-teal-300 hover:bg-teal-100 flex items-center gap-1 cursor-pointer active:scale-90 transition-all shadow-2xs shrink-0"
                          title="ຄັດລອກເລກບັນຊີ"
                        >
                          {copiedAccount ? <Check className="w-3 h-3 text-emerald-600 stroke-[3]" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedAccount ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກ'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons: Expand Fullscreen & Download QR */}
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1 w-full max-w-sm">
                    <button
                      type="button"
                      onClick={() => setIsQrFullscreen(true)}
                      className="flex-1 min-w-[120px] h-10 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-teal-600/20 active:scale-95 transition-all cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>ຂະຫຍາຍເຕັມຈໍ</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadQr}
                      disabled={isDownloadingQr}
                      className="flex-1 min-w-[120px] h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Download className={`w-3.5 h-3.5 stroke-[2.5] ${isDownloadingQr ? 'animate-bounce' : ''}`} />
                      <span>{isDownloadingQr ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຮູບ QR'}</span>
                    </button>
                  </div>
                </div>

                {/* Slip Upload Area */}
                <div ref={slipSectionRef} className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2 scroll-mt-24">
                  <div className="flex items-center justify-between">
                    <label className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>
                        {paymentMethod === 'cod'
                          ? 'ແນບຮູບໃບໂອນຄ່າມັດຈຳ 20,000 ₭ (Slip)'
                          : 'ແນບຮູບໃບໂອນເງິນ (Slip)'}
                      </span>
                      <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-xs text-teal-700 dark:text-teal-300 font-bold">
                      ຢືນຢັນອໍເດີທັນທີ
                    </span>
                  </div>

                  {isSlipError && !slipImage && (
                    <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-300 text-xs font-bold flex items-center gap-2 animate-bounce shadow-xs">
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 stroke-[2.5]" />
                      <span>ກະລຸນາແນບຮູບໃບໂອນ (Slip) ບ່ອນນີ້</span>
                    </div>
                  )}

                  {slipImage ? (
                    <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border-2 border-emerald-500 shadow-md flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={slipImage}
                          alt="Payment Slip"
                          className="w-14 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                            <CheckCircle className="w-4 h-4 stroke-[2.5]" />
                            <span>ແນບສະລິບສຳເລັດແລ້ວ</span>
                          </span>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {paymentMethod === 'cod'
                              ? 'ສະລິບມັດຈຳພ້ອມຢືນຢັນອໍເດີ'
                              : 'ກົດຢືນຢັນການສັ່ງຊື້ໄດ້ເລີຍ'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSlipImage(null)}
                        className="px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-black text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>ປ່ຽນຮູບ</span>
                      </button>
                    </div>
                  ) : (
                    <label className={`flex flex-col items-center justify-center p-5 sm:p-6 border-2 border-dashed rounded-2xl cursor-pointer transition-all active:scale-[0.99] shadow-xs group ${
                      isSlipError
                        ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 ring-4 ring-rose-500/25 animate-pulse'
                        : 'border-teal-400 dark:border-teal-600 bg-white/70 dark:bg-slate-900/70 hover:bg-teal-50 dark:hover:bg-slate-800'
                    }`}>
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center mb-1.5 group-hover:scale-105 transition-transform ${
                        isSlipError
                          ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                          : 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                      }`}>
                        <Upload className="w-5 h-5 stroke-[2.3]" />
                      </div>
                      <span className={`text-xs sm:text-sm font-black ${
                        isSlipError ? 'text-rose-600 dark:text-rose-300' : 'text-teal-700 dark:text-teal-300'
                      }`}>
                        {paymentMethod === 'cod'
                          ? 'ກົດເພື່ອແນບຮູບໃບໂອນຄ່າມັດຈຳ (Slip 20,000 ₭)'
                          : 'ກົດເພື່ອເລືອກຮູບໃບໂອນເງິນ (Slip)'}
                      </span>
                      <span className="text-[11px] font-medium text-slate-400 mt-0.5">
                        ຮອງຮັບຮູບຖ່າຍຈາກກ້ອງ ຫຼື Gallery (JPG, PNG)
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleSlipChange}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* 3. Compact 1-line Delivery & Carrier Recap at Bottom */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-slate-800 dark:text-slate-200 truncate">
                    <span className="text-slate-400">ຈັດສົ່ງໂດຍ:</span> <strong className="text-teal-600 dark:text-teal-400 font-black">{shippingCarrier}</strong> · <span className="text-slate-400">ຫາ:</span> {customerName} ({customerPhone})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => goToStep(1)}
                  className="px-2 py-1 rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 text-[11px] font-black text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-slate-800 flex items-center gap-1 shrink-0 cursor-pointer shadow-2xs"
                  title="ແກ້ໄຂທີ່ຢູ່ ຫຼື ຂົນສົ່ງ"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>ແກ້ໄຂ</span>
                </button>
              </div>

              {/* 4. Order Breakdown */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                <div className="flex justify-between font-bold text-slate-600 dark:text-slate-300">
                  <span>ຍອດສິນຄ້າລວມ ({items.reduce((s, i) => s + i.quantity, 0)} ຊິ້ນ):</span>
                  <span className="font-mono font-black">{formatKip(totalAmount)}</span>
                </div>

                {paymentMethod === 'cod' && (
                  <>
                    <div className="flex justify-between font-black text-amber-600 dark:text-amber-400 pt-1 border-t border-slate-200/80 dark:border-slate-700/80">
                      <span>ໂອນມັດຈຳຕອນນີ້:</span>
                      <span className="font-mono text-sm">{formatKip(codDepositAmount)}</span>
                    </div>
                    <div className="flex justify-between font-black text-teal-700 dark:text-teal-300">
                      <span>ຈ່າຍເງິນສົດປາຍທາງ (ຕອນຮັບເຄື່ອງ):</span>
                      <span className="font-mono text-sm">{formatKip(remainingCodAmount)}</span>
                    </div>
                  </>
                )}

                <div className="flex justify-between font-black text-sm text-slate-900 dark:text-white pt-1.5 border-t border-slate-200 dark:border-slate-700">
                  <span>{paymentMethod === 'cod' ? 'ຍອດໂອນຕອນນີ້:' : 'ຍອດຊຳລະສຸດທິ:'}</span>
                  <span className="text-emerald-600 dark:text-emerald-400 text-lg font-black font-mono">
                    {formatKip(activeTransferAmount)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </form>
        </div>

        {/* Sticky Mobile/Desktop Bottom Navigation Bar (For Steps 2 and 3) */}
        {currentStep !== 1 && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shrink-0">
            <div className="max-w-3xl mx-auto w-full px-3.5 sm:px-6 py-3.5 flex items-center gap-2.5 sm:gap-3.5">
              {currentStep === 2 && (
                <>
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="px-4 sm:px-5 h-12 sm:h-14 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-750 active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
                    <span>ກັບຄືນ</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNextToStep3}
                    disabled={!shippingCarrier}
                    className={`flex-1 h-12 sm:h-14 rounded-xl sm:rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 transition-all shadow-md ${
                      shippingCarrier
                        ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 text-white shadow-emerald-500/25 active:scale-[0.98] cursor-pointer'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <span>{shippingCarrier ? 'ຕໍ່ໄປ: ການຊຳລະເງິນ' : 'ກະລຸນາເລືອກຂົນສົ່ງກ່ອນ'}</span>
                    <ArrowRight className="w-4.5 h-4.5 stroke-[2.5]" />
                  </button>
                </>
              )}

              {currentStep === 3 && (
                <div className="flex flex-col w-full">
                  {errorMessage && (
                    <div
                      onClick={() => {
                        if (!slipImage) {
                          slipSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }
                      }}
                      className="w-full mb-2.5 px-3.5 py-2 rounded-xl bg-rose-500/15 border-2 border-rose-500/40 text-rose-600 dark:text-rose-300 text-xs font-bold flex items-center justify-between gap-2 shadow-xs cursor-pointer animate-in slide-in-from-bottom-2"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 stroke-[2.5]" />
                        <span className="truncate">{errorMessage}</span>
                      </div>
                      <span className="text-[11px] font-black underline shrink-0 text-rose-600 dark:text-rose-300">
                        ກົດແນບຮູບ ↑
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-2.5 sm:gap-3.5 w-full">
                    <button
                      type="button"
                      onClick={() => goToStep(2)}
                      className="px-4 sm:px-5 h-12 sm:h-14 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-750 active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
                      <span>ກັບຄືນ</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleSubmit as any}
                      className="flex-1 h-12 sm:h-14 rounded-xl sm:rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-sm sm:text-base shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle className="w-5 h-5 stroke-[2.5]" />
                      <span>
                        {isSubmitting
                          ? 'ກຳລັງບັນທຶກອໍເດີ...'
                          : paymentMethod === 'cod'
                          ? `ຢືນຢັນອໍເດີ (ມັດຈຳ ${formatKip(codDepositAmount)})`
                          : `ຢືນຢັນການສັ່ງຊື້ (${formatKip(totalAmount)})`}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen QR Lightbox Modal (Truly Fullscreen & Spacious on Mobile) */}
      {isQrFullscreen && (
        <div
          className="fixed inset-0 z-[120] bg-slate-950 flex flex-col justify-between overflow-hidden animate-in fade-in duration-200 select-none sm:p-6 sm:items-center sm:justify-center sm:bg-slate-950/85 sm:backdrop-blur-xl"
          onClick={() => setIsQrFullscreen(false)}
        >
          <div
            className="relative w-full h-full sm:h-auto sm:max-h-[94vh] sm:max-w-lg bg-white dark:bg-slate-900 sm:rounded-[36px] shadow-2xl border-0 sm:border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-teal-700 via-teal-600 to-emerald-600 p-4 sm:p-5 text-white relative shrink-0 shadow-md">
              <button
                type="button"
                onClick={() => setIsQrFullscreen(false)}
                className="absolute top-4 right-4 w-11 h-11 rounded-2xl bg-white/20 hover:bg-white/30 text-white flex items-center justify-center backdrop-blur-md active:scale-90 transition-all cursor-pointer shadow-sm"
                title="ປິດ"
              >
                <X className="w-6 h-6 stroke-[2.5]" />
              </button>

              <div className="flex items-center gap-3 pr-14">
                <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white shrink-0 shadow-inner">
                  <QrCode className="w-7 h-7 stroke-[2.3]" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-black uppercase tracking-wider text-teal-100 flex items-center gap-1.5">
                    <span>
                      {paymentMethod === 'cod' ? 'COD Deposit / ໂອນມັດຈຳປາຍທາງ' : 'BCEL One / Banking QR'}
                    </span>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-white truncate drop-shadow-xs flex items-center gap-1.5 mt-0.5">
                    <span className="text-teal-200 text-xs sm:text-sm font-bold">ຊື່ບັນຊີ:</span>
                    <span>{settings.bcelAccountName || settings.shopName}</span>
                  </h3>
                </div>
              </div>

              {settings.bcelAccountNumber && (
                <div className="mt-3 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-black/25 backdrop-blur-md text-xs sm:text-sm font-mono font-bold text-white border border-white/20">
                  <span className="text-teal-200 font-sans font-bold">ເລກບັນຊີ:</span>
                  <span>{settings.bcelAccountNumber}</span>
                  <button
                    type="button"
                    onClick={handleCopyAccount}
                    className="ml-1 text-teal-200 hover:text-white font-black flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    {copiedAccount ? <Check className="w-4 h-4 text-emerald-300 stroke-[3]" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedAccount ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກ'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Scrollable / Centered Body with Large QR */}
            <div className="flex-1 p-4 sm:p-6 flex flex-col items-center justify-center text-center space-y-4 overflow-y-auto bg-slate-50/50 dark:bg-slate-900/50">
              {/* QR Image with Large Scanner Frame */}
              <div className="relative w-full max-w-[320px] sm:max-w-[360px] aspect-square p-3.5 bg-white rounded-3xl border-2 border-slate-200 dark:border-slate-700 shadow-xl flex items-center justify-center">
                {/* Scanner corner markers */}
                <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-teal-500 rounded-tl-xl pointer-events-none" />
                <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-teal-500 rounded-tr-xl pointer-events-none" />
                <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-teal-500 rounded-bl-xl pointer-events-none" />
                <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-teal-500 rounded-br-xl pointer-events-none" />

                <img
                  src={settings.bcelQrImage || 'https://images.unsplash.com/photo-1595079672139-bf120d939a31?auto=format&fit=crop&w=600&q=80'}
                  alt="Payment QR Code"
                  className="w-full h-full object-contain rounded-2xl"
                />
              </div>

              {/* Amount Box */}
              <div className="w-full max-w-[320px] sm:max-w-[360px] p-4 rounded-2xl bg-gradient-to-br from-emerald-50 via-teal-50/60 to-emerald-50 dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-emerald-950/40 border-2 border-emerald-500/40 dark:border-emerald-700/60 flex flex-col gap-2 shadow-md">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-left min-w-0">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 block">
                      {paymentMethod === 'cod' ? 'ຍອດໂອນຄ່າມັດຈຳ (Deposit)' : 'ຍອດເງິນທີ່ຕ້ອງຊຳລະ'}
                    </span>
                    <span
                      className={`text-2xl sm:text-3xl font-black font-mono tracking-tight truncate block ${
                        paymentMethod === 'cod'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {formatKip(activeTransferAmount)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyAmount}
                    className={`h-11 px-3.5 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 shrink-0 ${
                      copiedAmount
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {copiedAmount ? <Check className="w-4 h-4 stroke-[3]" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedAmount ? 'ຄັດລອກແລ້ວ!' : 'ຄັດລອກຍອດ'}</span>
                  </button>
                </div>

                {paymentMethod === 'cod' && (
                  <div className="pt-2 border-t border-emerald-200/60 dark:border-slate-700/80 flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-500 dark:text-slate-400">ຈ່າຍປາຍທາງຕອນຮັບເຄື່ອງ:</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 text-sm font-black">
                      {formatKip(remainingCodAmount)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="p-4 sm:p-5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-2.5 shadow-2xl">
              <button
                type="button"
                onClick={handleDownloadQr}
                disabled={isDownloadingQr}
                className="w-full h-14 sm:h-15 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-base sm:text-lg flex items-center justify-center gap-2.5 shadow-xl shadow-emerald-500/30 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
              >
                <Download className={`w-5 h-5 stroke-[2.5] ${isDownloadingQr ? 'animate-bounce' : ''}`} />
                <span>{isDownloadingQr ? 'ກຳລັງບັນທຶກຮູບ...' : 'ບັນທຶກຮູບ QR ພ້ອມຍອດເງິນ (Save)'}</span>
              </button>

              {/* Screenshot Guide */}
              <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 py-2.5 px-4 rounded-xl text-center">
                <Camera className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>ແຄັບໜ້າຈໍນີ້ (Screenshot) ໄປສະແກນໃນ BCEL One ໄດ້ເລີຍ</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
