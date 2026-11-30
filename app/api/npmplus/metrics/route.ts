import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { npmplusMetrics } from "@/lib/npmplus";
import { normalizeRange } from "@/lib/format";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const range = normalizeRange(new URL(request.url).searchParams.get("range"));
  const config = getConfig();
  try {
    return NextResponse.json(await npmplusMetrics(config, range));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not read NPMplus logs", range },
      { status: 502 },
    );
  }
}
