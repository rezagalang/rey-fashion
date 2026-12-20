import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartLine } from "../types/product";
import { getProductById } from "../data/products";
import { lineId } from "../utils/format";

interface CartState {
  items: CartLine[];
  addItem: (productId: string, size: string, color: string, quantity?: number) => boolean;
  removeItem: (lineId: string) => void;
  updateQuantity: (lineId: string, quantity: number) => void;
  updateVariant: (lineId: string, size: string, color: string) => boolean;
  clearCart: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],

      addItem: (productId, size, color, quantity = 1) => {
        const product = getProductById(productId);
        if (!product || product.stock <= 0) return false;
        if (!product.availableSizes.includes(size)) return false;
        if (!product.availableColors.includes(color)) return false;

        const items = get().items;
        const id = lineId(productId, size, color);
        const existing = items.find((item) => item.id === id);
        const currentQuantity = existing?.quantity ?? 0;
        if (currentQuantity >= product.stock) return false;

        const nextQuantity = Math.min(currentQuantity + quantity, product.stock);
        if (existing) {
          set({
            items: items.map((item) =>
              item.id === id ? { ...item, quantity: nextQuantity } : item,
            ),
          });
        } else {
          set({
            items: [
              ...items,
              {
                id,
                productId,
                size,
                color,
                quantity: Math.min(Math.max(quantity, 1), product.stock),
              },
            ],
          });
        }
        return true;
      },

      removeItem: (id) =>
        set({ items: get().items.filter((item) => item.id !== id) }),

      updateQuantity: (id, quantity) => {
        const line = get().items.find((item) => item.id === id);
        if (!line) return;
        const product = getProductById(line.productId);
        if (!product) return;
        const next = Math.min(Math.max(quantity, 1), Math.max(product.stock, 1));
        set({
          items: get().items.map((item) =>
            item.id === id ? { ...item, quantity: next } : item,
          ),
        });
      },

      updateVariant: (id, size, color) => {
        const items = get().items;
        const line = items.find((item) => item.id === id);
        if (!line) return false;
        const product = getProductById(line.productId);
        if (!product) return false;
        if (!product.availableSizes.includes(size)) return false;
        if (!product.availableColors.includes(color)) return false;
        if (line.size === size && line.color === color) return true;

        const nextId = lineId(line.productId, size, color);
        const conflict = items.find((item) => item.id === nextId);
        if (conflict) {
          const mergedQuantity = Math.min(conflict.quantity + line.quantity, product.stock);
          set({
            items: items
              .filter((item) => item.id !== id)
              .map((item) =>
                item.id === nextId ? { ...item, quantity: mergedQuantity } : item,
              ),
          });
        } else {
          set({
            items: items.map((item) =>
              item.id === id ? { ...item, id: nextId, size, color } : item,
            ),
          });
        }
        return true;
      },

      clearCart: () => set({ items: [] }),
    }),
    { name: "rey-fashion-cart", version: 1 },
  ),
);

export const useCartCount = (): number =>
  useCartStore((state) =>
    state.items.reduce((total, item) => total + item.quantity, 0),
  );
