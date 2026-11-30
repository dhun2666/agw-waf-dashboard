import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { npmplusLogs } from "@/lib/npmplus";
import { normalizeRange } from "@/lib/format";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const range = normalizeRange(url.searchParams.get("range"));
  const kind = url.searchParams.get("type") === "error" ? "error" : "access";
  const limit = Number(url.searchParams.get("limit") ?? 500);
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const config = getConfig();
  try {
    return NextResponse.json(await npmplusLogs(config, range, kind, limit, offset));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not read NPMplus logs", kind, range },
      { status: 502 },
    );
  }
}
