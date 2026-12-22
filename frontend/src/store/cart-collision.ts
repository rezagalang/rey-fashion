import type { CartLine } from "../types/product";
import { getProductById } from "../data/products";

export type LineProductIdentity =
  | {
      state: "established";
      slug?: string;
      backendProductId?: string;
    }
  | { state: "unknown" | "conflict" };

export interface VariantTarget {
  productSlug: string;
  backendProductId?: string;
  variantId: string;
  size: string;
  color: string;
}

export interface VariantTargetCollision {
  line: CartLine;
  classification: "block" | "merge-required";
  reasons: string[];
}

export interface VariantCollisionPolicy {
  /**
   * Allow exactly one non-resolved legacy line to be reconciled into the
   * target. Explicit resolution never enables this.
   */
  allowLegacyReconcile?: boolean;
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** Derive identity without ever comparing a legacy static ID to a backend UUID. */
export function deriveLineProductIdentity(
  line: Pick<CartLine, "productId" | "productSlug">,
): LineProductIdentity {
  const { productId, productSlug } = line;
  if (productId !== undefined && !nonEmptyString(productId)) {
    return { state: "conflict" };
  }
  if (productSlug !== undefined && !nonEmptyString(productSlug)) {
    return { state: "conflict" };
  }

  const staticProduct = nonEmptyString(productId)
    ? getProductById(productId)
    : undefined;
  if (staticProduct) {
    if (nonEmptyString(productSlug) && productSlug !== staticProduct.slug) {
      return { state: "conflict" };
    }
    return { state: "established", slug: staticProduct.slug };
  }

  if (nonEmptyString(productSlug)) {
    return {
      state: "established",
      slug: productSlug,
      ...(nonEmptyString(productId) && productId !== productSlug
        ? { backendProductId: productId }
        : {}),
    };
  }

  if (nonEmptyString(productId)) {
    return {
      state: "established",
      backendProductId: productId,
    };
  }

  return { state: "unknown" };
}

export function lineIdentityMatchesTarget(
  identity: LineProductIdentity,
  target: VariantTarget,
): boolean {
  if (identity.state !== "established") return false;
  if (identity.slug && identity.slug !== target.productSlug) return false;
  if (
    identity.backendProductId &&
    target.backendProductId &&
    identity.backendProductId !== target.backendProductId
  ) {
    return false;
  }
  if (identity.slug) return true;
  return Boolean(
    identity.backendProductId &&
      target.backendProductId &&
      identity.backendProductId === target.backendProductId,
  );
}

export function savedIdentityMatchesFetchedProduct(
  identity: LineProductIdentity,
  product: { id: string; slug: string },
): boolean {
  if (identity.state !== "established") return false;
  if (!identity.slug && !identity.backendProductId) return false;
  if (identity.slug && identity.slug !== product.slug) return false;
  if (
    identity.backendProductId &&
    identity.backendProductId !== product.id
  ) {
    return false;
  }
  return true;
}

/**
 * Detect target collisions. Non-resolved entries are matched semantically
 * regardless of any stale/unverified variantId. Resolved entries match only
 * by exact variant UUID or line ID.
 *
 * Precedence:
 * 1. Resolved exact variant match is a merge candidate, but only when its
 *    product identity is established and matches the target. The natural
 *    `id === variantId` case is not treated as a line-ID collision.
 * 2. Resolved conflicting identity blocks.
 * 3. A different line whose ID equals the target variant ID blocks.
 * 4. Unresolved/ambiguous semantic matches always block.
 * 5. Exactly one legacy semantic match may reconcile when the policy allows;
 *    multiple legacy candidates block as ambiguous.
 * 6. Duplicate merge candidates fail closed.
 */
export function findVariantTargetCollisions(
  items: CartLine[],
  excludeLineId: string | undefined,
  target: VariantTarget,
  policy: VariantCollisionPolicy = {},
): VariantTargetCollision[] {
  const collisions: VariantTargetCollision[] = [];
  const variantMerges: VariantTargetCollision[] = [];
  const legacyReconciles: VariantTargetCollision[] = [];

  for (const item of items) {
    if (excludeLineId !== undefined && item.id === excludeLineId) continue;
    const legacyStatus = item.reconciliationStatus;
    const isResolved = legacyStatus === "resolved";

    if (isResolved) {
      if (!nonEmptyString(item.variantId)) {
        collisions.push({
          line: item,
          classification: "block",
          reasons: ["invalid-resolved-line"],
        });
        continue;
      }
      const identity = deriveLineProductIdentity(item);
      if (identity.state !== "established") {
        collisions.push({
          line: item,
          classification: "block",
          reasons: ["identity-unsafe"],
        });
        continue;
      }
      if (item.variantId === target.variantId) {
        if (!lineIdentityMatchesTarget(identity, target)) {
          collisions.push({
            line: item,
            classification: "block",
            reasons: ["identity-conflict"],
          });
        } else {
          variantMerges.push({
            line: item,
            classification: "merge-required",
            reasons: ["variant-id"],
          });
        }
        continue;
      }
      if (item.id === target.variantId) {
        collisions.push({
          line: item,
          classification: "block",
          reasons: ["line-id"],
        });
      }
      continue;
    }

    const identity = deriveLineProductIdentity(item);
    if (identity.state !== "established") {
      collisions.push({
        line: item,
        classification: "block",
        reasons: ["identity-unsafe"],
      });
      continue;
    }

    const reasons: string[] = [];
    if (nonEmptyString(item.variantId) && item.variantId === target.variantId) {
      reasons.push("variant-id");
    }
    if (item.id === target.variantId) reasons.push("line-id");
    if (
      item.size === target.size &&
      item.color === target.color &&
      lineIdentityMatchesTarget(identity, target)
    ) {
      reasons.push("semantic-non-resolved");
    }
    if (reasons.length === 0) continue;

    const canReconcile =
      policy.allowLegacyReconcile === true &&
      legacyStatus === "legacy" &&
      reasons.length === 1 &&
      reasons[0] === "semantic-non-resolved";
    if (canReconcile) {
      legacyReconciles.push({
        line: item,
        classification: "merge-required",
        reasons: ["legacy-reconcile"],
      });
      continue;
    }

    collisions.push({
      line: item,
      classification: "block",
      reasons,
    });
  }

  if (variantMerges.length > 1) {
    for (const merge of variantMerges) {
      collisions.push({
        line: merge.line,
        classification: "block",
        reasons: ["duplicate-variant-line"],
      });
    }
  } else {
    collisions.push(...variantMerges);
  }

  if (legacyReconciles.length > 1) {
    for (const merge of legacyReconciles) {
      collisions.push({
        line: merge.line,
        classification: "block",
        reasons: ["legacy-ambiguous"],
      });
    }
  } else {
    collisions.push(...legacyReconciles);
  }

  return collisions;
}
