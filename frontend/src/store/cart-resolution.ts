import { fetchProductBySlug } from "../api/product-api";
import type { ProductDetailDto } from "../types/product-api";
import type { CartLine } from "../types/product";
import { isValidIdrPrice, isValidQuantity, isValidStock } from "../utils/price";
import {
  deriveLineProductIdentity,
  findVariantTargetCollisions,
  savedIdentityMatchesFetchedProduct,
} from "./cart-collision";
import type {
  CartLineExtended,
  ResolveAmbiguousSelection,
} from "./cart-store";

export interface ResolutionDeps {
  get: () => {
    items: CartLineExtended[];
    cartRevision: number;
    acknowledgments: Record<string, number>;
  };
  set: (next: {
    items: CartLineExtended[];
    acknowledgments: Record<string, number>;
    cartRevision: number;
  }) => void;
  fingerprint: (items: Array<CartLine | CartLineExtended>) => string;
}

const lineGenerations = new Map<string, number>();
const lineControllers = new Map<string, AbortController>();

function acknowledgmentFingerprint(acks: Record<string, number>): string {
  return JSON.stringify(
    Object.entries(acks).sort(([a], [b]) => a.localeCompare(b)),
  );
}

function sameSavedLine(a: CartLineExtended, b: CartLineExtended): boolean {
  return (
    a.id === b.id &&
    a.productId === b.productId &&
    a.productSlug === b.productSlug &&
    a.variantId === b.variantId &&
    a.size === b.size &&
    a.color === b.color &&
    a.quantity === b.quantity &&
    a.reconciliationStatus === b.reconciliationStatus &&
    a.unitPriceAtAdd === b.unitPriceAtAdd
  );
}

