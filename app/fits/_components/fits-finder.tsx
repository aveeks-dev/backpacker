"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { FitFilters, FitOption, FitResult } from "@/lib/fits";
import type { Day } from "@/lib/registrar";
import { DAY_LABELS, formatClock } from "@/lib/format";
import { useCalendar } from "@/lib/use-calendar";
import { usePlan } from "@/lib/use-plan";

// Same cap as the calendar and schedule generator.
const MAX_COURSES = 8;
const PAGE_SIZE = 30;

const START_TIMES = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"];
const END_TIMES = ["12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00"];
const LEVELS = [
  { value: "100", label: "100 level" },
  { value: "200", label: "200 level" },
  { value: "300", label: "300 level" },
  { value: "400", label: "400+ level" },
];
const CREDITS = ["1", "2", "3", "4", "5"];

type Form = {
  q: string;
  department: string;
  level: string;
  credits: string;
  earliestStart: string;
  latestEnd: string;
  noFriday: boolean;
  includeUnscheduled: boolean;
};

const EMPTY_FORM: Form = { q: "", department: "", level: "", credits: "", earliestStart: "", latestEnd: "", noFriday: false, includeUnscheduled: false };

type Loaded = { key: string; total: number; results: FitResult[]; error?: string };

async function search(body: string, offset: number, signal?: AbortSignal): Promise<{ total: number; results: FitResult[] }> {
  const res = await fetch("/api/fits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...JSON.parse(body), offset, limit: PAGE_SIZE }),
    signal,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Search failed");
  return data;
}

export function FitsFinder({ departments, termLabel }: { departments: string[]; termLabel: string }) {
  const plan = usePlan();
  const calendar = useCalendar();
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [q, setQ] = useState("");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [added, setAdded] = useState<{ id: string; code: string } | null>(null);
  const ready = plan.mounted && calendar.mounted;

  // The calendar only shows picks for courses in the plan, so search around exactly those.
  const picks = useMemo(
    () => Object.fromEntries(Object.entries(calendar.picks).filter(([id, numbers]) => plan.ids.includes(id) && numbers.length > 0)),
    [calendar.picks, plan.ids],
  );
  const pickedCount = Object.keys(picks).length;
  const blockCount = calendar.blocks.length;
  const empty = pickedCount === 0 && blockCount === 0;

  // Debounce typing in the search box.
  useEffect(() => {
    const handle = setTimeout(() => setQ(form.q.trim()), 250);
    return () => clearTimeout(handle);
  }, [form.q]);

  const body = useMemo(() => {
    const filters: FitFilters = {};
    if (q) filters.q = q.slice(0, 60);
    if (form.department) filters.department = form.department;
    if (form.level) filters.level = Number(form.level) as FitFilters["level"];
    if (form.credits) filters.credits = Number(form.credits);
    if (form.earliestStart) filters.earliestStart = form.earliestStart;
    if (form.latestEnd) filters.latestEnd = form.latestEnd;
    if (form.noFriday) filters.daysOff = ["F"];
    if (form.includeUnscheduled) filters.includeUnscheduled = true;
    return JSON.stringify({
      picks,
      blocks: calendar.blocks.map((b) => ({ days: b.days, start: b.start, end: b.end })),
      exclude: plan.ids.slice(0, 50),
      filters,
    });
  }, [q, form, picks, calendar.blocks, plan.ids]);

  useEffect(() => {
    if (!ready || empty) return;
    const controller = new AbortController();
    search(body, 0, controller.signal)
      .then((data) => setLoaded({ key: body, ...data }))
      .catch((err: Error) => {
        if (err.name !== "AbortError") setLoaded({ key: body, total: 0, results: [], error: err.message });
      });
    return () => controller.abort();
  }, [body, ready, empty]);

  const current = loaded?.key === body ? loaded : null;
  const shown = current ?? loaded; // keep the old list on screen while a new search runs
  const full = plan.ids.length >= MAX_COURSES;

  async function loadMore() {
    if (!current) return;
    setLoadingMore(true);
    try {
      const data = await search(body, current.results.length);
      setLoaded((prev) => (prev?.key === body ? { ...prev, results: [...prev.results, ...data.results] } : prev));
    } catch {
      // The button stays, so the student can try again.
    } finally {
      setLoadingMore(false);
    }
  }

  function addToWeek(course: FitResult, option: FitOption) {
    if (full) return;
    plan.add(course.id);
    calendar.setPicks((cur) => ({ ...cur, [course.id]: option.sections.map((s) => s.number) }));
    setAdded({ id: course.id, code: course.code });
  }

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const hasFilters = JSON.stringify(form) !== JSON.stringify(EMPTY_FORM);

  if (!ready) return <div className="rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading your week…</div>;

  if (empty) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600 sm:p-8">
        <h2 className="font-display text-lg font-semibold text-michigan">Start with your week</h2>
        <p className="mt-2 max-w-xl">
          This page searches around the week you&apos;ve built, and yours is empty. On the{" "}
          <Link href="/calendar" className="font-medium text-michigan underline">weekly calendar</Link>, pick the sections
          you&apos;re set on and block off work, practice, or anything else you can&apos;t move. Then come back to see every
          course that still fits.
        </p>
        <Link
          href="/calendar"
          className="mt-4 inline-block rounded-md bg-maize px-3 py-1.5 text-sm font-semibold text-michigan hover:bg-maize-dark"
        >
          Build my week
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-sm">
        <span>
          Searching around{" "}
          <strong className="text-slate-800">
            {pickedCount} course{pickedCount === 1 ? "" : "s"}
          </strong>{" "}
          and{" "}
          <strong className="text-slate-800">
            {blockCount} time block{blockCount === 1 ? "" : "s"}
          </strong>{" "}
          on your calendar.
        </span>
        <Link href="/calendar" className="font-medium text-michigan hover:underline">
          Edit my week
        </Link>
      </div>

      {added && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900" role="status">
          <span>
            Added {added.code} to your week. The list below now searches around it too.
          </span>
          <span className="flex gap-3">
            <Link href="/calendar" className="font-medium underline">See my calendar</Link>
            <button onClick={() => setAdded(null)} className="text-emerald-800/70 hover:text-emerald-900" aria-label="Dismiss">
              Dismiss
            </button>
          </span>
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Search by code or title"
            type="search"
            value={form.q}
            maxLength={60}
            onChange={(e) => set("q", e.target.value)}
            placeholder="Narrow by code or title (e.g. PSYCH, writing)"
            className="min-w-0 flex-1 basis-60 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-michigan focus:outline-none"
          />
          {hasFilters && (
            <button onClick={() => setForm(EMPTY_FORM)} className="rounded-md px-3 py-2 text-sm text-slate-500 hover:bg-slate-100 hover:text-michigan">
              Clear filters
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Select value={form.department} onChange={(v) => set("department", v)} ariaLabel="Subject">
            <option value="">All subjects</option>
            {departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </Select>
          <Select value={form.level} onChange={(v) => set("level", v)} ariaLabel="Level">
            <option value="">Any level</option>
            {LEVELS.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </Select>
          <Select value={form.credits} onChange={(v) => set("credits", v)} ariaLabel="Credits">
            <option value="">Any credits</option>
            {CREDITS.map((c) => (
              <option key={c} value={c}>{c} credit{c === "1" ? "" : "s"}</option>
            ))}
          </Select>
          <Select value={form.earliestStart} onChange={(v) => set("earliestStart", v)} ariaLabel="Earliest start">
            <option value="">Any start time</option>
            {START_TIMES.map((t) => (
              <option key={t} value={t}>Starts {formatClock(t)} or later</option>
            ))}
          </Select>
          <Select value={form.latestEnd} onChange={(v) => set("latestEnd", v)} ariaLabel="Latest end">
            <option value="">Any end time</option>
            {END_TIMES.map((t) => (
              <option key={t} value={t}>Ends by {formatClock(t)}</option>
            ))}
          </Select>
          <Toggle checked={form.noFriday} onChange={(v) => set("noFriday", v)} label="No Friday classes" />
          <Toggle checked={form.includeUnscheduled} onChange={(v) => set("includeUnscheduled", v)} label="Include online and arranged" />
        </div>
      </div>

      {shown?.error ? (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-900">{shown.error}</div>
      ) : !shown ? (
        <div className="rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">Checking every {termLabel} course against your week…</div>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-2 text-sm text-slate-500" aria-live="polite">
            <span>
              {shown.total.toLocaleString()} course{shown.total === 1 ? "" : "s"} fit{shown.total === 1 ? "s" : ""}
              {!current && " · updating…"}
            </span>
            {full && <span className="text-amber-700">Your week has {MAX_COURSES} courses, the most it can hold.</span>}
          </div>
          {shown.total === 0 ? (
            <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Nothing fits with these filters. Try loosening the times, or{" "}
              <Link href="/calendar" className="font-medium text-michigan underline">move a time block</Link>.
            </div>
          ) : (
            <ul className={`grid gap-3 sm:grid-cols-2 ${current ? "" : "opacity-60"}`}>
              {shown.results.map((c) => (
                <FitCard key={c.id} course={c} full={full} onAdd={(o) => addToWeek(c, o)} />
              ))}
            </ul>
          )}
          {current && current.results.length < current.total && (
            <div className="text-center">
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {loadingMore ? "Loading…" : `Show more (${(current.total - current.results.length).toLocaleString()} left)`}
              </button>
            </div>
          )}
        </>
      )}

      <p className="text-xs text-slate-500">
        Times come from the Registrar&apos;s {termLabel} schedule, and section pairings follow U-M&apos;s linking rules (lecture 010
        goes with labs 011–019). Seats and prerequisites aren&apos;t checked, so confirm in Wolverine Access before registering.
        Your week is saved in this browser only; searching sends it along to check times and nothing is kept.
      </p>
    </div>
  );
}



function FitCard({ course, full, onAdd }: { course: FitResult; full: boolean; onAdd: (option: FitOption) => void }) {
  const more = course.optionCount - course.options.length;
  return (
    <li className="flex flex-col rounded-md border border-slate-200 bg-white p-4 transition-colors hover:border-michigan/50">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/courses/${course.id}`} className="group min-w-0">
          <span className="font-mono text-xs font-semibold text-slate-600">{course.code}</span>
          <h2 className="mt-0.5 font-semibold leading-snug group-hover:underline">{course.title}</h2>
        </Link>
        {course.credits && <span className="shrink-0 text-xs text-slate-500">{course.credits} cr</span>}
      </div>
      <p className="mt-1 text-xs font-medium text-emerald-700">{course.summary}</p>
      <ul className="mt-3 space-y-2">
        {course.options.map((o) => (
          <li key={o.summary} className="flex items-start justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs">
            <div className="min-w-0">
              <div className="text-slate-700">{o.summary}</div>
              <div className="mt-0.5 flex flex-wrap gap-x-2 text-slate-500">
                <span className={o.newDays.length ? "" : "text-emerald-700"}>{newDaysLabel(o.newDays)}</span>
                {o.sameTime > 0 && <span>· {o.sameTime} more section{o.sameTime === 1 ? "" : "s"} at these times</span>}
              </div>
            </div>
            <button
              onClick={() => onAdd(o)}
              disabled={full}
              title={full ? `Your week already has ${MAX_COURSES} courses` : "Add these sections to your calendar"}
              className="shrink-0 rounded-md border border-michigan px-2 py-1 font-medium text-michigan hover:bg-michigan hover:text-white disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-michigan"
            >
              Add to my week
            </button>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <Link href={`/courses/${course.id}`} className="mt-2 text-xs text-slate-500 hover:text-michigan">
          {more} more way{more === 1 ? "" : "s"} to fit · see all sections
        </Link>
      )}
    </li>
  );
}

function newDaysLabel(days: Day[]): string {
  if (days.length === 0) return "No extra days on campus";
  return `Adds ${days.map((d) => DAY_LABELS[d]).join(", ")}`;
}

function Select({ value, onChange, ariaLabel, children }: { value: string; onChange: (v: string) => void; ariaLabel: string; children: React.ReactNode }) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`min-w-0 rounded-md border bg-white px-2 py-1.5 text-sm focus:border-michigan focus:outline-none ${value ? "border-michigan text-michigan" : "border-slate-300 text-slate-700"}`}
    >
      {children}
    </select>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-sm ${checked ? "border-michigan text-michigan" : "border-slate-300 text-slate-700"}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-michigan" />
      {label}
    </label>
  );
}
