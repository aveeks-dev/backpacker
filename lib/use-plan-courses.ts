"use client";

import { useEffect, useMemo, useState } from "react";
import type { Course } from "./courses";

/** Loads full course data (with sections) for the plan's ids. */
export function usePlanCourses(
  ids: string[],
  { keepPrevious = true }: { keepPrevious?: boolean } = {},
): Course[] | null {
  const key = ids.join(",");
  const [loaded, setLoaded] = useState<{ key: string; courses: Course[] } | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    fetch(`/api/courses?ids=${encodeURIComponent(key)}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`courses request failed: ${res.status}`);
        return res.json();
      })
      .then((data: { courses: Course[] }) => setLoaded({ key, courses: data.courses }))
      .catch(() => {});
    return () => controller.abort();
  }, [key]);

  // Calendar and Friends can display the previously loaded subset while loading.
  // Plan needs a complete response before checking which IDs still exist.
  return useMemo(() => {
    if (!key) return [];
    if (!loaded || (!keepPrevious && loaded.key !== key)) return null;
    const wanted = new Set(key.split(","));
    return loaded.courses.filter((c) => wanted.has(c.id));
  }, [key, keepPrevious, loaded]);
}
