import type { Metadata } from "next";
import { CURRENT_TERM, getAllCourses, isOffered } from "@/lib/courses";
import { FitsFinder } from "./_components/fits-finder";

export const metadata: Metadata = {
  title: "What fits",
  description: `Find every University of Michigan ${CURRENT_TERM.label} course that still fits around the classes and commitments already in your week.`,
};

export default function FitsPage() {
  const departments = Array.from(new Set(getAllCourses().filter(isOffered).map((c) => c.department))).sort();
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-maize-dark">{CURRENT_TERM.label}</p>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-michigan sm:text-3xl">What fits</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">
          Your week is set and you want one more class. Every course below has at least one section combination that sits
          entirely in your free time, around the sections and time blocks on your calendar.
        </p>
      </div>
      <FitsFinder departments={departments} termLabel={CURRENT_TERM.label} />
    </main>
  );
}
