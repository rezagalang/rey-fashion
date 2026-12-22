import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ShoppingBag, Trash2 } from "lucide-react";
import CartItem from "../components/cart/CartItem";
import { getProductById, getProductBySlug } from "../data/products";
import type { CartProduct, Product } from "../types/product";
import type { ProductDetailDto } from "../types/product-api";
import { fetchProductBySlug, isProductApiError } from "../api/product-api";
import {
  formatPrice,
  FREE_SHIPPING_THRESHOLD,
  getShippingFee,
} from "../utils/format";
import {
  safeMultiply,
  safeAdd,
  isValidIdrPrice,
  isValidQuantity,
  isValidStock,
} from "../utils/price";
import {
  useCartStore,
  setProductVariantSnapshot,
  type CartLineExtended,
} from "../store/cart-store";
import { mapBackendGender } from "../types/product";

type BackendEntry =
  | { status: "loading" }
  | { status: "success"; product: ProductDetailDto["data"]["product"] }
  | { status: "error"; message: string };

interface ResolvedLine {
  line: CartLineExtended;
  product: CartProduct | null;
  resolution: "backend" | "static-fallback" | "loading" | "unavailable";
  slug?: string;
  errorMessage?: string;
}

function fromBackendProduct(
  product: ProductDetailDto["data"]["product"],
): CartProduct {
  const variants = (product.variants ?? []).map((variant) => ({
    id: variant.id,
    size: variant.size,
    color: variant.color,
    stock: variant.stock,
  }));
  const availableSizes = Array.from(new Set(variants.map((v) => v.size)));
  const availableColors = Array.from(new Set(variants.map((v) => v.color)));
  const stock = variants.reduce(
    (sum, variant) =>
      sum + (isValidStock(variant.stock) ? variant.stock : 0),
    0,
  );
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    price: product.price,
    category: product.category?.name ?? "",
    gender: mapBackendGender(product.gender),
    images: (product.images ?? []).map((image) => image.url),
    availableSizes,
    availableColors,
    stock,
    variants,
    source: "backend",
  };
}

function fromStaticProduct(product: Product): CartProduct {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    price: product.price,
    category: product.category,
    gender: product.gender,
    images: product.images,
    availableSizes: product.availableSizes,
    availableColors: product.availableColors,
    stock: product.stock,
    variants: [],
    source: "static",
  };
}

function getLineSlug(line: CartLineExtended): string | undefined {
  if (line.productSlug) return line.productSlug;
  return (
    getProductById(line.productId)?.slug ??
    getProductBySlug(line.productId)?.slug
  );
}

function isVerifiedBackendLine(
  line: CartLineExtended,
  product: CartProduct | null,
  resolution: ResolvedLine["resolution"],
): boolean {
  if (!product || resolution !== "backend" || product.source !== "backend") {
    return false;
  }
  if (
    line.reconciliationStatus !== "resolved" ||
    !line.variantId ||
    !isValidQuantity(line.quantity) ||
    !isValidIdrPrice(product.price)
  ) {
    return false;
  }
  const variant = product.variants.find(
    (candidate) => candidate.id === line.variantId,
  );
  return Boolean(
    variant &&
      isValidStock(variant.stock) &&
      variant.stock >= line.quantity,
  );
}

