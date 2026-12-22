import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartLine, ReconciliationStatus } from "../types/product";
import type { ProductDetailDto } from "../types/product-api";
import { getProductById } from "../data/products";
import { lineId as buildLineId } from "../utils/format";
import {
  isValidIdrPrice,
  isValidQuantity,
  isValidStock,
  normalizeStoredIdrPrice,
} from "../utils/price";
import { fetchProductBySlug, isProductApiError } from "../api/product-api";
import {
  deriveLineProductIdentity,
  findVariantTargetCollisions,
  lineIdentityMatchesTarget,
  savedIdentityMatchesFetchedProduct,
} from "./cart-collision";
import { explicitResolutionRuntime } from "./cart-resolution";

export type { ReconciliationStatus };

export interface CartVariantSnapshot {
  variantId: string;
  size: string;
  color: string;
  stock: number;
}

export interface ProductSnapshot {
  /** Actual backend product ID from a validated backend API response. */
  productId: string;
  slug: string;
  name?: string;
  price: number;
  variants: CartVariantSnapshot[];
  fetchedAt: number;
}

export interface CartLineExtended extends CartLine {
  reconciliationStatus: ReconciliationStatus;
}

export type CheckoutBlockReason =
  | "product-unavailable"
  | "variant-unavailable"
  | "insufficient-stock"
  | "invalid-price"
  | "invalid-quantity"
  | "legacy-entry"
  | "ambiguous-entry"
  | "price-acknowledgment-required"
  | "network-error"
  | "invalid-response"
  | "backend-error";

export interface CheckoutBlockedItem {
  lineId: string;
  reason: CheckoutBlockReason;
  productName?: string;
  currentPrice?: number;
  previousPrice?: number;
  availableStock?: number;
  quantity?: number;
  requiresPriceAcknowledgment?: boolean;
  missingHistoricalPrice?: boolean;
  message?: string;
}

export interface CheckoutVerifiedLine {
  lineId: string;
  productName: string;
  currentPrice: number;
  previousPrice?: number;
  quantity: number;
  requiresPriceAcknowledgment: boolean;
  acknowledged: boolean;
  missingHistoricalPrice: boolean;
}

export interface RevalidationResult {
  success: boolean;
  allValid: boolean;
  blockedItems: CheckoutBlockedItem[];
  verifiedLines: CheckoutVerifiedLine[];
  cartRevision: number;
  cartFingerprint: string;
}

export const CART_LOCALSTORAGE_KEY = "rey-fashion-cart";
export const PRODUCT_SNAPSHOT_TTL_MS = 5 * 60 * 1000;

// ============ Internal in-memory product snapshot cache ============
// Backend-derived snapshots only. Never populated from the static catalog.
const productSnapshotCache = new Map<string, ProductSnapshot>();
let revalidationSequence = 0;

/**
 * Populate the in-memory backend product snapshot for a slug.
 * One fetchedAt timestamp per product snapshot; price and variants live together.
 * Prices are normalized through the canonical backend price parser.
 */
export function setProductVariantSnapshot(
  slug: string,
  snapshot: {
    productId: string;
    name?: string;
    price: unknown;
    variants: CartVariantSnapshot[];
  },
): void {
  if (typeof slug !== "string" || slug.length === 0) return;
  if (
    typeof snapshot.productId !== "string" ||
    snapshot.productId.length === 0 ||
    snapshot.productId === slug ||
    getProductById(snapshot.productId) !== undefined
  ) {
    return;
  }
  const normalizedPrice = normalizeStoredIdrPrice(snapshot.price);
  if (normalizedPrice === null) return;
  if (
    !Array.isArray(snapshot.variants) ||
    snapshot.variants.some(
      (variant) =>
        typeof variant.variantId !== "string" ||
        variant.variantId.length === 0 ||
        !isValidStock(variant.stock),
    )
  ) {
    return;
  }
  productSnapshotCache.set(slug, {
    productId: snapshot.productId,
    slug,
    name: snapshot.name,
    price: normalizedPrice,
    variants: snapshot.variants.map((variant) => ({ ...variant })),
    fetchedAt: Date.now(),
  });
}

