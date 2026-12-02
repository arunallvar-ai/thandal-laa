"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import type { ActionState } from "@/lib/action";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

interface Props {
  action: Action;
  submit: string;
  children?: ReactNode;
  resetOnSuccess?: boolean;
  variant?: "primary" | "danger" | "secondary";
  className?: string;
}

/**
 * Generic form bound to a server action. It submits through startTransition (not the form `action` prop)
 * so that field values are kept when the server rejects the request.
 */
export function ActionForm({ action, submit, children, resetOnSuccess = false, variant = "primary", className }: Props) {
  const [state, formAction, pending] = useActionState(action, { ok: false } as ActionState);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  return (
    <form ref={ref} onSubmit={onSubmit} className={`form ${className ?? ""}`}>
      {children}
      {state.error ? (
        <p role="alert" className="msg error">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p role="status" className="msg ok">
          {state.message}
        </p>
      ) : null}
      <button type="submit" className={`btn ${variant}`} disabled={pending}>
        {pending ? "…" : submit}
      </button>
    </form>
  );
}
