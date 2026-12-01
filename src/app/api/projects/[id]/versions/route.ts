import { NextResponse } from "next/server";
import { z } from "zod";
import { ProjectFileMapSchema } from "@/lib/agent/schemas";
import { getStorage } from "@/lib/db";

export const dynamic = "force-dynamic";

const ManualVersionSchema = z.object({
  files: ProjectFileMapSchema,
  label: z.string().trim().min(1).max(80).default("手动编辑代码"),
  summary: z.string().trim().max(400).default("在代码编辑器中保存了手动修改"),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = ManualVersionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const storage = getStorage();
    const detail = await storage.getProjectDetail(projectId);
    if (!detail) {
      return NextResponse.json({ error: "项目不存在" }, { status: 404 });
    }

    const version = await storage.createVersion({
      projectId,
      label: parsed.data.label,
      summary: parsed.data.summary,
      files: parsed.data.files,
      parentVersionId: detail.project.activeVersionId,
    });

    return NextResponse.json({ version }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "保存代码版本失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