function getFreshProductSnapshot(slug: string): ProductSnapshot | null {
  if (!slug) return null;
  const cached = productSnapshotCache.get(slug);
  if (!cached) return null;
  if (Date.now() - cached.fetchedAt >= PRODUCT_SNAPSHOT_TTL_MS) {
    return null;
  }
  return cached;
}

/** Returns the fresh snapshot for a slug (or null when missing/stale). */
export function getProductVariantSnapshot(slug: string): ProductSnapshot | null {
  return getFreshProductSnapshot(slug);
}

/** Clear the in-memory snapshot cache (primarily for tests). */
export function clearProductSnapshotCache(): void {
  productSnapshotCache.clear();
}

/**
 * A legacy line identity is verifiable only through the approved static
 * ID-to-slug mapping or a fresh backend-derived snapshot.
 */
function isLegacyLineIdentityVerifiable(line: CartLine): boolean {
  const staticProduct = getProductById(line.productId);
  if (staticProduct) {
    if (
      line.productSlug !== undefined &&
      line.productSlug !== staticProduct.slug
    ) {
      return false;
    }
    return true;
  }
  const identity = deriveLineProductIdentity(line);
  if (identity.state !== "established" || !identity.slug) return false;
  const snapshot = getFreshProductSnapshot(identity.slug);
  if (!snapshot) return false;
  if (
    identity.backendProductId &&
    identity.backendProductId !== snapshot.productId
  ) {
    return false;
  }
  return true;
}

/** Stable cart fingerprint used to detect cart changes during async work. */
export function getCartFingerprint(
  items: Array<CartLine | CartLineExtended>,
): string {
  const normalized = items
    .map((line) => ({
      id: line.id,
      productId: line.productId,
      productSlug: line.productSlug ?? null,
      variantId: line.variantId ?? null,
      size: line.size,
      color: line.color,
      quantity: line.quantity,
      reconciliationStatus:
        (line as CartLineExtended).reconciliationStatus ?? null,
      unitPriceAtAdd: line.unitPriceAtAdd ?? null,
    }))
    .sort((a, b) => {
      const byId = a.id.localeCompare(b.id);
      if (byId !== 0) return byId;
      return JSON.stringify(a).localeCompare(JSON.stringify(b));
    });
  return JSON.stringify(normalized);
}

// ============ Legacy migration (synchronous, idempotent) ============

const VALID_RECONCILIATION_STATUSES: ReadonlySet<string> = new Set([
  "legacy",
  "resolved",
  "ambiguous",
  "unresolved",
]);

function normalizeReconciliationStatus(
  rawStatus: unknown,
  variantId: string | undefined,
  productId: string | undefined,
  productSlug: string | undefined,
  size: string | undefined,
  color: string | undefined,
): ReconciliationStatus {
  if (typeof rawStatus === "string" && VALID_RECONCILIATION_STATUSES.has(rawStatus)) {
    if (rawStatus === "resolved" && (!variantId || !productSlug)) {
      return productId && size && color ? "legacy" : "unresolved";
    }
    return rawStatus as ReconciliationStatus;
  }
  if (variantId && productSlug) return "resolved";
  if (productId && size && color) return "legacy";
  return "unresolved";
}

/**
 * Normalize persisted entries without ever dropping them or clamping quantities.
 * Ambiguous status is preserved exactly and never auto-resolved.
 */
function migrateCart(rawItems: unknown[]): CartLineExtended[] {
  return rawItems.map((raw, index) => {
    const r =
      raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const productId = typeof r.productId === "string" ? r.productId : "";
    const size = typeof r.size === "string" ? r.size : "";
    const color = typeof r.color === "string" ? r.color : "";
    const variantId =
      typeof r.variantId === "string" && r.variantId.length > 0
        ? r.variantId
        : undefined;
    const productSlug =
      typeof r.productSlug === "string" && r.productSlug.length > 0
        ? r.productSlug
        : undefined;

    let id = typeof r.id === "string" && r.id.length > 0 ? r.id : undefined;
    if (!id) {
      if (variantId) id = variantId;
      else if (productId && size && color) id = buildLineId(productId, size, color);
      else id = `legacy-${index}`;
    }

    const reconciliationStatus = normalizeReconciliationStatus(
      r.reconciliationStatus,
      variantId,
      productId,
      productSlug,
      size,
      color,
    );
    const unitPriceAtAdd = normalizeStoredIdrPrice(r.unitPriceAtAdd) ?? undefined;

    return {
      ...(r as Partial<CartLine>),
      id,
      productId,
      size,
      color,
      quantity: r.quantity as number,
      variantId,
      productSlug,
      reconciliationStatus,
      unitPriceAtAdd,
    };
  });
}

