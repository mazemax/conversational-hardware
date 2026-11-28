import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RepRoar — AI Voice Fitness Coach",
  description: "Motion in, motivation out.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-persona="sergeant">
      <body className="min-h-screen bg-base font-sans text-ink-primary antialiased">
        {children}
      </body>
    </html>
  );
}
