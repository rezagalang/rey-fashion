export const FREE_SHIPPING_THRESHOLD = 750000;
export const SHIPPING_FEE = 25000;

export const formatPrice = (price: number): string =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(price);

export const getShippingFee = (subtotal: number): number => {
  if (subtotal <= 0) return 0;
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
};

export const lineId = (productId: string, size: string, color: string): string =>
  `${productId}::${size}::${color}`;
