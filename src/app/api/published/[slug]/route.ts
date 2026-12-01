import { NextResponse } from "next/server";
import { getStorage } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const storage = getStorage();
    const snapshot = await storage.getPublishedBySlug(slug);
    if (!snapshot) {
      return NextResponse.json({ error: "未找到对应的已发布应用" }, { status: 404 });
    }
    return NextResponse.json(snapshot);
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取发布页面失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
