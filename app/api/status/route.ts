import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import type { DashboardStatus } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const config = getConfig();
  const body: DashboardStatus = {
    title: config.title,
    timezone: config.timezone,
    npmplus: {
      configured: Boolean(config.npmplusAccessLog),
      logDir: config.npmplusLogDir,
      accessLog: config.npmplusAccessLog,
      errorLog: config.npmplusErrorLog,
      blockFile: config.npmplusBlockFile,
      reloadConfigured: Boolean(config.npmplusReloadCommand),
    },
  };

  return NextResponse.json(body);
}
