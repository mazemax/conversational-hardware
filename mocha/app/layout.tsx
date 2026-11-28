import type { Metadata } from "next";
import { Baloo_2, Fredoka, Nunito } from "next/font/google";
import "./globals.css";

const fredoka = Fredoka({
  subsets: ["latin"],
  variable: "--font-display",
});

const baloo = Baloo_2({
  subsets: ["latin"],
  variable: "--font-count",
});

const nunito = Nunito({
  subsets: ["latin"],
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "Mocha — Bringing Movement to Life",
  description:
    "A voice-agent dog companion that turns real movement into a living storybook quest.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${fredoka.variable} ${baloo.variable} ${nunito.variable}`}
    >
      <body className="min-h-screen bg-sky-top font-body text-cream antialiased">
        {children}
      </body>
    </html>
  );
}
