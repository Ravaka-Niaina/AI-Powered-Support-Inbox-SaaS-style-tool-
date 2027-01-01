"use client";

import { useActionState } from "react";

import {
  submitTicketAction,
  type TicketSubmissionState,
} from "@/app/(public)/tickets/new/actions";

const initialState: TicketSubmissionState = { status: "idle" };

export function TicketCreationForm({
  tenantId,
  tenantSlug,
  idempotencyKey,
}: {
  tenantId: string;
  tenantSlug: string;
  idempotencyKey: string;
}) {
  const [state, formAction, isPending] = useActionState(
    submitTicketAction,
    initialState,
  );

  if (state.status === "success") {
    return (
      <section className="ticket-confirmation" role="status" aria-live="polite">
        <p className="ticket-kicker">REQUEST RECEIVED</p>
        <h2>Ticket created.</h2>
        <p>{state.message}</p>
        <p className="ticket-reference">
          Ticket reference <code>{state.ticketId}</code>
        </p>
      </section>
    );
  }

  return (
    <form className="ticket-form" action={formAction} aria-busy={isPending}>
      <input type="hidden" name="tenantId" value={tenantId} />
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

      {state.status === "error" ? (
        <div className="ticket-form-error" role="alert">
          <p>{state.message}</p>
          {state.fieldErrors?.length ? (
            <ul>
              {state.fieldErrors.map((error, index) => (
                <li key={`${index}-${error}`}>{error}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <label htmlFor="subject">
        Subject
        <input
          id="subject"
          name="subject"
          type="text"
          minLength={3}
          maxLength={200}
          required
        />
      </label>

      <label htmlFor="body">
        Details
        <textarea
          id="body"
          name="body"
          minLength={10}
          maxLength={5000}
          rows={7}
          required
        />
      </label>

      <button className="ticket-submit" type="submit" disabled={isPending}>
        {isPending ? "Creating..." : "Create ticket"}
      </button>
    </form>
  );
}
