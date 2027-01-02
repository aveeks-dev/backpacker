import { MAX_COURSES } from "@/lib/shared-plan";

export function PlanCapacity({ count }: { count: number }) {
  const excess = count - MAX_COURSES;
  return (
    <p role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
      <strong>Plan full · {count} of {MAX_COURSES} courses.</strong>{" "}
      {excess > 0
        ? `Remove ${excess} course${excess === 1 ? "" : "s"} to share this plan, or ${excess + 1} to add another course.`
        : "Remove a course to make room for another."}
    </p>
  );
}
