import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, X } from "lucide-react";
import type { Product } from "../../types/product";
import { colorHex } from "../../data/products";
import { formatPrice } from "../../utils/format";
import { useCartStore } from "../../store/cart-store";
import { useToastStore } from "../../store/toast-store";

interface ProductCardProps {
  product: Product;
}

function ProductCard({ product }: ProductCardProps) {
  const [quickOpen, setQuickOpen] = useState(false);
  const [size, setSize] = useState(
    product.availableSizes.length === 1 ? product.availableSizes[0] : "",
  );
  const [color, setColor] = useState(
    product.availableColors.length === 1 ? product.availableColors[0] : "",
  );
  const [error, setError] = useState("");
  const addItem = useCartStore((state) => state.addItem);
  const showToast = useToastStore((state) => state.show);

  const soldOut = product.stock <= 0;
  const tag = soldOut ? "SOLD OUT" : product.isNew ? "NEW" : product.featured ? "FEATURED" : null;

  const toggleQuickAdd = () => {
    if (soldOut) return;
    setQuickOpen((open) => !open);
    setError("");
  };

  const handleQuickAdd = () => {
    if (!size) {
      setError("Please select a size.");
      return;
    }
    if (!color) {
      setError("Please select a color.");
      return;
    }
    const added = addItem(product.id, size, color, 1);
    if (!added) {
      setError("This item is no longer available.");
      return;
    }
    setQuickOpen(false);
    setError("");
    showToast(`${product.name} added to bag`);
  };

  return (
    <article className="product-card">
      <div className="product-image">
        <Link
          to={`/product/${product.slug}`}
          className="product-image-link"
          aria-label={product.name}
        >
          <img src={product.images[0]} alt={product.name} loading="lazy" />
        </Link>
        {tag && <span className="product-tag">{tag}</span>}
        {!soldOut && (
          <button
            type="button"
            className="quick-add"
            aria-label={`Quick add ${product.name} to bag`}
            aria-expanded={quickOpen}
            onClick={toggleQuickAdd}
          >
            {quickOpen ? <X size={17} /> : <Plus size={17} />}
          </button>
        )}

        {quickOpen && !soldOut && (
          <div className="quick-panel">
            <p className="quick-title">Quick add</p>
            <div className="quick-group">
              <span>Size</span>
              <div className="option-list">
                {product.availableSizes.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={size === option ? "option-chip active" : "option-chip"}
                    aria-pressed={size === option}
                    onClick={() => {
                      setSize(option);
                      setError("");
                    }}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
            <div className="quick-group">
              <span>Color</span>
              <div className="option-list">
                {product.availableColors.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={color === option ? "option-chip color active" : "option-chip color"}
                    aria-pressed={color === option}
                    aria-label={option}
                    title={option}
                    onClick={() => {
                      setColor(option);
                      setError("");
                    }}
                  >
                    <span
                      className="color-dot"
                      style={{ backgroundColor: colorHex[option] ?? "#ccc" }}
                    />
                  </button>
                ))}
              </div>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button type="button" className="quick-submit" onClick={handleQuickAdd}>
              Add to bag — {formatPrice(product.price)}
            </button>
          </div>
        )}
      </div>

      <p className="product-category">
        {product.gender} / {product.category}
      </p>
      <h3>
        <Link to={`/product/${product.slug}`}>{product.name}</Link>
      </h3>
      <strong>{formatPrice(product.price)}</strong>
    </article>
  );
}

export default ProductCard;
