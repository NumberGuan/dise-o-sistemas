import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router";
import { useConfirmation } from "~/components/ConfirmationDialog";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type FieldError = { field: HTMLElement; message: string };

function isControl(field: HTMLElement): field is Control {
  return field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement;
}

function errorMessage(field: HTMLElement): string {
  if (!field.isConnected) return "";
  if (!isControl(field)) return field.dataset.validationMessage ?? "";
  if (!field.willValidate || field.hasAttribute("data-validation-skip")) return "";
  const { validity } = field;
  if (validity.valueMissing || (field.required && !field.value.trim())) {
    return field instanceof HTMLSelectElement ? "Seleccioná una opción." : "Completá este campo.";
  }
  if (validity.typeMismatch) return field.type === "email" ? "Ingresá un correo electrónico válido." : "Ingresá un valor válido.";
  if (validity.badInput) return "Ingresá un número válido.";
  if (validity.rangeUnderflow) return `El valor mínimo es ${field.getAttribute("min")}.`;
  if (validity.rangeOverflow) return `El valor máximo es ${field.getAttribute("max")}.`;
  if (validity.stepMismatch) return "Revisá el valor y los decimales permitidos.";
  if (validity.patternMismatch) return field.title || "Revisá el formato de este campo.";
  if (!(field instanceof HTMLSelectElement) && field.value && field.minLength > 0 && field.value.length < field.minLength) return `Ingresá al menos ${field.minLength} caracteres.`;
  if (validity.tooLong) return "El texto supera la cantidad de caracteres permitida.";
  return validity.valid ? "" : "Revisá este campo.";
}

function Feedback({ field, message }: FieldError) {
  const id = useId();
  const container = isControl(field) ? field.closest("label") ?? field.parentElement : field;
  useEffect(() => {
    const previousInvalid = field.getAttribute("aria-invalid");
    const previousDescription = field.getAttribute("aria-describedby");
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", [previousDescription, id].filter(Boolean).join(" "));
    return () => {
      if (previousInvalid === null) field.removeAttribute("aria-invalid");
      else field.setAttribute("aria-invalid", previousInvalid);
      if (previousDescription === null) field.removeAttribute("aria-describedby");
      else field.setAttribute("aria-describedby", previousDescription);
    };
  }, [field, id]);
  return container ? createPortal(<span id={id} role="alert" className="form-field-error">{message}</span>, container) : null;
}

