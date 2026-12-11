"use client";

import Link from "next/link";
import { useState } from "react";
import type { Picks, TimeBlock } from "@/lib/calendar";
import { busyFromBlocks, encodeWeek } from "@/lib/friends";
import { useFriends } from "@/lib/use-friends";

/** "Share my week": copies a /friends#w=… link with your sections (and, optionally, unlabeled busy time). */
export function ShareWeek({ picks, blocks, compareLink = true }: { picks: Picks; blocks: TimeBlock[]; compareLink?: boolean }) {
  const { name, shareBusy, setName, setShareBusy } = useFriends();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [alignRight, setAlignRight] = useState(true);
  const empty = Object.keys(picks).length === 0 && (blocks.length === 0 || !shareBusy);

  async function copy() {
    const code = encodeWeek({ name, picks, busy: shareBusy ? busyFromBlocks(blocks) : [] });
    const url = `${window.location.origin}/friends#w=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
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
          setAlignRight(rect.left + 336 > window.innerWidth);
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
      >
        Share my week
      </button>
      {open && (
        <div className={`absolute z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] ${alignRight ? "right-0" : "left-0"} rounded-xl border border-slate-200 bg-white p-4 text-left shadow-lg`}>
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
          <button
            onClick={copy}
            disabled={empty}
            className="mt-3 w-full rounded-md bg-maize px-3 py-1.5 text-sm font-semibold text-michigan hover:bg-maize-dark disabled:opacity-40"
          >
            {copied ? "Copied!" : "Copy link"}
          </button>
          <p className="mt-2 text-xs text-slate-500">
            {empty
              ? "Pick some sections first."
              : "Your week is packed into the part of the link after #, which browsers never send to a server. Anyone with the link can see it."}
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
