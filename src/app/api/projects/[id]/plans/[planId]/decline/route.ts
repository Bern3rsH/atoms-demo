import { NextResponse } from "next/server";
import { getStorage } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; planId: string }> }
) {
  try {
    const { id: projectId, planId } = await context.params;
    const storage = getStorage();
    const updated = await storage.updateMessagePlanStatus(projectId, planId, "declined");
    if (!updated) {
      return NextResponse.json({ error: "未找到对应执行计划" }, { status: 404 });
    }
    return NextResponse.json({ message: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "取消计划失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
