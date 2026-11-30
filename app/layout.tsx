import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NPMplus Edge Lens",
  description: "Access and error log observability for Nginx Proxy Manager Plus.",
  applicationName: "NPMplus Edge Lens",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