// ============ Cart State ============

export interface ResolveAmbiguousSelection {
  productSlug: string;
  variantId: string;
  mergeExisting?: boolean;
}

export interface CartState {
  items: CartLineExtended[];
  /** Non-persisted revision incremented by every cart mutation. */
  cartRevision: number;
  // Checkout session state — in-memory only, never persisted.
  checkoutSessionId: number;
  checkoutSessionActive: boolean;
  checkoutSessionToken: string | null;
  acknowledgments: Record<string, number>; // lineId -> acknowledged backend price

  addItem: (
    productId: string,
    size: string,
    color: string,
    quantity?: number,
    variantId?: string,
    productSlug?: string,
  ) => boolean;
  removeItem: (lineId: string) => void;
  updateQuantity: (lineId: string, quantity: number) => boolean;
  updateVariant: (lineId: string, targetVariantId: string) => boolean;
  clearCart: () => void;

  /**
   * Explicit, user-authorized resolution of one ambiguous entry.
   * Automatic reconciliation paths must never call this action.
   */
  resolveAmbiguousLineExplicit: (
    lineId: string,
    selection: ResolveAmbiguousSelection,
    options?: { signal?: AbortSignal },
  ) => Promise<boolean>;

  // Checkout session lifecycle
  startCheckoutSession: (sessionToken?: string) => void;
  endCheckoutSession: (sessionToken?: string) => void;
  resetCheckoutSession: () => void;

  // Price acknowledgment
  acknowledgePrice: (lineId: string, price: number) => boolean;
  clearCheckoutAcknowledgment: (lineId?: string) => void;

  // Revalidation
  revalidateCheckoutStock: () => Promise<RevalidationResult>;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [] as CartLineExtended[],
      cartRevision: 0,
      checkoutSessionId: 0,
      checkoutSessionActive: false,
      checkoutSessionToken: null,
      acknowledgments: {},

