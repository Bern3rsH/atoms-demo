import { NextResponse } from "next/server";
import { CreateProjectInputSchema } from "@/lib/agent/schemas";
import { getStorage } from "@/lib/db";
import { DISCOVER_TEMPLATES, getDiscoverTemplateById } from "@/lib/templates/discover-templates";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const storage = getStorage();
    const projects = await storage.listProjects();
    return NextResponse.json({
      projects,
      templates: DISCOVER_TEMPLATES.map((t) => ({
        id: t.id,
        title: t.title,
        category: t.category,
        author: t.author,
        views: t.views,
        description: t.description,
        accentGradient: t.accentGradient,
        promptExample: t.promptExample,
        themeId: t.themeId,
      })),
      storageMode: storage.mode,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "加载项目列表失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = CreateProjectInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const storage = getStorage();
    const { title, prompt, defaultMode, themeId, templateId } = parsed.data;

    if (templateId) {
      const tpl = getDiscoverTemplateById(templateId);
      if (!tpl) {
        return NextResponse.json({ error: "未找到对应模板" }, { status: 404 });
      }
      const detail = await storage.createProject({
        title: title?.trim() || tpl.title,
        description: tpl.description,
        defaultMode,
        themeId: tpl.themeId,
        remixedFromId: tpl.id,
        initialFiles: { ...tpl.files },
        initialVersionLabel: `Remix · ${tpl.title}`,
        initialVersionSummary: `从发现模板「${tpl.title}」克隆初始化`,
        initialAgentMessage: `已从发现模板 **「${tpl.title}」** 克隆创建独立项目。你可以在右侧直接交互预览，也可以通过对话或 Visual Edit 继续定制修改。`,
      });
      return NextResponse.json(detail, { status: 201 });
    }

    const derivedTitle =
      title?.trim() ||
      (prompt?.trim() ? prompt.trim().replace(/\s+/g, " ").slice(0, 22) : "未命名项目");

    const detail = await storage.createProject({
      title: derivedTitle,
      description: prompt?.trim().slice(0, 140) || "",
      defaultMode,
      themeId,
    });

    return NextResponse.json(detail, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "创建项目失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
