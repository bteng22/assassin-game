import type { Metadata, Viewport } from "next";
import { Anton } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton" });

export const metadata: Metadata = {
  title: "Assassin",
  description: "A Vice City-style assassin game for friends.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0e0a1a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anton.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="border-b border-line/70">
          <Link href="/" className="mx-auto block max-w-md px-4 py-3">
            <span className="text-sunset inline-block font-display text-3xl uppercase leading-none tracking-wide">
              Assassin
            </span>
            <span className="block font-hud text-[11px] font-bold uppercase tracking-[0.25em] text-muted">
              Fallbrook, California
            </span>
          </Link>
        </header>
        <main className="mx-auto w-full max-w-md flex-1 px-4 py-6 pb-12">{children}</main>
      </body>
    </html>
  );
}
