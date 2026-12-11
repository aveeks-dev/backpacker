import { ZONE_LABEL, describeTransition, type TightTransition, type Zone } from "@/lib/campus";
import { DAY_LABELS, WEEKDAYS, componentLabel } from "@/lib/format";
import type { Day, ScheduleSection } from "@/lib/registrar";

type SectionRef = { courseId: string; section: ScheduleSection };
type Transfer = TightTransition<SectionRef>;

const DAY_ORDER: Day[] = [...WEEKDAYS, "S", "Su"];

/** Identifies one meeting on one day, to find the transfer that arrives at it. */
export function arrivalKey(courseId: string, sectionNumber: string, day: Day, start: number): string {
  return `${courseId}|${sectionNumber}|${day}|${start}`;
}

/** Short notes for the class you'd be rushing to: "10 min from North". */
export function arrivalNotes(transfers: Transfer[]): Map<string, string> {
  return new Map(
    transfers.map((t) => [
      arrivalKey(t.to.ref.courseId, t.to.ref.section.number, t.day, t.to.start),
      `${t.minutes} min from ${ZONE_LABEL[t.from.zone as Zone]}`,
    ]),
  );
}

/** Small campus tag for a section's location; nothing when it's unknown. */
export function CampusTag({ zone }: { zone: Zone | null }) {
  if (!zone) return null;
  return (
    <span className="ml-1 rounded bg-slate-100 px-1 py-px text-[10px] font-medium text-slate-600">{ZONE_LABEL[zone]}</span>
  );
}

/**
 * One line per pair of sections that's too close together for the trip
 * between their campuses, with the days it happens.
 */
export function TransferWarnings({ transfers, codeOf }: { transfers: Transfer[]; codeOf: (courseId: string) => string }) {
  if (transfers.length === 0) return null;
  const groups = new Map<string, { t: Transfer; days: Day[] }>();
  for (const t of transfers) {
    const key = [t.from.ref.courseId, t.from.ref.section.number, t.to.ref.courseId, t.to.ref.section.number, t.minutes].join("|");
    const group = groups.get(key);
    if (group) group.days.push(t.day);
    else groups.set(key, { t, days: [t.day] });
  }
  const label = (r: SectionRef) => `${codeOf(r.courseId)} ${componentLabel(r.section.component).toLowerCase()}`;

  return (
    <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-950">
      <div className="font-medium">{groups.size === 1 ? "A tight trip between campuses" : "Tight trips between campuses"}</div>
      <ul className="mt-1 space-y-0.5 text-xs">
        {[...groups.values()].map(({ t, days }) => (
          <li key={`${t.from.ref.section.classNumber}-${t.to.ref.section.classNumber}-${t.minutes}`}>
            <span className="font-medium">
              {[...new Set(days)].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b)).map((d) => DAY_LABELS[d]).join(", ")}
            </span>
            {" · "}
            {label(t.from.ref)} to {label(t.to.ref)}: {describeTransition(t)}
          </li>
        ))}
      </ul>
    </div>
  );
}