      addItem: (productId, size, color, quantity = 1, variantId, productSlug) => {
        if (!isValidQuantity(quantity)) return false;
        const qty = quantity;

        if (variantId) {
          const slug = productSlug ?? productId;
          const snapshot = getFreshProductSnapshot(slug);
          if (!snapshot) return false;
          if (!isValidIdrPrice(snapshot.price)) return false;

          const variant = snapshot.variants.find(
            (candidate) => candidate.variantId === variantId,
          );
          if (!variant) return false;
          const effectiveSize = variant.size || size;
          const effectiveColor = variant.color || color;
          if (!isValidStock(variant.stock)) return false;
          if (variant.stock < qty) return false;

          const staticProduct = getProductById(productId);
          const identity = deriveLineProductIdentity({
            productId,
            productSlug: slug,
          });
          if (identity.state !== "established") return false;
          if (identity.slug !== snapshot.slug) return false;
          if (!staticProduct) {
            // Backend product IDs must match the validated backend identity.
            if (
              !identity.backendProductId ||
              identity.backendProductId !== snapshot.productId
            ) {
              return false;
            }
          }

          const items = get().items;
          const target = {
            productSlug: snapshot.slug,
            backendProductId: snapshot.productId,
            variantId,
            size: effectiveSize,
            color: effectiveColor,
          };

          // Evaluate every collision candidate before mutating anything.
          const collisions = findVariantTargetCollisions(
            items,
            undefined,
            target,
            { allowLegacyReconcile: true },
          );
          const blocks = collisions.filter(
            (collision) => collision.classification === "block",
          );
          if (blocks.length > 0) {
            const ambiguousIds = blocks
              .filter((collision) =>
                collision.reasons.includes("legacy-ambiguous"),
              )
              .map((collision) => collision.line.id);
            if (ambiguousIds.length > 0) {
              const ids = new Set(ambiguousIds);
              set((state) => ({
                items: state.items.map((item) =>
                  ids.has(item.id)
                    ? { ...item, reconciliationStatus: "ambiguous" as const }
                    : item,
                ),
                cartRevision: state.cartRevision + 1,
              }));
            }
            return false;
          }

          const variantMerge = collisions.find((collision) =>
            collision.reasons.includes("variant-id"),
          )?.line as CartLineExtended | undefined;
          const legacyMerge = collisions.find((collision) =>
            collision.reasons.includes("legacy-reconcile"),
          )?.line as CartLineExtended | undefined;

          if (variantMerge && !isValidQuantity(variantMerge.quantity)) {
            return false;
          }
          if (legacyMerge && !isValidQuantity(legacyMerge.quantity)) {
            return false;
          }
          const combinedQuantity =
            (variantMerge?.quantity ?? 0) +
            (legacyMerge?.quantity ?? 0) +
            qty;
          if (!isValidQuantity(combinedQuantity)) return false;
          if (combinedQuantity > variant.stock) return false;

          if (variantMerge) {
            const nextAcknowledgments = { ...get().acknowledgments };
            delete nextAcknowledgments[variantMerge.id];
            if (legacyMerge) delete nextAcknowledgments[legacyMerge.id];
            set((state) => ({
              items: state.items
                .filter(
                  (item) => !legacyMerge || item.id !== legacyMerge.id,
                )
                .map((item) =>
                  item.id === variantMerge.id
                    ? {
                        ...item,
                        size: effectiveSize,
                        color: effectiveColor,
                        productSlug: snapshot.slug,
                        quantity: combinedQuantity,
                        reconciliationStatus: "resolved" as const,
                      }
                    : item,
                ),
              acknowledgments: nextAcknowledgments,
              cartRevision: state.cartRevision + 1,
            }));
            return true;
          }

          if (legacyMerge) {
            // Exactly one matching legacy entry: reconcile/merge.
            const nextAcknowledgments = { ...get().acknowledgments };
            delete nextAcknowledgments[legacyMerge.id];
            delete nextAcknowledgments[variantId];
            set((state) => ({
              items: state.items.map((item) =>
                item.id === legacyMerge.id
                  ? {
                      ...item,
                      id: variantId,
                      productId,
                      size: effectiveSize,
                      color: effectiveColor,
                      quantity: combinedQuantity,
                      variantId,
                      productSlug: snapshot.slug,
                      reconciliationStatus: "resolved" as const,
                      unitPriceAtAdd: snapshot.price,
                    }
                  : item,
              ),
              acknowledgments: nextAcknowledgments,
              cartRevision: state.cartRevision + 1,
            }));
            return true;
          }

          // Zero collisions: create a new backend-identified entry.
          const newItem: CartLineExtended = {
            id: variantId,
            productId,
            size: effectiveSize,
            color: effectiveColor,
            quantity: qty,
            variantId,
            productSlug: snapshot.slug,
            reconciliationStatus: "resolved",
            unitPriceAtAdd: snapshot.price,
          };
          set((state) => ({
            items: [...state.items, newItem],
            cartRevision: state.cartRevision + 1,
          }));
          return true;
        }

        // Legacy path (no variantId): preserve compatibility, but static
        // catalog data is never authoritative for stock/size/color/price.
        const staticProduct = getProductById(productId);
        if (!staticProduct) return false;
        const identity = deriveLineProductIdentity({
          productId,
          productSlug: staticProduct.slug,
        });
        if (identity.state !== "established") return false;
        if (identity.slug !== staticProduct.slug) return false;

        const id = buildLineId(productId, size, color);
        const items = get().items;
        const target = {
          productSlug: staticProduct.slug,
          variantId: "",
          size,
          color,
        };
        const matches = items.filter((item) => {
          if (item.id === id) return true;
          if (item.size !== size || item.color !== color) return false;
          return lineIdentityMatchesTarget(
            deriveLineProductIdentity(item),
            target,
          );
        });

        if (matches.length > 0) {
          const existing = matches[0] as CartLineExtended;
          const mergeable =
            matches.length === 1 &&
            existing.id === id &&
            existing.reconciliationStatus === "legacy" &&
            !existing.variantId;
          if (!mergeable) return false;
          if (!isValidQuantity(existing.quantity)) return false;
          const newQuantity = existing.quantity + qty;
          if (!isValidQuantity(newQuantity)) return false;
          set((state) => ({
            items: state.items.map((item) =>
              item.id === id ? { ...item, quantity: newQuantity } : item,
            ),
            cartRevision: state.cartRevision + 1,
          }));
          return true;
        }

        const legacyItem: CartLineExtended = {
          id,
          productId,
          size,
          color,
          quantity: qty,
          productSlug: staticProduct.slug,
          reconciliationStatus: "legacy",
          unitPriceAtAdd: undefined,
        };
        set((state) => ({
          items: [...state.items, legacyItem],
          cartRevision: state.cartRevision + 1,
        }));
        return true;
      },

