"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type {
  ActivityItem,
  TicketDashboardItem,
} from "@/features/tickets/application/manage-tickets";
import { SupportInboxLogo } from "@/components/support-inbox-logo";

type DashboardView = "inbox" | "activity";
type Filters = {
  status: string;
  category: string;
  priority: string;
  search: string;
};
type ReplyHistoryItem = {
  id: string;
  body: string;
  status: "draft" | "pending" | "sent" | "failed";
  createdAt: string;
  sentAt: string | null;
  authorName: string;
};
type ReplyDetails = {
  aiDraftReply: string | null;
  draftBody: string | null;
  pending: boolean;
  replies: ReplyHistoryItem[];
  notification: {
    status: "pending" | "processing" | "completed" | "failed";
    attempts: number;
  } | null;
};

const emptyFilters: Filters = {
  status: "",
  category: "",
  priority: "",
  search: "",
};

const MAX_REPLY_LENGTH = 10_000;

const statusLabels: Record<string, string> = {
  new: "New",
  in_progress: "In progress",
  resolved: "Resolved",
};

const categoryLabels: Record<string, string> = {
  billing: "Billing",
  bug: "Bug",
  feature_request: "Feature request",
  other: "Other",
};

const priorityLabels: Record<string, string> = {
  urgent: "Urgent",
  high: "High",
  normal: "Normal",
  low: "Low",
};

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function relativeTime(value: string) {
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 60_000),
  );
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

let verifyIfReplyBodyIsEmptyTimerId: NodeJS.Timeout;

