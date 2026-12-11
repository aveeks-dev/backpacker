"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function HeaderSearch() {
  const pathname = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // press "/" to focus the header search (skipped if typing in a field)
      if (e.key !== "/") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      const el = document.querySelector<HTMLInputElement>('input[aria-label="Search courses"]');
      el?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The homepage and /courses have their own, more prominent search inputs.
  if (pathname === "/" || pathname === "/courses") return <div className="flex-1" />;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim()) router.push(`/courses?q=${encodeURIComponent(q.trim())}`);
  }

  return (
    <form onSubmit={submit} className="hidden flex-1 lg:flex lg:max-w-xs">
      <input
        id="header-search-input"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find a course — press /"
        aria-label="Search courses"
        className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm text-michigan placeholder:text-slate-500 focus:border-central focus:bg-white focus:outline-none"
      />
    </form>
  );
}
