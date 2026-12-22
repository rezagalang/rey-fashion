import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, X } from "lucide-react";
import type { ProductListItemDto, ProductVariantDto } from "../../types/product-api";
import { fetchProductBySlug, isProductApiError } from "../../api/product-api";
import { colorHex } from "../../data/products";
import { formatPrice } from "../../utils/format";
import { useCartStore, setProductVariantSnapshot } from "../../store/cart-store";
import { useToastStore } from "../../store/toast-store";

interface ProductCardProps {
  product: ProductListItemDto;
}

interface ProductDetailSnapshot {
  name: string;
  price: number;
  variants: ProductVariantDto[];
}

function ProductCard({ product }: ProductCardProps) {
  const [quickOpen, setQuickOpen] = useState(false);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<ProductDetailSnapshot | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  const addItem = useCartStore((state) => state.addItem);
  const showToast = useToastStore((state) => state.show);

  const tag = product.isNew ? "NEW" : product.featured ? "FEATURED" : null;

  const variants = detail?.variants ?? [];
  const availableSizes = Array.from(new Set(variants.map((v) => v.size)));
  const availableColors = Array.from(new Set(variants.map((v) => v.color)));
  const selectedVariant = variants.find(
    (variant) => variant.size === size && variant.color === color,
  );
  const displayedPrice = detail?.price ?? product.price;

  const loadOptions = async () => {
    if (loadingOptions) return;
    setLoadingOptions(true);
    setError("");
    try {
      const result = await fetchProductBySlug(product.slug);
      const backendProduct = result.data.product;
      const nextDetail: ProductDetailSnapshot = {
        name: backendProduct.name,
        price: backendProduct.price,
        variants: backendProduct.variants ?? [],
      };
      setDetail(nextDetail);
      const firstVariant = nextDetail.variants[0];
      if (firstVariant) {
        setSize(firstVariant.size);
        setColor(firstVariant.color);
      } else {
        setError("This product is currently unavailable.");
      }
    } catch (err) {
      setError(
        isProductApiError(err)
          ? err.message
          : "Unable to load product options.",
      );
    } finally {
      setLoadingOptions(false);
    }
  };

  const toggleQuickAdd = () => {
    if (quickOpen) {
      setQuickOpen(false);
      setError("");
      return;
    }
    // Always fetch fresh backend detail when opening quick add so the
    // backend-derived snapshot (price + variants) is never stale.
    setDetail(null);
    setSize("");
    setColor("");
    setQuickOpen(true);
    setError("");
    void loadOptions();
  };

  const selectSize = (nextSize: string) => {
    const matching =
      variants.find((v) => v.size === nextSize && v.color === color) ??
      variants.find((v) => v.size === nextSize);
    if (!matching) return;
    setSize(matching.size);
    setColor(matching.color);
    setError("");
  };

  const selectColor = (nextColor: string) => {
    const matching =
      variants.find((v) => v.color === nextColor && v.size === size) ??
      variants.find((v) => v.color === nextColor);
    if (!matching) return;
    setSize(matching.size);
    setColor(matching.color);
    setError("");
  };

  const handleQuickAdd = () => {
    if (!detail) {
      setError("Product details are still loading.");
      return;
    }
    if (!selectedVariant) {
      setError("Please select an available size and color.");
      return;
    }
    if (selectedVariant.stock <= 0) {
      setError("This option is currently out of stock.");
      return;
    }

    // Backend detail is authoritative; populate the snapshot cache right before
    // the synchronous cart mutation so price and variant stock come together.
    setProductVariantSnapshot(product.slug, {
      productId: product.id,
      name: detail.name,
      price: detail.price,
      variants: detail.variants.map((variant) => ({
        variantId: variant.id,
        size: variant.size,
        color: variant.color,
        stock: variant.stock,
      })),
    });

    const added = addItem(
      product.id,
      selectedVariant.size,
      selectedVariant.color,
      1,
      selectedVariant.id,
      product.slug,
    );
    if (!added) {
      setError("This item is no longer available in that quantity.");
      return;
    }
    setQuickOpen(false);
    setError("");
    showToast(`${detail.name} added to bag`);
  };

  const imageUrl = product.images?.[0]?.url;

  return (
    <article className="product-card">
      <div className="product-image">
        <Link
          to={`/product/${product.slug}`}
          className="product-image-link"
          aria-label={product.name}
        >
          <img src={imageUrl} alt={product.name} loading="lazy" />
        </Link>
        {tag && <span className="product-tag">{tag}</span>}
        <button
          type="button"
          className="quick-add"
          aria-label={`Quick add ${product.name} to bag`}
          aria-expanded={quickOpen}
          onClick={toggleQuickAdd}
        >
          {quickOpen ? <X size={17} /> : <Plus size={17} />}
        </button>

        {quickOpen && (
          <div className="quick-panel">
            <p className="quick-title">Quick add</p>
            {loadingOptions ? (
              <p className="quick-title">Loading options…</p>
            ) : detail ? (
              <>
                <div className="quick-group">
                  <span>Size</span>
                  <div className="option-list">
                    {availableSizes.map((option) => (
                      <button
                        key={option}
                        type="button"
                        className={
                          size === option ? "option-chip active" : "option-chip"
                        }
                        aria-pressed={size === option}
                        onClick={() => selectSize(option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="quick-group">
                  <span>Color</span>
                  <div className="option-list">
                    {availableColors.map((option) => (
                      <button
                        key={option}
                        type="button"
                        className={
                          color === option
                            ? "option-chip color active"
                            : "option-chip color"
                        }
                        aria-pressed={color === option}
                        aria-label={option}
                        title={option}
                        onClick={() => selectColor(option)}
                      >
                        <span
                          className="color-dot"
                          style={{ backgroundColor: colorHex[option] ?? "#ccc" }}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className="quick-submit"
              disabled={!detail || loadingOptions}
              onClick={handleQuickAdd}
            >
              Add to bag — {formatPrice(displayedPrice)}
            </button>
          </div>
        )}
      </div>

      <p className="product-category">
        {product.gender} / {product.category.name}
      </p>
      <h3>
        <Link to={`/product/${product.slug}`}>{product.name}</Link>
      </h3>
      <strong>{formatPrice(product.price)}</strong>
    </article>
  );
}

export default ProductCard;
