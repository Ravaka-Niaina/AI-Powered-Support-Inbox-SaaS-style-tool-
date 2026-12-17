import { config as loadDotenv } from "dotenv";

async function runWorker() {
  loadDotenv({ path: ".env.local" });

  const [
    { createLocalLlamaTriageProvider },
    { createResendEmailProvider },
    { db },
    { processNextEmailEvent },
    { loadTicketWorkerConfig, processNextTicketCreatedEvent },
  ] = await Promise.all([
    import("@/features/ai-triage/providers/local-llama"),
    import("@/server/integrations/email/provider"),
    import("@/server/db"),
    import("@/worker/handlers/process-email-event"),
    import("@/worker/handlers/process-ticket-created"),
  ]);

  try {
    const provider = createLocalLlamaTriageProvider();
    const emailProvider = createResendEmailProvider();
    const config = loadTicketWorkerConfig();
    const pollIntervalMs = readPollInterval(process.env.WORKER_POLL_INTERVAL_MS);
    let stopping = false;

    process.once("SIGINT", () => {
      stopping = true;
    });
    process.once("SIGTERM", () => {
      stopping = true;
    });

    console.info("Support inbox outbox worker started.");
    while (!stopping) {
      let worked = false;
      try {
        if (provider) {
          worked = await processNextTicketCreatedEvent(provider, config);
        }
        worked =
          (await processNextEmailEvent(emailProvider, config)) || worked;
      } catch (error) {
        console.error("AI outbox worker iteration failed.", error);
      }

      if (!worked && !stopping) {
        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      }
    }

    console.info("AI outbox worker stopped.");
  } finally {
    await db.$client.end();
  }
}

function readPollInterval(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 1000;

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 100 || parsed > 60_000) {
    throw new Error(
      "WORKER_POLL_INTERVAL_MS must be an integer between 100 and 60000.",
    );
  }
  return parsed;
}

void runWorker().catch((error: unknown) => {
  console.error("AI outbox worker stopped after a fatal error.", error);
  process.exitCode = 1;
});