/** Shared feedback for native forms, router forms and buttons that save locally. */
export default function FormValidation({ children }: { children: ReactNode }) {
  const location = useLocation();
  const requestConfirmation = useConfirmation();
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [focusRequest, setFocusRequest] = useState<{ field: HTMLElement } | null>(null);
  const fieldKeys = useRef(new WeakMap<HTMLElement, number>());
  const nextKey = useRef(0);
  const approvedActions = useRef(new WeakSet<Element>());
  const approvedForms = useRef(new WeakSet<HTMLFormElement>());
  const editedForms = useRef(new WeakSet<HTMLFormElement>());

  useEffect(() => { setErrors([]); setFocusRequest(null); }, [location.key]);
  useEffect(() => {
    if (!focusRequest) return;
    const frame = requestAnimationFrame(() => {
      const field = focusRequest.field;
      if (!field.isConnected) return;
      const target = isControl(field) ? field : field.querySelector<HTMLElement>("input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])");
      target?.focus({ preventScroll: true });
      (target ?? field).scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusRequest]);

  function validate(form: HTMLFormElement, complete = false) {
    const next = Array.from(form.querySelectorAll<HTMLElement>("input, select, textarea, [data-validation-message]"))
      .filter(field => complete || !field.hasAttribute("data-validation-complete"))
      .map(field => ({ field, message: errorMessage(field) })).filter(error => error.message);
    setErrors(next);
    if (next[0]) setFocusRequest({ field: next[0].field });
    return next.length === 0;
  }

  function refresh() {
    if (!errors.length) return;
    // Wait for controlled fields and conditional rows to reflect the user's edit.
    requestAnimationFrame(() => setErrors(current => current.map(error => ({ ...error, message: errorMessage(error.field) })).filter(error => error.message)));
  }

  function needsConfirmation(form: HTMLFormElement) {
    return form.getAttribute("method")?.toLowerCase() !== "get"
      && !form.hasAttribute("data-confirm-skip")
      && form.getAttribute("action") !== "/logout";
  }

  function hasUnsavedChanges() {
    return Array.from(document.querySelectorAll<HTMLFormElement>("form"))
      .filter(form => !form.hasAttribute("data-confirm-skip") && form.getAttribute("method")?.toLowerCase() !== "get")
      .some(form => editedForms.current.has(form));
  }

  function confirmAction(action: Element, onConfirm: () => void, isCancel = false) {
    const label = action.textContent?.trim() || action.getAttribute("aria-label") || "Confirmar";
    requestConfirmation({
      title: isCancel ? "¿Querés cancelar?" : "¿Confirmás esta operación?",
      description: isCancel
        ? "Los datos que todavía no guardaste se perderán."
        : "Se guardarán los datos y se aplicará la acción seleccionada.",
      confirmLabel: isCancel ? "Sí, cancelar" : label,
      onConfirm,
    });
  }

  return <div className="contents"
    onInvalidCapture={event => {
      const field = event.target;
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
        event.preventDefault();
        if (field.form) validate(field.form);
      }
    }}
    onSubmitCapture={event => {
      if (!(event.target instanceof HTMLFormElement)) return;
      const form = event.target;
      if (!validate(form)) {
        event.preventDefault();
        event.stopPropagation();
      } else if (approvedForms.current.delete(form) || !needsConfirmation(form)) {
        return;
      } else {
        event.preventDefault();
        event.stopPropagation();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        confirmAction(submitter instanceof HTMLElement ? submitter : form, () => {
          if (!form.isConnected) return;
          approvedForms.current.add(form);
          form.requestSubmit(submitter instanceof HTMLElement ? submitter : undefined);
        });
      }
    }}
    onClickCapture={event => {
      const action = event.target instanceof Element ? event.target.closest<HTMLElement>("button, a") : null;
      if (!action) return;
      if (approvedActions.current.delete(action)) return;
      const button = action instanceof HTMLButtonElement ? action : null;
      if (button?.disabled || action.hasAttribute("data-confirm-skip")) return;
      const validationButton = button?.matches("[data-validate-form]") ? button : null;
      if (validationButton?.form && !validate(validationButton.form, validationButton.hasAttribute("data-validate-complete"))) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const label = action.textContent?.trim().toLowerCase();
      const isCancel = label === "cancelar" || (label === "volver al listado" && hasUnsavedChanges());
      const isSaveButton = !!validationButton?.form && needsConfirmation(validationButton.form);
      const isStateChange = action.hasAttribute("data-confirm-action");
      if (isCancel || isSaveButton || isStateChange) {
        event.preventDefault();
        event.stopPropagation();
        confirmAction(action, () => {
          if (!action.isConnected) return;
          approvedActions.current.add(action);
          action.click();
        }, isCancel);
      } else if (errors.length) refresh();
    }}
    onInputCapture={event => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) {
        if (event.target.form) editedForms.current.add(event.target.form);
      }
      refresh();
    }}
    onChangeCapture={event => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) {
        if (event.target.form) editedForms.current.add(event.target.form);
      }
      refresh();
    }}
    onResetCapture={event => {
      if (event.target instanceof HTMLFormElement) editedForms.current.delete(event.target);
      setErrors([]);
    }}>
    {children}
    {errors.map(error => {
      if (!fieldKeys.current.has(error.field)) fieldKeys.current.set(error.field, nextKey.current++);
      return <Feedback key={fieldKeys.current.get(error.field)} {...error} />;
    })}
  </div>;
}
