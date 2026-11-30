import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { npmplusRules } from "@/lib/npmplus";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json(await npmplusRules(getConfig()));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not read block rules" }, { status: 502 });
  }
}