function CartPage() {
  const items = useCartStore((state) => state.items);
  const removeItem = useCartStore((state) => state.removeItem);
  const [backendBySlug, setBackendBySlug] = useState<Record<string, BackendEntry>>({});
  const requestedSlugsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const slugs = useMemo(() => {
    const unique = new Set<string>();
    for (const line of items) {
      const slug = getLineSlug(line);
      if (slug) unique.add(slug);
    }
    return Array.from(unique).sort();
  }, [items]);

  const fetchSlug = useCallback(async (slug: string) => {
    if (requestedSlugsRef.current.has(slug)) return;
    requestedSlugsRef.current.add(slug);
    setBackendBySlug((previous) => ({
      ...previous,
      [slug]: { status: "loading" },
    }));

    try {
      const result = await fetchProductBySlug(slug);
      if (!mountedRef.current) return;
      if (result.success && result.data?.product) {
        const product = result.data.product;
        setBackendBySlug((previous) => ({
          ...previous,
          [slug]: { status: "success", product },
        }));
        // Refresh the in-memory backend snapshot used by synchronous cart
        // mutations (quantity/variant changes) on this page.
        setProductVariantSnapshot(slug, {
          productId: product.id,
          name: product.name,
          price: product.price,
          variants: (product.variants ?? []).map((variant) => ({
            variantId: variant.id,
            size: variant.size,
            color: variant.color,
            stock: variant.stock,
          })),
        });
      } else {
        requestedSlugsRef.current.delete(slug);
        setBackendBySlug((previous) => ({
          ...previous,
          [slug]: { status: "error", message: "Product unavailable" },
        }));
      }
    } catch (err) {
      if (!mountedRef.current) return;
      requestedSlugsRef.current.delete(slug);
      setBackendBySlug((previous) => ({
        ...previous,
        [slug]: {
          status: "error",
          message: isProductApiError(err)
            ? err.message
            : "Product unavailable",
        },
      }));
    }
  }, []);

  const retrySlug = useCallback(
    (slug: string) => {
      requestedSlugsRef.current.delete(slug);
      void fetchSlug(slug);
    },
    [fetchSlug],
  );

  useEffect(() => {
    const pending = slugs.filter(
      (slug) => !requestedSlugsRef.current.has(slug),
    );
    for (const slug of pending) {
      void fetchSlug(slug);
    }
  }, [slugs, fetchSlug]);

  const resolved = useMemo<ResolvedLine[]>(
    () =>
      items.map((line) => {
        const slug = getLineSlug(line);
        if (slug) {
          const entry = backendBySlug[slug];
          if (entry?.status === "success") {
            return {
              line,
              product: fromBackendProduct(entry.product),
              resolution: "backend",
              slug,
            };
          }
          if (!entry || entry.status === "loading") {
            return { line, product: null, resolution: "loading", slug };
          }
        }

        // Display-only fallback. Static catalog data is never used as
        // authoritative price, stock, availability or checkout proof.
        const staticProduct =
          getProductById(line.productId) ??
          (line.productSlug ? getProductBySlug(line.productSlug) : undefined);
        const errorMessage =
          slug && backendBySlug[slug]?.status === "error"
            ? (backendBySlug[slug] as { status: "error"; message: string }).message
            : undefined;
        if (staticProduct) {
          return {
            line,
            product: fromStaticProduct(staticProduct),
            resolution: "static-fallback",
            slug,
            errorMessage,
          };
        }
        return {
          line,
          product: null,
          resolution: "unavailable",
          slug,
          errorMessage,
        };
      }),
    [items, backendBySlug],
  );

  const verifiedFlags = useMemo(
    () =>
      resolved.map((entry) =>
        isVerifiedBackendLine(entry.line, entry.product, entry.resolution),
      ),
    [resolved],
  );

  const subtotal = resolved.reduce((total, { line, product }, index) => {
    if (!verifiedFlags[index] || !product) return total;
    return safeAdd(total, safeMultiply(product.price, line.quantity));
  }, 0);
  const shipping = getShippingFee(subtotal);
  const total = safeAdd(subtotal, shipping);
  const itemCount = items.reduce(
    (totalItems, line) =>
      totalItems + (isValidQuantity(line.quantity) ? line.quantity : 0),
    0,
  );
  const remainingForFreeShipping = FREE_SHIPPING_THRESHOLD - subtotal;
  const hasUnverified = resolved.some((_entry, index) => !verifiedFlags[index]);

  return (
    <section className="page cart-page">
      <header className="page-head">
        <span>YOUR SELECTION</span>
        <h1>Shopping bag</h1>
        <p>
          {itemCount > 0
            ? `${itemCount} ${itemCount === 1 ? "item" : "items"} reserved in your bag.`
            : "Your bag is waiting for something good."}
        </p>
      </header>

      {items.length === 0 ? (
        <div className="empty-state">
          <ShoppingBag size={30} aria-hidden="true" />
          <h3>Your bag is empty</h3>
          <p>Explore the collection and add a piece you'll wear for years.</p>
          <Link to="/shop" className="primary-btn">
            CONTINUE SHOPPING
          </Link>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="cart-list">
            {resolved.map(({ line, product, resolution, slug, errorMessage }) =>
              product ? (
                <CartItem
                  key={line.id}
                  line={line}
                  product={product}
                  onRetry={
                    slug && resolution !== "backend"
                      ? () => retrySlug(slug)
                      : undefined
                  }
                />
              ) : (
                <article key={line.id} className="cart-item">
                  <div className="cart-item-body">
                    <div className="cart-item-head">
                      <div>
                        <p className="cart-item-cat">UNAVAILABLE</p>
                        <h3>{line.productSlug ?? line.productId}</h3>
                        <p className="cart-item-unit">
                          {resolution === "loading"
                            ? "Loading product details…"
                            : errorMessage
                              ? `Backend verification failed: ${errorMessage}`
                              : "Product details are currently unavailable."}
                        </p>
                        {resolution !== "loading" && slug && (
                          <button
                            type="button"
                            className="text-btn"
                            onClick={() => retrySlug(slug)}
                          >
                            Retry backend verification
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Remove item from bag"
                        onClick={() => removeItem(line.id)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                </article>
              ),
            )}
          </div>

          <aside className="cart-summary">
            <h2>Order summary</h2>

            <dl className="summary-rows">
              <div>
                <dt>Verified subtotal</dt>
                <dd>{formatPrice(subtotal)}</dd>
              </div>
              <div>
                <dt>Shipping</dt>
                <dd>{shipping === 0 ? "Free" : formatPrice(shipping)}</dd>
              </div>
              <div className="summary-total">
                <dt>Verified total</dt>
                <dd>{formatPrice(total)}</dd>
              </div>
            </dl>

            {hasUnverified && (
              <p className="shipping-note" role="note">
                Some items are not currently verified for price and stock. Any
                saved catalog prices shown for them are unverified estimates, are
                not payment amounts, and are excluded from the verified subtotal
                and total. Checkout remains blocked until they are resolved and
                verified.
              </p>
            )}

            {shipping > 0 && (
              <p className="shipping-note">
                Add {formatPrice(remainingForFreeShipping)} more to unlock free shipping.
              </p>
            )}

            <Link to="/checkout" className="primary-btn checkout-btn">
              PROCEED TO CHECKOUT
            </Link>
            <Link to="/shop" className="continue-link">
              Continue shopping ↗
            </Link>
            <p className="summary-fineprint">
              Shipping is complimentary for orders above{" "}
              {formatPrice(FREE_SHIPPING_THRESHOLD)}.
            </p>
          </aside>
        </div>
      )}
    </section>
  );
}

export default CartPage;
