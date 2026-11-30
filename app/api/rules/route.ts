import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { errorMessage, liveRules } from "@/lib/azure";
import { demoRules } from "@/lib/demo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const config = getConfig();
  try {
    if (config.demo) return NextResponse.json(demoRules());
    return NextResponse.json(await liveRules(config));
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 502 });
  }
}
