import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useLocation } from "react-router";

type Confirmation = {
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
};

type ConfirmationDialogProps = Confirmation & {
  children?: ReactNode;
  confirmDisabled?: boolean;
  onDismiss: () => void;
};

export function ConfirmationDialog({
  title, description, confirmLabel, cancelLabel = "Volver", onConfirm,
  children, confirmDisabled, onDismiss,
}: ConfirmationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    cancelRef.current?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  function dismiss() {
    dialogRef.current?.close();
    onDismiss();
  }

  return (
    <dialog
      ref={dialogRef}
      className="confirmation-dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); }}
      onCancel={event => { event.preventDefault(); dismiss(); }}
    >
      <h2 id={titleId} className="confirmation-dialog__title">{title}</h2>
      {description && <p id={descriptionId} className="confirmation-dialog__description">{description}</p>}
      {children}
      <div className="confirmation-dialog__actions">
        <button ref={cancelRef} type="button" onClick={dismiss}>{cancelLabel}</button>
        <button type="button" disabled={confirmDisabled} onClick={() => {
          dismiss();
          onConfirm();
        }}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}

const ConfirmationContext = createContext<((confirmation: Confirmation) => void) | null>(null);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const { key } = useLocation();
  const [request, setRequest] = useState<{ key: string; confirmation: Confirmation } | null>(null);

  useEffect(() => {
    setRequest(current => current?.key === key ? current : null);
  }, [key]);

  return (
    <ConfirmationContext.Provider value={confirmation => setRequest({ key, confirmation })}>
      {children}
      {request?.key === key && <ConfirmationDialog {...request.confirmation} onDismiss={() => setRequest(null)} />}
    </ConfirmationContext.Provider>
  );
}

export function useConfirmation() {
  const requestConfirmation = useContext(ConfirmationContext);
  if (!requestConfirmation) throw new Error("ConfirmationProvider is required");
  return requestConfirmation;
}
