import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SupportInboxLogo } from "@/components/support-inbox-logo";
import { auth, signIn } from "@/server/auth/config";

export const metadata: Metadata = {
  title: "Sign in | Support Inbox",
  description: "Sign in to your support inbox workspace.",
};

async function signInWithPassword(formData: FormData) {
  "use server";

  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      redirectTo: "/inbox",
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "type" in error &&
      error.type === "CredentialsSignin"
    ) {
      redirect("/login?error=CredentialsSignin");
    }
    throw error;
  }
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
    error === "CredentialsSignin"
      ? "Email or password is incorrect, or the invitation has expired."
      : error
        ? "Sign-in could not be completed. Please try again."
        : null;

  return (
    <main className="auth-shell">
      <section className="auth-story" aria-label="About Support Inbox">
        <div className="auth-story-inner">
          <SupportInboxLogo />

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
        <SupportInboxLogo />

        <div className="auth-card">
          <p className="auth-kicker">WELCOME BACK</p>
          <h2>Sign in to your workspace</h2>
          <p className="auth-subtitle">
            Sign in with your team email and password to open the inbox.
          </p>

          {authError ? (
            <p className="auth-error" role="alert">
              {authError}
            </p>
          ) : null}

          <form action={signInWithPassword} className="credentials-form">
            <label htmlFor="loginEmail">
              Email address
              <input
                autoComplete="email"
                id="loginEmail"
                maxLength={254}
                name="email"
                placeholder="you@example.com"
                required
                type="email"
              />
            </label>
            <label htmlFor="loginPassword">
              Password
              <input
                autoComplete="current-password"
                id="loginPassword"
                name="password"
                required
                type="password"
              />
            </label>
            <button className="credentials-button" type="submit">
              Sign in with email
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