      removeItem: (id) => {
        const state = get();
        if (!state.items.some((item) => item.id === id)) return;
        const nextAcknowledgments = { ...state.acknowledgments };
        delete nextAcknowledgments[id];
        set({
          items: state.items.filter((item) => item.id !== id),
          acknowledgments: nextAcknowledgments,
          cartRevision: state.cartRevision + 1,
        });
      },

      updateQuantity: (id, quantity) => {
        if (!isValidQuantity(quantity)) return false;

        const items = get().items;
        const line = items.find((item) => item.id === id);
        if (!line) return false;
        if (line.reconciliationStatus === "ambiguous") return false;

        if (line.variantId) {
          if (line.reconciliationStatus !== "resolved") return false;
          const snapshot = getFreshProductSnapshot(
            line.productSlug ?? line.productId,
          );
          if (!snapshot) return false;
          if (!isValidIdrPrice(snapshot.price)) return false;

          const variant = snapshot.variants.find(
            (candidate) => candidate.variantId === line.variantId,
          );
          if (!variant) return false;
          if (line.size !== variant.size || line.color !== variant.color) {
            return false;
          }
          const identity = deriveLineProductIdentity(line);
          if (
            identity.state !== "established" ||
            !lineIdentityMatchesTarget(identity, {
              productSlug: snapshot.slug,
              backendProductId: snapshot.productId,
              variantId: line.variantId,
              size: variant.size,
              color: variant.color,
            })
          ) {
            return false;
          }
          if (!isValidStock(variant.stock)) return false;
          if (quantity > variant.stock) return false;

          set((state) => ({
            items: state.items.map((item) =>
              item.id === id ? { ...item, quantity } : item,
            ),
            cartRevision: state.cartRevision + 1,
          }));
          return true;
        }

        // Legacy entries: validate the quantity, never clamp; static catalog
        // stock is not treated as authoritative availability. Increasing an
        // unverifiable/orphaned line is blocked; decrement and removal remain
        // available for recovery.
        if (quantity > line.quantity && !isLegacyLineIdentityVerifiable(line)) {
          return false;
        }
        set((state) => ({
          items: state.items.map((item) =>
            item.id === id ? { ...item, quantity } : item,
          ),
          cartRevision: state.cartRevision + 1,
        }));
        return true;
      },

