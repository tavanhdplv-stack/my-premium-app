import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'ຈັດການຮ້ານຄ້າ - Namfon Shop',
  description: 'ແອັບຈັດການຮ້ານຄ້າອອນລາຍ ສິນຄ້າ, ລາຄາ, ອໍເດີ ແລະ ບິນໂອນເງິນ BCEL One',
  manifest: '/manifest-shop.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'ຮ້ານຄ້າອອນລາຍ',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#0D9488',
};

export default function ShopManagerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <link rel="manifest" href="/manifest-shop.json" />
      <link rel="apple-touch-icon" href="/shop-icon.png" />
      {children}
    </>
  );
}
