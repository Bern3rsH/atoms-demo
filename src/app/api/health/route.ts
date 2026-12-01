import { NextResponse } from "next/server";
import { getStorageMode } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    storageMode: getStorageMode(),
    llmConfigured: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
    timestamp: new Date().toISOString(),
  });
}
