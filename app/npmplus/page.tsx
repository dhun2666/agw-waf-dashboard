import NpmplusDashboard from "@/components/NpmplusDashboard";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "NPMplus Edge Lens",
  description: "Access and error log observability for Nginx Proxy Manager Plus on MS-01.",
};

export default function NpmplusPage() {
  return <NpmplusDashboard />;
}
