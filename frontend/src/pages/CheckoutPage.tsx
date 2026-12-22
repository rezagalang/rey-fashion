import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";
import { formatPrice, getShippingFee } from "../utils/format";
import {
  getCartFingerprint,
  useCartStore,
  type CheckoutBlockedItem,
  type RevalidationResult,
} from "../store/cart-store";
import {
  isValidIdrPrice,
  isValidQuantity,
  safeAdd,
  safeMultiply,
} from "../utils/price";

function describeBlockedItem(blocked: CheckoutBlockedItem): string {
  const name = blocked.productName ?? "Item";
  switch (blocked.reason) {
    case "legacy-entry":
      return `${name} was saved from an earlier cart and must be explicitly resolved from a backend product before checkout.`;
    case "ambiguous-entry":
      return `${name} has multiple saved matches. Explicitly resolve the saved item before checkout.`;
    case "product-unavailable":
      return `${name} is no longer available.`;
    case "variant-unavailable":
      return `The selected size/color for ${name} is no longer available.`;
    case "insufficient-stock":
      return `${name} does not have enough stock${
        blocked.availableStock !== undefined
          ? ` (only ${blocked.availableStock} available)`
          : ""
      }.`;
    case "invalid-price":
      return `A valid price could not be verified for ${name}.`;
    case "invalid-quantity":
      return `${name} has an invalid quantity. Please update it in your bag.`;
    case "price-acknowledgment-required":
      return `The current price for ${name} needs acknowledgment.`;
    case "network-error":
      return `The server could not be reached to verify ${name}. Please try again.`;
    case "invalid-response":
      return `The backend returned an invalid response while verifying ${name}.`;
    case "backend-error":
      return `${name} could not be verified${
        blocked.message ? `: ${blocked.message}` : "."
      }`;
    default:
      return `${name} could not be verified.`;
  }
}

