import { Link } from "react-router-dom";
import { getProductById } from "../data/products";
import { formatPrice, getShippingFee } from "../utils/format";
import { useCartStore } from "../store/cart-store";

function CheckoutPage() {
  const items = useCartStore((state) => state.items);

  const subtotal = items.reduce((total, line) => {
    const product = getProductById(line.productId);
    return product ? total + product.price * line.quantity : total;
  }, 0);
  const itemCount = items.reduce((total, line) => total + line.quantity, 0);
  const total = subtotal + getShippingFee(subtotal);

  return (
    <section className="page checkout-page">
      <header className="page-head">
        <span>CHECKOUT</span>
        <h1>Checkout is coming next.</h1>
        <p>
          The secure checkout flow will be available in the next iteration. Your
          bag is saved on this device in the meantime.
        </p>
      </header>

      <div className="checkout-placeholder">
        {itemCount > 0 ? (
          <>
            <dl className="summary-rows">
              <div>
                <dt>Items</dt>
                <dd>{itemCount}</dd>
              </div>
              <div className="summary-total">
                <dt>Estimated total</dt>
                <dd>{formatPrice(total)}</dd>
              </div>
            </dl>
            <Link to="/cart" className="primary-btn">
              BACK TO BAG
            </Link>
          </>
        ) : (
          <Link to="/shop" className="primary-btn">
            CONTINUE SHOPPING
          </Link>
        )}
      </div>
    </section>
  );
}

export default CheckoutPage;
