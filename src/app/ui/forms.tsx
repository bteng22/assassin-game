"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { INITIAL_FORM_STATE, type FormState } from "./messages";
import { buttonStyles } from "./styles";

/** Disables itself while its form submits, so a double tap sends one request. */
export function SubmitButton({
  children,
  pendingText,
  className = buttonStyles.primary,
  confirmMessage,
}: {
  children: ReactNode;
  pendingText?: string;
  className?: string;
  /** Asks the browser to confirm before submitting. */
  confirmMessage?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      onClick={(event) => {
        if (confirmMessage && !window.confirm(confirmMessage)) event.preventDefault();
      }}
    >
      {pending && pendingText ? pendingText : children}
    </button>
  );
}

/**
 * A form bound to a Server Action that returns FormState. Shows the action's error below the
 * fields. Children may be a function to refill fields from the last submitted values.
 */
export function ActionForm({
  action,
  children,
  className,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  children: ReactNode | ((state: FormState) => ReactNode);
  className?: string;
}) {
  const [state, formAction] = useActionState(action, INITIAL_FORM_STATE);
  return (
    <form action={formAction} className={className}>
      {typeof children === "function" ? children(state) : children}
      {state.error && (
        <p role="alert" className="mt-2 font-hud text-sm font-bold text-wasted">
          {state.error}
        </p>
      )}
    </form>
  );
}
