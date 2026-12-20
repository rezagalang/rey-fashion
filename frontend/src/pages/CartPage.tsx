import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ShoppingBag } from "lucide-react";
import CartItem from "../components/cart/CartItem";
import { getProductById } from "../data/products";
import type { CartLine, Product } from "../types/product";
import {
  formatPrice,
  FREE_SHIPPING_THRESHOLD,
  getShippingFee,
} from "../utils/format";
import { useCartStore } from "../store/cart-store";

interface ResolvedLine {
  line: CartLine;
  product: Product;
}

function CartPage() {
  const items = useCartStore((state) => state.items);

  const resolved = useMemo<ResolvedLine[]>(
    () =>
      items.flatMap((line) => {
        const product = getProductById(line.productId);
        return product ? [{ line, product }] : [];
      }),
    [items],
  );

  const subtotal = resolved.reduce(
    (total, { line, product }) => total + product.price * line.quantity,
    0,
  );
  const shipping = getShippingFee(subtotal);
  const total = subtotal + shipping;
  const itemCount = resolved.reduce((totalItems, { line }) => totalItems + line.quantity, 0);
  const remainingForFreeShipping = FREE_SHIPPING_THRESHOLD - subtotal;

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

      {resolved.length === 0 ? (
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
            {resolved.map(({ line, product }) => (
              <CartItem key={line.id} line={line} product={product} />
            ))}
          </div>

          <aside className="cart-summary">
            <h2>Order summary</h2>

            <dl className="summary-rows">
              <div>
                <dt>Subtotal</dt>
                <dd>{formatPrice(subtotal)}</dd>
              </div>
              <div>
                <dt>Shipping</dt>
                <dd>{shipping === 0 ? "Free" : formatPrice(shipping)}</dd>
              </div>
              <div className="summary-total">
                <dt>Total</dt>
                <dd>{formatPrice(total)}</dd>
              </div>
            </dl>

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
