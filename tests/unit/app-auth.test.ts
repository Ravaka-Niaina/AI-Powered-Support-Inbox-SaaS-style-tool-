import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const where = vi.fn();
  const innerJoin = vi.fn(() => ({ where }));
  const from = vi.fn(() => ({ innerJoin }));
  const select = vi.fn(() => ({ from }));

  return { where, select };
});

vi.mock("@/server/auth/config", () => ({
  auth: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: { select: dbMocks.select },
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

import { redirect } from "next/navigation";
import { auth, signIn, signOut } from "@/server/auth/config";
import InboxPage from "@/app/(agent)/inbox/page";
import LoginPage from "@/app/login/page";

const mockAuth = vi.mocked(auth);
const mockSignIn = vi.mocked(signIn);
const mockSignOut = vi.mocked(signOut);
const mockRedirect = vi.mocked(redirect);

type ElementWithChildren = ReactElement<{ children?: ReactNode }>;

function findElement(
  node: ReactNode,
  predicate: (element: ReactElement) => boolean,
): ReactElement | undefined {
  if (!isValidElement(node)) {
    return undefined;
  }

  const element = node as ElementWithChildren;
  if (predicate(element)) {
    return element;
  }

  for (const child of Children.toArray(element.props.children)) {
    const match = findElement(child, predicate);
    if (match) {
      return match;
    }
  }

  return undefined;
}

function textContent(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (!isValidElement(node)) {
    return Children.toArray(node).map(textContent).join("");
  }

  return textContent((node as ElementWithChildren).props.children);
}

function findTextElement(
  node: ReactNode,
  tagName: string,
  expectedText: string,
) {
  return findElement(
    node,
    (element) =>
      element.type === tagName &&
      textContent((element as ElementWithChildren).props.children) ===
        expectedText,
  );
}

function isAlert(element: ReactElement): boolean {
  return (element.props as { role?: string }).role === "alert";
}

function actionFrom(form: ReactElement): () => Promise<void> {
  const action = (form as ReactElement<{ action: unknown }>).props.action;
  if (typeof action !== "function") {
    throw new Error("Expected the form to have a server action.");
  }
  return action as () => Promise<void>;
}

describe("login page", () => {
  beforeEach(() => {
    mockAuth.mockReset();
    mockSignIn.mockReset();
    mockSignOut.mockReset();
    mockRedirect.mockClear();
    dbMocks.where.mockReset().mockResolvedValue([]);
  });

  it("shows GitHub sign-in for unauthenticated visitors", async () => {
    mockAuth.mockResolvedValueOnce(null as never);

    const page = await LoginPage({ searchParams: Promise.resolve({}) });

    expect(findTextElement(page, "h2", "Sign in to your workspace")).toBeDefined();
    expect(
      findTextElement(page, "span", "Continue with GitHub"),
    ).toBeDefined();
    expect(findElement(page, (element) => element.type === "form")).toBeDefined();
    expect(findElement(page, isAlert)).toBeUndefined();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("displays the OAuth callback error clearly", async () => {
    mockAuth.mockResolvedValueOnce(null as never);

    const page = await LoginPage({
      searchParams: Promise.resolve({ error: "OAuthCallback" }),
    });

    const alert = findElement(page, isAlert);
    expect(alert).toBeDefined();
    expect(textContent(alert)).toContain(
      "GitHub could not complete sign-in. Check the OAuth callback configuration.",
    );
  });

  it("shows a generic message for other sign-in errors", async () => {
    mockAuth.mockResolvedValueOnce(null as never);

    const page = await LoginPage({
      searchParams: Promise.resolve({ error: "AccessDenied" }),
    });

    const alert = findElement(page, isAlert);
    expect(textContent(alert)).toBe(
      "Sign-in could not be completed. Please try again.",
    );
  });

  it("redirects an authenticated visitor to the inbox", async () => {
    mockAuth.mockResolvedValueOnce({ user: { id: "user-1" } } as never);

    await expect(
      LoginPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("NEXT_REDIRECT:/inbox");
    expect(mockRedirect).toHaveBeenCalledWith("/inbox");
  });

  it("starts GitHub sign-in and returns the user to the inbox", async () => {
    mockAuth.mockResolvedValueOnce(null as never);
    mockSignIn.mockResolvedValueOnce(undefined as never);

    const page = await LoginPage({ searchParams: Promise.resolve({}) });
    const form = findElement(page, (element) => element.type === "form");

    await actionFrom(form!)();

    expect(mockSignIn).toHaveBeenCalledWith("github", { redirectTo: "/inbox" });
  });
});

describe("inbox page", () => {
  beforeEach(() => {
    mockAuth.mockReset();
    mockSignIn.mockReset();
    mockSignOut.mockReset();
    mockRedirect.mockClear();
  });

  it("redirects visitors without a user session to login", async () => {
    mockAuth.mockResolvedValueOnce(null as never);

    await expect(InboxPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mockRedirect).toHaveBeenCalledWith("/login");
  });

  it("greets the signed-in user and provides sign-out", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1", name: "Ada Lovelace" },
    } as never);
    mockSignOut.mockResolvedValueOnce(undefined as never);

    const page = await InboxPage();
    const form = findElement(page, (element) => element.type === "form");

    expect(findTextElement(page, "h1", "Hello, Ada Lovelace")).toBeDefined();
    expect(findTextElement(page, "button", "Sign out")).toBeDefined();
    await actionFrom(form!)();

    expect(mockSignOut).toHaveBeenCalledWith({ redirectTo: "/login" });
  });

  it("uses the default inbox heading when the session has no user name", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1" },
    } as never);

    const page = await InboxPage();

    expect(findTextElement(page, "h1", "Your inbox")).toBeDefined();
  });

  it("offers workspace setup when the user has no memberships", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1", name: "Ada Lovelace" },
    } as never);

    const page = await InboxPage();

    expect(findTextElement(page, "button", "Create workspace")).toBeDefined();
    expect(
      findElement(
        page,
        (element) =>
          element.type === "input" &&
          (element.props as { name?: string }).name === "workspaceName",
      ),
    ).toBeDefined();
  });

  it("links each workspace to its tenant-specific ticket form", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1", name: "Ada Lovelace" },
    } as never);
    dbMocks.where.mockResolvedValueOnce([
      { id: "tenant-1", name: "Acme Support", slug: "acme-support" },
    ]);

    const page = await InboxPage();
    const link = findElement(
      page,
      (element) =>
        (element as ReactElement<{ href?: string }>).props.href ===
        "/tickets/new?tenantSlug=acme-support",
    );

    expect(link).toBeDefined();
  });
});
