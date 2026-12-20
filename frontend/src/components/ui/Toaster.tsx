import { useToastStore } from "../../store/toast-store";
import { Check, X } from "lucide-react";

function Toaster() {
  const message = useToastStore((state) => state.message);
  const dismiss = useToastStore((state) => state.dismiss);

  if (!message) return null;

  return (
    <div className="toast" role="status" aria-live="polite">
      <Check size={15} aria-hidden="true" />
      <span>{message}</span>
      <button type="button" onClick={dismiss} aria-label="Dismiss notification">
        <X size={14} />
      </button>
    </div>
  );
}

export default Toaster;