      updateVariant: (id, targetVariantId) => {
        if (typeof targetVariantId !== "string" || targetVariantId.length === 0) {
          return false;
        }

        const state = get();
        const items = state.items;
        const line = items.find((item) => item.id === id);
        if (!line) return false;
        if (!line.variantId || line.reconciliationStatus !== "resolved") {
          return false;
        }
        if (!isValidQuantity(line.quantity)) return false;

        const snapshot = getFreshProductSnapshot(
          line.productSlug ?? line.productId,
        );
        if (!snapshot) return false;
        if (!isValidIdrPrice(snapshot.price)) return false;

        const destination = snapshot.variants.find(
          (candidate) => candidate.variantId === targetVariantId,
        );
        if (!destination) return false;
        if (!isValidStock(destination.stock)) return false;
        if (destination.stock < line.quantity) return false;

        const lineIdentity = deriveLineProductIdentity(line);
        if (lineIdentity.state !== "established") return false;
        if (
          !lineIdentityMatchesTarget(lineIdentity, {
            productSlug: snapshot.slug,
            backendProductId: snapshot.productId,
            variantId: line.variantId,
            size: line.size,
            color: line.color,
          })
        ) {
          return false;
        }
        const currentVariant = snapshot.variants.find(
          (candidate) => candidate.variantId === line.variantId,
        );
        if (
          !currentVariant ||
          currentVariant.size !== line.size ||
          currentVariant.color !== line.color
        ) {
          return false;
        }
        if (line.variantId === targetVariantId) return true;

        const collisions = findVariantTargetCollisions(items, line.id, {
          productSlug: snapshot.slug,
          backendProductId: snapshot.productId,
          variantId: destination.variantId,
          size: destination.size,
          color: destination.color,
        });
        if (collisions.some((collision) => collision.classification === "block")) {
          return false;
        }
        if (collisions.length > 1) return false;
        const collision = collisions[0];
        const conflict = collision?.line as CartLineExtended | undefined;

        const nextAcknowledgments = { ...state.acknowledgments };
        delete nextAcknowledgments[line.id];
        delete nextAcknowledgments[targetVariantId];

        if (conflict) {
          if (conflict.reconciliationStatus !== "resolved") return false;
          if (!isValidQuantity(conflict.quantity)) return false;
          const combinedQuantity = conflict.quantity + line.quantity;
          if (
            !isValidQuantity(combinedQuantity) ||
            combinedQuantity > destination.stock
          ) {
            return false;
          }
          delete nextAcknowledgments[conflict.id];
          set({
            items: items
              .filter((item) => item.id !== line.id)
              .map((item) =>
                item.id === conflict.id
                  ? {
                      ...item,
                      size: destination.size,
                      color: destination.color,
                      productSlug: snapshot.slug,
                      quantity: combinedQuantity,
                      unitPriceAtAdd:
                        conflict.unitPriceAtAdd !== undefined &&
                        conflict.unitPriceAtAdd === line.unitPriceAtAdd
                          ? conflict.unitPriceAtAdd
                          : undefined,
                    }
                  : item,
              ),
            acknowledgments: nextAcknowledgments,
            cartRevision: state.cartRevision + 1,
          });
          return true;
        }

        set({
          items: items.map((item) =>
            item.id === line.id
              ? {
                  ...item,
                  id: destination.variantId,
                  variantId: destination.variantId,
                  size: destination.size,
                  color: destination.color,
                  productSlug: snapshot.slug,
                }
              : item,
          ),
          acknowledgments: nextAcknowledgments,
          cartRevision: state.cartRevision + 1,
        });
        return true;
      },

      clearCart: () =>
        set((state) => ({
          items: [],
          acknowledgments: {},
          cartRevision: state.cartRevision + 1,
        })),

      resolveAmbiguousLineExplicit: (lineId, selection, options) =>
        explicitResolutionRuntime.run(lineId, selection, options, {
          get,
          set,
          fingerprint: getCartFingerprint,
        }),

      startCheckoutSession: (sessionToken) => {
        const state = get();
        if (
          state.checkoutSessionActive &&
          (sessionToken === undefined ||
            state.checkoutSessionToken === sessionToken)
        ) {
          return;
        }
        set({
          checkoutSessionActive: true,
          checkoutSessionId: state.checkoutSessionId + 1,
          checkoutSessionToken: sessionToken ?? null,
          acknowledgments: {},
        });
      },

      endCheckoutSession: (sessionToken) => {
        const state = get();
        if (
          sessionToken !== undefined &&
          state.checkoutSessionToken !== sessionToken
        ) {
          return;
        }
        if (
          !state.checkoutSessionActive &&
          Object.keys(state.acknowledgments).length === 0
        ) {
          return;
        }
        set({
          checkoutSessionActive: false,
          checkoutSessionToken: null,
          acknowledgments: {},
        });
      },

