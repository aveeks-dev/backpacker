import Link from "next/link";
import { HeaderSearch } from "./header-search";
import { NavLinks } from "./nav-links";

/** Two stops joined by a route: Central and North campus. */
function RouteMark() {
  return (
    <svg width="30" height="16" viewBox="0 0 30 16" aria-hidden="true" className="shrink-0">
      <path d="M5 11 C 11 11, 13 5, 25 5" fill="none" stroke="#00274c" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="5" cy="11" r="4" fill="#3b6ea5" stroke="#fff" strokeWidth="1.5" />
      <circle cx="25" cy="5" r="4" fill="#ffcb05" stroke="#00274c" strokeWidth="1.5" />
    </svg>
  );
}

export function SiteHeader() {
  return (
    <header className="z-40 border-b border-slate-200 bg-white sm:sticky sm:top-0">
      <div className="mx-auto flex min-h-14 w-full max-w-6xl flex-wrap items-center gap-x-5 gap-y-1 px-5 py-2">
        <Link href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-michigan">
          <RouteMark />
          Termtrail
        </Link>
        <HeaderSearch />
        <NavLinks />
      </div>
    </header>
  );
}
