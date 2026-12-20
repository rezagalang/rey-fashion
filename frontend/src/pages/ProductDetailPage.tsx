import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import ProductGrid from "../components/products/ProductGrid";
import { colorHex, getProductBySlug, products } from "../data/products";
import type { Product } from "../types/product";
import { formatPrice, FREE_SHIPPING_THRESHOLD } from "../utils/format";
import { useCartStore } from "../store/cart-store";
import { useToastStore } from "../store/toast-store";

function ProductDetail({ product }: { product: Product }) {
  const [activeImage, setActiveImage] = useState(0);
  const [size, setSize] = useState(
    product.availableSizes.length === 1 ? product.availableSizes[0] : "",
  );
  const [color, setColor] = useState(
    product.availableColors.length === 1 ? product.availableColors[0] : "",
  );
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");
  const addItem = useCartStore((state) => state.addItem);
  const showToast = useToastStore((state) => state.show);

  const soldOut = product.stock <= 0;
  const imageCount = product.images.length;

  const showImage = (index: number) => {
    setActiveImage((index + imageCount) % imageCount);
  };

  const handleAddToCart = () => {
    if (soldOut) return;
    if (!size) {
      setError("Please select a size before adding to bag.");
      return;
    }
    if (!color) {
      setError("Please select a color before adding to bag.");
      return;
    }
    const added = addItem(product.id, size, color, quantity);
    if (!added) {
      setError("This item is unavailable or you already have the maximum quantity.");
      return;
    }
    setError("");
    showToast(`${quantity} × ${product.name} added to bag`);
  };

  const related = products
    .filter((item) => item.category === product.category && item.id !== product.id)
    .slice(0, 4);

  const stockLabel = soldOut
    ? "Sold out — currently unavailable"
    : product.stock <= 5
      ? `Low stock — only ${product.stock} left`
      : `In stock — ${product.stock} available`;

  return (
    <>
      <section className="page detail-page">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span>/</span>
          <Link to="/shop">Shop</Link>
          <span>/</span>
          <span aria-current="page">{product.name}</span>
        </nav>

        <div className="detail-layout">
          <div className="gallery">
            <div className="gallery-main">
              <img src={product.images[activeImage]} alt={product.name} />
              {imageCount > 1 && (
                <>
                  <button
                    type="button"
                    className="gallery-arrow prev"
                    aria-label="Previous image"
                    onClick={() => showImage(activeImage - 1)}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    className="gallery-arrow next"
                    aria-label="Next image"
                    onClick={() => showImage(activeImage + 1)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
            </div>
            {imageCount > 1 && (
              <div className="gallery-thumbs">
                {product.images.map((src, index) => (
                  <button
                    key={src}
                    type="button"
                    className={index === activeImage ? "gallery-thumb active" : "gallery-thumb"}
                    aria-label={`View image ${index + 1}`}
                    aria-pressed={index === activeImage}
                    onClick={() => setActiveImage(index)}
                  >
                    <img src={src} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="detail-info">
            <span className="eyebrow">
              {product.gender} / {product.category}
            </span>
            <h1>{product.name}</h1>
            <p className="detail-price">{formatPrice(product.price)}</p>
            <p className="detail-desc">{product.description}</p>

            <div className="option-group">
              <div className="option-label">
                <span>Size</span>
                <em>{size || "Select a size"}</em>
              </div>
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

            <div className="option-group">
              <div className="option-label">
                <span>Color</span>
                <em>{color || "Select a color"}</em>
              </div>
              <div className="option-list">
                {product.availableColors.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={color === option ? "option-chip color active" : "option-chip color"}
                    aria-pressed={color === option}
                    onClick={() => {
                      setColor(option);
                      setError("");
                    }}
                  >
                    <span
                      className="color-dot"
                      style={{ backgroundColor: colorHex[option] ?? "#ccc" }}
                    />
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <p className={soldOut ? "stock-note sold-out" : "stock-note"}>{stockLabel}</p>

            <div className="detail-actions">
              <div className="qty-control" aria-label="Quantity">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= 1 || soldOut}
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                >
                  <Minus size={14} />
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={quantity >= product.stock || soldOut}
                  onClick={() => setQuantity((value) => Math.min(product.stock, value + 1))}
                >
                  <Plus size={14} />
                </button>
              </div>
              <button
                type="button"
                className="primary-btn add-to-bag"
                disabled={soldOut}
                onClick={handleAddToCart}
              >
                {soldOut ? "SOLD OUT" : "ADD TO BAG"}
              </button>
            </div>

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <ul className="detail-meta">
              <li>Free shipping on orders above {formatPrice(FREE_SHIPPING_THRESHOLD)}</li>
              <li>30-day returns on unworn items</li>
              <li>Secure checkout and order tracking</li>
            </ul>
          </div>
        </div>
      </section>

      {related.length > 0 && (
        <section className="section related-section">
          <div className="section-heading">
            <div>
              <span>COMPLETE THE LOOK</span>
              <h2>You may also like</h2>
            </div>
            <Link to="/shop">VIEW ALL ↗</Link>
          </div>
          <ProductGrid products={related} />
        </section>
      )}
    </>
  );
}

function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const product = slug ? getProductBySlug(slug) : undefined;

  if (!product) {
    return (
      <section className="page not-found">
        <span>404</span>
        <h1>Product not found</h1>
        <p>The piece you're looking for may have moved or is no longer available.</p>
        <Link to="/shop" className="primary-btn">
          BACK TO SHOP
        </Link>
      </section>
    );
  }

  return <ProductDetail key={product.id} product={product} />;
}

export default ProductDetailPage;
