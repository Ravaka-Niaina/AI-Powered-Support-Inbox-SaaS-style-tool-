import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/server/auth/config";

export const metadata: Metadata = {
  title: "Inbox | Support Inbox",
};

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

export default async function InboxPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  return (
    <main className="inbox-shell">
      <header className="inbox-header">
        <div>
          <strong>Support Inbox</strong>
        </div>
        <form action={signOutAction}>
          <button className="signout-button" type="submit">
            Sign out
          </button>
        </form>
      </header>
      <section className="inbox-empty">
        <p className="auth-kicker">WELCOME</p>
        <h1>{session.user.name ? `Hello, ${session.user.name}` : "Your inbox"}</h1>
        <p>You are signed in and ready to manage support conversations.</p>
      </section>
    </main>
  );
}
