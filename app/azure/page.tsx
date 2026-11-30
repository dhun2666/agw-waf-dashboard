import Dashboard from "@/components/Dashboard";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "AGW / WAF Command Center",
  description: "Azure Application Gateway and WAF metrics, logs and custom block rules.",
};

export default function AzurePage() {
  return <Dashboard />;
}
