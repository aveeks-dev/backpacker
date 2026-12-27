# Termtrail

A course planner for University of Michigan students. You pick your major and what you've taken, and it shows what you still need, lays out the rest of your four years, and builds class schedules for next term from the Registrar's real sections.

[Open Termtrail](https://backpacker-ec1u.vercel.app) · [Try a conflicting plan](https://backpacker-ec1u.vercel.app/plan?ids=eecs-398,eecs-440)

No account required. Your saved plan lives in your browser. The app requests section data by course ID, and shared plan links include the selected IDs.

## What it does

- Degree checklist and a four-year roadmap for 160 U-M programs, with next-term suggestions that respect EECS prerequisites
- Schedule generator: give it up to 8 courses and it finds every conflict-free combination of sections, ranked by things like later start times, fewer gaps, or fewer days on campus
- Checks travel time between campuses, so you don't end up with 10 minutes to get from Central to North
- Weekly calendar where you pick sections by hand and block off personal time, with .ics export for Google Calendar or Outlook
- Compare weeks with friends using a link: see shared free time and classes you have in common
- "What fits" finder: shows every course that still fits around the week you've already built
- Course browser for about 12,000 courses, with links to Rate My Professors and Atlas

## How the schedule generator works

For each course it builds every valid set of sections (one lecture, lab, discussion and so on), following U-M's numbering where lecture 010 goes with labs 011-019. Sections that meet at the same times get merged. Then a backtracking search picks one option per course, starting with the most constrained course, and checks conflicts with a bitset of 5-minute slots for each day. For EECS 281, EECS 370, MATH 215 and ECON 101 it checks about 120,000 valid schedules in around 150 ms.

When no schedule fits, Termtrail isolates a conflicting group. It previews a deferral only after finding sections for every other offered course under the same constraints. This extra search has a shared budget of 50,000 candidate checks, so some possible alternatives may be omitted. Previewing leaves the saved plan untouched.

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
