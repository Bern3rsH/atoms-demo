import { NextResponse } from "next/server";
import { z } from "zod";
import { getStorage } from "@/lib/db";

export const dynamic = "force-dynamic";

const PublishSchema = z.object({
  slug: z.string().trim().max(40).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = PublishSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "发布参数无效" }, { status: 400 });
    }
    const storage = getStorage();
    const snapshot = await storage.publishProject(projectId, parsed.data.slug);
    if (!snapshot) {
      return NextResponse.json(
        { error: "当前项目尚未生成可发布的版本，请先构建至少一个版本。" },
        { status: 400 }
      );
    }
    return NextResponse.json({
      project: snapshot.project,
      versionNumber: snapshot.version.versionNumber,
      slug: snapshot.project.publishSlug,
      path: `/p/${snapshot.project.publishSlug}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "发布失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
