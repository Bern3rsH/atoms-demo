import { NextResponse } from "next/server";
import { z } from "zod";
import { AgentModeSchema } from "@/lib/agent/schemas";
import { getStorage } from "@/lib/db";

export const dynamic = "force-dynamic";

const PatchProjectSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(400).optional(),
  defaultMode: AgentModeSchema.optional(),
  themeId: z.string().min(1).max(64).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const storage = getStorage();
    const detail = await storage.getProjectDetail(id);
    if (!detail) {
      return NextResponse.json({ error: "项目不存在" }, { status: 404 });
    }
    return NextResponse.json({ ...detail, storageMode: storage.mode });
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取项目详情失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = PatchProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }
    const storage = getStorage();
    const updated = await storage.updateProject(id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "项目不存在" }, { status: 404 });
    }
    return NextResponse.json({ project: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "更新项目失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const storage = getStorage();
    const ok = await storage.deleteProject(id);
    if (!ok) {
      return NextResponse.json({ error: "项目不存在" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "删除项目失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
