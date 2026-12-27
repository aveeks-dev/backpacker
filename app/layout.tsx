import type { Metadata } from "next";
import { Overpass } from "next/font/google";
import "./globals.css";
import { StorageNotice } from "@/components/storage-notice";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SiteAnalytics } from "@/components/site-analytics";

// One family throughout. Overpass is based on Highway Gothic, the lettering
// on US road and transit signs, which suits a site about getting around campus.
const overpass = Overpass({
  variable: "--font-body",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Termtrail — UMich course planning",
    template: "%s · Termtrail",
  },
  description:
    "Tell Termtrail your University of Michigan major and what you've taken. See what to take next, a four-year layout, and every schedule that fits.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${overpass.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col text-michigan">
        <a href="#main-content" className="skip-link">Skip to content</a>
        <SiteHeader />
        <StorageNotice />
        <div id="main-content" tabIndex={-1} className="flex flex-1 flex-col">{children}</div>
        <SiteFooter />
        <SiteAnalytics />
      </body>
    </html>
  );
}
