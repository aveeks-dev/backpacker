import Link from "next/link";
import { CURRENT_TERM, getAllCourses, getCourse, getDepartments, isOffered, type Course } from "@/lib/courses";
import { PROGRAMS, getProgram, hasFullPlan, type Program } from "@/lib/major-directory";
import { generateSchedules, toMinutes, type GeneratedSchedule, type Interval } from "@/lib/scheduler";
import { zoneOf } from "@/lib/campus";

// A first-year engineering load, which splits time between Central and North
// campus. Scheduled by the real generator between 9am and 5pm, leaving time
// for the bus between campuses.
const EXAMPLE_COURSES = ["math-115", "engr-100", "chem-130", "eecs-183"];
const MIN_BREAK = 60; // minutes between classes on the same day
const MAX_PER_DAY = 3;
// Blocks are coloured by campus, the same colours the schedule pages use.
const CAMPUS_TONE = { north: "bg-north text-michigan", central: "bg-central text-white", other: "bg-slate-300 text-michigan" };
const SHORT: Record<string, string> = { LEC: "Lecture", DIS: "Discussion", LAB: "Lab", REC: "Recitation", SEM: "Seminar" };
const DAY_INDEX: Record<string, number> = { M: 0, T: 1, W: 2, Th: 3, F: 4 };

type ExampleBlock = { key: string; code: string; kind: string; room: string; day: number; start: number; end: number; tone: string };

function exampleWeek(): { blocks: ExampleBlock[]; total: number; truncated: boolean } {
  const courses = EXAMPLE_COURSES.map(getCourse).filter((c): c is Course => c !== undefined && c.sections.length > 0);
  const result = generateSchedules(courses, {
    preferences: { preferLateStart: true, earliestStart: "09:00", latestEnd: "17:00", avoidTightTransfers: true },
    maxExplored: 500_000,
    limit: 5000,
  });
  const best = result.schedules.find(isSpreadOut) ?? result.schedules[0];
  const blocks: ExampleBlock[] = [];
  for (const bundle of best?.bundles ?? []) {
    const course = courses.find((c) => c.id === bundle.courseId)!;
    for (const section of bundle.alternatives[0])
      section.meetings.forEach((m, mi) =>
        m.days.forEach((d) => {
          if (DAY_INDEX[d] === undefined) return;
          blocks.push({
            key: `${course.id}-${section.number}-${mi}-${d}`,
            code: course.code,
            kind: SHORT[section.component] ?? section.component,
            day: DAY_INDEX[d],
            start: toMinutes(m.start) / 60,
            end: toMinutes(m.end) / 60,
            room: m.location ?? "",
            tone: CAMPUS_TONE[(zoneOf(m.location ?? "") as "north" | "central") ?? "other"] ?? CAMPUS_TONE.other,
          });
        }),
      );
  }
  return { blocks, total: result.explored, truncated: result.truncated };
}

/** No back-to-back classes and no overloaded days. */
function isSpreadOut(schedule: GeneratedSchedule): boolean {
  const byDay = new Map<string, Interval[]>();
  for (const b of schedule.bundles) for (const iv of b.intervals) byDay.set(iv.day, [...(byDay.get(iv.day) ?? []), iv]);
  return [...byDay.values()].every((ivs) => {
    ivs.sort((a, b) => a.start - b.start);
    return ivs.length <= MAX_PER_DAY && ivs.every((iv, i) => i === 0 || iv.start - ivs[i - 1].end >= MIN_BREAK);
  });
}

// Some of the most common U-M majors, for the home page.
const FEATURED = ["cs-eng", "cs-lsa", "econ-lsa", "lsa-psychology-general-social-science", "ross-school-of-business-bachelor-of-business-administration", "engineering-mechanical-engineering", "lsa-biology", "nursing-bachelor-of-science-in-nursing"];

const STEPS = [
  { title: "Pick your major", body: "Mark what you've taken, including AP and transfer credit." },
  { title: "See what's left", body: "Your remaining requirements, laid out over four years." },
  { title: "Build next term", body: "Every section combination that fits your week, with time to get between campuses." },
];

const TOOLS = [
  { href: "/fits", title: "What fits", body: "Your week is set and you want one more class. See every course that still fits around it." },
  { href: "/friends", title: "Friends", body: "Swap week links to see free time you share and classes you're both in. No accounts." },
  { href: "/calendar", title: "Calendar", body: "Pick sections by hand, block off work or practice, and export to Google Calendar." },
];

