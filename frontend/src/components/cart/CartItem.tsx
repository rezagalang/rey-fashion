import { Link } from "react-router-dom";
import { Minus, Plus, Trash2 } from "lucide-react";
import type { CartLine, Product } from "../../types/product";
import { colorHex } from "../../data/products";
import { formatPrice } from "../../utils/format";
import { useCartStore } from "../../store/cart-store";
import { useToastStore } from "../../store/toast-store";

interface CartItemProps {
  line: CartLine;
  product: Product;
}

function CartItem({ line, product }: CartItemProps) {
  const removeItem = useCartStore((state) => state.removeItem);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const updateVariant = useCartStore((state) => state.updateVariant);
  const showToast = useToastStore((state) => state.show);

  const handleVariantChange = (size: string, color: string) => {
    const changed = updateVariant(line.id, size, color);
    if (changed) {
      showToast("Item details updated");
    } else {
      showToast("That option is not available");
    }
  };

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
            <p className="cart-item-unit">{formatPrice(product.price)} each</p>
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
              onChange={(event) => handleVariantChange(event.target.value, line.color)}
            >
              {product.availableSizes.map((size) => (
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
              onChange={(event) => handleVariantChange(line.size, event.target.value)}
            >
              {product.availableColors.map((color) => (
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
              disabled={line.quantity <= 1}
              onClick={() => updateQuantity(line.id, line.quantity - 1)}
            >
              <Minus size={14} />
            </button>
            <span>{line.quantity}</span>
            <button
              type="button"
              aria-label="Increase quantity"
              disabled={line.quantity >= product.stock}
              onClick={() => updateQuantity(line.id, line.quantity + 1)}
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
            <strong>{formatPrice(product.price * line.quantity)}</strong>
          </div>
        </div>
      </div>
    </article>
  );
}

export default CartItem;
