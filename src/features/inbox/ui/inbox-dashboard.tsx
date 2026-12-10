"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";

type TicketStatus = "New" | "In progress" | "Resolved";
type Priority = "Urgent" | "High" | "Medium" | "Low";
type Category = "Bug" | "Billing" | "Feature request" | "Account access";
type DashboardView = "inbox" | "activity" | "automation" | "notifications";
type ReplyState = "Draft" | "Approved" | "Sent";

type Ticket = {
  id: string;
  customer: string;
  email: string;
  initials: string;
  subject: string;
  preview: string;
  body: string;
  category: Category;
  priority: Priority;
  status: TicketStatus;
  time: string;
  aiState: "Validated" | "Needs review";
  attempts: number;
  notificationAttempts: number;
  reply: string;
};

const tickets: Ticket[] = [
  {
    id: "SUP-4821",
    customer: "Maya Chen",
    email: "maya@northstar.io",
    initials: "MC",
    subject: "Production dashboard is showing 500 errors",
    preview: "Our whole team is blocked from the analytics dashboard...",
    body: "Since around 9:15 this morning, every member of our team gets a 500 error when opening the analytics dashboard. We have a customer review in an hour and need access to those reports. I’ve attached the request ID from the latest attempt.",
    category: "Bug",
    priority: "Urgent",
    status: "New",
    time: "2 min",
    aiState: "Validated",
    attempts: 2,
    notificationAttempts: 1,
    reply:
      "Hi Maya,\n\nThanks for flagging this. I’m sorry the dashboard is getting in the way of your customer review. Our team is investigating the error now, and I’ll share an update as soon as we have one.\n\nCould you send over the request ID you mentioned so we can trace the failed request?",
  },
  {
    id: "SUP-4820",
    customer: "Julien Moreau",
    email: "julien@atelier.fr",
    initials: "JM",
    subject: "Question about changing our plan",
    preview: "Can we move to the annual plan before our next renewal?",
    body: "Our team is growing and we'd like to switch to annual billing before our next renewal. Can you let me know whether the change takes effect right away?",
    category: "Billing",
    priority: "Medium",
    status: "In progress",
    time: "18 min",
    aiState: "Validated",
    attempts: 1,
    notificationAttempts: 0,
    reply:
      "Hi Julien,\n\nThanks for reaching out. I can help with that plan change. Annual billing can be selected in your workspace billing settings, and the change will be reflected on your next invoice.",
  },
  {
    id: "SUP-4819",
    customer: "Sofia Alvarez",
    email: "sofia@brightpath.co",
    initials: "SA",
    subject: "Could you add a shared inbox view?",
    preview: "It would help our team see unassigned tickets together...",
    body: "It would help our team a lot to have a shared view that shows all unassigned tickets across our support group. Is this something you're considering?",
    category: "Feature request",
    priority: "Low",
    status: "New",
    time: "42 min",
    aiState: "Needs review",
    attempts: 3,
    notificationAttempts: 0,
    reply:
      "Hi Sofia,\n\nThanks for sharing this idea with us. A shared view for unassigned tickets sounds useful for teams working together. I’ve passed your feedback to our product team.",
  },
  {
    id: "SUP-4818",
    customer: "Alex Kim",
    email: "alex@orbit.dev",
    initials: "AK",
    subject: "Unable to invite a new teammate",
    preview: "The invite link expires as soon as we send it...",
    body: "We're trying to invite a new teammate, but the invitation link appears to be expired immediately after it is sent. Could you help us get them set up?",
    category: "Account access",
    priority: "High",
    status: "In progress",
    time: "1 hr",
    aiState: "Validated",
    attempts: 1,
    notificationAttempts: 2,
    reply:
      "Hi Alex,\n\nI can help with the invitation. Please try sending a fresh invite from Team settings, and let me know if the new link still shows as expired.",
  },
  {
    id: "SUP-4817",
    customer: "Camille Dubois",
    email: "camille@monochrome.studio",
    initials: "CD",
    subject: "Invoice for October subscription",
    preview: "Could you resend the PDF invoice to this address?",
    body: "I can't find the invoice for our October subscription in my inbox. Would you be able to resend a copy?",
    category: "Billing",
    priority: "Low",
    status: "Resolved",
    time: "Yesterday",
    aiState: "Validated",
    attempts: 1,
    notificationAttempts: 0,
    reply:
      "Hi Camille,\n\nI've attached the October invoice to this thread. Let me know if you need anything else.",
  },
];

const statusOptions: TicketStatus[] = ["New", "In progress", "Resolved"];
const categoryOptions: Category[] = [
  "Bug",
  "Billing",
  "Feature request",
  "Account access",
];
const priorityOptions: Priority[] = ["Urgent", "High", "Medium", "Low"];

const activityItems = [
  {
    initials: "MC",
    color: "coral",
    title: "Ticket received from Maya Chen",
    detail: "SUP-4821 · Production dashboard is showing 500 errors",
    time: "2 min ago",
    icon: "inbox",
  },
  {
    initials: "AI",
    color: "violet",
    title: "AI triage completed",
    detail: "Bug · Urgent · Schema validated · Summary and reply drafted",
    time: "2 min ago",
    icon: "spark",
  },
  {
    initials: "OB",
    color: "blue",
    title: "Priority notification delivered",
    detail: "Email notification · Attempt 1 of 3 · Delivered",
    time: "1 min ago",
    icon: "send",
  },
  {
    initials: "JM",
    color: "green",
    title: "Reply approved by Julien Moreau",
    detail: "SUP-4820 · Reply is ready for agent review",
    time: "18 min ago",
    icon: "check",
  },
  {
    initials: "AI",
    color: "amber",
    title: "Ticket sent to manual triage",
    detail: "SUP-4819 · Maximum AI attempts reached",
    time: "42 min ago",
    icon: "alert",
  },
];

