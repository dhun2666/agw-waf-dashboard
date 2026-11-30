import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { errorMessage, liveMetrics } from "@/lib/azure";
import { demoMetrics } from "@/lib/demo";
import { normalizeRange } from "@/lib/format";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const range = normalizeRange(url.searchParams.get("range"));
  const config = getConfig();

  try {
    if (config.demo) return NextResponse.json(demoMetrics(range));
    return NextResponse.json(await liveMetrics(config, range));
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error), range }, { status: 502 });
  }
}
