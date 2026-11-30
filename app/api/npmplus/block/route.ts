import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { npmplusBlock, npmplusUnblock } from "@/lib/npmplus";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { address?: string };
    if (!body.address) throw new Error("address is required");
    return NextResponse.json(await npmplusBlock(getConfig(), body.address), { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Block failed" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  try {
    const address = new URL(request.url).searchParams.get("address");
    if (!address) throw new Error("address is required");
    await npmplusUnblock(getConfig(), address);
    return NextResponse.json({ ok: true, address });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unblock failed" }, { status: 400 });
  }
}
