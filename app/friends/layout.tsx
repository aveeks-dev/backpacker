import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Compare with friends",
  description:
    "Compare your University of Michigan Winter 2027 week with friends: see everyone's classes on one calendar, find time you're all free, and spot classes and sections you share. No accounts; weeks are shared by link.",
};

export default function FriendsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
