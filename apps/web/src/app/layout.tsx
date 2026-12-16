import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AtithiFlow CRM — Banquet, Cafe, Hotel & Workforce OS",
  description:
    "Unified multi-venue hospitality CRM, scale inventory & velocity analytics, edge ML forecasting, and smart HRMS.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-[#007AFF]/15">{children}</body>
    </html>
  );
}
