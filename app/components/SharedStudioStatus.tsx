"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, CheckCircle2, Loader2 } from "lucide-react";

export type StudioActivityArea = "sprite" | "parallax";
export type StudioActivityState = "running" | "complete" | "error" | "info";

export interface StudioActivityItem {
  id: string;
  area: StudioActivityArea;
  title: string;
  detail?: string;
  state: StudioActivityState;
  href: string;
  updatedAt: string;
  pulse?: boolean;
}

const ACTIVITY_KEY = "ssgen.sharedActivity.v1";
const ACTIVITY_EVENT = "ssgen-shared-activity";
const MAX_ACTIVITY = 12;

function safeRead(): StudioActivityItem[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(ACTIVITY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => item?.id && item?.area && item?.state) : [];
  } catch {
    return [];
  }
}

function writeActivity(items: StudioActivityItem[]) {
  window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(items.slice(0, MAX_ACTIVITY)));
  window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
}

export function publishStudioActivity(item: Omit<StudioActivityItem, "updatedAt"> & { updatedAt?: string }) {
  if (typeof window === "undefined") return;
  const nextItem: StudioActivityItem = {
    ...item,
    updatedAt: item.updatedAt || new Date().toISOString(),
  };
  const existing = safeRead().filter((activity) => activity.id !== nextItem.id);
  writeActivity([nextItem, ...existing]);
}

export function SharedStudioStatus({ currentArea }: { currentArea: StudioActivityArea }) {
  const [items, setItems] = useState<StudioActivityItem[]>([]);
  const [centerNotice, setCenterNotice] = useState<StudioActivityItem | null>(null);

  useEffect(() => {
    const refresh = () => setItems(safeRead());
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener(ACTIVITY_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(ACTIVITY_EVENT, refresh);
    };
  }, []);

  const latestPulse = useMemo(() => items.find((item) => item.pulse && item.state === "complete"), [items]);

  useEffect(() => {
    if (!latestPulse) return;
    setCenterNotice(latestPulse);
    const clear = window.setTimeout(() => setCenterNotice(null), 2300);
    return () => window.clearTimeout(clear);
  }, [latestPulse?.id, latestPulse?.updatedAt]);

  const ordered = items.slice(0, 5);

  return (
    <>
      <section className="rail-section shared-studio-status">
        <div className="rail-title">
          <span>Activity</span>
          <b>{ordered.filter((item) => item.state === "running").length} live</b>
        </div>
        <div className="shared-status-list">
          {ordered.length ? ordered.map((item) => (
            <a
              key={`${item.id}-${item.updatedAt}`}
              href={item.href}
              className={`shared-status-item ${item.area} ${item.state} ${item.pulse ? "pulse" : ""} ${item.area === currentArea ? "local" : "remote"}`}
              title={`${item.area === "sprite" ? "Sprite" : "Parallax"}: ${item.title}`}
            >
              <span className="shared-status-icon">
                {item.state === "running" ? <Loader2 size={14} className="spin" /> : item.state === "complete" ? <CheckCircle2 size={14} /> : <Bell size={14} />}
              </span>
              <span>
                <b>{item.title}</b>
                <em>{item.detail || (item.area === currentArea ? "current workbench" : `open ${item.area}`)}</em>
              </span>
            </a>
          )) : (
            <p className="shared-status-empty">No active runs yet.</p>
          )}
        </div>
      </section>
      {centerNotice && (
        <div key={`${centerNotice.id}-${centerNotice.updatedAt}`} className="shared-completion-flight" role="status" aria-live="polite">
          <span><CheckCircle2 size={26} /></span>
          <b>{centerNotice.title}</b>
          <em>{centerNotice.detail}</em>
        </div>
      )}
    </>
  );
}
