import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { errorMessage, liveLogs } from "@/lib/azure";
import { demoLogs } from "@/lib/demo";
import { normalizeRange } from "@/lib/format";
import type { LogKind } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const range = normalizeRange(url.searchParams.get("range"));
  const kindParam = url.searchParams.get("type");
  const kind: LogKind = kindParam === "waf" ? "waf" : "access";
  const config = getConfig();

  try {
    if (config.demo) return NextResponse.json(demoLogs(kind, range));
    return NextResponse.json(await liveLogs(config, range, kind));
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error), kind, range }, { status: 502 });
  }
}
