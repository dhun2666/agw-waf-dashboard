import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { createLiveBlock, deleteLiveBlock, errorMessage } from "@/lib/azure";
import { demoBlock, demoDelete } from "@/lib/demo";
import type { BlockRequest, MatchType } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function parseBody(value: unknown): BlockRequest {
  if (!value || typeof value !== "object") throw new Error("JSON body is required");
  const body = value as Record<string, unknown>;
  const matchType = String(body.matchType ?? "");
  if (!["ip", "uri", "header"].includes(matchType)) throw new Error("matchType must be ip, uri or header");
  return {
    matchType: matchType as MatchType,
    value: String(body.value ?? ""),
    headerName: body.headerName === undefined ? undefined : String(body.headerName),
    note: body.note === undefined ? undefined : String(body.note),
    priority: body.priority === undefined || body.priority === "" ? undefined : Number(body.priority),
  };
}

export async function POST(request: Request) {
  const config = getConfig();
  try {
    const input = parseBody(await request.json());
    if (config.demo) return NextResponse.json(demoBlock(input), { status: 201 });
    return NextResponse.json(await createLiveBlock(config, input), { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const config = getConfig();
  const name = new URL(request.url).searchParams.get("name") ?? "";
  try {
    if (config.demo) demoDelete(name);
    else await deleteLiveBlock(config, name);
    return NextResponse.json({ ok: true, name });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