async function resolveAmbiguousLine(
  lineId: string,
  selection: ResolveAmbiguousSelection,
  options: { signal?: AbortSignal } | undefined,
  deps: ResolutionDeps,
): Promise<boolean> {
  const productSlug = selection?.productSlug;
  const variantId = selection?.variantId;
  if (
    typeof lineId !== "string" ||
    lineId.length === 0 ||
    typeof productSlug !== "string" ||
    productSlug.length === 0 ||
    typeof variantId !== "string" ||
    variantId.length === 0
  ) {
    return false;
  }

  const callerSignal = options?.signal;
  if (callerSignal?.aborted) return false;

  const startState = deps.get();
  const startRevision = startState.cartRevision;
  const startFingerprint = deps.fingerprint(startState.items);
  const startAcks = acknowledgmentFingerprint(startState.acknowledgments);
  const originalLine = startState.items.find((item) => item.id === lineId);
  if (
    !originalLine ||
    originalLine.reconciliationStatus !== "ambiguous" ||
    !isValidQuantity(originalLine.quantity)
  ) {
    return false;
  }

  const savedIdentity = deriveLineProductIdentity(originalLine);
  if (savedIdentity.state !== "established") return false;
  if (savedIdentity.slug && savedIdentity.slug !== productSlug) return false;
  if (!savedIdentity.slug && !savedIdentity.backendProductId) return false;

  const previousController = lineControllers.get(lineId);
  previousController?.abort();
  const generation = (lineGenerations.get(lineId) ?? 0) + 1;
  lineGenerations.set(lineId, generation);
  const internalController = new AbortController();
  lineControllers.set(lineId, internalController);
  const onCallerAbort = () => internalController.abort();
  callerSignal?.addEventListener("abort", onCallerAbort, { once: true });

  const isCurrent = () =>
    !callerSignal?.aborted &&
    !internalController.signal.aborted &&
    lineGenerations.get(lineId) === generation;

  try {
    let product: ProductDetailDto["data"]["product"];
    try {
      const result = await fetchProductBySlug(productSlug, {
        signal: internalController.signal,
      });
      if (!result.success || !result.data?.product) return false;
      product = result.data.product;
    } catch {
      return false;
    }

    if (!isCurrent()) return false;
    if (product.slug !== productSlug) return false;
    if (!savedIdentityMatchesFetchedProduct(savedIdentity, product)) {
      return false;
    }
    if (!isValidIdrPrice(product.price)) return false;
    const variant = (product.variants ?? []).find(
      (candidate) => candidate.id === variantId,
    );
    if (!variant) return false;
    if (!isValidStock(variant.stock)) return false;
    if (variant.stock < originalLine.quantity) return false;

    const currentState = deps.get();
    if (!isCurrent()) return false;
    if (currentState.cartRevision !== startRevision) return false;
    if (deps.fingerprint(currentState.items) !== startFingerprint) return false;
    if (
      acknowledgmentFingerprint(currentState.acknowledgments) !== startAcks
    ) {
      return false;
    }
    const currentLine = currentState.items.find((item) => item.id === lineId);
    if (
      !currentLine ||
      currentLine.reconciliationStatus !== "ambiguous" ||
      !sameSavedLine(currentLine, originalLine)
    ) {
      return false;
    }

    const items = currentState.items;
    const collisions = findVariantTargetCollisions(items, lineId, {
      productSlug: product.slug,
      backendProductId: product.id,
      variantId,
      size: variant.size,
      color: variant.color,
    });
    if (collisions.some((collision) => collision.classification === "block")) {
      return false;
    }
    if (collisions.length > 1) return false;
    const collision = collisions[0];
    if (collision && selection.mergeExisting !== true) return false;

    if (collision) {
      const collisionLine = collision.line as CartLineExtended;
      if (collisionLine.reconciliationStatus !== "resolved") return false;
      if (!isValidQuantity(collisionLine.quantity)) return false;
      const combinedQuantity = collisionLine.quantity + currentLine.quantity;
      if (
        !isValidQuantity(combinedQuantity) ||
        combinedQuantity > variant.stock
      ) {
        return false;
      }
      const nextAcknowledgments = { ...currentState.acknowledgments };
      delete nextAcknowledgments[lineId];
      delete nextAcknowledgments[collisionLine.id];
      delete nextAcknowledgments[variantId];
      const resolvedCollision: CartLineExtended = {
        ...collisionLine,
        productId: product.id,
        productSlug: product.slug,
        variantId,
        size: variant.size,
        color: variant.color,
        quantity: combinedQuantity,
        reconciliationStatus: "resolved",
        unitPriceAtAdd: undefined,
      };
      const nextItems = items
        .filter((item) => item.id !== lineId)
        .map((item) =>
          item.id === collisionLine.id ? resolvedCollision : item,
        );
      if (!isCurrent()) return false;
      deps.set({
        items: nextItems,
        acknowledgments: nextAcknowledgments,
        cartRevision: currentState.cartRevision + 1,
      });
      return true;
    }

    const resolvedLine: CartLineExtended = {
      ...currentLine,
      id: variantId,
      productId: product.id,
      productSlug: product.slug,
      variantId,
      size: variant.size,
      color: variant.color,
      reconciliationStatus: "resolved",
      unitPriceAtAdd: undefined,
    };
    const nextAcknowledgments = { ...currentState.acknowledgments };
    delete nextAcknowledgments[lineId];
    delete nextAcknowledgments[variantId];
    const nextItems = items.map((item) =>
      item.id === lineId ? resolvedLine : item,
    );
    if (!isCurrent()) return false;
    deps.set({
      items: nextItems,
      acknowledgments: nextAcknowledgments,
      cartRevision: currentState.cartRevision + 1,
    });
    return true;
  } finally {
    callerSignal?.removeEventListener("abort", onCallerAbort);
    if (lineControllers.get(lineId) === internalController) {
      lineControllers.delete(lineId);
    }
  }
}

export const explicitResolutionRuntime = {
  run: resolveAmbiguousLine,
};
