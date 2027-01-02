"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import type { Course } from "@/lib/courses";
import type { Day, ScheduleSection } from "@/lib/registrar";
import { generateSchedules, toMinutes, type GenerateResult, type Preferences } from "@/lib/scheduler";
import { DAY_LABELS, WEEKDAYS, componentLabel, formatClock, formatMeetings, formatMinutes } from "@/lib/format";
import { comparePlans, MAX_COURSES, parseSharedPlan } from "@/lib/shared-plan";
import { usePlan } from "@/lib/use-plan";
import { useTemporaryStorage } from "@/components/storage-notice";
import { CourseRetry } from "@/components/course-retry";
import { usePlanCourses } from "@/lib/use-plan-courses";
import { replaceCalendarPicks, useCalendar } from "@/lib/use-calendar";
import { calendarChanges } from "@/lib/calendar-changes";
import { busyWindows, blockOverlaps, type Picks } from "@/lib/calendar";
import { CourseSearch } from "@/components/course-search";
import { InstructorLinks } from "@/components/instructor-links";
import { CampusTag, TransferWarnings, arrivalKey, arrivalNotes } from "@/components/transfer-warnings";
import { PASSING_MINUTES, ZONE_LABEL, zoneOf } from "@/lib/campus";
import { ScheduleGrid, type GridBlock } from "./_components/schedule-grid";
import { ShareButton } from "./_components/share-button";

// The term label lives in lib/courses (server-only), so it's repeated here.
const TERM_LABEL = "Winter 2027";
const EMPTY_PLAN: string[] = [];

// Keeps the page responsive: about half a second in the worst case.
const MAX_EXPLORED = 300_000;

const DEFAULT_PREFS: Preferences = { preferLateStart: true, minimizeGaps: true, minimizeDays: false, avoidTightTransfers: true };

export default function PlanPage() {
  return (
    <Suspense fallback={null}>
      <PlanPageInner />
    </Suspense>
  );
}

