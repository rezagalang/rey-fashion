import { useState } from "react";
import { Link } from "react-router-dom";
import { Minus, Plus, Trash2 } from "lucide-react";
import type { CartLine, CartProduct } from "../../types/product";
import { colorHex } from "../../data/products";
import { formatPrice } from "../../utils/format";
import {
  isValidIdrPrice,
  isValidQuantity,
  isValidStock,
  safeMultiply,
} from "../../utils/price";
import {
  useCartStore,
  type CartLineExtended,
} from "../../store/cart-store";
import { useToastStore } from "../../store/toast-store";
import AmbiguousLineResolver from "./AmbiguousLineResolver";

interface CartItemProps {
  line: CartLine | CartLineExtended;
  product: CartProduct;
  onRetry?: () => void;
}

function CartItem({ line, product, onRetry }: CartItemProps) {
  const removeItem = useCartStore((state) => state.removeItem);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const updateVariant = useCartStore((state) => state.updateVariant);
  const showToast = useToastStore((state) => state.show);
  const [resolverOpen, setResolverOpen] = useState(false);

  const selectedVariant = line.variantId
    ? product.variants.find((variant) => variant.id === line.variantId)
    : undefined;

  // Only backend-resolved variant lines use backend stock as a quantity cap.
  // Static fallback and legacy entries never invent availability from the
  // static catalog.
  let maxStock: number | null = null;
  if (
    product.source === "backend" &&
    line.variantId &&
    line.reconciliationStatus === "resolved"
  ) {
    maxStock =
      selectedVariant && isValidStock(selectedVariant.stock)
        ? selectedVariant.stock
        : 0;
  }

  const canChangeVariant =
    product.source === "backend" &&
    product.variants.length > 0 &&
    Boolean(line.variantId) &&
    line.reconciliationStatus === "resolved";

  const sizes = product.availableSizes.includes(line.size)
    ? product.availableSizes
    : [line.size, ...product.availableSizes].filter(Boolean);
  const colors = product.availableColors.includes(line.color)
    ? product.availableColors
    : [line.color, ...product.availableColors].filter(Boolean);

  const handleVariantChange = (size: string, color: string) => {
    const target = product.variants.find(
      (variant) => variant.size === size && variant.color === color,
    );
    if (!target) {
      showToast("That option is not available");
      return;
    }
    const changed = updateVariant(line.id, target.id);
    showToast(changed ? "Item details updated" : "That option is not available");
  };

  const handleQuantityChange = (quantity: number) => {
    const changed = updateQuantity(line.id, quantity);
    if (!changed) {
      showToast("Could not update quantity");
    }
  };

  const validQuantity = isValidQuantity(line.quantity);
  const lineTotal =
    isValidIdrPrice(product.price) && validQuantity
      ? safeMultiply(product.price, line.quantity)
      : 0;

  const priceChanged =
    product.source === "backend" &&
    typeof line.unitPriceAtAdd === "number" &&
    isValidIdrPrice(line.unitPriceAtAdd) &&
    line.unitPriceAtAdd !== product.price;
  const missingHistoricalPrice =
    product.source === "backend" &&
    line.unitPriceAtAdd === undefined &&
    Boolean(line.variantId);

  const increaseDisabled =
    !validQuantity ||
    line.reconciliationStatus === "ambiguous" ||
    (maxStock !== null && line.quantity >= maxStock);

  return (
    <article className="cart-item">
      <Link to={`/product/${product.slug}`} className="cart-item-image">
        <img src={product.images[0]} alt={product.name} loading="lazy" />
      </Link>

      <div className="cart-item-body">
        <div className="cart-item-head">
          <div>
            <p className="cart-item-cat">
              {product.gender} / {product.category}
            </p>
            <h3>
              <Link to={`/product/${product.slug}`}>{product.name}</Link>
            </h3>
            <p className="cart-item-unit">
              {product.source === "static"
                ? "Saved catalog price (unverified): "
                : ""}
              {formatPrice(product.price)} each
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove ${product.name} from bag`}
            onClick={() => removeItem(line.id)}
          >
            <Trash2 size={17} />
          </button>
        </div>

        <div className="cart-item-variants">
          <label>
            <span>Size</span>
            <select
              value={line.size}
              disabled={!canChangeVariant}
              onChange={(event) =>
                handleVariantChange(event.target.value, line.color)
              }
            >
              {sizes.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Color</span>
            <select
              value={line.color}
              disabled={!canChangeVariant}
              onChange={(event) =>
                handleVariantChange(line.size, event.target.value)
              }
            >
              {colors.map((color) => (
                <option key={color} value={color}>
                  {color}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="cart-item-foot">
          <div className="qty-control" aria-label={`Quantity for ${product.name}`}>
            <button
              type="button"
              aria-label="Decrease quantity"
              disabled={
                !validQuantity ||
                line.reconciliationStatus === "ambiguous" ||
                line.quantity <= 1
              }
              onClick={() => handleQuantityChange(line.quantity - 1)}
            >
              <Minus size={14} />
            </button>
            <span>{line.quantity}</span>
            <button
              type="button"
              aria-label="Increase quantity"
              disabled={increaseDisabled}
              onClick={() => handleQuantityChange(line.quantity + 1)}
            >
              <Plus size={14} />
            </button>
          </div>
          <div className="cart-item-price">
            <span
              className="color-dot"
              style={{ backgroundColor: colorHex[line.color] ?? "#ccc" }}
              aria-hidden="true"
            />
            <strong>{formatPrice(lineTotal)}</strong>
          </div>
        </div>

        {product.source === "static" && (
          <p className="cart-item-unit" role="note">
            Unverified estimate from saved catalog information — excluded from
            the verified subtotal and not a payment amount.
          </p>
        )}

        {priceChanged && (
          <p className="cart-item-unit">
            Price changed from {formatPrice(line.unitPriceAtAdd ?? 0)} to{" "}
            {formatPrice(product.price)}.
          </p>
        )}
        {missingHistoricalPrice && (
          <p className="cart-item-unit">
            Original price unavailable; the current price will require
            confirmation at checkout.
          </p>
        )}
        {line.reconciliationStatus === "ambiguous" && (
          <div className="cart-item-unit">
            <p role="alert">
              This saved entry has multiple matching cart entries and is blocked
              from checkout until you explicitly choose its exact backend
              product variant or keep it separate.
            </p>
            {!resolverOpen && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setResolverOpen(true)}
              >
                Resolve saved item
              </button>
            )}
            {resolverOpen && (
              <AmbiguousLineResolver
                line={line as CartLineExtended}
                product={product}
                onClose={() => setResolverOpen(false)}
              />
            )}
          </div>
        )}
        {(line.reconciliationStatus === "legacy" ||
          line.reconciliationStatus === "unresolved") && (
          <p className="cart-item-unit">
            Saved from an earlier cart and not yet backend-verified. It is
            excluded from verified totals and blocked from checkout.
          </p>
        )}
        {product.source === "static" && onRetry && (
          <button type="button" className="text-btn" onClick={onRetry}>
            Retry backend verification
          </button>
        )}
      </div>
    </article>
  );
}

export default CartItem;
