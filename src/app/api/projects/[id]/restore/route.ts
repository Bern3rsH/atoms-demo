import { NextResponse } from "next/server";
import { z } from "zod";
import { getStorage } from "@/lib/db";

export const dynamic = "force-dynamic";

const RestoreSchema = z.object({
  versionId: z.string().min(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = RestoreSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "缺少有效 versionId" }, { status: 400 });
    }
    const storage = getStorage();
    const project = await storage.restoreVersion(projectId, parsed.data.versionId);
    if (!project) {
      return NextResponse.json({ error: "项目或目标版本不存在" }, { status: 404 });
    }
    const detail = await storage.getProjectDetail(projectId);
    return NextResponse.json(detail);
  } catch (err) {
    const message = err instanceof Error ? err.message : "版本恢复失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
