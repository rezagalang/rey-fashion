import { useEffect, useRef, useState } from "react";
import type { CartLineExtended } from "../../store/cart-store";
import { useCartStore } from "../../store/cart-store";
import { findVariantTargetCollisions } from "../../store/cart-collision";
import type { CartProduct } from "../../types/product";

interface AmbiguousLineResolverProps {
  line: CartLineExtended;
  product: CartProduct | null;
  onClose: () => void;
}

function AmbiguousLineResolver({
  line,
  product,
  onClose,
}: AmbiguousLineResolverProps) {
  const items = useCartStore((state) => state.items);
  const resolveAmbiguousLineExplicit = useCartStore(
    (state) => state.resolveAmbiguousLineExplicit,
  );
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [mergeExisting, setMergeExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const requestTokenRef = useRef(0);

  useEffect(
    () => () => {
      requestTokenRef.current += 1;
      controllerRef.current?.abort();
      controllerRef.current = null;
    },
    [],
  );

  const backendProduct =
    product && product.source === "backend" && product.variants.length > 0
      ? product
      : null;
  const selectedVariant =
    backendProduct && selectedVariantId
      ? backendProduct.variants.find(
          (variant) => variant.id === selectedVariantId,
        )
      : undefined;
  const collisions =
    backendProduct && selectedVariant
      ? findVariantTargetCollisions(items, line.id, {
          productSlug: backendProduct.slug,
          backendProductId: backendProduct.id,
          variantId: selectedVariant.id,
          size: selectedVariant.size,
          color: selectedVariant.color,
        })
      : [];
  const blockingCollision = collisions.some(
    (collision) => collision.classification === "block",
  );
  const mergeCollision = collisions.find(
    (collision) => collision.classification === "merge-required",
  );

  const handleConfirm = async () => {
    if (!backendProduct || !selectedVariantId) {
      setError("Select the exact backend product variant first.");
      return;
    }
    if (blockingCollision) {
      setError(
        "Another unresolved saved entry may match this variant. Resolve or remove that entry separately first.",
      );
      return;
    }
    if (mergeCollision && !mergeExisting) {
      setError(
        "This variant already exists in your bag. Confirm merging the entries or keep this entry separate.",
      );
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    const token = ++requestTokenRef.current;
    setBusy(true);
    setError(null);
    try {
      const resolved = await resolveAmbiguousLineExplicit(
        line.id,
        {
          productSlug: backendProduct.slug,
          variantId: selectedVariantId,
          ...(mergeCollision && mergeExisting ? { mergeExisting: true } : {}),
        },
        { signal: controller.signal },
      );
      if (token !== requestTokenRef.current) return;
      controllerRef.current = null;
      if (controller.signal.aborted) {
        setError("Resolution cancelled. Your cart was not changed.");
        return;
      }
      if (!resolved) {
        setError(
          "Could not resolve this saved item. Your cart was not changed.",
        );
        return;
      }
      onClose();
    } catch {
      if (token !== requestTokenRef.current) return;
      controllerRef.current = null;
      setError(
        controller.signal.aborted
          ? "Resolution cancelled. Your cart was not changed."
          : "Could not resolve this saved item. Your cart was not changed.",
      );
    } finally {
      if (token === requestTokenRef.current) {
        controllerRef.current = null;
        setBusy(false);
      }
    }
  };

  const handleCancel = () => {
    requestTokenRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    setBusy(false);
    setError("Resolution cancelled. Your cart was not changed.");
  };

  return (
    <div className="ambiguous-resolver" aria-label="Resolve saved cart entry">
      <p className="cart-item-unit">
        Choose the exact backend product and variant for this saved entry. The
        original entry remains unchanged until you confirm.
      </p>
      {backendProduct ? (
        <>
          <p className="cart-item-unit">
            Product: <strong>{backendProduct.name}</strong> ({backendProduct.slug})
          </p>
          <label>
            <span>Exact variant</span>
            <select
              aria-label="Select exact variant"
              value={selectedVariantId}
              disabled={busy}
              onChange={(event) => {
                setSelectedVariantId(event.target.value);
                setMergeExisting(false);
                setError(null);
              }}
            >
              <option value="">Select a variant…</option>
              {backendProduct.variants.map((variant) => (
                <option key={variant.id} value={variant.id}>
                  {variant.size} / {variant.color} — {variant.id}
                </option>
              ))}
            </select>
          </label>
          {blockingCollision && (
            <p className="form-error" role="alert">
              Another unresolved saved entry may match this variant. Resolve or
              remove that entry separately first.
            </p>
          )}
          {mergeCollision && (
            <label className="filter-check">
              <input
                type="checkbox"
                checked={mergeExisting}
                disabled={busy}
                onChange={(event) => setMergeExisting(event.target.checked)}
              />
              <span>
                Merge with the existing line for this exact variant
              </span>
            </label>
          )}
        </>
      ) : (
        <p className="cart-item-unit">
          Backend product options are not available yet. Retry loading product
          details or keep this entry separate.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="ambiguous-resolver-actions">
        <button
          type="button"
          className="secondary-btn"
          disabled={
            busy ||
            !backendProduct ||
            !selectedVariantId ||
            blockingCollision
          }
          onClick={() => {
            void handleConfirm();
          }}
        >
          Confirm resolution
        </button>
        {busy && (
          <button
            type="button"
            className="text-btn"
            onClick={handleCancel}
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          className="text-btn"
          disabled={busy}
          onClick={onClose}
        >
          Keep as separate entry
        </button>
      </div>
    </div>
  );
}

export default AmbiguousLineResolver;
