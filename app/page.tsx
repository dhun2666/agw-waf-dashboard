import { redirect } from "next/navigation";
import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";

export default function Home() {
  if (process.env.NPMPLUS_LOG_DIR || process.env.NPMPLUS_ACCESS_LOG) {
    redirect("/npmplus");
  }
  return <Dashboard />;
}
