"use client";

import { readSearchResponse } from "@/lib/search-response";
import { useEffect, useRef, useState } from "react";
import type { CourseSummary } from "@/lib/courses";

type Props = {
  onPick: (course: CourseSummary) => void;
  exclude?: string[];
  offeredOnly?: boolean;
  placeholder?: string;
  label: string;
  autoFocus?: boolean;
};

/** Typeahead backed by /api/courses, so the catalog never ships to the browser. */
export function CourseSearch({ onPick, exclude = [], offeredOnly, placeholder, label, autoFocus }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{ key: string; courses: CourseSummary[] | null } | null>(null);
  const term = query.trim();
  const key = JSON.stringify([term, offeredOnly, attempt]);

  useEffect(() => {
    if (!term) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const handle = setTimeout(async () => {
      const params = new URLSearchParams({ q: term });
      if (offeredOnly) params.set("offered", "1");
      try {
        const res = await fetch(`/api/courses?${params}`, { signal: controller.signal });
        if (!res.ok) throw new Error("Search unavailable");
        const courses = readSearchResponse(await res.json());
        if (active) setResponse({ key, courses });
      } catch {
        if (active) setResponse({ key, courses: null });
      } finally {
        clearTimeout(timeout);
      }
    }, 120);
    return () => {
      active = false;
      clearTimeout(timeout);
      clearTimeout(handle);
      controller.abort();
    };
  }, [term, offeredOnly, key]);

  // Never present the previous query's first match during debounce or retries.
  const current = response?.key === key ? response : null;
  const visible = current?.courses?.filter((c) => !exclude.includes(c.id)) ?? [];

  function pick(course: CourseSummary) {
    onPick(course);
    setQuery("");
    setResponse(null);
  }

  return (
    <div
      className="relative w-full"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          input.current?.focus();
          setOpen(false);
        }
      }}
    >
      <input
        ref={input}
        aria-label={label}
        autoFocus={autoFocus}
        value={query}
        onChange={(e) => {
          if (term !== e.target.value.trim()) setResponse(null);
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && open && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (visible[0]) pick(visible[0]);
          }
        }}
        placeholder={placeholder ?? "Add a course…"}
        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-michigan focus:outline-none"
      />
      {open && term && !visible.length && (
        <div role="status" className="absolute z-10 mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-md">
          {!current ? "Searching…" : !current.courses ? (
            <>
              Couldn’t load courses.{" "}
              <button type="button" className="py-2 font-semibold text-michigan underline" onClick={() => {
                input.current?.focus();
                setAttempt((value) => value + 1);
              }}>Retry search</button>
            </>
          ) : current.courses.length ? "These matches are already selected. Try a more specific search." : "No courses found."}
        </div>
      )}
      {open && visible.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border border-slate-200 bg-white shadow-md">
          {visible.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => pick(c)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <span className="font-mono text-xs font-semibold text-slate-700">{c.code}</span>
                <span className="truncate text-slate-700">{c.title}</span>
                {!c.offered && <span className="ml-auto shrink-0 text-[10px] text-slate-400">not offered</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