function PlanPageInner() {
  const { ids: savedIds, mounted, add, remove, clear, replace } = usePlan();
  const params = useSearchParams();
  const router = useRouter();

  // `?ids=` means the user is viewing someone else's shared plan.
  const sharedIdsRaw = params.get("ids");
  const sharedIds = useMemo(() => parseSharedPlan(sharedIdsRaw), [sharedIdsRaw]);
  const isViewingShared = sharedIds !== null;
  const invalidLink = sharedIds && (!sharedIds.length || sharedIds.length > MAX_COURSES);
  const ids = invalidLink ? EMPTY_PLAN : sharedIds ?? savedIds;

  const { courses, failed, retry } = usePlanCourses(ids);
  // Drop saved ids the catalog no longer knows (renamed or removed courses, or
  // a mistyped shared link that was saved). Otherwise they count toward the
  // plan but have no row to remove them from.
  useEffect(() => {
    if (isViewingShared || !courses || courses.length === ids.length) return;
    const known = new Set(courses.map((c) => c.id));
    const kept = ids.filter((id) => known.has(id));
    if (kept.length < ids.length) replace(kept);
  }, [courses, ids, isViewingShared, replace]);
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFS);
  const [locked, setLocked] = useState<Record<string, string[]>>({});

  const offered = useMemo(() => courses?.filter((c) => c.sections.length > 0) ?? [], [courses]);
  const notOffered = useMemo(() => courses?.filter((c) => c.sections.length === 0) ?? [], [courses]);
  const { blocks, picks } = useCalendar();
  const [calendarChanged, setCalendarChanged] = useState(false);
  const [ignored, setIgnored] = useState<string[]>([]);
  // A shared link should produce the same default results for every viewer.
  const constraints = useMemo(() => {
    if (isViewingShared || !blocks.length) return prefs;
    return { ...prefs, busy: busyWindows(blocks.filter((b) => !ignored.includes(b.id))) };
  }, [prefs, blocks, ignored, isViewingShared]);
  const { result, generating } = useGeneratedSchedules(offered, constraints, locked);
  const [index, setIndex] = useState(0);
  // Back to the best schedule whenever the inputs change.
  const [resultSeen, setResultSeen] = useState(result);
  if (result !== resultSeen) {
    setResultSeen(result);
    setIndex(0);
  }

  const schedule = result?.schedules[Math.min(index, (result?.schedules.length ?? 1) - 1)];
  const credits = offered.reduce((sum, c) => sum + parseFloat(c.credits ?? "0"), 0);
  const ready = (mounted || isViewingShared) && courses !== null;

  function toggleLock(courseId: string, sections: ScheduleSection[]) {
    setLocked((cur) => {
      const next = { ...cur };
      if (next[courseId]) delete next[courseId];
      else next[courseId] = sections.map((s) => s.number);
      return next;
    });
  }

  const proposed = schedule && Object.fromEntries(
    schedule.bundles.map((bundle) => [bundle.courseId, bundle.alternatives[0].map((section) => section.number)]),
  );

  function removeCourse(id: string) {
    remove(id);
    setLocked((cur) => {
      const next = { ...cur };
      delete next[id];
      return next;
    });
  }

  const incomplete = sharedIds && courses && courses.length !== sharedIds.length;
  if (invalidLink || incomplete) {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <h1 className="text-2xl font-semibold">Check this plan link</h1>
        <p className="my-4 text-slate-600">
          {invalidLink
            ? `A shared plan needs between 1 and ${MAX_COURSES} courses.`
            : "Some courses are missing from the catalog. Ask for an updated link before comparing schedules."}
          {" "}Your saved plan is unchanged.
        </p>
        <Link href="/plan" className="font-semibold underline">Open my plan</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      {isViewingShared && mounted && courses && (
        <SharedBanner
          key={JSON.stringify([sharedIds, savedIds])}
          sharedIds={sharedIds}
          savedIds={savedIds}
          onImport={(next) => {
            replace(next);
            router.push("/plan");
          }}
        />
      )}

      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {isViewingShared ? "Shared plan" : `My ${TERM_LABEL} plan`}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {ready && courses ? `${courses.length} course${courses.length === 1 ? "" : "s"} · ${credits} credits` : failed ? "Schedule unavailable" : "Loading…"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isViewingShared && <ShareButton ids={savedIds} />}
          {!isViewingShared && ids.length > 0 && (
            <button onClick={clear} className="text-sm text-slate-500 hover:text-michigan">
              Clear plan
            </button>
          )}
        </div>
      </div>

      {failed ? (
        <CourseRetry retry={retry} />
      ) : ready && ids.length === 0 ? (
        <EmptyState onAdd={add} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">
            {!isViewingShared && blocks.length > 0 && (
              <fieldset className="min-w-0 space-y-1 rounded-lg border border-slate-200 bg-white px-4 pb-3 text-sm">
                <legend className="px-1 font-semibold text-michigan">Keep these times free</legend>
                <p className="text-xs leading-5 text-slate-600">
                  Uncheck a time to try other sections. Your <Link href="/calendar" className="underline">Calendar</Link> stays
                  unchanged. Shared plans include courses only.
                </p>
                {blocks.map((block) => {
                  const checked = !ignored.includes(block.id);
                  const clashes = schedule && !checked ? blockOverlaps(block, schedule.bundles) : [];
                  return (
                    <div key={block.id}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-michigan"
                          checked={checked}
                          onChange={() => setIgnored((prev) => prev.includes(block.id)
                            ? prev.filter((id) => id !== block.id)
                            : [...prev, block.id])}
                        />
                        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
                          <span className="font-medium [overflow-wrap:anywhere]">{block.label}</span>
                          <span className="text-xs text-slate-600">
                            {block.days.map((day) => DAY_LABELS[day]).join(", ")} · {formatClock(block.start)}–{formatClock(block.end)}
                          </span>
                        </span>
                      </label>
                      <div role="status" className="text-xs leading-5 text-amber-900">
                        {clashes.map(({ courseId, day, start, end }, i) => (
                          <p key={i} className="rounded bg-amber-50 px-2 py-1">
                            {offered.find((c) => c.id === courseId)?.code} overlaps by {end - start} min on {DAY_LABELS[day]} ({formatMinutes(start)}–{formatMinutes(end)}).
                          </p>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </fieldset>
            )}
            <ResultHeader
              result={result}
              generating={generating}
              index={index}
              onIndex={setIndex}
              loading={courses === null}
              courses={offered}
              travelChecked={!!prefs.avoidTightTransfers}
            />
            {schedule && <ScheduleStats stats={schedule.stats} />}
            {schedule && (
              <TransferWarnings
                transfers={schedule.transfers}
                codeOf={(id) => offered.find((c) => c.id === id)?.code ?? id}
              />
            )}
            {calendarChanged && !isViewingShared && (
              <p role="alert" className="text-sm text-amber-900">
                Calendar changed. Check the latest sections before continuing.{" "}
                <button className="underline" onClick={() => setCalendarChanged(false)}>Dismiss</button>
              </p>
            )}
            {proposed && !isViewingShared && (
              <CalendarHandoff
                key={JSON.stringify([picks, blocks, proposed])}
                current={picks}
                onStale={() => setCalendarChanged(true)}
                proposed={proposed}
                onOpen={() => router.push("/calendar")}
              />
            )}
            {schedule && <ScheduleGrid blocks={toBlocks(schedule, offered)} />}
            <p className="text-xs text-slate-500">
              Section times come from the Registrar&apos;s {TERM_LABEL} schedule. Seats and
              restrictions aren&apos;t checked; confirm in Wolverine Access before registering.
            </p>
          </div>

          <div className="space-y-4">
            {!isViewingShared && (
              <CourseSearch
                label="Add a course to your plan"
                placeholder={ids.length >= MAX_COURSES ? `Up to ${MAX_COURSES} courses` : "Add a course…"}
                exclude={ids}
                offeredOnly
                onPick={(c) => ids.length < MAX_COURSES && add(c.id)}
              />
            )}
            <PreferencesPanel prefs={prefs} onChange={setPrefs} />
            {notOffered.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                Not offered in {TERM_LABEL}:{" "}
                {notOffered.map((c, i) => (
                  <span key={c.id}>
                    {i > 0 && ", "}
                    {c.code}
                    {!isViewingShared && (
                      <button onClick={() => removeCourse(c.id)} className="ml-1 text-xs underline">
                        remove
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            <ChosenSections
              courses={offered}
              schedule={schedule}
              locked={locked}
              onToggleLock={toggleLock}
              onRemove={isViewingShared ? undefined : removeCourse}
            />
          </div>
        </div>
      )}
    </main>
  );
}

/** Runs the generator after paint so the "Generating…" state can show. */
function useGeneratedSchedules(courses: Course[], prefs: Preferences, locked: Record<string, string[]>) {
  const [state, setState] = useState<{ result: GenerateResult | null; inputs: unknown[] }>({ result: null, inputs: [] });
  const inputs = [courses, prefs, locked];
  const stale = inputs.some((v, i) => v !== state.inputs[i]);

  useEffect(() => {
    if (courses.length === 0) return;
    const handle = setTimeout(() => {
      const result = generateSchedules(courses, {
        preferences: prefs,
        allowedSections: locked,
        maxExplored: MAX_EXPLORED,
        explainConflicts: true,
      });
      setState({ result, inputs: [courses, prefs, locked] });
    }, 0);
    return () => clearTimeout(handle);
  }, [courses, prefs, locked]);

  if (courses.length === 0) return { result: null, generating: false };
  return { result: stale ? null : state.result, generating: stale };
}

function toBlocks(schedule: GenerateResult["schedules"][number], courses: Course[]): GridBlock[] {
  const colorOf = new Map(courses.map((c, i) => [c.id, i]));
  const codeOf = new Map(courses.map((c) => [c.id, c.code]));
  const notes = arrivalNotes(schedule.transfers);
  return schedule.bundles.flatMap((b) =>
    b.alternatives[0].flatMap((s) =>
      s.meetings.flatMap((m, mi) =>
        m.days.map((day) => ({
          key: `${b.courseId}-${s.number}-${mi}-${day}`,
          code: codeOf.get(b.courseId) ?? b.courseId,
          component: s.component,
          sectionNumber: s.number,
          location: m.location,
          day,
          start: m.start,
          end: m.end,
          colorIndex: colorOf.get(b.courseId) ?? 0,
          warning: notes.get(arrivalKey(b.courseId, s.number, day, toMinutes(m.start))),
        })),
      ),
    ),
  );
}

function ResultHeader({
  result,
  generating,
  index,
  onIndex,
  loading,
  courses,
  travelChecked,
}: {
  result: GenerateResult | null;
  generating: boolean;
  index: number;
  onIndex: (i: number) => void;
  loading: boolean;
  courses: Course[];
  travelChecked: boolean;
}) {
  if (loading) return <Notice>Loading courses…</Notice>;
  if (courses.length === 0) {
    return <Notice>Add courses offered this term to generate schedules.</Notice>;
  }
  if (!result) return <Notice>Generating schedules…</Notice>;
  if (result.impossible.length > 0) {
    const codes = result.impossible.map((id) => courses.find((c) => c.id === id)?.code ?? id);
    return (
      <Notice warn>
        No sections of {codes.join(", ")} fit your time limits. Loosen the limits or unlock sections.
      </Notice>
    );
  }
  if (result.schedules.length === 0) {
    const codes = courses.filter((course) => result.conflicting?.includes(course.id)).map((course) => course.code);
    const names = new Map(courses.map((course) => [course.id, course.code]));
    return (
      <div className="space-y-3">
        <Notice warn>
          <strong className="block">These courses can’t fit together</strong>
          {codes.join(", ")} · {travelChecked ? "Checked class times and campus travel." : "Checked class times."}
        </Notice>
        {result.example && <ConflictExample example={result.example} names={names} />}
        {!!result.previews?.length && (
          <section aria-label="Schedule alternatives" className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <h2 className="text-base font-semibold text-michigan">What if you took one course later?</h2>
            <p className="mt-1 mb-3 text-slate-600">
              Compare the weeks that fit your remaining courses. Your preferences rank the options. Your saved plan stays unchanged.
            </p>
            {result.previews.map(({ deferred, bundles, stats, transfers, truncated }) => (
              <details key={deferred} className="border-t border-slate-200">
                <summary className="cursor-pointer py-3 font-medium text-michigan">
                  <span>Preview without {names.get(deferred)}</span>
                  <span className="mt-1 block text-xs font-normal leading-5 text-slate-600">
                    {stats.days ? (
                      <>{stats.days} class {stats.days === 1 ? "day" : "days"} · {formatMinutes(stats.earliestStart)} earliest start · {stats.gapMinutes ? formatGap(stats.gapMinutes) + " between classes" : "No gaps"}</>
                    ) : "No fixed meeting times"}
                    {transfers.length > 0 && <span className="font-semibold text-amber-900"> · Tight travel</span>}
                  </span>
                </summary>
                {truncated && <p className="mb-2 text-xs text-slate-600">Search limit reached. Another week may fit your preferences better.</p>}
                <TransferWarnings transfers={transfers} codeOf={id => names.get(id) ?? id} />
                <ul className="my-3 space-y-3">
                  {bundles.map(({ courseId, alternatives }) => (
                    <li key={courseId}>
                      <strong>{names.get(courseId)}</strong>
                      {alternatives[0].map((section) => (
                        <div key={section.classNumber} className="text-slate-600">
                          {section.component} {section.number} · {formatMeetings(section)}
                        </div>
                      ))}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
        )}
      </div>
    );
  }

  const total = result.schedules.length;
  const found = result.truncated
    ? `${result.explored.toLocaleString()}+ valid schedules (searched the first ${result.explored.toLocaleString()})`
    : `${result.explored.toLocaleString()} valid schedule${result.explored === 1 ? "" : "s"}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3">
      <div className="text-sm">
        <span className="font-medium text-slate-900">
          Schedule {index + 1} of the best {total}
        </span>{" "}
        <span className="ml-1 text-slate-500">
          · {generating ? "Updating…" : found}
        </span>
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => onIndex(Math.max(0, index - 1))}
          disabled={index === 0}
          className="rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          ← Prev
        </button>
        <button
          onClick={() => onIndex(Math.min(total - 1, index + 1))}
          disabled={index >= total - 1}
          className="rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          Next →
        </button>
      </div>
    </div>
  );
}

function ConflictExample({ example, names }: {
  example: NonNullable<GenerateResult["example"]>;
  names: Map<string, string>;
}) {
  const { from, to } = example;
  const end = Math.min(from.end, to.end);
  return (
    <section aria-label="Example conflict" className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Example conflict · {DAY_LABELS[from.day]}</p>
      <h2 className="mt-1 text-base font-semibold text-michigan">
        {example.kind === "travel" ?
          `${ZONE_LABEL[from.zone!]} to ${ZONE_LABEL[to.zone!]} · ${example.needed - example.minutes} min short` :
          `${end - to.start} min overlap · ${formatMinutes(to.start)}–${formatMinutes(end)}`}
      </h2>
      {example.kind === "travel" && (
        <p className="mt-1 text-slate-600">
          {example.minutes === PASSING_MINUTES
            ? `Only the ${PASSING_MINUTES}-minute passing period separates these classes.`
            : `You have ${example.minutes} min including passing time.`}{" "}
          The trip takes about {example.needed} min.
        </p>
      )}
      <ul className="mt-2 divide-y divide-slate-100">
        {[from, to].map(({ ref, start, end }) => (
          <li key={ref.courseId} className="flex flex-col gap-x-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <span><strong>{names.get(ref.courseId)}</strong> · {componentLabel(ref.section.component)} {ref.section.number}</span>
            <span className="text-slate-600 tabular-nums">{formatMinutes(start)}–{formatMinutes(end)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Notice({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
  return (
    <div
      className={`rounded-md border px-4 py-3 text-sm ${
        warn ? "border-rose-200 bg-rose-50 text-rose-900" : "border-slate-200 bg-white text-slate-600"
      }`}
    >
      {children}
    </div>
  );
}

function formatGap(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return [hours && hours + " hr", remainder && remainder + " min"].filter(Boolean).join(" ");
}

function ScheduleStats({ stats }: { stats: GenerateResult["schedules"][number]["stats"] }) {
  const hasTimes = stats.days > 0;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Stat label="Days on campus" value={hasTimes ? String(stats.days) : "—"} />
      <Stat label="First class" value={hasTimes ? formatMinutes(stats.earliestStart) : "—"} />
      <Stat label="Last class ends" value={hasTimes ? formatMinutes(stats.latestEnd) : "—"} />
      <Stat
        label="Gaps between classes"
        value={hasTimes ? formatHours(stats.gapMinutes) : "—"}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function PreferencesPanel({ prefs, onChange }: { prefs: Preferences; onChange: (p: Preferences) => void }) {
  const set = (patch: Partial<Preferences>) => onChange({ ...prefs, ...patch });
  const daysOff = prefs.daysOff ?? [];
  const toggleDay = (d: Day) =>
    set({ daysOff: daysOff.includes(d) ? daysOff.filter((x) => x !== d) : [...daysOff, d] });

  return (
    <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4 text-sm">
      <div className="text-xs font-semibold text-slate-500">Preferences</div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-slate-600">
          No class before
          <select
            value={prefs.earliestStart ?? ""}
            onChange={(e) => set({ earliestStart: e.target.value || undefined })}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
          >
            <option value="">Any time</option>
            {["08:00", "09:00", "10:00", "11:00", "12:00"].map((t) => (
              <option key={t} value={t}>{formatMinutes(parseInt(t) * 60)}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-600">
          Done by
          <select
            value={prefs.latestEnd ?? ""}
            onChange={(e) => set({ latestEnd: e.target.value || undefined })}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
          >
            <option value="">Any time</option>
            {["14:00", "15:00", "16:00", "17:00", "18:00", "19:00"].map((t) => (
              <option key={t} value={t}>{formatMinutes(parseInt(t) * 60)}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <div className="mb-1 text-xs text-slate-600">Days off</div>
        <div className="flex gap-1">
          {WEEKDAYS.map((d) => (
            <button
              key={d}
              onClick={() => toggleDay(d)}
              aria-pressed={daysOff.includes(d)}
              className={`flex-1 rounded-md border px-2 py-1 text-xs ${
                daysOff.includes(d)
                  ? "border-michigan bg-michigan text-white"
                  : "border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {DAY_LABELS[d]}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <Check label="Prefer later starts" checked={!!prefs.preferLateStart} onChange={(v) => set({ preferLateStart: v })} />
        <Check label="Fewer gaps between classes" checked={!!prefs.minimizeGaps} onChange={(v) => set({ minimizeGaps: v })} />
        <Check label="Fewer days on campus" checked={!!prefs.minimizeDays} onChange={(v) => set({ minimizeDays: v })} />
        <Check
          label="Leave time to get between campuses"
          hint="Skips schedules with, say, ten minutes to get from North to Central. The bus takes about 25."
          checked={!!prefs.avoidTightTransfers}
          onChange={(v) => set({ avoidTightTransfers: v })}
        />
      </div>
    </div>
  );
}

function Check({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700" title={hint}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 rounded border-slate-300"
      />
      {label}
    </label>
  );
}

function ChosenSections({
  courses,
  schedule,
  locked,
  onToggleLock,
  onRemove,
}: {
  courses: Course[];
  schedule: GenerateResult["schedules"][number] | undefined;
  locked: Record<string, string[]>;
  onToggleLock: (courseId: string, sections: ScheduleSection[]) => void;
  onRemove?: (id: string) => void;
}) {
  if (courses.length === 0) return null;
  return (
    <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
      {courses.map((c) => {
        const bundle = schedule?.bundles.find((b) => b.courseId === c.id);
        const sections = bundle?.alternatives[0] ?? [];
        const sameTime = (bundle?.alternatives.length ?? 1) - 1;
        const isLocked = !!locked[c.id];
        return (
          <li key={c.id} className="px-3 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Link href={`/courses/${c.id}`} className="font-mono text-xs font-semibold text-slate-700 hover:underline">
                  {c.code}
                </Link>
                <span className="ml-2 text-xs text-slate-500">{c.credits} cr</span>
                <div className="truncate text-sm text-slate-700">{c.title}</div>
              </div>
              <div className="flex shrink-0 gap-2 text-xs">
                {sections.length > 0 && (
                  <button
                    onClick={() => onToggleLock(c.id, sections)}
                    className={isLocked ? "font-medium text-michigan" : "text-slate-500 hover:text-michigan"}
                    title={isLocked ? "Let the generator pick any section" : "Keep these sections in every schedule"}
                  >
                    {isLocked ? "Unlock" : "Lock"}
                  </button>
                )}
                {onRemove && (
                  <button onClick={() => onRemove(c.id)} className="text-slate-400 hover:text-rose-600" aria-label={`Remove ${c.code}`}>
                    Remove
                  </button>
                )}
              </div>
            </div>
            {sections.length > 0 && (
              <ul className="mt-2 space-y-1">
                {sections.map((s) => (
                  <li key={s.classNumber} className="text-xs text-slate-600">
                    <span className="font-medium text-slate-800">
                      {componentLabel(s.component)} {s.number}
                    </span>
                    <span className="text-slate-400"> · #{s.classNumber}</span>
                    <div>
                      {formatMeetings(s)}
                      {s.meetings[0]?.location && ` · ${s.meetings[0].location}`}
                      <CampusTag zone={s.meetings[0] ? zoneOf(s.meetings[0].location) : null} />
                    </div>
                    {s.instructors.length > 0 && (
                      <div className="mt-0.5"><InstructorLinks names={s.instructors} /></div>
                    )}
                  </li>
                ))}
                {sameTime > 0 && (
                  <li className="text-[11px] text-slate-400">
                    +{sameTime} other section combination{sameTime === 1 ? "" : "s"} at the same times
                  </li>
                )}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CalendarHandoff({ current, proposed, onOpen, onStale }: {
  current: Picks;
  proposed: Picks;
  onOpen: () => void;
  onStale: () => void;
}) {
  const [review, setReview] = useState(false);
  const changes = calendarChanges(current, proposed);
  const needsReview = changes.some(({ before }) => before.length);
  const primary = "rounded-md bg-michigan px-3 py-2.5 text-sm font-medium text-white hover:bg-michigan-light";

  function apply() {
    if (changes.length && !replaceCalendarPicks(current, proposed)) {
      setReview(false);
      onStale();
      return;
    }
    onOpen();
  }

  return (
    <section aria-label="Send to Calendar" className="rounded-md border border-maize/60 bg-maize/10 px-4 py-3 text-sm text-slate-700">
      {review ? (
        <>
          <p className="font-semibold">Review changes to Calendar</p>
          <ul className="my-2 divide-y divide-slate-200 wrap-anywhere">
            {changes.map(({ id, before, after }) => (
              <li key={id} className="py-1.5">
                <strong>{id.replaceAll("-", " ").toUpperCase()}</strong>{" · "}
                {!after.length ? "Remove " + before.join(", ") : !before.length ? "Add " + after.join(", ")
                  : "Replace " + before.join(", ") + " with " + after.join(", ")}
              </li>
            ))}
          </ul>
          <p>Your personal time blocks stay in Calendar.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button className="py-2 font-medium underline" onClick={() => setReview(false)}>Cancel</button>
            <button className={primary} onClick={apply}>Apply changes</button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{needsReview ? "This schedule would replace sections you picked in Calendar."
            : changes.length ? "Edit sections, add personal time or export this schedule." : "These sections are already in Calendar."}</span>
          <button className={primary} onClick={needsReview ? () => setReview(true) : apply}>
            {needsReview ? "Review calendar changes" : changes.length ? "Edit this schedule in Calendar →" : "Open Calendar →"}
          </button>
        </div>
      )}
    </section>
  );
}

function SharedBanner({
  sharedIds,
  savedIds,
  onImport,
}: {
  sharedIds: string[];
  savedIds: string[];
  onImport: (next: string[]) => void;
}) {
  const temporary = useTemporaryStorage();
  const [review, setReview] = useState(false);
  const { added, removed, merged, same } = comparePlans(savedIds, sharedIds);
  const label = (ids: string[]) => ids.map((id) => id.replaceAll("-", " ").toUpperCase()).join(", ");
  const primary = "rounded-md bg-michigan px-4 py-2.5 font-semibold text-white hover:bg-michigan-light";
  const secondary = "rounded-md border border-slate-300 bg-white px-4 py-2.5 font-semibold hover:bg-slate-100";
  return (
    <section aria-label="Compare plans" className="mb-6 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
      <div className="space-y-1 wrap-anywhere text-slate-700">
        {same ? <p>These courses match your {temporary ? "plan in this tab" : "saved plan"}.</p> : (
          <>
            {added.length > 0 && <p><strong>New to you</strong> · {label(added)}</p>}
            {removed.length > 0 && <p><strong>Only in your plan</strong> · {label(removed)}</p>}
            {!merged && <p>Combining these plans would exceed the {MAX_COURSES}-course limit.</p>}
            {review && <p role="alert" className="font-semibold text-red-800">Replacing your plan will remove {label(removed)}.</p>}
          </>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {review ? (
          <>
            <button onClick={() => setReview(false)} className={secondary}>Cancel</button>
            <button onClick={() => onImport(sharedIds)} className={primary}>Confirm replacement</button>
          </>
        ) : (
          <>
            {added.length > 0 && merged && (
              <button onClick={() => onImport(merged)} className={primary}>
                {savedIds.length ? `Add ${added.length} to my plan` : temporary ? "Use in this tab" : "Save as my plan"}
              </button>
            )}
            {removed.length > 0 && <button onClick={() => setReview(true)} className={secondary}>Review replacement</button>}
          </>
        )}
        <Link href="/plan" className="py-2.5 font-medium underline">Open my plan</Link>
      </div>
    </section>
  );
}

function EmptyState({ onAdd }: { onAdd: (id: string) => void }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-10">
      <h2 className="text-lg font-medium">Start by adding a course.</h2>
      <p className="mt-1 text-sm text-slate-500">
        Add the courses you want to take in {TERM_LABEL}. Termtrail tries every combination of
        lectures, labs, and discussions and shows the schedules that fit, best first.
      </p>
      <div className="mt-6 max-w-sm">
        <CourseSearch label="Add a course to your plan" offeredOnly autoFocus onPick={(c) => onAdd(c.id)} />
      </div>
      <p className="mt-6 text-sm text-slate-500">
        Not sure what to take?{" "}
        <Link href="/degree" className="font-medium underline hover:text-michigan">
          Start with your major
        </Link>{" "}
        and we&apos;ll suggest courses.
      </p>
    </div>
  );
}

function formatHours(minutes: number): string {
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} ${hours === 1 ? "hr" : "hrs"}`;
}
