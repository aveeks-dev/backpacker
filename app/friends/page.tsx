"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Course } from "@/lib/courses";
import type { Day } from "@/lib/registrar";
import { TERM_DATES, pickedSections, sectionItems, type Picks } from "@/lib/calendar";
import { availabilityGaps, busyFromBlocks, busyIntervals, codeFromText, decodeWeek, freeTogether, sharedClasses, weeksFromText, type Busy, type Interval } from "@/lib/friends";
import { DAY_LABELS, WEEKDAYS, componentLabel, formatMinutes } from "@/lib/format";
import { useCalendar } from "@/lib/use-calendar";
import { CourseRetry } from "@/components/course-retry";
import { usePlanCourses } from "@/lib/use-plan-courses";
import { MAX_FRIENDS, addFriend, useFriends, type AddResult } from "@/lib/use-friends";
import { ShareWeek } from "@/components/share-week";
import { WeekCalendar, type DrawItem } from "@/app/calendar/_components/week-calendar";

// One color per person: you first, then friends in the order they were added.
const PEOPLE_COLORS = [
  { dot: "bg-michigan", item: "border-michigan/40 bg-michigan/10 text-michigan" },
  { dot: "bg-amber-400", item: "border-amber-300 bg-amber-50 text-amber-900" },
  { dot: "bg-rose-400", item: "border-rose-300 bg-rose-50 text-rose-900" },
  { dot: "bg-sky-400", item: "border-sky-300 bg-sky-50 text-sky-900" },
  { dot: "bg-violet-400", item: "border-violet-300 bg-violet-50 text-violet-900" },
  { dot: "bg-orange-400", item: "border-orange-300 bg-orange-50 text-orange-900" },
  { dot: "bg-teal-500", item: "border-teal-300 bg-teal-50 text-teal-900" },
  { dot: "bg-fuchsia-400", item: "border-fuchsia-300 bg-fuchsia-50 text-fuchsia-900" },
  { dot: "bg-lime-500", item: "border-lime-400 bg-lime-50 text-lime-900" },
  { dot: "bg-cyan-500", item: "border-cyan-300 bg-cyan-50 text-cyan-900" },
  { dot: "bg-stone-500", item: "border-stone-300 bg-stone-100 text-stone-900" },
];
const FREE_LOOK = "border-dashed border-emerald-400 bg-emerald-50/70 text-emerald-800";
const MIN_FREE = [30, 60, 90];

type Person = { key: string; name: string; color: number; picks: Picks; busy: (Busy & { label?: string })[] };
type Notice = { tone: "good" | "bad"; text: string };

function describeAdd(result: AddResult, name: string): Notice {
  const who = name || "your friend";
  if (result === "added") return { tone: "good", text: `Added ${who}'s week.` };
  if (result === "updated") return { tone: "good", text: `Updated ${who}'s week.` };
  if (result === "duplicate") return { tone: "good", text: `${name ? `${name}'s` : "That"} week is already here.` };
  return { tone: "bad", text: `You can compare up to ${MAX_FRIENDS} friends. Remove someone first.` };
}

function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}