      resetCheckoutSession: () => {
        const state = get();
        set({
          checkoutSessionActive: true,
          checkoutSessionId: state.checkoutSessionId + 1,
          checkoutSessionToken: null,
          acknowledgments: {},
        });
      },

      acknowledgePrice: (id, price) => {
        if (!isValidIdrPrice(price)) return false;
        const line = get().items.find((item) => item.id === id);
        if (!line) return false;
        set((state) => ({
          acknowledgments: { ...state.acknowledgments, [id]: price },
        }));
        return true;
      },

      clearCheckoutAcknowledgment: (id) => {
        const state = get();
        if (id === undefined) {
          if (Object.keys(state.acknowledgments).length === 0) return;
          set({ acknowledgments: {} });
          return;
        }
        if (!(id in state.acknowledgments)) return;
        const next = { ...state.acknowledgments };
        delete next[id];
        set({ acknowledgments: next });
      },

      revalidateCheckoutStock: async () => {
        const requestId = ++revalidationSequence;
        const {
          items,
          acknowledgments,
          cartRevision: startRevision,
        } = get();
        const startFingerprint = getCartFingerprint(items);
        const blockedItems: CheckoutBlockedItem[] = [];
        const verifiedLines: CheckoutVerifiedLine[] = [];
        const invalidatedIds: string[] = [];

        for (const line of items) {
          const lineIdent = line.id;
          const productLabel = line.productSlug ?? line.productId;

          if (line.reconciliationStatus === "ambiguous") {
            blockedItems.push({
              lineId: lineIdent,
              reason: "ambiguous-entry",
              productName: productLabel,
              quantity: line.quantity,
            });
            continue;
          }

          if (
            !line.variantId ||
            !line.productSlug ||
            line.reconciliationStatus !== "resolved"
          ) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "legacy-entry",
              productName: productLabel,
              quantity: line.quantity,
            });
            continue;
          }

          if (!isValidQuantity(line.quantity)) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "invalid-quantity",
              productName: productLabel,
              quantity: line.quantity,
            });
            continue;
          }

          const savedIdentity = deriveLineProductIdentity(line);
          if (savedIdentity.state !== "established") {
            blockedItems.push({
              lineId: lineIdent,
              reason: "invalid-response",
              productName: productLabel,
              quantity: line.quantity,
              message: "The saved cart line identity is invalid.",
            });
            continue;
          }

          let product: ProductDetailDto["data"]["product"] | null = null;
          let fetchFailure: CheckoutBlockedItem | null = null;
          try {
            const result = await fetchProductBySlug(line.productSlug);
            if (result && result.success && result.data?.product) {
              product = result.data.product;
            } else {
              fetchFailure = {
                lineId: lineIdent,
                reason: "invalid-response",
                productName: productLabel,
                quantity: line.quantity,
                message: "The product response was malformed.",
              };
            }
          } catch (err) {
            let reason: CheckoutBlockReason = "backend-error";
            let message = "Unable to verify this item with the backend.";
            if (isProductApiError(err)) {
              message = err.message;
              if (err.status === 404 || err.code === "PRODUCT_NOT_FOUND") {
                reason = "product-unavailable";
              } else if (err.code === "NETWORK_ERROR" || err.status === 0) {
                reason = "network-error";
              } else if (err.code === "INVALID_PRODUCT_PRICE") {
                reason = "invalid-price";
              } else if (err.code === "INVALID_PRODUCT_RESPONSE") {
                reason = "invalid-response";
              }
            }
            fetchFailure = {
              lineId: lineIdent,
              reason,
              productName: productLabel,
              quantity: line.quantity,
              message,
            };
          }

          if (fetchFailure) {
            blockedItems.push(fetchFailure);
            continue;
          }
          if (!product) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "invalid-response",
              productName: productLabel,
              quantity: line.quantity,
            });
            continue;
          }
          if (!savedIdentityMatchesFetchedProduct(savedIdentity, product)) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "invalid-response",
              productName: productLabel,
              quantity: line.quantity,
              message: "The backend returned a different product.",
            });
            continue;
          }

          const productName = product.name;
          const variants = product.variants ?? [];
          const variant = variants.find(
            (candidate) => candidate.id === line.variantId,
          );
          if (!variant) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "variant-unavailable",
              productName,
              quantity: line.quantity,
            });
            continue;
          }
          if (variant.size !== line.size || variant.color !== line.color) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "invalid-response",
              productName,
              quantity: line.quantity,
              message: "The saved variant details do not match the backend.",
            });
            continue;
          }

          if (!isValidStock(variant.stock)) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "insufficient-stock",
              productName,
              availableStock: 0,
              quantity: line.quantity,
            });
            continue;
          }
          if (variant.stock < line.quantity) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "insufficient-stock",
              productName,
              availableStock: variant.stock,
              quantity: line.quantity,
            });
            continue;
          }

          if (!isValidIdrPrice(product.price)) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "invalid-price",
              productName,
              quantity: line.quantity,
            });
            continue;
          }

          const currentPrice = product.price;
          const previousPrice =
            typeof line.unitPriceAtAdd === "number" &&
            isValidIdrPrice(line.unitPriceAtAdd)
              ? line.unitPriceAtAdd
              : undefined;
          const missingHistoricalPrice = previousPrice === undefined;
          const priceChanged =
            previousPrice !== undefined && previousPrice !== currentPrice;
          const requiresAcknowledgment =
            missingHistoricalPrice || priceChanged;

          const acknowledgedPrice = acknowledgments[lineIdent];
          let acknowledged = acknowledgedPrice === currentPrice;
          if (
            acknowledgedPrice !== undefined &&
            acknowledgedPrice !== currentPrice
          ) {
            invalidatedIds.push(lineIdent);
            acknowledged = false;
          }

          if (requiresAcknowledgment && !acknowledged) {
            blockedItems.push({
              lineId: lineIdent,
              reason: "price-acknowledgment-required",
              productName,
              currentPrice,
              previousPrice,
              requiresPriceAcknowledgment: true,
              missingHistoricalPrice,
              quantity: line.quantity,
            });
            verifiedLines.push({
              lineId: lineIdent,
              productName,
              currentPrice,
              previousPrice,
              quantity: line.quantity,
              requiresPriceAcknowledgment: true,
              acknowledged: false,
              missingHistoricalPrice,
            });
            continue;
          }

          verifiedLines.push({
            lineId: lineIdent,
            productName,
            currentPrice,
            previousPrice,
            quantity: line.quantity,
            requiresPriceAcknowledgment: requiresAcknowledgment,
            acknowledged,
            missingHistoricalPrice,
          });
        }

        if (
          invalidatedIds.length > 0 &&
          requestId === revalidationSequence
        ) {
          set((state) => {
            const next = { ...state.acknowledgments };
            for (const id of invalidatedIds) {
              delete next[id];
            }
            return { acknowledgments: next };
          });
        }

        const allValid = blockedItems.length === 0;
        return {
          success: allValid,
          allValid,
          blockedItems,
          verifiedLines,
          cartRevision: startRevision,
          cartFingerprint: startFingerprint,
        };
      },
    }),

    {
      name: CART_LOCALSTORAGE_KEY,
      version: 1,
      partialize: (state) => ({ items: state.items }),
      migrate: (persistedState) => persistedState,
      merge: (persisted, current) => {
        const persistedState = persisted as
          | { items?: unknown }
          | unknown[]
          | undefined;
        const rawItems = Array.isArray(persistedState)
          ? persistedState
          : Array.isArray(
                (persistedState as { items?: unknown } | undefined)?.items,
              )
            ? ((persistedState as { items: unknown[] }).items)
            : [];
        return {
          ...current,
          items: migrateCart(rawItems),
          cartRevision: current.cartRevision + 1,
        };
      },
    },
  ),
);

export const useCartCount = (): number =>
  useCartStore((state) =>
    state.items.reduce(
      (total, item) =>
        total + (isValidQuantity(item.quantity) ? item.quantity : 0),
      0,
    ),
  );