export default function Home() {
  const courses = getAllCourses();
  const subjects = getDepartments();
  const offeredCount = courses.filter(isOffered).length;

  return (
    <main className="flex-1">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div>
            <h1 className="max-w-[14ch] text-[2.6rem] leading-[1.02] font-extrabold tracking-tight sm:text-6xl">
              Build a U-M schedule with time for the bus.
            </h1>
            <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-slate-600">
              Track degree requirements, map out four years, and compare {CURRENT_TERM.label} sections with travel time between Central and North Campus.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/degree" className="rounded-md bg-maize px-5 py-3 font-bold text-michigan transition-colors hover:bg-maize-dark">
                Start with my major
              </Link>
              <Link href="/plan" className="rounded-md border border-slate-300 px-5 py-3 font-bold text-michigan transition-colors hover:border-michigan">
                I know my courses
              </Link>
            </div>
            <p className="mt-5 text-sm text-slate-500">Free and no account. Your plan stays in your browser.</p>
          </div>
          <ExampleWeek {...exampleWeek()} />
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-6">
        <h2 className="text-2xl">How it works</h2>
        <ol className="relative mt-8 grid gap-8 md:grid-cols-3 md:gap-6">
          <span aria-hidden="true" className="absolute top-[9px] right-[16%] left-[9px] hidden h-[3px] rounded bg-michigan md:block" />
          {STEPS.map((step, i) => (
            <li key={step.title} className="relative pl-9 md:pl-0">
              <span
                aria-hidden="true"
                className={`absolute top-0 left-0 h-[21px] w-[21px] rounded-full border-[3px] border-michigan md:relative md:block ${i === STEPS.length - 1 ? "bg-maize" : "bg-white"}`}
              />
              <h3 className="text-lg md:mt-4">{step.title}</h3>
              <p className="mt-1 max-w-[34ch] text-slate-600">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 pb-6 sm:px-6">
        <h2 className="text-2xl">More ways to plan</h2>
        <ul className="mt-5 grid gap-x-8 border-t border-slate-200 sm:grid-cols-3">
          {TOOLS.map((tool) => (
            <li key={tool.href} className="border-b border-slate-200 sm:border-b-0">
              <Link href={tool.href} className="group block py-5">
                <span className="text-lg font-bold underline decoration-slate-300 decoration-2 underline-offset-4 group-hover:decoration-maize">{tool.title}</span>
                <p className="mt-1 text-slate-600">{tool.body}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-6">
        <h2 className="text-2xl">Four-year plans by major</h2>
        <p className="mt-1 max-w-[70ch] text-slate-600">{PROGRAMS.filter(hasFullPlan).length} of {PROGRAMS.length} U-M programs have full checklists and roadmaps. Some of the most popular:</p>
        <ul className="mt-5 grid gap-x-8 sm:grid-cols-2">
          {FEATURED.map(getProgram).filter((m): m is Program => m !== undefined && hasFullPlan(m)).map((m) => (
            <li key={m.id} className="border-b border-slate-200">
              <Link href={`/degree?major=${m.id}`} className="flex items-baseline justify-between gap-4 py-3 hover:text-central">
                <span className="font-bold">{m.name}</span>
                <span className="text-right text-sm text-slate-500">{m.school}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-6">
        <form action="/courses" className="flex max-w-2xl gap-2">
          <input id="home-search" name="q" type="search" placeholder="Search any course, like EECS 281" aria-label="Search courses" className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-2.5 focus:border-central focus:outline-none" />
          <button type="submit" className="rounded-md bg-michigan px-5 py-2.5 font-bold text-white hover:bg-michigan-light">Search</button>
        </form>
        <Link href="/courses?offered=1" className="mt-4 inline-block text-sm font-semibold underline decoration-slate-300 underline-offset-4 hover:decoration-michigan">
          Browse {offeredCount.toLocaleString()} {CURRENT_TERM.label} courses across {subjects.length} subjects
        </Link>
      </section>
    </main>
  );
}

function ExampleWeek({ blocks, total, truncated }: { blocks: ExampleBlock[]; total: number; truncated: boolean }) {
  if (blocks.length === 0) return null;
  const first = Math.floor(Math.min(...blocks.map((b) => b.start)));
  const last = Math.ceil(Math.max(...blocks.map((b) => b.end)));
  const hours = last - first;
  return (
    <figure className="rounded-lg border border-slate-200 bg-slate-50 p-4" aria-label={`Example ${CURRENT_TERM.label} schedule`}>
      <figcaption className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <span className="font-bold">A first-year engineer&apos;s week</span>
        <span className="flex items-center gap-3 text-sm text-slate-600">
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-central" />Central</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-north ring-1 ring-michigan/30" />North</span>
        </span>
      </figcaption>
      <div className="grid grid-cols-[30px_repeat(5,minmax(0,1fr))] gap-1 text-center text-xs font-semibold text-slate-500">
        <div />
        {["Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => <div key={d}>{d}</div>)}
      </div>
      <div className="mt-1 grid grid-cols-[30px_repeat(5,minmax(0,1fr))] gap-1" style={{ height: 330 }} aria-hidden="true">
        <div className="relative text-right text-[10px] text-slate-500">
          {Array.from({ length: hours }, (_, i) => first + i).map((h) => (
            <div key={h} className="absolute right-1" style={{ top: `${((h - first) / hours) * 100}%` }}>
              {h % 12 === 0 ? 12 : h % 12}
              {h < 12 ? "a" : "p"}
            </div>
          ))}
        </div>
        {[0, 1, 2, 3, 4].map((day) => (
          <div key={day} className="relative rounded-sm border-l border-slate-200">
            {blocks.filter((b) => b.day === day).map((b) => (
              <div
                key={b.key}
                title={`${b.code} ${b.kind}, ${b.room}`}
                className={`absolute inset-x-0.5 overflow-hidden rounded-sm px-1 py-0.5 leading-tight ${b.tone}`}
                style={{ top: `${((b.start - first) / hours) * 100}%`, height: `calc(${((b.end - b.start) / hours) * 100}% - 2px)` }}
              >
                <div className="text-[10px] font-bold leading-none sm:truncate sm:text-[11px] sm:leading-tight">{b.code}</div>
                <div className="truncate text-[10px] opacity-80">{b.kind}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-slate-600">
        Chosen from {total.toLocaleString()}
        {truncated ? "+" : ""} schedules that fit 9 to 5 with time to get between campuses.
      </p>
      <Link href={`/plan?ids=${EXAMPLE_COURSES.join(",")}`} className="mt-2 inline-block py-2 text-sm font-bold underline underline-offset-4">
        Explore schedules for these courses →
      </Link>
    </figure>
  );
}
