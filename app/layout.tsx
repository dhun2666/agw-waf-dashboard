import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AGW / WAF Command Center",
  description:
    "Open-source Azure Application Gateway and WAF observability dashboard: metrics, logs and one-click custom block rules.",
  applicationName: "AGW / WAF Command Center",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
