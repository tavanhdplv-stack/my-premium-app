import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ຕື່ມຂໍ້ມູນຈັດສົ່ງສິນຄ້າ',
  robots: {
    index: false,
    follow: false,
  },
};

export default function ShippingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