export default function FriendsPage() {
  const calendar = useCalendar();
  const friendsStore = useFriends();
  const { friends, hidden, toggleHidden, removeFriend } = friendsStore;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pasted, setPasted] = useState("");
  const [minFree, setMinFree] = useState(60);
  const [showFree, setShowFree] = useState(true);

  // Opening a /friends#w=… link adds that week. The hash never reaches the server.
  useEffect(() => {
    const take = () => {
      const hash = window.location.hash;
      if (!/[#&]w=/.test(hash)) return;
      history.replaceState(null, "", window.location.pathname + window.location.search);
      const code = codeFromText(hash);
      const week = code ? decodeWeek(code) : null;
      setNotice(
        code && week
          ? describeAdd(addFriend(code, week), week.name)
          : { tone: "bad", text: "That week link didn't work. It may have been cut off when it was copied; ask for it again." },
      );
    };
    take();
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);

  const people: Person[] = useMemo(
    () => [
      { key: "me", name: "You", color: 0, picks: calendar.picks, busy: calendar.blocks.flatMap((b) => busyFromBlocks([b]).map((x) => ({ ...x, label: b.label }))) },
      ...friends.map((f, i) => ({ key: f.code, name: f.week.name || `Friend ${i + 1}`, color: i + 1, picks: f.week.picks, busy: f.week.busy })),
    ],
    [calendar.picks, calendar.blocks, friends],
  );
  const visible = people.filter((p) => !hidden.includes(p.key));

  const ids = useMemo(() => [...new Set(people.flatMap((p) => Object.keys(p.picks)))].sort(), [people]);
  const { courses, failed, retry } = usePlanCourses(ids);
  const byId = useMemo(() => new Map((courses ?? []).map((c) => [c.id, c])), [courses]);
  const ready = calendar.mounted && friendsStore.mounted && courses !== null;

  // Each person's classes and busy time, as intervals.
  const busyOf = useMemo(() => {
    const map = new Map<string, Interval[]>();
    for (const p of people) {
      const classes = Object.keys(p.picks).flatMap((id) => {
        const c = byId.get(id);
        return c ? pickedSections(c, p.picks).flatMap((s) => sectionItems(id, s)) : [];
      });
      map.set(p.key, [...classes, ...busyIntervals(p.busy)]);
    }
    return map;
  }, [people, byId]);

  const incomplete = visible.flatMap(person => {
    const gaps = availabilityGaps(person.picks, person.busy, byId);
    return gaps.length ? [{ person, gaps }] : [];
  });
  const tentative = incomplete.length > 0;

  const free = freeTogether(visible.flatMap((p) => busyOf.get(p.key) ?? []), { minLength: minFree });

  const drawn: DrawItem[] = [];
  for (const p of visible) {
    const look = PEOPLE_COLORS[p.color % PEOPLE_COLORS.length].item;
    for (const id of Object.keys(p.picks)) {
      const c = byId.get(id);
      if (!c) continue;
      for (const s of pickedSections(c, p.picks)) {
        for (const item of sectionItems(id, s)) {
          drawn.push({ ...item, key: `${p.key}-${item.key}`, title: c.code, subtitle: p.name, detail: `${componentLabel(s.component)} ${s.number}`, colorIndex: p.color, kind: "section", look });
        }
      }
    }
    p.busy.forEach((b, bi) => {
      for (const day of b.days) {
        drawn.push({ key: `${p.key}-busy-${bi}-${day}`, day, start: b.start, end: b.end, title: b.label || "Busy", subtitle: p.name, detail: "", colorIndex: p.color, kind: "block", look: `${look} border-dashed` });
      }
    });
  }
  if (showFree && visible.length > 1) {
    for (const f of free) drawn.push({ key: `free-${f.day}-${f.start}`, ...f, title: tentative ? "Possible" : "Free", subtitle: duration(f.end - f.start), detail: "", colorIndex: 0, kind: "block", look: tentative ? "border-dashed border-amber-400 bg-amber-50/70 text-amber-900" : FREE_LOOK });
  }

  function addPasted() {
    const found = weeksFromText(pasted);
    if (found.length === 0) {
      setNotice({ tone: "bad", text: "Couldn't find a week link in that. Links look like …/friends#w=…" });
      return;
    }
    const results = found.map((f) => ({ name: f.week.name, result: addFriend(f.code, f.week) }));
    setNotice(results.length === 1 ? describeAdd(results[0].result, results[0].name) : summarize(results));
    setPasted("");
  }

  const myPicks = people[0].picks;
  const hasMine = Object.keys(myPicks).length > 0 || calendar.blocks.length > 0;

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-maize-dark">{TERM_DATES.label}</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-michigan sm:text-3xl">Friends</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Swap week links with friends to see everyone&apos;s classes on one calendar, find time you&apos;re all free, and spot the
            classes you share. Each link carries a whole week. No account needed.
          </p>
        </div>
        <ShareWeek picks={myPicks} blocks={calendar.blocks} compareLink={false} />
      </div>

      {notice && (
        <div
          role="status"
          className={`mb-4 flex items-start justify-between gap-3 rounded-md border px-4 py-2.5 text-sm ${
            notice.tone === "good" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="shrink-0 text-xs opacity-70 hover:opacity-100" aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-2" aria-label="People shown">
            {people.map((p) => {
              const on = !hidden.includes(p.key);
              return (
                <button
                  key={p.key}
                  onClick={() => toggleHidden(p.key)}
                  aria-pressed={on}
                  title={on ? `Hide ${p.name}` : `Show ${p.name}`}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition ${
                    on ? "border-slate-300 bg-white text-slate-800 shadow-sm" : "border-dashed border-slate-300 bg-slate-50 text-slate-400"
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${PEOPLE_COLORS[p.color % PEOPLE_COLORS.length].dot} ${on ? "" : "opacity-30"}`} />
                  <span className={on ? "" : "line-through"}>{p.name}</span>
                </button>
              );
            })}
          </div>

          {ready && tentative && friends.length > 0 && (
            <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <p className="font-semibold">Check these schedules before picking a time</p>
              <ul className="my-1 list-inside list-disc wrap-anywhere">
                {incomplete.map(({ person, gaps }) => (
                  <li key={person.key}><strong>{person.name}</strong> · {gaps.join(", ")}</li>
                ))}
              </ul>
              <p>Possible gaps use only known times. Confirm missing times or hide a name to compare the others.</p>
            </div>
          )}

          {failed ? <CourseRetry retry={retry} /> : !ready ? (
            <div className="rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-500">Loading…</div>
          ) : (
            <WeekCalendar items={drawn} />
          )}
          <p className="text-xs text-slate-500">
            Tap a name to hide or show that person. Dashed blocks are busy time; friends&apos; labels are never shared, only the
            times. Section times come from the Registrar&apos;s {TERM_DATES.label} schedule.
          </p>

          {ready && <FreeTogether
            tentative={tentative && friends.length > 0}
            free={free}
            count={visible.length}
            minFree={minFree}
            onMinFree={setMinFree}
            showFree={showFree}
            onShowFree={setShowFree}
            hasFriends={friends.length > 0}
          />}
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold text-slate-500">Add a friend</h2>
            <p className="mt-1 text-sm text-slate-500">Paste one or more week links. Opening a link adds it too.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addPasted();
              }}
            >
              <textarea
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={3}
                placeholder="https://…/friends#w=…"
                aria-label="Friends' week links"
                className="mt-2 w-full resize-y rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-michigan focus:outline-none"
              />
              <button
                type="submit"
                disabled={!pasted.trim()}
                className="mt-2 rounded-md border border-michigan px-3 py-1.5 text-sm font-medium text-michigan hover:bg-michigan hover:text-white disabled:opacity-40"
              >
                Add
              </button>
            </form>

            {friends.length > 0 && (
              <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                {people.slice(1).map((p) => {
                  const count = Object.keys(p.picks).length;
                  return (
                    <li key={p.key} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${PEOPLE_COLORS[p.color % PEOPLE_COLORS.length].dot}`} />
                        <span className="truncate font-medium text-slate-800">{p.name}</span>
                        <span className="shrink-0 text-xs text-slate-500">
                          {count} course{count === 1 ? "" : "s"}
                        </span>
                      </span>
                      <button onClick={() => removeFriend(p.key)} className="text-xs text-slate-500 hover:text-rose-600" aria-label={`Remove ${p.name}`}>
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {calendar.mounted && !hasMine && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
              Your own week is empty. Pick sections on the{" "}
              <Link href="/calendar" className="font-medium text-michigan underline">weekly calendar</Link> to compare, and to share your
              week back.
            </div>
          )}

          {ready && <ClassesInCommon people={people} byId={byId} ready={ready} />}
        </div>
      </div>
    </main>
  );
}

function summarize(results: { name: string; result: AddResult }[]): Notice {
  const added = results.filter((r) => r.result === "added" || r.result === "updated").length;
  const full = results.some((r) => r.result === "full");
  const text = `Added ${added} week${added === 1 ? "" : "s"}.${full ? ` Some didn't fit: you can compare up to ${MAX_FRIENDS} friends.` : ""}`;
  return { tone: full && added === 0 ? "bad" : "good", text };
}

function FreeTogether({
  tentative,
  free,
  count,
  minFree,
  onMinFree,
  showFree,
  onShowFree,
  hasFriends,
}: {
  tentative: boolean;
  free: Interval[];
  count: number;
  minFree: number;
  onMinFree: (m: number) => void;
  showFree: boolean;
  onShowFree: (on: boolean) => void;
  hasFriends: boolean;
}) {
  const byDay = new Map<Day, Interval[]>(WEEKDAYS.map((d) => [d, free.filter((f) => f.day === d)]));
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-slate-500">{tentative ? "Possible gaps" : "Free together"}</h2>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <label className="flex items-center gap-1.5">
            At least
            <select value={minFree} onChange={(e) => onMinFree(Number(e.target.value))} className="rounded border border-slate-300 bg-white px-1.5 py-0.5">
              {MIN_FREE.map((m) => (
                <option key={m} value={m}>
                  {duration(m)}
                </option>
              ))}
            </select>
          </label>
          {count > 1 && (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={showFree} onChange={(e) => onShowFree(e.target.checked)} />
              Show on calendar
            </label>
          )}
        </div>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        {!hasFriends
          ? "Add a friend to find time you're both free."
          : count === 0
            ? "Tap a name above to include someone."
            : tentative ? "Weekdays, 8am–8pm. Missing times could overlap these gaps."
            : `Weekdays, 8am–8pm, when ${count === 1 ? "the one person shown is" : count === 2 ? "both people shown are" : `all ${count} people shown are`} free.`}
      </p>
      {count > 0 && hasFriends && (
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5">
          {WEEKDAYS.map((d) => {
            const slots = byDay.get(d) ?? [];
            return (
              <li key={d} className="rounded-lg border border-slate-100 bg-slate-50 p-2">
                <div className="text-xs font-semibold text-slate-700">{DAY_LABELS[d]}</div>
                {slots.length === 0 ? (
                  <div className="mt-1 text-xs text-slate-400">No shared gap</div>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {slots.map((s) => (
                      <li key={s.start} className={`rounded border px-1.5 py-1 text-xs ${tentative ? "border-amber-200 bg-amber-50 text-amber-950" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>
                        {formatMinutes(s.start)}–{formatMinutes(s.end)}
                        <span className="block text-[10px]">{duration(s.end - s.start)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ClassesInCommon({ people, byId, ready }: { people: Person[]; byId: Map<string, Course>; ready: boolean }) {
  const [me, ...friends] = people;
  if (friends.length === 0) return null;
  const sectionName = (course: Course | undefined, n: string) => {
    const s = course?.sections.find((x) => x.number === n);
    return s ? `${componentLabel(s.component).toLowerCase()} ${n}` : `section ${n}`;
  };
  const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-xs font-semibold text-slate-500">Classes in common</h2>
      {!ready ? (
        <p className="mt-2 text-sm text-slate-500">Loading…</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {friends.map((f) => {
            const shared = sharedClasses(me.picks, f.picks).filter((s) => byId.has(s.courseId));
            return (
              <li key={f.key} className="text-sm">
                <div className="flex items-center gap-2 font-medium text-slate-800">
                  <span className={`h-2.5 w-2.5 rounded-full ${PEOPLE_COLORS[f.color % PEOPLE_COLORS.length].dot}`} />
                  {f.name}
                </div>
                {shared.length === 0 ? (
                  <p className="mt-0.5 text-slate-500">No classes in common yet.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {shared.map(({ courseId, sameSections }) => {
                      const course = byId.get(courseId);
                      const code = (
                        <Link href={`/courses/${courseId}`} className="font-mono font-semibold text-michigan hover:underline">
                          {course?.code ?? courseId}
                        </Link>
                      );
                      return (
                        <li key={courseId} className="text-slate-700">
                          You and {f.name} are both in {code}
                          {sameSections.length > 0 ? (
                            <>
                              , same <span className="font-medium">{list(sameSections.map((n) => sectionName(course, n)))}</span>.
                            </>
                          ) : (
                            <span className="text-slate-500">, in different sections.</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
