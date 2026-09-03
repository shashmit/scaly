import React from "react";

/**
 * One empty state for every list in the app. The tram from the landing page
 * stands in for "nothing has arrived yet"; the copy says what to do about it.
 */
export function EmptyState({
  title,
  body,
  action,
  icon = "tram",
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
  icon?: "tram" | "ticket" | "clock" | "people";
}) {
  return (
    <div className="empty-state">
      <div className="empty-state-art" aria-hidden="true">
        {ICONS[icon]}
      </div>
      <h3 className="empty-state-title">{title}</h3>
      {body && <p className="empty-state-body">{body}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const ICONS: Record<NonNullable<React.ComponentProps<typeof EmptyState>["icon"]>, React.ReactNode> = {
  tram: (
    <svg viewBox="0 0 40 40" {...stroke}>
      <path d="M20 5v4M15 9h10" />
      <rect x="8" y="9" width="24" height="19" rx="4" />
      <path d="M8 20h24" />
      <rect x="12" y="13" width="4.5" height="4" fill="currentColor" stroke="none" />
      <rect x="17.75" y="13" width="4.5" height="4" fill="currentColor" stroke="none" />
      <rect x="23.5" y="13" width="4.5" height="4" fill="currentColor" stroke="none" />
      <circle cx="14" cy="31" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="26" cy="31" r="2.2" fill="currentColor" stroke="none" />
      <path d="M4 36c6-3 10-3 16 0s10 3 16 0" />
    </svg>
  ),
  ticket: (
    <svg viewBox="0 0 40 40" {...stroke}>
      <path d="M6 12a3 3 0 0 1 3-3h22a3 3 0 0 1 3 3v4a4 4 0 0 0 0 8v4a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-4a4 4 0 0 0 0-8z" />
      <path d="M14 16h12M14 21h8" />
    </svg>
  ),
  clock: (
    <svg viewBox="0 0 40 40" {...stroke}>
      <circle cx="20" cy="20" r="13" />
      <path d="M20 12v8l5 3" />
    </svg>
  ),
  people: (
    <svg viewBox="0 0 40 40" {...stroke}>
      <circle cx="16" cy="14" r="5" />
      <path d="M6 31c1-5.5 5-8.5 10-8.5s9 3 10 8.5" />
      <circle cx="28" cy="15" r="3.5" />
      <path d="M27 22.5c4 .4 6.5 3 7 6.5" />
    </svg>
  ),
};
