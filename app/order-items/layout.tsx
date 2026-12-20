import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ເພີ່ມລາຍການສິນຄ້າ',
  robots: {
    index: false,
    follow: false,
  },
};

export default function OrderItemsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
