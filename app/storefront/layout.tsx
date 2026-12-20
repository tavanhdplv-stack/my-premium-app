import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ຮ້ານຄ້າອອນລາຍ - ເລືອກຊື້ສິນຄ້າ',
  description: 'ເວັບແອັບສັ່ງຊື້ສິນຄ້າອອນລາຍສຳລັບລູກຄ້າ ເລືອກສິນຄ້າ ໃສ່ກະຕ່າ ໂອນຜ່ານ BCEL One ຫຼື ເກັບເງິນປາຍທາງ',
};

export default function StorefrontLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
