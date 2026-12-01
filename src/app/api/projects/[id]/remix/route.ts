import { NextResponse } from "next/server";
import { z } from "zod";
import { getStorage } from "@/lib/db";

export const dynamic = "force-dynamic";

const RemixSchema = z.object({
  versionId: z.string().min(1).optional(),
  title: z.string().trim().max(120).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = RemixSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "参数无效" }, { status: 400 });
    }
    const storage = getStorage();
    const detail = await storage.getProjectDetail(projectId);
    if (!detail) {
      return NextResponse.json({ error: "源项目不存在" }, { status: 404 });
    }
    const targetVersionId = parsed.data.versionId ?? detail.project.activeVersionId;
    if (!targetVersionId) {
      return NextResponse.json({ error: "源项目尚无可克隆的版本" }, { status: 400 });
    }
    const remixed = await storage.remixFromVersion(projectId, targetVersionId, parsed.data.title);
    if (!remixed) {
      return NextResponse.json({ error: "克隆版本失败" }, { status: 404 });
    }
    return NextResponse.json(remixed, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "克隆项目失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
