"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/degree", label: "My degree" },
  { href: "/plan", label: "Schedule" },
  { href: "/calendar", label: "Calendar" },
  { href: "/fits", label: "What fits" },
  { href: "/friends", label: "Friends" },
  { href: "/courses", label: "Courses" },
  { href: "/subjects", label: "Subjects" },
  { href: "/compare", label: "Compare" },
];

/** Main navigation, with the current section highlighted. Wraps on phones so every link shows. */
export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main navigation" className="flex w-full flex-wrap items-center gap-x-1 text-sm sm:ml-auto sm:w-auto">
      {NAV.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap border-b-[3px] px-2 pb-2 pt-2.5 transition-colors hover:text-michigan ${
              active ? "border-maize font-bold text-michigan" : "border-transparent text-slate-600 hover:border-slate-300"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