function Icon({
  name,
  size = 18,
}: {
  name: "inbox" | "activity" | "spark" | "bell" | "settings" | "search" | "send" | "check" | "alert" | "arrow";
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (name) {
    case "inbox":
      return (
        <svg {...common}>
          <path d="M4 4.5h16l1.5 10v5H2.5v-5L4 4.5Z" />
          <path d="M2.5 14.5h5l1.5 2h6l1.5-2h5" />
        </svg>
      );
    case "activity":
      return (
        <svg {...common}>
          <path d="M3 12h4l2.5-7 5 14 2.5-7h4" />
        </svg>
      );
    case "spark":
      return (
        <svg {...common}>
          <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />
          <path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" />
        </svg>
      );
    case "bell":
      return (
        <svg {...common}>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="m19.4 15 .1.1 1.2 1-1.2 2.1-1.5-.5a8 8 0 0 1-1.8 1l-.3 1.6h-2.4l-.3-1.6a8 8 0 0 1-1.8-1l-1.5.5-1.2-2.1 1.2-1a8 8 0 0 1 0-2l-1.2-1 1.2-2.1 1.5.5a8 8 0 0 1 1.8-1l.3-1.6h2.4l.3 1.6a8 8 0 0 1 1.8 1l1.5-.5 1.2 2.1-1.2 1a8 8 0 0 1-.1 2Z" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="10.8" cy="10.8" r="6.8" />
          <path d="m16 16 4.5 4.5" />
        </svg>
      );
    case "send":
      return (
        <svg {...common}>
          <path d="m22 2-7 20-4-9-9-4 20-7Z" />
          <path d="M22 2 11 13" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="m5 12 4 4L19 6" />
        </svg>
      );
    case "alert":
      return (
        <svg {...common}>
          <path d="M10.3 4.3 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4m0 4h.01" />
        </svg>
      );
    case "arrow":
      return (
        <svg {...common}>
          <path d="M5 12h14m-6-6 6 6-6 6" />
        </svg>
      );
  }
}

function BrandMark() {
  return (
    <span className="dashboard-brand-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32" width="21" height="21" fill="none">
        <path
          d="M7 9.5A2.5 2.5 0 0 1 9.5 7h13A2.5 2.5 0 0 1 25 9.5v9a2.5 2.5 0 0 1-2.5 2.5h-7l-4.9 3.5a1 1 0 0 1-1.6-.8V21A2.5 2.5 0 0 1 7 18.5v-9Z"
          fill="currentColor"
        />
        <circle cx="12" cy="14" r="1.1" fill="#fff" />
        <circle cx="16" cy="14" r="1.1" fill="#fff" />
        <circle cx="20" cy="14" r="1.1" fill="#fff" />
      </svg>
    </span>
  );
}

function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span className={`status-badge status-${status.toLowerCase().replace(" ", "-")}`}>
      <span className="status-dot" aria-hidden="true" />
      {status}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`priority-badge priority-${priority.toLowerCase()}`}>
      <span aria-hidden="true">
        {priority === "Urgent" ? "↑↑" : priority === "High" ? "↑" : "●"}
      </span>
      {priority}
    </span>
  );
}

function Avatar({
  initials,
  className = "",
}: {
  initials: string;
  className?: string;
}) {
  return (
    <span className={`agent-avatar ${className}`} aria-hidden="true">
      {initials}
    </span>
  );
}