function activityTitle(event: ActivityItem) {
  const details = event.details;
  switch (event.eventType) {
    case "ticket.created":
      return `Ticket received from ${event.customerName}`;
    case "ticket.ai_triaged":
      return "AI triage completed";
    case "ticket.ai_triage_failed":
      return "AI triage failed; manual review needed";
    case "ticket.status_changed":
      return `Status changed from ${statusLabels[String(details.from)] ?? String(details.from)} to ${statusLabels[String(details.to)] ?? String(details.to)}`;
    case "ticket.category_overridden":
      return `Category override: ${categoryLabels[String(details.to)] ?? "AI suggestion restored"}`;
    case "ticket.priority_overridden":
      return `Priority override: ${priorityLabels[String(details.to)] ?? "AI suggestion restored"}`;
    case "reply.send_queued":
      return details.retry
        ? "Reply delivery retry queued"
        : "Agent queued a reply";
    case "reply.draft_saved":
      return "Agent saved a reply draft";
    case "reply.sent":
      return "Reply sent to customer";
    case "reply.delivery_failed":
      return "Reply delivery failed";
    case "ticket.high_priority_notification_queued":
      return "High-priority notification queued";
    case "ticket.high_priority_notification_sent":
      return "High-priority notification sent";
    case "ticket.high_priority_notification_failed":
      return "High-priority notification delivery failed";
    case "ticket.high_priority_notification_retry_queued":
      return "High-priority notification retry queued";
    default:
      return event.eventType.replaceAll(".", " ");
  }
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function InboxDashboard({
  tenantId,
  workspaceName,
  workspaceSlug,
  agentName,
  canManageMembers,
  signOutAction,
}: {
  tenantId: string;
  workspaceName: string;
  workspaceSlug: string;
  agentName: string;
  canManageMembers: boolean;
  signOutAction: () => Promise<void>;
}) {
  const [activeView, setActiveView] = useState<DashboardView>("inbox");
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [searchInput, setSearchInput] = useState("");
  const [items, setItems] = useState<TicketDashboardItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextOffset, setNextOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [activityError, setActivityError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [replyBody, setReplyBody] = useState("");
  const [isReplyBodyEmpty, setIsReplyBodyEmpty] = useState(true);
  const [replyDetails, setReplyDetails] = useState<ReplyDetails | null>(null);
  const [replyLoading, setReplyLoading] = useState(false);
  const [replySaving, setReplySaving] = useState(false);
  const [replyError, setReplyError] = useState("");
  const [replyDirty, setReplyDirty] = useState(false);
  const [notificationRetrying, setNotificationRetrying] = useState(false);

  const replyBodyRef = useRef<HTMLTextAreaElement>(null);

  const selectedTicket = items.find((item) => item.id === selectedId);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = {
      status: params.get("status") ?? "",
      category: params.get("category") ?? "",
      priority: params.get("priority") ?? "",
      search: params.get("search") ?? "",
    };
    setFilters(initial);
    setSearchInput(initial.search);
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setFilters((current) =>
        current.search === searchInput
          ? current
          : { ...current, search: searchInput },
      );
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
    );
  }, [filters]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      tenantId,
      limit: "25",
      offset: "0",
    });
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value);
    }

    setLoading(true);
    setError("");
    fetch(`/api/tickets?${params}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error ?? "Could not load tickets.");
        }
        return payload as {
          items: TicketDashboardItem[];
          totalCount: number;
          nextOffset: number;
          hasMore: boolean;
        };
      })
      .then((result) => {
        setItems(result.items);
        setTotalCount(result.totalCount);
        setNextOffset(result.nextOffset);
        setHasMore(result.hasMore);
        setSelectedId((current) =>
          result.items.some((ticket) => ticket.id === current)
            ? current
            : (result.items[0]?.id ?? ""),
        );
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "AbortError")
          return;
        setError(
          cause instanceof Error ? cause.message : "Could not load tickets.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [tenantId, filters, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ tenantId });
    if (activeView === "inbox" && selectedId) {
      params.set("ticketId", selectedId);
    }
    setActivityError("");
    fetch(`/api/tickets/activity?${params}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error ?? "Could not load activity.");
        }
        return payload as { items: ActivityItem[] };
      })
      .then((payload) => setActivity(payload.items))
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "AbortError")
          return;
        setActivityError(
          cause instanceof Error ? cause.message : "Could not load activity.",
        );
      });
    return () => controller.abort();
  }, [activeView, selectedId, tenantId, reloadKey]);

  useEffect(() => {
    if (!selectedId) {
      setReplyDetails(null);
      setReplyBody("");
      return;
    }

    const controller = new AbortController();
    setReplyLoading(true);
    setReplyError("");
    setReplyDirty(false);
    setReplyDetails(null);
    setReplyBody("");
    fetch(
      `/api/tickets/${encodeURIComponent(selectedId)}/replies?tenantId=${encodeURIComponent(tenantId)}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error ?? "Could not load reply details.");
        }
        return payload as ReplyDetails;
      })
      .then((payload) => {
        setReplyDetails(payload);
        const alreadySent = payload.replies.some(
          (reply) => reply.status === "sent" || reply.status === "pending",
        );
        setReplyBody(
          payload.draftBody ??
            (alreadySent ? "" : (payload.aiDraftReply ?? "")),
        );
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "AbortError")
          return;
        setReplyError(
          cause instanceof Error
            ? cause.message
            : "Could not load reply details.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setReplyLoading(false);
      });

    return () => controller.abort();
  }, [selectedId, tenantId, reloadKey, selectedTicket?.aiDraftReply]);

  useEffect(() => {
    if (
      !selectedId ||
      (!replyDetails?.pending &&
        replyDetails?.notification?.status !== "pending" &&
        replyDetails?.notification?.status !== "processing")
    ) {
      return;
    }

    const refresh = async () => {
      try {
        const response = await fetch(
          `/api/tickets/${encodeURIComponent(selectedId)}/replies?tenantId=${encodeURIComponent(tenantId)}`,
          { cache: "no-store" },
        );
        const payload = await response.json();
        if (response.ok) setReplyDetails(payload as ReplyDetails);
      } catch (cause) {
        setReplyError(
          cause instanceof Error
            ? cause.message
            : "Could not refresh delivery status.",
        );
      }
    };
    const interval = window.setInterval(() => void refresh(), 3000);
    return () => window.clearInterval(interval);
  }, [
    replyDetails?.notification?.status,
    replyDetails?.pending,
    selectedId,
    tenantId,
  ]);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3000);
  }, []);

  const updateFilters = useCallback((next: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...next }));
  }, []);

  async function refreshReplyDetails(ticketId: string) {
    const response = await fetch(
      `/api/tickets/${encodeURIComponent(ticketId)}/replies?tenantId=${encodeURIComponent(tenantId)}`,
      { cache: "no-store" },
    );
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error ?? "Could not refresh reply details.");
    }
    setReplyDetails(payload as ReplyDetails);
  }

  async function submitReply(action: "save" | "send") {
    if (!selectedTicket || replySaving) return;

    if (!replyBodyRef.current) return;
    const replyContent = replyBodyRef.current as { value: string };

    if (replyContent.value.length > MAX_REPLY_LENGTH) {
      setReplyError("Replies cannot exceed 10,000 characters.");
      return;
    }
    setReplySaving(true);
    setReplyError("");
    try {
      const response = await fetch(
        `/api/tickets/${encodeURIComponent(selectedTicket.id)}/replies`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tenantId, body: replyContent.value, action }),
        },
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not save this reply.");
      }
      setReplyDirty(false);
      if (action === "send") {
        replyContent.value = "";
      }
      await refreshReplyDetails(selectedTicket.id);
      showNotice(
        action === "send"
          ? "Reply queued for email delivery."
          : "Reply draft saved.",
      );
    } catch (cause) {
      setReplyError(
        cause instanceof Error ? cause.message : "Could not save this reply.",
      );
    } finally {
      setReplySaving(false);
    }
  }

  async function retryReply(replyId: string) {
    if (!selectedTicket || replySaving) return;
    setReplySaving(true);
    setReplyError("");
    try {
      const response = await fetch(
        `/api/tickets/${encodeURIComponent(selectedTicket.id)}/replies`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tenantId, action: "retry", replyId }),
        },
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not retry this reply.");
      }
      await refreshReplyDetails(selectedTicket.id);
      showNotice("Reply delivery retry queued.");
    } catch (cause) {
      setReplyError(
        cause instanceof Error ? cause.message : "Could not retry this reply.",
      );
    } finally {
      setReplySaving(false);
    }
  }

  async function retryNotification() {
    if (!selectedTicket || notificationRetrying) return;
    setNotificationRetrying(true);
    setReplyError("");
    try {
      const response = await fetch(
        `/api/tickets/${encodeURIComponent(selectedTicket.id)}/notifications`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tenantId }),
        },
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not retry this notification.");
      }
      await refreshReplyDetails(selectedTicket.id);
      showNotice("Notification retry queued.");
    } catch (cause) {
      setReplyError(
        cause instanceof Error
          ? cause.message
          : "Could not retry this notification.",
      );
    } finally {
      setNotificationRetrying(false);
    }
  }

  async function changeTicket(changes: {
    status?: string;
    categoryOverride?: string | null;
    priorityOverride?: string | null;
  }) {
    if (!selectedTicket) return;
    setError("");
    try {
      const response = await fetch(`/api/tickets/${selectedTicket.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId, changes }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not update this ticket.");
      }
      setReloadKey((key) => key + 1);
      showNotice("Ticket update saved.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not update this ticket.",
      );
    }
  }

  async function loadMore() {
    setLoadingMore(true);
    const params = new URLSearchParams({
      tenantId,
      limit: "25",
      offset: String(nextOffset),
    });
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value);
    }
    try {
      const response = await fetch(`/api/tickets?${params}`, {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error ?? "Could not load more tickets.");
      const result = payload as {
        items: TicketDashboardItem[];
        nextOffset: number;
        hasMore: boolean;
      };
      setItems((current) => [...current, ...result.items]);
      setNextOffset(result.nextOffset);
      setHasMore(result.hasMore);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load more tickets.",
      );
    } finally {
      setLoadingMore(false);
    }
  }

  const hasPendingTriage = items.some((item) => item.aiStatus === "pending");

  useEffect(() => {
    if (!hasPendingTriage) return;

    const refreshPendingTriage = async () => {
      const params = new URLSearchParams({
        tenantId,
        limit: "25",
        offset: "0",
      });
      for (const [key, value] of Object.entries(filters)) {
        if (value) params.set(key, value);
      }

      try {
        const response = await fetch(`/api/tickets?${params}`, {
          cache: "no-store",
        });
        const payload = await response.json();
        if (!response.ok) return;

        const result = payload as {
          items: TicketDashboardItem[];
          totalCount: number;
          nextOffset: number;
          hasMore: boolean;
        };
        const freshItemsById = new Map(
          result.items.map((ticket) => [ticket.id, ticket]),
        );
        setItems((current) =>
          current.map((ticket) => freshItemsById.get(ticket.id) ?? ticket),
        );
        setTotalCount(result.totalCount);
        setNextOffset(result.nextOffset);
        setHasMore(result.hasMore);
      } catch {
        // The next interval will retry. The last successful state stays visible.
      }
    };

    void refreshPendingTriage();
    const interval = window.setInterval(
      () => void refreshPendingTriage(),
      3000,
    );
    return () => window.clearInterval(interval);
  }, [filters, hasPendingTriage, tenantId]);

  const openCount = items.filter((item) => item.status !== "resolved").length;
  const manualCount = items.filter((item) => item.needsManualTriage).length;
  const processingCount = items.filter(
    (item) => item.aiStatus === "pending",
  ).length;

  const verifyIfReplyBodyIsEmpty = () => {
    clearTimeout(verifyIfReplyBodyIsEmptyTimerId);
    verifyIfReplyBodyIsEmptyTimerId = setTimeout(() => {
      setIsReplyBodyEmpty(!replyBodyRef?.current?.value.trim());
    }, 250);
  };

  return (
    <main className="dashboard-shell">
      <aside className="dashboard-sidebar" aria-label="Main navigation">
        <SupportInboxLogo />
        <div className="workspace-switcher">
          <span className="workspace-avatar" aria-hidden="true">
            {workspaceName.slice(0, 1).toUpperCase()}
          </span>
          <span className="workspace-switcher-copy">
            <span>WORKSPACE</span>
            <strong>{workspaceName}</strong>
          </span>
          <Link
            href="/inbox"
            className="workspace-switcher-arrow"
            aria-label="Switch workspace"
          >
            ▾
          </Link>
        </div>
        <div className="sidebar-section-label">WORKSPACE</div>
        <nav className="dashboard-nav" aria-label="Workspace">
          {(["inbox", "activity"] as const).map((view) => (
            <button
              className={`dashboard-nav-link ${activeView === view ? "is-active" : ""}`}
              key={view}
              onClick={() => setActiveView(view)}
              type="button"
              aria-current={activeView === view ? "page" : undefined}
            >
              <span aria-hidden="true">{view === "inbox" ? "▣" : "⌁"}</span>
              <span>{view === "inbox" ? "Inbox" : "Activity log"}</span>
              {view === "inbox" ? (
                <span className="nav-count">{totalCount}</span>
              ) : null}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-agent">
            <span className="agent-avatar">{initials(agentName)}</span>
            <span>
              <strong>{agentName}</strong>
              <small>Support agent</small>
            </span>
          </div>
          <form action={signOutAction}>
            <button className="sidebar-settings" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <div className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="dashboard-breadcrumb">
            <span>{workspaceName}</span>
            <span aria-hidden="true">/</span>
            <strong>{activeView === "inbox" ? "Inbox" : "Activity log"}</strong>
          </div>
          <div className="dashboard-top-actions">
            {canManageMembers ? (
              <Link
                className="intake-preview-link"
                href={`/inbox/team?tenantSlug=${encodeURIComponent(workspaceSlug)}`}
              >
                Manage team
              </Link>
            ) : null}
            <Link
              className="intake-preview-link"
              href={`/tickets/new?tenantSlug=${encodeURIComponent(workspaceSlug)}`}
            >
              Public form
            </Link>
            <form action={signOutAction} className="top-signout-form">
              <button type="submit" className="top-signout-button">
                Sign out
              </button>
            </form>
            <span className="agent-avatar top-agent-avatar">
              {initials(agentName)}
            </span>
          </div>
        </header>

        <div className="dashboard-content">
          <section className="dashboard-title-row">
            <div>
              <p className="dashboard-date">WORKSPACE DASHBOARD</p>
              <h1>
                {activeView === "inbox" ? "Support inbox" : "Activity log"}
              </h1>
              <p className="dashboard-subtitle">
                {activeView === "inbox"
                  ? "Review incoming tickets, triage, and update their status."
                  : "A permanent workspace timeline of ticket and agent actions."}
              </p>
            </div>
            <Link
              className="primary-button dashboard-add-button"
              href={`/tickets/new?tenantSlug=${encodeURIComponent(workspaceSlug)}`}
            >
              ＋ New ticket
            </Link>
          </section>

          {activeView === "inbox" ? (
            <>
              <section className="metric-grid" aria-label="Ticket overview">
                <article className="metric-card">
                  <p>Tickets in view</p>
                  <strong>{totalCount}</strong>
                  <span className="metric-detail">
                    Matching current filters
                  </span>
                </article>
                <article className="metric-card">
                  <p>Open on this page</p>
                  <strong>{openCount}</strong>
                  <span className="metric-detail">New or in progress</span>
                </article>
                <article className="metric-card">
                  <p>AI processing</p>
                  <strong>{processingCount}</strong>
                  <span className="metric-detail">Waiting for triage</span>
                </article>
                <article className="metric-card">
                  <p>Needs manual triage</p>
                  <strong>{manualCount}</strong>
                  <span className="metric-detail">On this page</span>
                </article>
              </section>

              <section className="inbox-dashboard-grid">
                <div className="ticket-queue-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>
                        Tickets{" "}
                        <span className="heading-count">{totalCount}</span>
                      </h2>
                      <p>
                        Highest priority first · oldest first within priority
                      </p>
                    </div>
                  </div>
                  <label className="ticket-search">
                    <span aria-hidden="true">⌕</span>
                    <span className="visually-hidden">Search tickets</span>
                    <input
                      value={searchInput}
                      onChange={(event) => setSearchInput(event.target.value)}
                      placeholder="Search subject, customer, or message..."
                    />
                  </label>
                  <div className="ticket-filters" aria-label="Filter tickets">
                    <label>
                      <span className="visually-hidden">Filter by status</span>
                      <select
                        value={filters.status}
                        onChange={(event) =>
                          updateFilters({ status: event.target.value })
                        }
                      >
                        <option value="">All statuses</option>
                        {Object.entries(statusLabels).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="visually-hidden">
                        Filter by category
                      </span>
                      <select
                        value={filters.category}
                        onChange={(event) =>
                          updateFilters({ category: event.target.value })
                        }
                      >
                        <option value="">All categories</option>
                        {Object.entries(categoryLabels).map(
                          ([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ),
                        )}
                        <option value="uncategorized">Uncategorized</option>
                      </select>
                    </label>
                    <label>
                      <span className="visually-hidden">
                        Filter by priority
                      </span>
                      <select
                        value={filters.priority}
                        onChange={(event) =>
                          updateFilters({ priority: event.target.value })
                        }
                      >
                        <option value="">All priorities</option>
                        {Object.entries(priorityLabels).map(
                          ([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                  </div>
                  <div className="queue-result-line">
                    <span>
                      {loading
                        ? "Loading tickets…"
                        : `${items.length} of ${totalCount} tickets`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput("");
                        setFilters(emptyFilters);
                      }}
                      disabled={
                        !filters.search &&
                        !filters.status &&
                        !filters.category &&
                        !filters.priority
                      }
                    >
                      Clear filters
                    </button>
                  </div>
                  {error ? (
                    <p className="dashboard-error" role="alert">
                      {error}
                    </p>
                  ) : null}
                  {loading && items.length === 0 ? (
                    <p className="ticket-loading">Loading workspace tickets…</p>
                  ) : null}
                  {!loading && !error && items.length === 0 ? (
                    <div className="empty-ticket-results">
                      <strong>No tickets found</strong>
                      <span>
                        {totalCount === 0
                          ? "New submissions will appear here."
                          : "Try changing or clearing the filters."}
                      </span>
                    </div>
                  ) : null}
                  <div
                    className="ticket-list"
                    role="region"
                    aria-label="Ticket results"
                  >
                    {items.map((ticket) => {
                      const category =
                        ticket.categoryOverride ?? ticket.category;
                      const priority =
                        ticket.priorityOverride ?? ticket.priority;
                      return (
                        <button
                          key={ticket.id}
                          className={`ticket-list-item ${selectedId === ticket.id ? "ticket-selected" : ""}`}
                          type="button"
                          onClick={() => setSelectedId(ticket.id)}
                          aria-pressed={selectedId === ticket.id}
                        >
                          <div className="ticket-list-topline">
                            <span className="agent-avatar">
                              {initials(ticket.customerName)}
                            </span>
                            <span className="ticket-customer">
                              {ticket.customerName}
                            </span>
                            <span className="ticket-time">
                              {relativeTime(ticket.createdAt)}
                            </span>
                          </div>
                          <div className="ticket-subject">{ticket.subject}</div>
                          <p className="ticket-preview">
                            {ticket.aiSummary ?? ticket.body}
                          </p>
                          <div className="ticket-tag-row">
                            <span className="category-tag">
                              {category
                                ? categoryLabels[category]
                                : "Uncategorized"}
                            </span>
                            <span
                              className={`priority-badge priority-${priority ?? "none"}`}
                            >
                              {priority
                                ? priorityLabels[priority]
                                : "No priority"}
                            </span>
                            <span
                              className={`status-badge status-${ticket.status.replace("_", "-")}`}
                            >
                              {statusLabels[ticket.status]}
                            </span>
                          </div>
                          {ticket.aiStatus === "pending" ? (
                            <span className="ticket-review-indicator">
                              AI processing
                            </span>
                          ) : null}
                          {ticket.needsManualTriage ||
                          ticket.aiStatus === "failed" ? (
                            <span className="ticket-review-indicator">
                              Needs manual triage
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  {hasMore ? (
                    <button
                      className="load-more-button"
                      type="button"
                      onClick={loadMore}
                      disabled={loadingMore}
                    >
                      {loadingMore ? "Loading…" : "Load more tickets"}
                    </button>
                  ) : null}
                </div>

                {selectedTicket ? (
                  <div className="ticket-detail-column">
                    <article className="ticket-detail-panel">
                      <div className="detail-topline">
                        <span className="detail-ticket-id">
                          Ticket {selectedTicket.id.slice(0, 8).toUpperCase()}
                        </span>
                        <span
                          className={`status-badge status-${selectedTicket.status.replace("_", "-")}`}
                        >
                          {statusLabels[selectedTicket.status]}
                        </span>
                      </div>
                      <div className="detail-customer-row">
                        <span className="agent-avatar detail-avatar">
                          {initials(selectedTicket.customerName)}
                        </span>
                        <div className="detail-customer-copy">
                          <strong>{selectedTicket.customerName}</strong>
                          <a href={`mailto:${selectedTicket.customerEmail}`}>
                            {selectedTicket.customerEmail}
                          </a>
                        </div>
                        <time className="ticket-time">
                          {formatDate(selectedTicket.createdAt)}
                        </time>
                      </div>
                      <div className="detail-subject-block">
                        <h2>{selectedTicket.subject}</h2>
                      </div>
                      <div className="customer-message">
                        <p>{selectedTicket.body}</p>
                      </div>

                      <section className="ai-triage-card">
                        <div className="ai-triage-header">
                          <strong>AI triage</strong>
                          <span>
                            {selectedTicket.aiStatus === "completed"
                              ? "Analysis complete"
                              : selectedTicket.aiStatus === "failed" ||
                                  selectedTicket.needsManualTriage
                                ? "Needs human review"
                                : "Processing"}
                          </span>
                        </div>
                        <div className="ai-summary">
                          <span className="ai-section-label">SUMMARY</span>
                          <p>
                            {selectedTicket.aiSummary ??
                              (selectedTicket.aiStatus === "pending"
                                ? "Triage is still processing."
                                : "No AI summary is available.")}
                          </p>
                        </div>
                        <div className="ai-controls">
                          <label>
                            <span>CATEGORY OVERRIDE</span>
                            <select
                              value={
                                selectedTicket.categoryOverride ?? "__ai__"
                              }
                              onChange={(event) =>
                                changeTicket({
                                  categoryOverride:
                                    event.target.value === "__ai__"
                                      ? null
                                      : event.target.value,
                                })
                              }
                            >
                              <option value="__ai__">
                                Use AI suggestion (
                                {selectedTicket.category
                                  ? categoryLabels[selectedTicket.category]
                                  : "Uncategorized"}
                                )
                              </option>
                              {Object.entries(categoryLabels).map(
                                ([value, label]) => (
                                  <option key={value} value={value}>
                                    {label}
                                  </option>
                                ),
                              )}
                            </select>
                          </label>
                          <label>
                            <span>PRIORITY OVERRIDE</span>
                            <select
                              value={
                                selectedTicket.priorityOverride ?? "__ai__"
                              }
                              onChange={(event) =>
                                changeTicket({
                                  priorityOverride:
                                    event.target.value === "__ai__"
                                      ? null
                                      : event.target.value,
                                })
                              }
                            >
                              <option value="__ai__">
                                Use AI suggestion (
                                {selectedTicket.priority
                                  ? priorityLabels[selectedTicket.priority]
                                  : "Unassigned"}
                                )
                              </option>
                              {Object.entries(priorityLabels).map(
                                ([value, label]) => (
                                  <option key={value} value={value}>
                                    {label}
                                  </option>
                                ),
                              )}
                            </select>
                          </label>
                        </div>
                        {selectedTicket.aiDraftReply ? (
                          <div className="ai-summary">
                            <span className="ai-section-label">
                              AI DRAFT REPLY · NOT SENT
                            </span>
                            <p>{selectedTicket.aiDraftReply}</p>
                          </div>
                        ) : null}
                      </section>

                      <section className="side-card reply-composer-card">
                        <div className="side-card-heading">
                          <h3>Reply to customer</h3>
                          <span className="append-only-label">
                            REVIEW BEFORE SEND
                          </span>
                        </div>
                        <p className="reply-recipient">
                          To <strong>{selectedTicket.customerEmail}</strong>
                        </p>
                        {selectedTicket.aiDraftReply ? (
                          <button
                            className="reply-use-draft"
                            disabled={
                              replyLoading ||
                              replyDetails?.pending ||
                              replyBodyRef?.current?.value ===
                                selectedTicket.aiDraftReply
                            }
                            onClick={() => {
                              if (replyBodyRef?.current !== null) {
                                replyBodyRef.current.value =
                                  selectedTicket.aiDraftReply ?? "";
                              }
                              verifyIfReplyBodyIsEmpty();
                              setReplyDirty(true);
                            }}
                            type="button"
                          >
                            Use AI draft
                          </button>
                        ) : null}
                        <label className="reply-body-label" htmlFor="replyBody">
                          Message
                          <textarea
                            id="replyBody"
                            ref={replyBodyRef}
                            onChange={(event) => {
                              const nextBody = event.target.value.trim();

                              setReplyDirty(true);
                              setReplyError(
                                nextBody.length > MAX_REPLY_LENGTH
                                  ? "Replies cannot exceed 10,000 characters."
                                  : "",
                              );

                              verifyIfReplyBodyIsEmpty();
                            }}
                            placeholder="Write a clear, helpful response..."
                            rows={7}
                          />
                        </label>
                        <div className="reply-composer-footer">
                          <span>
                            {replyBody.length.toLocaleString()} / 10,000
                          </span>
                          {replyLoading ? (
                            <span>Loading reply history…</span>
                          ) : null}
                        </div>
                        {replyError ? (
                          <p className="dashboard-error" role="alert">
                            {replyError}
                          </p>
                        ) : null}
                        {replyDetails?.pending ? (
                          <p className="reply-delivery-notice" role="status">
                            Reply email is queued or being delivered. Another
                            reply cannot be sent until delivery finishes.
                          </p>
                        ) : null}
                        <div className="reply-actions">
                          <button
                            className="reply-save-button"
                            disabled={
                              replyLoading ||
                              replySaving ||
                              replyDetails?.pending ||
                              !replyDirty ||
                              isReplyBodyEmpty ||
                              replyBody.length > MAX_REPLY_LENGTH
                            }
                            onClick={() => void submitReply("save")}
                            type="button"
                          >
                            {replySaving ? "Saving…" : "Save draft"}
                          </button>
                          <button
                            className="reply-send-button"
                            disabled={
                              replyLoading ||
                              replySaving ||
                              replyDetails?.pending ||
                              isReplyBodyEmpty ||
                              replyBody.length > MAX_REPLY_LENGTH
                            }
                            onClick={() => void submitReply("send")}
                            type="button"
                          >
                            {replySaving ? "Working…" : "Send reply"}
                          </button>
                        </div>

                        {replyDetails?.replies.some(
                          (reply) => reply.status !== "draft",
                        ) ? (
                          <div className="reply-history">
                            <h4>Reply delivery history</h4>
                            <ol>
                              {replyDetails.replies
                                .filter((reply) => reply.status !== "draft")
                                .map((reply) => (
                                  <li key={reply.id}>
                                    <div className="reply-history-heading">
                                      <strong>
                                        {reply.status === "sent"
                                          ? "Sent"
                                          : reply.status === "pending"
                                            ? "Sending"
                                            : "Delivery failed"}
                                      </strong>
                                      <time
                                        dateTime={
                                          reply.sentAt ?? reply.createdAt
                                        }
                                      >
                                        {formatDate(
                                          reply.sentAt ?? reply.createdAt,
                                        )}
                                      </time>
                                    </div>
                                    <p>{reply.body}</p>
                                    {reply.status === "failed" ? (
                                      <button
                                        className="reply-retry-button"
                                        disabled={
                                          replySaving || replyDetails.pending
                                        }
                                        onClick={() =>
                                          void retryReply(reply.id)
                                        }
                                        type="button"
                                      >
                                        Retry delivery
                                      </button>
                                    ) : null}
                                  </li>
                                ))}
                            </ol>
                          </div>
                        ) : null}

                        {replyDetails?.notification ? (
                          <div className="notification-delivery">
                            <span>
                              High-priority alert:{" "}
                              <strong>
                                {replyDetails.notification.status ===
                                "completed"
                                  ? "Sent to workspace agents"
                                  : replyDetails.notification.status ===
                                      "failed"
                                    ? "Delivery failed"
                                    : "Delivery in progress"}
                              </strong>
                            </span>
                            {replyDetails.notification.status === "failed" ? (
                              <button
                                className="reply-retry-button"
                                disabled={notificationRetrying}
                                onClick={() => void retryNotification()}
                                type="button"
                              >
                                {notificationRetrying
                                  ? "Retrying…"
                                  : "Retry notification"}
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </section>

                      <section className="side-card workflow-card">
                        <div className="side-card-heading">
                          <h3>Status workflow</h3>
                        </div>
                        <div className="status-workflow-track">
                          {Object.entries(statusLabels).map(
                            ([status, label]) => (
                              <button
                                key={status}
                                type="button"
                                className={`workflow-step ${selectedTicket.status === status ? "workflow-step-current" : ""}`}
                                onClick={() => changeTicket({ status })}
                                aria-pressed={selectedTicket.status === status}
                              >
                                {label}
                              </button>
                            ),
                          )}
                        </div>
                      </section>
                    </article>

                    <aside className="side-card event-card">
                      <div className="side-card-heading">
                        <h3>Ticket activity</h3>
                        <span className="append-only-label">APPEND-ONLY</span>
                      </div>
                      {activityError ? (
                        <p className="dashboard-error" role="alert">
                          {activityError}
                        </p>
                      ) : null}
                      <ol className="mini-activity-list">
                        {activity.map((event) => (
                          <li key={event.id}>
                            <span className="mini-activity-dot dot-blue" />
                            <span>
                              <strong>{activityTitle(event)}</strong>
                              <small>
                                {event.actorName ?? "Automated workflow"} ·{" "}
                                {relativeTime(event.createdAt)}
                              </small>
                            </span>
                          </li>
                        ))}
                      </ol>
                      {activity.length === 0 && !activityError ? (
                        <p className="activity-empty">
                          No activity recorded yet.
                        </p>
                      ) : null}
                    </aside>
                  </div>
                ) : (
                  <div className="ticket-detail-empty">
                    <strong>Select a ticket to view its details.</strong>
                  </div>
                )}
              </section>
            </>
          ) : (
            <section className="wide-view-panel">
              <div className="wide-view-toolbar">
                <div>
                  <h2>Workspace activity</h2>
                  <p>
                    Entries are written by ticket and automation workflows and
                    cannot be edited.
                  </p>
                </div>
                <span className="append-only-label">APPEND-ONLY</span>
              </div>
              {activityError ? (
                <p className="dashboard-error" role="alert">
                  {activityError}
                </p>
              ) : null}
              {activity.length === 0 && !activityError ? (
                <p className="activity-empty">
                  No activity has been recorded yet.
                </p>
              ) : null}
              <ol className="activity-timeline">
                {activity.map((event) => (
                  <li key={event.id}>
                    <span className="activity-avatar">
                      {initials(event.actorName ?? event.customerName)}
                    </span>
                    <div className="activity-event-copy">
                      <strong>{activityTitle(event)}</strong>
                      <span>
                        {event.ticketSubject} ·{" "}
                        {event.actorName ?? "Automated workflow"}
                      </span>
                    </div>
                    <time dateTime={event.createdAt}>
                      {formatDate(event.createdAt)}
                    </time>
                  </li>
                ))}
              </ol>
              <div className="append-only-banner">
                <span>
                  <strong>Append-only activity history</strong>
                  <small>
                    Every status transition and agent override is preserved with
                    its original suggestion.
                  </small>
                </span>
              </div>
            </section>
          )}
          <footer className="dashboard-footer">
            <span>Workspace data is isolated</span>
            <span>Showing persisted workspace records</span>
          </footer>
        </div>
      </div>

      {notice ? (
        <div className="demo-toast" role="status" aria-live="polite">
          {notice}
        </div>
      ) : null}
    </main>
  );
}
