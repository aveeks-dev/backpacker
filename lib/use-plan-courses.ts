"use client";

import { useEffect, useState } from "react";
import type { Course } from "./courses";
import { readCourseResponse } from "./course-response";

const empty: Course[] = [];
type ResponseState = { key: string; attempt: number; courses: Course[] | null };

/** Only expose a complete response for the active selection and retry. */
export function usePlanCourses(ids: string[]) {
  const key = ids.join(",");
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<ResponseState | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    let active = true;

    async function load() {
      try {
        const res = await fetch(`/api/courses?ids=${encodeURIComponent(key)}`, { signal: controller.signal });
        if (!res.ok) throw new Error("Course request failed");
        const courses = readCourseResponse(key.split(","), await res.json());
        if (active) setResponse({ key, attempt, courses });
      } catch {
        if (active) setResponse({ key, attempt, courses: null });
      } finally {
        clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [key, attempt]);

  const current = response?.key === key && response.attempt === attempt ? response : null;
  return {
    courses: key ? current?.courses ?? null : empty,
    failed: !!key && current?.courses === null,
    retry: () => setAttempt((value) => value + 1),
  };
}