export default function InboxDashboard({
  workspaceName,
  workspaceSlug,
  agentName,
  signOutAction,
}: {
  workspaceName: string;
  workspaceSlug: string;
  agentName: string;
  signOutAction: () => Promise<void>;
}) {
  const [activeView, setActiveView] = useState<DashboardView>("inbox");
  const [selectedId, setSelectedId] = useState(tickets[0].id);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [categoryFilter, setCategoryFilter] = useState("All categories");
  const [priorityFilter, setPriorityFilter] = useState("All priorities");
  const [statuses, setStatuses] = useState<Record<string, TicketStatus>>({});
  const [categories, setCategories] = useState<Record<string, Category>>({});
  const [priorities, setPriorities] = useState<Record<string, Priority>>({});
  const [manualTriage, setManualTriage] = useState<Record<string, boolean>>({});
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const [notificationAttempts, setNotificationAttempts] = useState<
    Record<string, number>
  >({});
  const [notificationStates, setNotificationStates] = useState<
    Record<string, "Delivered" | "Retry queued" | "Manual review">
  >({});
  const [replyStates, setReplyStates] = useState<Record<string, ReplyState>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");

  const visibleTickets = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return tickets.filter((ticket) => {
      const ticketStatus = statuses[ticket.id] ?? ticket.status;
      const ticketCategory = categories[ticket.id] ?? ticket.category;
      const ticketPriority = priorities[ticket.id] ?? ticket.priority;
      const matchesSearch =
        !normalizedSearch ||
        `${ticket.id} ${ticket.customer} ${ticket.subject} ${ticket.preview}`
          .toLowerCase()
          .includes(normalizedSearch);
      return (
        matchesSearch &&
        (statusFilter === "All statuses" || ticketStatus === statusFilter) &&
        (categoryFilter === "All categories" ||
          ticketCategory === categoryFilter) &&
        (priorityFilter === "All priorities" ||
          ticketPriority === priorityFilter)
      );
    });
  }, [
    categories,
    priorities,
    priorityFilter,
    search,
    statusFilter,
    statuses,
    categoryFilter,
  ]);

  const visibleSelectedId = visibleTickets.some(
    (ticket) => ticket.id === selectedId,
  )
    ? selectedId
    : visibleTickets[0]?.id;
  const selectedTicket =
    visibleTickets.find((ticket) => ticket.id === visibleSelectedId) ??
    visibleTickets[0] ??
    tickets[0];
  const currentStatus = statuses[selectedTicket.id] ?? selectedTicket.status;
  const currentCategory = categories[selectedTicket.id] ?? selectedTicket.category;
  const currentPriority = priorities[selectedTicket.id] ?? selectedTicket.priority;
  const currentAttempts = attempts[selectedTicket.id] ?? selectedTicket.attempts;
  const currentNotificationAttempts =
    notificationAttempts[selectedTicket.id] ??
    selectedTicket.notificationAttempts;
  const currentNotificationState =
    notificationStates[selectedTicket.id] ??
    (selectedTicket.priority === "Urgent" || selectedTicket.priority === "High"
      ? "Delivered"
      : "Not required");
  const currentReplyState = replyStates[selectedTicket.id] ?? "Draft";
  const currentReply = replyDrafts[selectedTicket.id] ?? selectedTicket.reply;
  const isManual = manualTriage[selectedTicket.id] ?? false;

  function showDemoNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  }

  function updateStatus(status: TicketStatus) {
    setStatuses((current) => ({ ...current, [selectedTicket.id]: status }));
    showDemoNotice(`Demo status changed to ${status.toLowerCase()}.`);
  }

  function updateCategory(category: Category) {
    setCategories((current) => ({ ...current, [selectedTicket.id]: category }));
    showDemoNotice("Demo category override saved locally.");
  }

  function updatePriority(priority: Priority) {
    setPriorities((current) => ({ ...current, [selectedTicket.id]: priority }));
    showDemoNotice("Demo priority override saved locally.");
  }

  function retryTriage() {
    if (currentAttempts >= 3) {
      setManualTriage((current) => ({
        ...current,
        [selectedTicket.id]: true,
      }));
      showDemoNotice("Retry limit reached. Ticket moved to manual triage.");
      return;
    }
    setAttempts((current) => ({
      ...current,
      [selectedTicket.id]: currentAttempts + 1,
    }));
    showDemoNotice(`Demo retry ${currentAttempts + 1} of 3 queued.`);
  }

  function retryNotification() {
    if (currentNotificationAttempts >= 3) {
      setNotificationStates((current) => ({
        ...current,
        [selectedTicket.id]: "Manual review",
      }));
      showDemoNotice("Notification retry limit reached. Manual review is needed.");
      return;
    }

    const nextAttempt = currentNotificationAttempts + 1;
    setNotificationAttempts((current) => ({
      ...current,
      [selectedTicket.id]: nextAttempt,
    }));
    setNotificationStates((current) => ({
      ...current,
      [selectedTicket.id]:
        nextAttempt >= 3 ? "Manual review" : "Retry queued",
    }));
    showDemoNotice(
      nextAttempt >= 3
        ? "Notification retry limit reached. Manual review is needed."
        : `Demo notification retry ${nextAttempt} of 3 queued.`,
    );
  }

  function updateReplyState(state: ReplyState) {
    setReplyStates((current) => ({ ...current, [selectedTicket.id]: state }));
    showDemoNotice(
      state === "Approved"
        ? "Reply approved in this demo."
        : "Reply marked as sent in this demo.",
    );
  }

  const navItems: {
    id: DashboardView;
    label: string;
    icon: "inbox" | "activity" | "spark" | "bell";
    count?: string;
  }[] = [
    { id: "inbox", label: "Inbox", icon: "inbox", count: "12" },
    { id: "activity", label: "Activity log", icon: "activity" },
    { id: "automation", label: "AI & outbox", icon: "spark" },
    { id: "notifications", label: "Notifications", icon: "bell", count: "2" },
  ];

  const pageTitles: Record<DashboardView, string> = {
    inbox: "Good morning",
    activity: "Activity log",
    automation: "AI & outbox",
    notifications: "Notifications",
  };

  return (
    <main className="dashboard-shell">
      <aside className="dashboard-sidebar" aria-label="Main navigation">
        <a className="dashboard-brand" href="/inbox">
          <BrandMark />
          <span>support<span className="brand-inbox">inbox</span></span>
        </a>

        <div className="workspace-switcher">
          <span className="workspace-avatar" aria-hidden="true">
            {workspaceName.slice(0, 1).toUpperCase()}
          </span>
          <span className="workspace-switcher-copy">
            <span>WORKSPACE</span>
            <strong>{workspaceName}</strong>
          </span>
          <a
            href="/inbox"
            className="workspace-switcher-arrow"
            aria-label="Switch workspace"
            title="Switch workspace"
          >
            ▾
          </a>
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>
        <nav className="dashboard-nav" aria-label="Workspace">
          {navItems.map((item) => (
            <button
              className={`dashboard-nav-link ${activeView === item.id ? "is-active" : ""}`}
              key={item.id}
              onClick={() => setActiveView(item.id)}
              type="button"
              aria-current={activeView === item.id ? "page" : undefined}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.count ? (
                <span className="nav-count">{item.count}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="sidebar-section-label sidebar-section-spaced">
          YOUR QUEUES
        </div>
        <div className="queue-links">
          <button type="button" onClick={() => {
            setActiveView("inbox");
            setStatusFilter("New");
          }}>
            <span className="queue-bullet queue-bullet-coral" /> Needs attention
            <span className="queue-count">4</span>
          </button>
          <button type="button" onClick={() => {
            setActiveView("inbox");
            setPriorityFilter("Urgent");
          }}>
            <span className="queue-bullet queue-bullet-red" /> High priority
            <span className="queue-count queue-count-red">2</span>
          </button>
          <button type="button" onClick={() => {
            setActiveView("inbox");
            setStatusFilter("In progress");
          }}>
            <span className="queue-bullet queue-bullet-blue" /> Assigned to me
            <span className="queue-count">3</span>
          </button>
        </div>

        <div className="sidebar-bottom">
          <div className="worker-sidebar-card">
            <div className="worker-sidebar-heading">
              <span className="worker-pulse" />
              <strong>AI worker</strong>
              <span className="worker-live">LIVE</span>
            </div>
            <p>Outbox processing normally</p>
            <div className="worker-mini-meter">
              <span />
            </div>
            <div className="worker-sidebar-foot">
              <span>Queue health</span>
              <strong>98%</strong>
            </div>
          </div>
          <button
            className="sidebar-settings"
            type="button"
            onClick={() => showDemoNotice("Workspace settings are not connected in this preview.")}
          >
            <Icon name="settings" />
            <span>Workspace settings</span>
          </button>
          <div className="sidebar-agent">
            <Avatar initials={agentName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} />
            <span>
              <strong>{agentName}</strong>
              <small>Support agent</small>
            </span>
          </div>
        </div>
      </aside>

      <div className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="dashboard-breadcrumb">
            <span>{workspaceName}</span>
            <span aria-hidden="true">/</span>
            <strong>{activeView === "inbox" ? "Inbox" : pageTitles[activeView]}</strong>
          </div>
          <div className="dashboard-top-actions">
            <span className="demo-mode-badge">
              <span aria-hidden="true" /> UI PREVIEW
            </span>
            <a
              className="intake-preview-link"
              href={`/tickets/new?tenantSlug=${encodeURIComponent(workspaceSlug)}`}
            >
              Public form <Icon name="arrow" size={14} />
            </a>
            <button
              type="button"
              className="top-icon-button"
              aria-label="Open notifications"
              onClick={() => setActiveView("notifications")}
            >
              <Icon name="bell" />
              <span className="top-notification-dot" />
            </button>
            <form action={signOutAction} className="top-signout-form">
              <button type="submit" className="top-signout-button">
                Sign out
              </button>
            </form>
            <Avatar
              initials={agentName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
              className="top-agent-avatar"
            />
          </div>
        </header>

        <div className="dashboard-content">
          <section className="dashboard-title-row">
            <div>
              <p className="dashboard-date">WEDNESDAY, DECEMBER 10</p>
              <h1>
                {activeView === "inbox"
                  ? `Good morning, ${agentName.split(" ")[0]}`
                  : pageTitles[activeView]}
                {activeView === "inbox" ? <span className="title-wave" aria-hidden="true">✦</span> : null}
              </h1>
              <p className="dashboard-subtitle">
                {activeView === "inbox"
                  ? "Here’s what’s happening with your support queue today."
                  : activeView === "activity"
                    ? "A clear, append-only record of what’s happening in your workspace."
                    : activeView === "automation"
                      ? "Review AI triage, outbox processing, and safe retry limits."
                      : "Track delivery of agent-approved replies and priority alerts."}
              </p>
            </div>
            {activeView === "inbox" ? (
              <Link
                className="primary-button dashboard-add-button"
                href={`/tickets/new?tenantSlug=${encodeURIComponent(workspaceSlug)}`}
              >
                <span aria-hidden="true">＋</span> New ticket
              </Link>
            ) : null}
          </section>

          <section className="metric-grid" aria-label="Inbox overview">
            <MetricCard
              label="Open tickets"
              value="12"
              detail={<><span className="metric-trend positive">↓ 8%</span> vs last week</>}
              icon="inbox"
              tone="coral"
            />
            <MetricCard
              label="Needs attention"
              value="4"
              detail={<><span className="metric-trend neutral">2 urgent</span> · 2 awaiting review</>}
              icon="alert"
              tone="amber"
            />
            <MetricCard
              label="AI triage success"
              value="94.2%"
              detail={<><span className="metric-trend positive">↑ 2.4%</span> this week</>}
              icon="spark"
              tone="violet"
            />
            <MetricCard
              label="First response time"
              value="18m"
              detail={<><span className="metric-trend positive">↓ 12%</span> vs last week</>}
              icon="activity"
              tone="blue"
            />
          </section>

          {activeView === "inbox" ? (
            <section className="inbox-dashboard-grid">
              <div className="ticket-queue-panel">
                <div className="panel-heading">
                  <div>
                    <h2>All tickets <span className="heading-count">12</span></h2>
                    <p>Your team’s latest conversations</p>
                  </div>
                  <button
                    className="subtle-icon-button"
                    type="button"
                    aria-label="More inbox options"
                    onClick={() => showDemoNotice("Inbox options are preview-only.")}
                  >
                    ···
                  </button>
                </div>
                <label className="ticket-search">
                  <Icon name="search" size={16} />
                  <span className="visually-hidden">Search tickets</span>
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search tickets..."
                  />
                  <kbd>⌘ K</kbd>
                </label>
                <div className="ticket-filters" aria-label="Filter tickets">
                  <label>
                    <span className="visually-hidden">Filter by status</span>
                    <select
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                    >
                      <option>All statuses</option>
                      {statusOptions.map((option) => <option key={option}>{option}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className="visually-hidden">Filter by category</span>
                    <select
                      value={categoryFilter}
                      onChange={(event) => setCategoryFilter(event.target.value)}
                    >
                      <option>All categories</option>
                      {categoryOptions.map((option) => <option key={option}>{option}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className="visually-hidden">Filter by priority</span>
                    <select
                      value={priorityFilter}
                      onChange={(event) => setPriorityFilter(event.target.value)}
                    >
                      <option>All priorities</option>
                      {priorityOptions.map((option) => <option key={option}>{option}</option>)}
                    </select>
                  </label>
                </div>
                <div className="queue-result-line">
                  <span>{visibleTickets.length} conversations</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setStatusFilter("All statuses");
                      setCategoryFilter("All categories");
                      setPriorityFilter("All priorities");
                    }}
                  >
                    Reset filters
                  </button>
                </div>
                <div className="ticket-list" role="region" aria-label="Ticket results">
                  {visibleTickets.length ? visibleTickets.map((ticket) => {
                    const ticketStatus = statuses[ticket.id] ?? ticket.status;
                    const ticketCategory = categories[ticket.id] ?? ticket.category;
                    const ticketPriority = priorities[ticket.id] ?? ticket.priority;
                    return (
                      <button
                        key={ticket.id}
                        className={`ticket-list-item ${visibleSelectedId === ticket.id ? "ticket-selected" : ""}`}
                        type="button"
                        onClick={() => setSelectedId(ticket.id)}
                        aria-pressed={visibleSelectedId === ticket.id}
                      >
                        <div className="ticket-list-topline">
                          <Avatar initials={ticket.initials} className={`avatar-${ticket.initials.toLowerCase()}`} />
                          <span className="ticket-customer">{ticket.customer}</span>
                          <span className="ticket-time">{ticket.time}</span>
                        </div>
                        <div className="ticket-subject">{ticket.subject}</div>
                        <p className="ticket-preview">{ticket.preview}</p>
                        <div className="ticket-tag-row">
                          <span className={`category-tag category-${ticketCategory.toLowerCase().replaceAll(" ", "-")}`}>
                            {ticketCategory}
                          </span>
                          <PriorityBadge priority={ticketPriority} />
                          <span className="ticket-list-status"><StatusBadge status={ticketStatus} /></span>
                        </div>
                        {ticket.aiState === "Needs review" ? (
                          <span className="ticket-review-indicator">
                            <Icon name="alert" size={12} /> AI review
                          </span>
                        ) : null}
                      </button>
                    );
                  }) : (
                    <div className="empty-ticket-results">
                      <span className="empty-search-icon"><Icon name="search" size={20} /></span>
                      <strong>No tickets match these filters</strong>
                      <span>Try changing or clearing your filters.</span>
                    </div>
                  )}
                </div>
              </div>

              {visibleTickets.length > 0 ? <TicketDetail
                ticket={selectedTicket}
                status={currentStatus}
                category={currentCategory}
                priority={currentPriority}
                attempts={currentAttempts}
                notificationAttempts={currentNotificationAttempts}
                notificationState={currentNotificationState}
                replyState={currentReplyState}
                reply={currentReply}
                isManual={isManual}
                onStatusChange={updateStatus}
                onCategoryChange={updateCategory}
                onPriorityChange={updatePriority}
                onRetry={retryTriage}
                onNotificationRetry={retryNotification}
                onManualTriage={() => {
                  setManualTriage((current) => ({
                    ...current,
                    [selectedTicket.id]: !isManual,
                  }));
                  showDemoNotice(isManual ? "Manual triage cleared in this demo." : "Ticket moved to manual triage.");
                }}
                onReplyChange={(value) => setReplyDrafts((current) => ({
                  ...current,
                  [selectedTicket.id]: value,
                }))}
                onReplyStateChange={updateReplyState}
                onDemoNotice={showDemoNotice}
              /> : (
                <div className="ticket-detail-empty">
                  <span><Icon name="inbox" size={20} /></span>
                  <strong>No ticket selected</strong>
                  <p>Clear a filter or search for a different conversation.</p>
                </div>
              )}
            </section>
          ) : activeView === "activity" ? (
            <ActivityView />
          ) : activeView === "automation" ? (
            <AutomationView
              onRetry={() => showDemoNotice("A demo retry was queued. No worker was contacted.")}
            />
          ) : (
            <NotificationsView
              onRetry={() => showDemoNotice("A demo notification retry was queued. No email was sent.")}
            />
          )}

          <footer className="dashboard-footer">
            <span><span className="footer-shield" aria-hidden="true">◆</span> Workspace data is isolated</span>
            <span>Last synced just now <span className="footer-live-dot" /></span>
            <span>All times in your local timezone</span>
          </footer>
        </div>
      </div>

      {notice ? (
        <div className="demo-toast" role="status" aria-live="polite">
          <span className="toast-check"><Icon name="check" size={14} /></span>
          {notice}
        </div>
      ) : null}
    </main>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  detail: ReactNode;
  icon: "inbox" | "alert" | "spark" | "activity";
  tone: string;
}) {
  return (
    <article className="metric-card">
      <div className={`metric-icon metric-icon-${tone}`}><Icon name={icon} size={17} /></div>
      <p>{label}</p>
      <strong>{value}</strong>
      <span className="metric-detail">{detail}</span>
    </article>
  );
}

function TicketDetail({
  ticket,
  status,
  category,
  priority,
  attempts,
  notificationAttempts,
  notificationState,
  replyState,
  reply,
  isManual,
  onStatusChange,
  onCategoryChange,
  onPriorityChange,
  onRetry,
  onNotificationRetry,
  onManualTriage,
  onReplyChange,
  onReplyStateChange,
  onDemoNotice,
}: {
  ticket: Ticket;
  status: TicketStatus;
  category: Category;
  priority: Priority;
  attempts: number;
  notificationAttempts: number;
  notificationState: "Delivered" | "Retry queued" | "Manual review" | "Not required";
  replyState: ReplyState;
  reply: string;
  isManual: boolean;
  onStatusChange: (status: TicketStatus) => void;
  onCategoryChange: (category: Category) => void;
  onPriorityChange: (priority: Priority) => void;
  onRetry: () => void;
  onNotificationRetry: () => void;
  onManualTriage: () => void;
  onReplyChange: (value: string) => void;
  onReplyStateChange: (state: ReplyState) => void;
  onDemoNotice: (message: string) => void;
}) {
  const hasOverride = category !== ticket.category || priority !== ticket.priority;
  const needsReview = ticket.aiState === "Needs review" || isManual;

  return (
    <div className="ticket-detail-column">
      <article className="ticket-detail-panel">
        <div className="detail-topline">
          <div className="detail-ticket-id"><span className="detail-id-dot" />{ticket.id}</div>
          <button
            className="subtle-icon-button"
            type="button"
            aria-label="More ticket actions"
            onClick={() => onDemoNotice("Ticket actions are preview-only.")}
          >
            ···
          </button>
        </div>
        <div className="detail-customer-row">
          <Avatar initials={ticket.initials} className={`avatar-${ticket.initials.toLowerCase()} detail-avatar`} />
          <div className="detail-customer-copy">
            <strong>{ticket.customer}</strong>
            <span>{ticket.email}</span>
          </div>
          <button
            className="customer-more-button"
            type="button"
            onClick={() => onDemoNotice("Customer profile is not connected in this preview.")}
          >
            View profile <Icon name="arrow" size={13} />
          </button>
        </div>
        <div className="detail-subject-block">
          <div className="detail-badges">
            <PriorityBadge priority={priority} />
            <span className={`category-tag category-${category.toLowerCase().replaceAll(" ", "-")}`}>
              {category}
            </span>
            {hasOverride ? <span className="override-pill">AGENT OVERRIDE</span> : null}
          </div>
          <h2>{ticket.subject}</h2>
          <p>Received today at 9:42 AM <span>·</span> via email</p>
        </div>
        <div className="customer-message">
          <p>{ticket.body}</p>
          <div className="message-attachment">
            <span className="attachment-file-icon">↗</span>
            <span>
              <strong>request-log.txt</strong>
              <small>Text file · 14 KB</small>
            </span>
            <button
              type="button"
              aria-label="Preview attachment"
              onClick={() => onDemoNotice("Attachment preview is not connected in this preview.")}
            >
              Preview
            </button>
          </div>
        </div>

        <section className={`ai-triage-card ${needsReview ? "ai-triage-review" : ""}`}>
          <div className="ai-triage-header">
            <span className="ai-spark-badge"><Icon name="spark" size={14} /></span>
            <div>
              <strong>AI triage</strong>
              <span>{needsReview ? "Needs human review" : "Analysis complete"}</span>
            </div>
            <span className={`schema-status ${needsReview ? "schema-status-review" : ""}`}>
              <span aria-hidden="true" /> {needsReview ? "Review needed" : "Schema valid"}
            </span>
          </div>
          <div className="ai-summary">
            <span className="ai-section-label">SUMMARY</span>
            <p>
              {ticket.id === "SUP-4821"
                ? "Customer is blocked by repeated 500 errors on the analytics dashboard ahead of a customer review."
                : ticket.id === "SUP-4819"
                  ? "Customer requests a shared view to help their support team manage unassigned tickets."
                  : ticket.preview}
            </p>
          </div>
          <div className="ai-controls">
            <label>
              <span>CATEGORY</span>
              <select value={category} onChange={(event) => onCategoryChange(event.target.value as Category)}>
                {categoryOptions.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            <label>
              <span>PRIORITY</span>
              <select value={priority} onChange={(event) => onPriorityChange(event.target.value as Priority)}>
                {priorityOptions.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
          </div>
          {hasOverride ? (
            <p className="override-note">
              <span aria-hidden="true">↳</span> Agent override · AI suggestion retained in activity history
            </p>
          ) : null}
          {needsReview ? (
            <div className="manual-triage-callout">
              <div>
                <strong>{isManual ? "Manual triage is active" : "The AI retry limit has been reached"}</strong>
                <span>{attempts} of 3 attempts · Schema validation required</span>
              </div>
              <div className="manual-triage-actions">
                <button type="button" className="link-button" onClick={onRetry} disabled={attempts >= 3}>
                  Retry AI
                </button>
                <button type="button" className="small-outline-button" onClick={onManualTriage}>
                  {isManual ? "Undo triage" : "Review manually"}
                </button>
              </div>
            </div>
          ) : null}
        </section>

        <section className="reply-composer">
          <div className="reply-heading">
            <div>
              <span className="reply-icon"><Icon name="send" size={14} /></span>
              <strong>Suggested reply</strong>
            </div>
            <span className={`reply-state reply-state-${replyState.toLowerCase()}`}>
              <span aria-hidden="true" /> {replyState === "Draft" ? "Awaiting approval" : replyState}
            </span>
          </div>
          <label className="visually-hidden" htmlFor={`reply-${ticket.id}`}>Edit suggested email reply</label>
          <textarea
            id={`reply-${ticket.id}`}
            value={reply}
            onChange={(event) => onReplyChange(event.target.value)}
            disabled={replyState === "Sent"}
          />
          <div className="reply-compose-footer">
            <span>✦ AI drafted <span>·</span> Edited by you</span>
            <button
              type="button"
              className={replyState === "Approved" ? "approved-reply-button" : "approve-reply-button"}
              onClick={() => onReplyStateChange(replyState === "Draft" ? "Approved" : "Sent")}
              disabled={replyState === "Sent"}
            >
              {replyState === "Draft" ? "Approve reply" : replyState === "Approved" ? "Send approved reply" : "Reply sent"}
              {replyState !== "Sent" ? <Icon name="arrow" size={14} /> : <Icon name="check" size={14} />}
            </button>
          </div>
          <p className="reply-approval-note">
            <span aria-hidden="true">✓</span> Replies are only sent after agent approval.
          </p>
        </section>
      </article>

      <aside className="ticket-side-stack">
        <section className="side-card workflow-card">
          <div className="side-card-heading">
            <h3>Status workflow</h3>
            <button type="button" aria-label="Status workflow information" title="Update the demo status locally">ⓘ</button>
          </div>
          <div className="status-workflow-track">
            {statusOptions.map((option, index) => (
              <button
                key={option}
                className={`workflow-step ${status === option ? "workflow-step-current" : ""} ${statusOptions.indexOf(status) > index ? "workflow-step-done" : ""}`}
                type="button"
                onClick={() => onStatusChange(option)}
                aria-pressed={status === option}
              >
                <span className="workflow-step-dot">{statusOptions.indexOf(status) > index ? "✓" : index + 1}</span>
                <span>{option}</span>
              </button>
            ))}
          </div>
          <div className="status-current-row">
            <span>Current status</span>
            <StatusBadge status={status} />
          </div>
        </section>

        <section className="side-card delivery-card">
          <div className="side-card-heading">
            <h3>Priority notification</h3>
            <span className="delivery-channel-icon"><Icon name="bell" size={14} /></span>
          </div>
          <div className="delivery-status-row">
            <span className={`delivery-indicator ${notificationState === "Delivered" ? "delivery-indicator-sent" : notificationState === "Retry queued" ? "delivery-indicator-pending" : ""}`}>
              <span /> {notificationState}
            </span>
            <span className="delivery-time">9:42 AM</span>
          </div>
          <p className="delivery-description">
            {notificationState === "Delivered"
              ? "Email alert sent to the on-call support team."
              : notificationState === "Retry queued"
                ? "A demo retry is queued. No email will be sent."
                : notificationState === "Manual review"
                  ? "Retry limit reached. Review delivery manually."
                  : "Notifications are sent for high-priority tickets."}
          </p>
          <div className="delivery-attempt-row">
            <span>Delivery attempts</span>
            <strong>{Math.min(notificationAttempts, 3)} <span>/ 3</span></strong>
          </div>
          {(ticket.priority === "Urgent" || ticket.priority === "High") ? (
            <button
              className="delivery-retry-button"
              type="button"
              onClick={onNotificationRetry}
              disabled={notificationAttempts >= 3}
            >
              <span aria-hidden="true">↻</span>
              {notificationAttempts >= 3 ? "Retry limit reached" : "Retry delivery"}
            </button>
          ) : null}
        </section>

        <section className="side-card event-card">
          <div className="side-card-heading">
            <h3>Activity</h3>
            <span className="append-only-label">APPEND-ONLY</span>
          </div>
          <ol className="mini-activity-list">
            <li>
              <span className="mini-activity-dot dot-coral" />
              <span><strong>Ticket received</strong><small>By {ticket.customer} · 2 min ago</small></span>
            </li>
            <li>
              <span className="mini-activity-dot dot-violet" />
              <span><strong>AI triage completed</strong><small>{ticket.aiState} · 2 min ago</small></span>
            </li>
            <li>
              <span className="mini-activity-dot dot-blue" />
              <span><strong>{replyState === "Sent" ? "Reply sent" : replyState === "Approved" ? "Reply approved" : "Reply drafted"}</strong><small>By AI assistant · just now</small></span>
            </li>
          </ol>
          <p className="append-only-note">Events are immutable and always retained.</p>
        </section>
      </aside>
    </div>
  );
}

function ActivityView() {
  const [filter, setFilter] = useState<"all" | "tickets" | "automation">("all");
  const filteredActivity = activityItems.filter((item) => {
    if (filter === "tickets") {
      return item.icon === "inbox" || item.icon === "check";
    }
    if (filter === "automation") {
      return item.icon === "spark" || item.icon === "send" || item.icon === "alert";
    }
    return true;
  });

  return (
    <section className="wide-view-panel">
      <div className="wide-view-toolbar">
        <div>
          <h2>Workspace activity</h2>
          <p>Every event is recorded as a permanent, append-only entry.</p>
        </div>
        <div className="activity-filter-pills">
          <button
            type="button"
            className={`activity-pill ${filter === "all" ? "active" : ""}`}
            onClick={() => setFilter("all")}
            aria-pressed={filter === "all"}
          >
            All activity
          </button>
          <button
            type="button"
            className={`activity-pill ${filter === "tickets" ? "active" : ""}`}
            onClick={() => setFilter("tickets")}
            aria-pressed={filter === "tickets"}
          >
            Tickets
          </button>
          <button
            type="button"
            className={`activity-pill ${filter === "automation" ? "active" : ""}`}
            onClick={() => setFilter("automation")}
            aria-pressed={filter === "automation"}
          >
            AI &amp; delivery
          </button>
        </div>
      </div>
      <div className="activity-day-heading">
        <span>Today · December 10</span>
        <span>{filteredActivity.length} events</span>
      </div>
      <ol className="activity-timeline">
        {filteredActivity.map((item) => (
          <li key={item.title}>
            <div className={`activity-avatar activity-${item.color}`}>
              {item.icon === "spark" ? <Icon name="spark" size={16} /> : item.icon === "send" ? <Icon name="send" size={15} /> : item.icon === "check" ? <Icon name="check" size={15} /> : item.icon === "alert" ? <Icon name="alert" size={15} /> : <Avatar initials={item.initials} />}
            </div>
            <div className="activity-event-copy">
              <strong>{item.title}</strong>
              <span>{item.detail}</span>
            </div>
            <time>{item.time}</time>
          </li>
        ))}
      </ol>
      {filteredActivity.length === 0 ? (
        <p className="activity-empty">There are no events in this view yet.</p>
      ) : null}
      <div className="append-only-banner">
        <span className="append-lock">⌑</span>
        <span><strong>Append-only activity history</strong><small>Events cannot be edited or deleted. Agent overrides are recorded alongside the original AI suggestion.</small></span>
      </div>
    </section>
  );
}

function AutomationView({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="wide-view-panel">
      <div className="wide-view-toolbar">
        <div>
          <h2>Processing health</h2>
          <p>Outbox events, AI schema checks, and bounded retry activity.</p>
        </div>
        <span className="worker-status-chip"><span /> Worker healthy</span>
      </div>
      <div className="automation-metrics">
        <div><span>Outbox queue</span><strong>2 <small>processing</small></strong></div>
        <div><span>AI validations</span><strong>94.2% <small>valid output</small></strong></div>
        <div><span>Retries today</span><strong>7 <small>of 3 max / event</small></strong></div>
        <div><span>Manual triage</span><strong>1 <small>needs review</small></strong></div>
      </div>
      <div className="pipeline-card">
        <div className="pipeline-heading"><h3>Ticket processing pipeline</h3><span>LIVE PREVIEW</span></div>
        <div className="pipeline-steps">
          {[
            ["Ticket received", "Outbox event created", "complete"],
            ["AI classification", "Category, priority & summary", "complete"],
            ["Schema validation", "Structured output verified", "complete"],
            ["Agent review", "Manual approval before reply", "current"],
          ].map(([title, detail, state], index) => (
            <div className={`pipeline-step pipeline-${state}`} key={title}>
              <span className="pipeline-step-number">{state === "complete" ? "✓" : index + 1}</span>
              <strong>{title}</strong>
              <span>{detail}</span>
              <small>{state === "complete" ? "Completed" : "Awaiting agent"}</small>
            </div>
          ))}
        </div>
      </div>
      <div className="outbox-table-wrap">
        <div className="outbox-table-heading"><h3>Recent outbox events</h3><span>Retry limit: 3 attempts</span></div>
        <div className="outbox-table">
          <div className="outbox-row outbox-header-row">
            <span>EVENT</span><span>TYPE</span><span>STATUS</span><span>ATTEMPTS</span><span>ACTION</span>
          </div>
          <div className="outbox-row">
            <span><strong>evt_8f2a91</strong><small>SUP-4821 · 2 min ago</small></span>
            <span>AI triage</span><span><b className="outbox-status outbox-status-done">Completed</b></span><span>2 / 3</span>
            <button type="button" onClick={onRetry}>Retry</button>
          </div>
          <div className="outbox-row">
            <span><strong>evt_45bd02</strong><small>SUP-4819 · 42 min ago</small></span>
            <span>AI triage</span><span><b className="outbox-status outbox-status-review">Manual review</b></span><span>3 / 3</span>
            <button type="button" disabled>Limit reached</button>
          </div>
          <div className="outbox-row">
            <span><strong>evt_3a4c10</strong><small>SUP-4820 · 18 min ago</small></span>
            <span>Reply email</span><span><b className="outbox-status outbox-status-pending">Awaiting approval</b></span><span>0 / 3</span>
            <button type="button" disabled>Not sent</button>
          </div>
        </div>
      </div>
    </section>
  );
}

function NotificationsView({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="wide-view-panel">
      <div className="wide-view-toolbar">
        <div>
          <h2>Delivery center</h2>
          <p>Agent-approved email replies and high-priority notifications.</p>
        </div>
        <span className="delivery-overview-chip"><span /> Delivery services operational</span>
      </div>
      <div className="delivery-summary-grid">
        <div className="delivery-summary-card"><span>Delivered today</span><strong>18</strong><small>Across email notifications and replies</small></div>
        <div className="delivery-summary-card"><span>Awaiting approval</span><strong>2</strong><small>Agent review is required before sending</small></div>
        <div className="delivery-summary-card"><span>Needs attention</span><strong className="summary-warning">1</strong><small>Retry limit reached; review manually</small></div>
      </div>
      <div className="delivery-list-panel">
        <div className="outbox-table-heading"><h3>Recent deliveries</h3><span>Bounded retries · 3 attempts maximum</span></div>
        <div className="delivery-list-item">
          <span className="delivery-list-icon notify-icon"><Icon name="bell" size={17} /></span>
          <span className="delivery-list-copy"><strong>High-priority alert · SUP-4821</strong><small>To on-call@northstar.io · Email notification</small></span>
          <span className="delivery-list-state delivery-success"><span /> Delivered</span>
          <span className="delivery-attempt-count">1 / 3 attempts</span>
          <time>9:42 AM</time>
        </div>
        <div className="delivery-list-item">
          <span className="delivery-list-icon reply-icon-list"><Icon name="send" size={16} /></span>
          <span className="delivery-list-copy"><strong>Suggested reply · SUP-4820</strong><small>To julien@atelier.fr · Agent approval required</small></span>
          <span className="delivery-list-state delivery-awaiting"><span /> Awaiting approval</span>
          <span className="delivery-attempt-count">0 / 3 attempts</span>
          <time>9:26 AM</time>
        </div>
        <div className="delivery-list-item">
          <span className="delivery-list-icon error-icon"><Icon name="alert" size={16} /></span>
          <span className="delivery-list-copy"><strong>AI triage alert · SUP-4819</strong><small>Manual triage needed · Maximum retries reached</small></span>
          <span className="delivery-list-state delivery-failed"><span /> Review needed</span>
          <span className="delivery-attempt-count">3 / 3 attempts</span>
          <button className="delivery-retry-action" type="button" onClick={onRetry}>Review</button>
          <time>8:58 AM</time>
        </div>
      </div>
      <div className="delivery-safety-note">
        <span className="safety-check"><Icon name="check" size={15} /></span>
        <span><strong>Human approval stays in control</strong><small>AI drafts are never emailed automatically. High-priority notifications show delivery state and stop after three attempts.</small></span>
      </div>
    </section>
  );
}
