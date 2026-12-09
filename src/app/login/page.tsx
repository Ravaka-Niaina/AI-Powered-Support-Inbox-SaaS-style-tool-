import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth, signIn } from "@/server/auth/config";

export const metadata: Metadata = {
  title: "Sign in | Support Inbox",
  description: "Sign in to your support inbox workspace.",
};

async function signInWithGitHub() {
  "use server";
  await signIn("github", { redirectTo: "/inbox" });
}

function BrandMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 36 36"
      width="36"
      height="36"
      fill="none"
    >
      <rect width="36" height="36" rx="10" fill="#EF795E" />
      <path
        d="M9.5 12.25C9.5 10.87 10.62 9.75 12 9.75H24C25.38 9.75 26.5 10.87 26.5 12.25V22C26.5 23.38 25.38 24.5 24 24.5H17.38L12.72 27.93C12.02 28.45 11.04 27.94 11.04 27.08V24.5H12C10.62 24.5 9.5 23.38 9.5 22V12.25Z"
        fill="white"
      />
      <circle cx="14" cy="17" r="1.25" fill="#EF795E" />
      <circle cx="18" cy="17" r="1.25" fill="#EF795E" />
      <circle cx="22" cy="17" r="1.25" fill="#EF795E" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="currentColor"
    >
      <path d="M12 2C6.48 2 2 6.59 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-1.05-.01-1.91-2.78.62-3.37-1.21-3.37-1.21-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.89 1.56 2.34 1.11 2.91.85.09-.66.35-1.11.64-1.36-2.22-.26-4.55-1.14-4.55-5.05 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05A9.3 9.3 0 0 1 12 6.99c.85 0 1.69.12 2.48.34 1.91-1.32 2.74-1.05 2.74-1.05.56 1.41.21 2.45.11 2.71.64.72 1.03 1.63 1.03 2.75 0 3.92-2.34 4.79-4.57 5.04.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.59.69.49A10.15 10.15 0 0 0 22 12.25C22 6.59 17.52 2 12 2Z" />
    </svg>
  );
}

type LoginPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const session = await auth();
  if (session) {
    redirect("/inbox");
  }

  const { error } = await searchParams;
  const authError =
    error === "OAuthCallback"
      ? "GitHub could not complete sign-in. Check the OAuth callback configuration."
      : error
        ? "Sign-in could not be completed. Please try again."
        : null;

  return (
    <main className="auth-shell">
      <section className="auth-story" aria-label="About Support Inbox">
        <div className="auth-story-inner">
          <div className="brand">
            <BrandMark />
            <span>Support Inbox</span>
          </div>

          <div className="story-copy">
            <p className="eyebrow">
              <span />
              AI-POWERED SUPPORT
            </p>
            <h1>Every customer conversation, already understood.</h1>
            <p className="story-description">
              Triage tickets, surface what matters, and help your team respond
              with confidence.
            </p>

            <div className="ticket-preview" aria-label="Ticket preview">
              <div className="preview-head">
                <div className="preview-avatar">JM</div>
                <div>
                  <strong>Julien Martin</strong>
                  <span>Today, 09:42</span>
                </div>
                <div className="preview-status">AI triaged</div>
              </div>
              <div className="preview-ticket">
                <span className="preview-label">
                  Subscription &amp; billing
                </span>
                <p>Can we change our plan before the next billing date?</p>
              </div>
              <div className="preview-insight">
                <span className="insight-icon">✦</span>
                <div>
                  <strong>Suggested action</strong>
                  <p>Billing change · High priority · 2 min response</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="auth-panel" aria-label="Sign in">
        <div className="mobile-brand">
          <BrandMark />
          <span>Support Inbox</span>
        </div>

        <div className="auth-card">
          <p className="auth-kicker">WELCOME BACK</p>
          <h2>Sign in to your workspace</h2>
          <p className="auth-subtitle">
            Continue with your team account to open the inbox.
          </p>

          {authError ? (
            <p className="auth-error" role="alert">
              {authError}
            </p>
          ) : null}

          <form action={signInWithGitHub}>
            <button className="github-button" type="submit">
              <GitHubIcon />
              <span>Continue with GitHub</span>
            </button>
          </form>

          <p className="auth-help">
            Need access?{" "}
            <a href="mailto:hello@supportinbox.app">
              Contact your workspace admin
            </a>
          </p>
        </div>

        <footer>
          <a href="/privacy">Privacy</a>
          <span aria-hidden="true">·</span>
          <a href="/terms">Terms</a>
        </footer>
      </section>
    </main>
  );
}
