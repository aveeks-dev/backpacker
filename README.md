# Termtrail

A course planner for University of Michigan students. You pick your major and what you've taken, and it shows what you still need, lays out the rest of your four years, and builds class schedules for next term from the Registrar's real sections.

[Open Termtrail](https://backpacker-ec1u.vercel.app)

Your plan stays in your browser. Shared links include course IDs. Compare a link with your plan, add only the new courses, or review what you’d lose before replacing it.

## What it does

- Degree checklist and a four-year roadmap for 160 U-M programs, with next-term suggestions that respect EECS prerequisites
- Schedule generator: give it up to 8 courses and it ranks conflict-free schedules by start time, gaps and days on campus
- Checks travel time between campuses, so you don't end up with 10 minutes to get from Central to North
- Calendar with .ics export. Protect personal time in generated plans or relax one block to see exactly how many minutes overlap.
- Compare weeks with friends using a link: see shared free time and classes you have in common
- "What fits" finder: shows every course that still fits around the week you've already built
- Course browser for about 12,000 courses, with links to Rate My Professors and Atlas

## How the schedule generator works

For each course it builds every valid set of sections (one lecture, lab, discussion and so on), following U-M's numbering where lecture 010 goes with labs 011-019. Sections that meet at the same times get merged. Then a backtracking search picks one option per course, starting with the most constrained course, and checks conflicts with a bitset of 5-minute slots for each day. The planner caps its search at 300,000 schedules and flags truncated results.

When no schedule fits, Termtrail isolates a conflicting group. See [an overlap](https://backpacker-ec1u.vercel.app/plan?ids=eecs-398,eecs-440) or [a campus transfer that falls 15 minutes short](https://backpacker-ec1u.vercel.app/plan?ids=aas-473,eecs-542). When no single deferral works, it checks pairs. In [this four-course plan](https://backpacker-ec1u.vercel.app/plan?ids=aas-473,eecs-398,eecs-440,eecs-542), only deferring AAS 473 and EECS 440 together works with campus travel checks enabled. Each preview fits all remaining offered courses. Compare class days, first starts, gaps and travel warnings without changing your plan. The planner finds feasible weeks first, then ranks them with your preferences using the remaining share of 50,000 candidate checks. The limit can leave out alternatives or stop ranking early.

## Data

Requirements come from official U-M program pages (linked in `lib/majors.ts`) and EECS prerequisites from the Engineering Bulletin. Sections, times, rooms and instructors come from the Registrar's Winter 2027 schedule of classes. `scraper/README.md` explains how the data is imported.

It doesn't check seat availability or enrollment restrictions and doesn't register you for anything, so double check in Wolverine Access. This is a student project and isn't affiliated with the University of Michigan.

## Running it

Needs Node 20.9 or newer.

```
npm ci
npm run dev
```

Then open http://localhost:3000. `npm test` runs the tests and `npm run bench` runs the scheduler benchmark.

Built with Next.js, React, TypeScript and Tailwind.
