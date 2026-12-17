import Link from "next/link";

export function SupportInboxLogo({ href = "/inbox" }: { href?: string }) {
  return (
    <Link className="dashboard-brand" href={href}>
      <span className="dashboard-brand-mark" aria-hidden="true">
        S
      </span>
      <span>
        support <span className="brand-inbox">inbox</span>
      </span>
    </Link>
  );
}