function CheckoutPage() {
  const items = useCartStore((state) => state.items);
  const cartRevision = useCartStore((state) => state.cartRevision);
  const checkoutSessionId = useCartStore((state) => state.checkoutSessionId);
  const startCheckoutSession = useCartStore((state) => state.startCheckoutSession);
  const endCheckoutSession = useCartStore((state) => state.endCheckoutSession);
  const revalidateCheckoutStock = useCartStore(
    (state) => state.revalidateCheckoutStock,
  );
  const acknowledgePrice = useCartStore((state) => state.acknowledgePrice);

  const [result, setResult] = useState<RevalidationResult | null>(null);
  const [resultSessionId, setResultSessionId] = useState<number | null>(null);
  const [revalidating, setRevalidating] = useState(false);
  const [proceeding, setProceeding] = useState(false);
  const [revalidationError, setRevalidationError] = useState<string | null>(null);
  const [proceedMessage, setProceedMessage] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const proceedingRef = useRef(false);
  const mountedRef = useRef(true);
  const endTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const sessionToken = useId();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      if (endTimerRef.current) {
        clearTimeout(endTimerRef.current);
        endTimerRef.current = null;
      }
    };
  }, []);

  // Explicit checkout session lifecycle with a stable session token.
  // Deferred cleanup prevents React StrictMode's effect replay from clearing
  // a valid acknowledgment during the same checkout visit.
  useEffect(() => {
    if (endTimerRef.current) {
      clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
    startCheckoutSession(sessionToken);
    return () => {
      endTimerRef.current = setTimeout(() => {
        endTimerRef.current = null;
        endCheckoutSession(sessionToken);
      }, 0);
    };
  }, [sessionToken, startCheckoutSession, endCheckoutSession]);

  const runQueuedRevalidation = useCallback(() => {
    const next = queueRef.current
      .catch(() => undefined)
      .then(() => revalidateCheckoutStock());
    queueRef.current = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }, [revalidateCheckoutStock]);

  const runRevalidation = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    const sessionId = useCartStore.getState().checkoutSessionId;
    setRevalidating(true);
    setRevalidationError(null);
    try {
      const next = await runQueuedRevalidation();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      if (useCartStore.getState().checkoutSessionId !== sessionId) return;
      setResult(next);
      setResultSessionId(sessionId);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setRevalidationError(
        err instanceof Error ? err.message : "Unable to verify cart.",
      );
      setResult(null);
      setResultSessionId(null);
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setRevalidating(false);
      }
    }
  }, [runQueuedRevalidation]);

  // Revalidate when cart contents change. Acknowledgment updates do not change
  // the items reference, avoiding a reset/revalidation loop.
  useEffect(() => {
    void runRevalidation();
  }, [items, runRevalidation]);

  useEffect(() => {
    setResult(null);
    setResultSessionId(null);
    setProceedMessage(null);
  }, [checkoutSessionId]);

  const handleAcknowledge = useCallback(
    async (blocked: CheckoutBlockedItem) => {
      if (
        blocked.currentPrice === undefined ||
        !isValidIdrPrice(blocked.currentPrice)
      ) {
        return;
      }
      const acknowledged = acknowledgePrice(
        blocked.lineId,
        blocked.currentPrice,
      );
      if (!acknowledged) return;
      await runRevalidation();
    },
    [acknowledgePrice, runRevalidation],
  );

  const itemsCount = useMemo(
    () =>
      items.reduce(
        (total, line) =>
          total + (isValidQuantity(line.quantity) ? line.quantity : 0),
        0,
      ),
    [items],
  );

  const currentFingerprint = useMemo(() => getCartFingerprint(items), [items]);
  const currentResult =
    result &&
    resultSessionId === checkoutSessionId &&
    result.cartFingerprint === currentFingerprint &&
    result.cartRevision === cartRevision
      ? result
      : null;

  const subtotal = useMemo(() => {
    if (!currentResult) return 0;
    return currentResult.verifiedLines.reduce((total, line) => {
      if (
        !isValidIdrPrice(line.currentPrice) ||
        !isValidQuantity(line.quantity)
      ) {
        return total;
      }
      return safeAdd(total, safeMultiply(line.currentPrice, line.quantity));
    }, 0);
  }, [currentResult]);

  const shipping = getShippingFee(subtotal);
  const total = safeAdd(subtotal, shipping);
  const allValid =
    Boolean(currentResult?.allValid) &&
    items.length > 0 &&
    !revalidating &&
    !proceeding;

  const handleProceed = async () => {
    if (proceedingRef.current || items.length === 0) return;
    proceedingRef.current = true;
    setProceeding(true);
    setProceedMessage(null);
    setRevalidationError(null);

    const requestId = ++requestIdRef.current;
    const before = useCartStore.getState();
    const beforeSessionId = before.checkoutSessionId;
    const beforeRevision = before.cartRevision;
    const beforeFingerprint = getCartFingerprint(before.items);
    setRevalidating(true);

    try {
      // Always perform a fresh backend verification for every cart line.
      // This is deliberately not satisfied by the passive result above.
      const next = await runQueuedRevalidation();
      if (!mountedRef.current) return;

      const after = useCartStore.getState();
      const afterFingerprint = getCartFingerprint(after.items);
      const cartChangedDuringVerification =
        after.checkoutSessionId !== beforeSessionId ||
        after.cartRevision !== beforeRevision ||
        afterFingerprint !== beforeFingerprint ||
        next.cartRevision !== beforeRevision ||
        next.cartFingerprint !== beforeFingerprint;
      if (cartChangedDuringVerification) {
        setResult(null);
        setProceedMessage(
          "Your bag changed during verification. Please review the updated bag and try again.",
        );
        if (requestId === requestIdRef.current) {
          void runRevalidation();
        }
        return;
      }

      // Ignore responses from an older verification request.
      if (requestId !== requestIdRef.current) return;

      setResult(next);
      setResultSessionId(beforeSessionId);
      if (!next.allValid) {
        setProceedMessage(
          "Checkout could not be verified. Please resolve the issues below.",
        );
        return;
      }
      setProceedMessage("Checkout verified. Payment is the next step.");
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setRevalidationError(
        err instanceof Error ? err.message : "Unable to verify cart.",
      );
      setResult(null);
      setResultSessionId(null);
      setProceedMessage("Checkout could not be verified.");
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setRevalidating(false);
      }
      proceedingRef.current = false;
      if (mountedRef.current) setProceeding(false);
    }
  };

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

      {items.length === 0 ? (
        <div className="checkout-placeholder">
          <Link to="/shop" className="primary-btn">
            CONTINUE SHOPPING
          </Link>
        </div>
      ) : (
        <div className="checkout-placeholder">
          <dl className="summary-rows">
            <div>
              <dt>Items</dt>
              <dd>{itemsCount}</dd>
            </div>
            <div>
              <dt>Subtotal</dt>
              <dd>{formatPrice(subtotal)}</dd>
            </div>
            <div>
              <dt>Shipping</dt>
              <dd>{shipping === 0 ? "Free" : formatPrice(shipping)}</dd>
            </div>
            <div className="summary-total">
              <dt>Estimated total</dt>
              <dd>{formatPrice(total)}</dd>
            </div>
          </dl>

          {revalidating && (
            <p role="status">
              {proceeding
                ? "Verifying prices and stock before payment…"
                : "Verifying prices and stock…"}
            </p>
          )}

          {revalidationError && (
            <p className="form-error" role="alert">
              {revalidationError}
            </p>
          )}

          {currentResult && currentResult.blockedItems.length > 0 && (
            <div className="checkout-issues">
              <h2>Action required</h2>
              <ul>
                {currentResult.blockedItems.map((blocked) => (
                  <li key={`${blocked.lineId}-${blocked.reason}`}>
                    {blocked.reason === "price-acknowledgment-required" ? (
                      <>
                        <p>
                          <strong>{blocked.productName ?? "Item"}</strong>
                          {" — current price "}
                          {blocked.currentPrice !== undefined
                            ? formatPrice(blocked.currentPrice)
                            : "unavailable"}
                          {blocked.missingHistoricalPrice
                            ? ". The original price for this saved item is unavailable."
                            : blocked.previousPrice !== undefined
                              ? `. The price changed from ${formatPrice(blocked.previousPrice)}.`
                              : "."}
                        </p>
                        <button
                          type="button"
                          className="secondary-btn"
                          disabled={revalidating || proceeding}
                          onClick={() => {
                            void handleAcknowledge(blocked);
                          }}
                        >
                          Acknowledge price
                          {blocked.currentPrice !== undefined
                            ? ` — ${formatPrice(blocked.currentPrice)}`
                            : ""}
                        </button>
                      </>
                    ) : (
                      <p>{describeBlockedItem(blocked)}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            className="primary-btn"
            disabled={!allValid || revalidating || proceeding}
            onClick={() => {
              void handleProceed();
            }}
          >
            {proceeding ? "VERIFYING…" : "PROCEED TO PAYMENT"}
          </button>
          {proceedMessage && <p role="status">{proceedMessage}</p>}

          <Link to="/cart" className="primary-btn">
            BACK TO BAG
          </Link>
        </div>
      )}
    </section>
  );
}

export default CheckoutPage;
