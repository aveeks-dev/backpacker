"use client";

import Link from "next/link";
import { useState } from "react";
import type { Picks, TimeBlock } from "@/lib/calendar";
import { previewWeek } from "@/lib/week-link";
import { useFriends } from "@/lib/use-friends";

/** "Share my week": copies a /friends#w=… link with your sections (and, optionally, unlabeled busy time). */
export function ShareWeek({ picks, blocks, compareLink = true }: { picks: Picks; blocks: TimeBlock[]; compareLink?: boolean }) {
  const { name, shareBusy, setName, setShareBusy } = useFriends();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState("");
  const [offset, setOffset] = useState(0);
  const { code, summary } = open ? previewWeek(name, picks, blocks, shareBusy) : { code: "", summary: "" };

  async function copy() {
    if (!code) return;
    const url = `${window.location.origin}/friends#w=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(code);
      setTimeout(() => setCopied(""), 1800);
    } catch {
      window.prompt("Copy this link to your week:", url);
    }
  }

  return (
    <div className="relative">
      <button
        onClick={(e) => {
          // Open toward whichever side has room; the button moves as the header wraps.
          const rect = e.currentTarget.getBoundingClientRect();
          setOffset(Math.min(0, Math.max(16, window.innerWidth - 336) - rect.left));
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
      >
        Share my week
      </button>
      {open && (
        <div style={{ left: offset }} className="absolute z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-4 text-left shadow-lg">
          <label className="block text-xs font-medium text-slate-600">
            Your name (optional)
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={24}
              placeholder="Sam"
              className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-michigan focus:outline-none"
            />
          </label>
          <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={shareBusy} onChange={(e) => setShareBusy(e.target.checked)} className="mt-0.5" />
            <span>
              Include my time blocks as &ldquo;busy&rdquo;
              <span className="block text-xs text-slate-500">Only the times are shared, never the labels.</span>
            </span>
          </label>
          <p role="status" className={`mt-3 rounded-md p-2 text-xs wrap-anywhere ${code ? "bg-slate-50 text-slate-700" : "bg-amber-50 text-amber-950"}`}>
            {summary}
          </p>
          <button
            onClick={copy}
            disabled={!code}
            className="mt-3 w-full rounded-md bg-maize px-3 py-1.5 text-sm font-semibold text-michigan hover:bg-maize-dark disabled:opacity-40"
          >
            {code && copied === code ? "Copied!" : "Copy link"}
          </button>
          <p className="mt-2 text-xs text-slate-500">
            Anyone with the link can see the schedule you share.
          </p>
          {compareLink && (
            <Link href="/friends" className="mt-2 inline-block text-xs font-medium text-michigan hover:underline">
              Compare with friends →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
