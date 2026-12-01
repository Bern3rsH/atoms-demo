import crypto from "node:crypto";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import {
  ClarificationCardSchema,
  PlanCardSchema,
  ProjectFileMapSchema,
  ToolReceiptSchema,
  type AgentMode,
  type ClarificationCard,
  type MessageEntity,
  type PlanCard,
  type ProjectEntity,
  type ProjectFileMap,
  type RunEntity,
  type RunStatus,
  type ToolReceipt,
  type VersionEntity,
  type WorkflowMode,
} from "@/lib/agent/schemas";
import { isActiveRunStatus, isRunStale } from "@/lib/agent/state-machine";
import { z } from "zod";
import type {
  CreateMessageParams,
  CreateProjectParams,
  CreateRunParams,
  CreateVersionParams,
  ProjectDetail,
  PublishedSnapshot,
  StorageAdapter,
} from "./types";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function slugifyTitle(title: string): string {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  const suffix = crypto.randomBytes(3).toString("hex");
  return ascii ? `${ascii}-${suffix}` : `app-${suffix}`;
}

function parseJsonSafe<T>(
  raw: unknown,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  fallback: T
): T {
  try {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

export class PostgresStorageAdapter implements StorageAdapter {
  public readonly mode = "postgres" as const;
  private readonly sql: NeonQueryFunction<false, false>;
  private initPromise: Promise<void> | null = null;

  constructor(databaseUrl: string) {
    this.sql = neon(databaseUrl);
  }

  private async ensureSchema(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = (async () => {
        await this.sql`
          CREATE TABLE IF NOT EXISTS atoms_projects (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            default_mode TEXT NOT NULL DEFAULT 'engineer',
            active_version_id TEXT,
            published_version_id TEXT,
            publish_slug TEXT UNIQUE,
            theme_id TEXT NOT NULL DEFAULT 'atoms-dark',
            remixed_from_id TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `;
        await this.sql`
          CREATE TABLE IF NOT EXISTS atoms_versions (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES atoms_projects(id) ON DELETE CASCADE,
            version_number INTEGER NOT NULL,
            label TEXT NOT NULL,
            summary TEXT NOT NULL DEFAULT '',
            files_json JSONB NOT NULL,
            parent_version_id TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `;
        await this.sql`
          CREATE TABLE IF NOT EXISTS atoms_messages (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES atoms_projects(id) ON DELETE CASCADE,
            run_id TEXT,
            role TEXT NOT NULL,
            agent_name TEXT,
            agent_role TEXT,
            content TEXT NOT NULL,
            steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
            plan_json JSONB,
            clarification_json JSONB,
            version_id TEXT,
            version_number INTEGER,
            version_label TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `;
        await this.sql`ALTER TABLE atoms_messages ADD COLUMN IF NOT EXISTS clarification_json JSONB`;
        await this.sql`
          CREATE TABLE IF NOT EXISTS atoms_runs (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES atoms_projects(id) ON DELETE CASCADE,
            idempotency_key TEXT NOT NULL,
            status TEXT NOT NULL,
            agent_mode TEXT NOT NULL DEFAULT 'engineer',
            workflow_mode TEXT NOT NULL DEFAULT 'build',
            error_message TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `;
        await this.sql`CREATE INDEX IF NOT EXISTS idx_atoms_versions_proj ON atoms_versions(project_id, version_number)`;
        await this.sql`CREATE INDEX IF NOT EXISTS idx_atoms_messages_proj ON atoms_messages(project_id, created_at)`;
        await this.sql`CREATE INDEX IF NOT EXISTS idx_atoms_runs_proj ON atoms_runs(project_id, idempotency_key)`;
      })().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  private mapProject(row: Record<string, unknown>): ProjectEntity {
    return {
      id: String(row.id),
      title: String(row.title),
      description: String(row.description ?? ""),
      defaultMode: (row.default_mode === "team" ? "team" : "engineer") as AgentMode,
      activeVersionId: row.active_version_id ? String(row.active_version_id) : null,
      publishedVersionId: row.published_version_id ? String(row.published_version_id) : null,
      publishSlug: row.publish_slug ? String(row.publish_slug) : null,
      themeId: String(row.theme_id ?? "atoms-dark"),
      remixedFromId: row.remixed_from_id ? String(row.remixed_from_id) : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
    };
  }

  private mapVersion(row: Record<string, unknown>): VersionEntity {
    const files = parseJsonSafe<ProjectFileMap>(row.files_json, ProjectFileMapSchema, {});
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      versionNumber: Number(row.version_number),
      label: String(row.label),
      summary: String(row.summary ?? ""),
      files,
      parentVersionId: row.parent_version_id ? String(row.parent_version_id) : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
  }

  private mapMessage(row: Record<string, unknown>): MessageEntity {
    const steps = parseJsonSafe<ToolReceipt[]>(row.steps_json, z.array(ToolReceiptSchema), []);
    const plan = row.plan_json
      ? parseJsonSafe<PlanCard | null>(row.plan_json, PlanCardSchema.nullable(), null)
      : null;
    const clarification = row.clarification_json
      ? parseJsonSafe<ClarificationCard | null>(
          row.clarification_json,
          ClarificationCardSchema.nullable(),
          null
        )
      : null;
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      runId: row.run_id ? String(row.run_id) : null,
      role: row.role === "user" ? "user" : "agent",
      agentName:
        row.agent_name === "Mike" || row.agent_name === "Sarah" || row.agent_name === "Alex"
          ? row.agent_name
          : null,
      agentRole: row.agent_role ? String(row.agent_role) : null,
      content: String(row.content ?? ""),
      steps,
      plan,
      clarification,
      versionId: row.version_id ? String(row.version_id) : null,
      versionNumber: row.version_number ? Number(row.version_number) : null,
      versionLabel: row.version_label ? String(row.version_label) : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
  }

  private mapRun(row: Record<string, unknown>): RunEntity {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      idempotencyKey: String(row.idempotency_key),
      status: String(row.status) as RunStatus,
      agentMode: (row.agent_mode === "team" ? "team" : "engineer") as AgentMode,
      workflowMode: (row.workflow_mode === "plan" ? "plan" : "build") as WorkflowMode,
      errorMessage: row.error_message ? String(row.error_message) : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
    };
  }

  public async listProjects(): Promise<ProjectEntity[]> {
    await this.ensureSchema();
    const rows = await this.sql`SELECT * FROM atoms_projects ORDER BY updated_at DESC LIMIT 100`;
    return rows.map((r) => this.mapProject(r));
  }

  public async getProjectDetail(projectId: string): Promise<ProjectDetail | null> {
    await this.ensureSchema();
    const projRows = await this.sql`SELECT * FROM atoms_projects WHERE id = ${projectId} LIMIT 1`;
    if (projRows.length === 0) return null;

    const project = this.mapProject(projRows[0]);
    const [verRows, msgRows, runRows] = await Promise.all([
      this.sql`SELECT * FROM atoms_versions WHERE project_id = ${projectId} ORDER BY version_number ASC`,
      this.sql`SELECT * FROM atoms_messages WHERE project_id = ${projectId} ORDER BY created_at ASC`,
      this.sql`SELECT * FROM atoms_runs WHERE project_id = ${projectId} ORDER BY created_at DESC LIMIT 5`,
    ]);

    let activeRun: RunEntity | null = null;
    for (const row of runRows) {
      const run = this.mapRun(row);
      if (isActiveRunStatus(run.status)) {
        if (isRunStale(run)) {
          await this.sql`
            UPDATE atoms_runs
            SET status = 'failed', error_message = '任务因超时或连接中断已自动释放', updated_at = NOW()
            WHERE id = ${run.id}
          `;
        } else if (!activeRun) {
          activeRun = run;
        }
      }
    }

    return {
      project,
      versions: verRows.map((r) => this.mapVersion(r)),
      messages: msgRows.map((r) => this.mapMessage(r)),
      activeRun,
    };
  }

  public async createProject(params: CreateProjectParams): Promise<ProjectDetail> {
    await this.ensureSchema();
    const projectId = makeId("proj");
    const title = params.title.trim().slice(0, 120) || "未命名项目";
    const defaultMode = params.defaultMode ?? "engineer";
    const themeId = params.themeId ?? "atoms-dark";
    const description = params.description ?? "";
    const remixedFromId = params.remixedFromId ?? null;

    await this.sql`
      INSERT INTO atoms_projects (id, title, description, default_mode, theme_id, remixed_from_id)
      VALUES (${projectId}, ${title}, ${description}, ${defaultMode}, ${themeId}, ${remixedFromId})
    `;

    if (params.initialFiles && Object.keys(params.initialFiles).length > 0) {
      const ver = await this.createVersion({
        projectId,
        label: params.initialVersionLabel ?? "初始版本",
        summary: params.initialVersionSummary ?? "从模板或克隆初始化项目",
        files: params.initialFiles,
        parentVersionId: null,
      });

      if (params.initialAgentMessage) {
        await this.createMessage({
          projectId,
          role: "agent",
          agentName: "Alex",
          agentRole: "工程师",
          content: params.initialAgentMessage,
          versionId: ver.id,
          versionNumber: ver.versionNumber,
          versionLabel: ver.label,
        });
      }
    }

    const detail = await this.getProjectDetail(projectId);
    if (!detail) throw new Error("创建项目后读取失败");
    return detail;
  }

  public async updateProject(
    projectId: string,
    patch: Partial<
      Pick<
        ProjectEntity,
        "title" | "description" | "defaultMode" | "themeId" | "activeVersionId" | "publishedVersionId" | "publishSlug"
      >
    >
  ): Promise<ProjectEntity | null> {
    await this.ensureSchema();
    const existing = await this.sql`SELECT * FROM atoms_projects WHERE id = ${projectId} LIMIT 1`;
    if (existing.length === 0) return null;
    const curr = this.mapProject(existing[0]);

    const nextTitle = patch.title ?? curr.title;
    const nextDescription = patch.description ?? curr.description;
    const nextMode = patch.defaultMode ?? curr.defaultMode;
    const nextTheme = patch.themeId ?? curr.themeId;
    const nextActiveVer =
      patch.activeVersionId !== undefined ? patch.activeVersionId : curr.activeVersionId;
    const nextPubVer =
      patch.publishedVersionId !== undefined ? patch.publishedVersionId : curr.publishedVersionId;
    const nextSlug = patch.publishSlug !== undefined ? patch.publishSlug : curr.publishSlug;

    const rows = await this.sql`
      UPDATE atoms_projects
      SET
        title = ${nextTitle},
        description = ${nextDescription},
        default_mode = ${nextMode},
        theme_id = ${nextTheme},
        active_version_id = ${nextActiveVer},
        published_version_id = ${nextPubVer},
        publish_slug = ${nextSlug},
        updated_at = NOW()
      WHERE id = ${projectId}
      RETURNING *
    `;
    return rows.length > 0 ? this.mapProject(rows[0]) : null;
  }

  public async deleteProject(projectId: string): Promise<boolean> {
    await this.ensureSchema();
    const rows = await this.sql`DELETE FROM atoms_projects WHERE id = ${projectId} RETURNING id`;
    return rows.length > 0;
  }

  public async createVersion(params: CreateVersionParams): Promise<VersionEntity> {
    await this.ensureSchema();
    const projRows = await this.sql`SELECT active_version_id FROM atoms_projects WHERE id = ${params.projectId} LIMIT 1`;
    if (projRows.length === 0) throw new Error(`项目不存在: ${params.projectId}`);

    const maxRows = await this.sql`
      SELECT COALESCE(MAX(version_number), 0) AS max_ver
      FROM atoms_versions WHERE project_id = ${params.projectId}
    `;
    const nextNum = Number(maxRows[0]?.max_ver ?? 0) + 1;
    const id = makeId("ver");
    const parentId =
      params.parentVersionId !== undefined
        ? params.parentVersionId
        : projRows[0].active_version_id
          ? String(projRows[0].active_version_id)
          : null;

    const rows = await this.sql`
      INSERT INTO atoms_versions (id, project_id, version_number, label, summary, files_json, parent_version_id)
      VALUES (${id}, ${params.projectId}, ${nextNum}, ${params.label}, ${params.summary}, ${JSON.stringify(params.files)}::jsonb, ${parentId})
      RETURNING *
    `;
    await this.sql`
      UPDATE atoms_projects SET active_version_id = ${id}, updated_at = NOW() WHERE id = ${params.projectId}
    `;
    return this.mapVersion(rows[0]);
  }

  public async getVersion(versionId: string): Promise<VersionEntity | null> {
    await this.ensureSchema();
    const rows = await this.sql`SELECT * FROM atoms_versions WHERE id = ${versionId} LIMIT 1`;
    return rows.length > 0 ? this.mapVersion(rows[0]) : null;
  }

  public async restoreVersion(projectId: string, versionId: string): Promise<ProjectEntity | null> {
    await this.ensureSchema();
    const verRows = await this.sql`
      SELECT * FROM atoms_versions WHERE id = ${versionId} AND project_id = ${projectId} LIMIT 1
    `;
    if (verRows.length === 0) return null;
    const target = this.mapVersion(verRows[0]);
    const updated = await this.updateProject(projectId, { activeVersionId: target.id });
    if (!updated) return null;

    await this.createMessage({
      projectId,
      role: "agent",
      agentName: "Alex",
      agentRole: "工程师",
      content: `已将当前工作区恢复至 **Version ${target.versionNumber}：${target.label}**。后续修改将基于该版本继续演进，原有版本历史已完整保留。`,
      versionId: target.id,
      versionNumber: target.versionNumber,
      versionLabel: target.label,
    });
    return updated;
  }

  public async remixFromVersion(
    projectId: string,
    versionId: string,
    newTitle?: string
  ): Promise<ProjectDetail | null> {
    await this.ensureSchema();
    const detail = await this.getProjectDetail(projectId);
    if (!detail) return null;
    const sourceVersion = detail.versions.find((v) => v.id === versionId);
    if (!sourceVersion) return null;

    return this.createProject({
      title: newTitle?.trim() || `${detail.project.title} (Remix)`,
      description: detail.project.description,
      defaultMode: detail.project.defaultMode,
      themeId: detail.project.themeId,
      remixedFromId: `${detail.project.id}:${sourceVersion.id}`,
      initialFiles: { ...sourceVersion.files },
      initialVersionLabel: `Remix · ${sourceVersion.label}`,
      initialVersionSummary: `克隆自「${detail.project.title}」Version ${sourceVersion.versionNumber}`,
      initialAgentMessage: `已从 **${detail.project.title} (Version ${sourceVersion.versionNumber})** 克隆出独立新项目。你可以直接继续迭代修改，原项目不受任何影响。`,
    });
  }

  public async createMessage(params: CreateMessageParams): Promise<MessageEntity> {
    await this.ensureSchema();
    const id = makeId("msg");
    const stepsJson = JSON.stringify(params.steps ?? []);
    const planJson = params.plan ? JSON.stringify(params.plan) : null;
    const clarificationJson = params.clarification ? JSON.stringify(params.clarification) : null;
    const rows = await this.sql`
      INSERT INTO atoms_messages (
        id, project_id, run_id, role, agent_name, agent_role, content,
        steps_json, plan_json, clarification_json, version_id, version_number, version_label
      )
      VALUES (
        ${id}, ${params.projectId}, ${params.runId ?? null}, ${params.role},
        ${params.agentName ?? null}, ${params.agentRole ?? null}, ${params.content},
        ${stepsJson}::jsonb, ${planJson}::jsonb, ${clarificationJson}::jsonb,
        ${params.versionId ?? null}, ${params.versionNumber ?? null}, ${params.versionLabel ?? null}
      )
      RETURNING *
    `;
    await this.sql`UPDATE atoms_projects SET updated_at = NOW() WHERE id = ${params.projectId}`;
    return this.mapMessage(rows[0]);
  }

  public async updateMessagePlanStatus(
    projectId: string,
    planId: string,
    status: "approved" | "declined"
  ): Promise<MessageEntity | null> {
    await this.ensureSchema();
    const rows = await this.sql`
      SELECT * FROM atoms_messages
      WHERE project_id = ${projectId} AND plan_json IS NOT NULL
      ORDER BY created_at DESC
    `;
    for (const row of rows) {
      const msg = this.mapMessage(row);
      if (msg.plan && msg.plan.id === planId) {
        const updatedPlan: PlanCard = { ...msg.plan, status };
        const updatedRows = await this.sql`
          UPDATE atoms_messages
          SET plan_json = ${JSON.stringify(updatedPlan)}::jsonb
          WHERE id = ${msg.id}
          RETURNING *
        `;
        return updatedRows.length > 0 ? this.mapMessage(updatedRows[0]) : null;
      }
    }
    return null;
  }

  public async updateMessageClarificationStatus(
    projectId: string,
    clarificationId: string,
    status: "answered" | "skipped",
    selectedAnswer?: string
  ): Promise<MessageEntity | null> {
    await this.ensureSchema();
    const rows = await this.sql`
      SELECT * FROM atoms_messages
      WHERE project_id = ${projectId} AND clarification_json IS NOT NULL
      ORDER BY created_at DESC
    `;
    for (const row of rows) {
      const msg = this.mapMessage(row);
      if (msg.clarification && msg.clarification.id === clarificationId) {
        const updatedClr: ClarificationCard = {
          ...msg.clarification,
          status,
          selectedAnswer: selectedAnswer ?? msg.clarification.selectedAnswer,
        };
        const updatedRows = await this.sql`
          UPDATE atoms_messages
          SET clarification_json = ${JSON.stringify(updatedClr)}::jsonb
          WHERE id = ${msg.id}
          RETURNING *
        `;
        return updatedRows.length > 0 ? this.mapMessage(updatedRows[0]) : null;
      }
    }
    return null;
  }

  public async getRunByIdempotencyKey(
    projectId: string,
    idempotencyKey: string
  ): Promise<RunEntity | null> {
    await this.ensureSchema();
    const rows = await this.sql`
      SELECT * FROM atoms_runs
      WHERE project_id = ${projectId} AND idempotency_key = ${idempotencyKey}
      LIMIT 1
    `;
    return rows.length > 0 ? this.mapRun(rows[0]) : null;
  }

  public async getActiveRun(projectId: string): Promise<RunEntity | null> {
    await this.ensureSchema();
    const rows = await this.sql`
      SELECT * FROM atoms_runs
      WHERE project_id = ${projectId} AND status IN ('queued', 'planning', 'executing', 'validating')
      ORDER BY created_at DESC
      LIMIT 3
    `;
    for (const row of rows) {
      const run = this.mapRun(row);
      if (!isRunStale(run)) return run;
      await this.updateRunStatus(run.id, "failed", "任务超时已自动解锁");
    }
    return null;
  }

  public async createRun(params: CreateRunParams): Promise<RunEntity> {
    await this.ensureSchema();
    const id = makeId("run");
    const rows = await this.sql`
      INSERT INTO atoms_runs (id, project_id, idempotency_key, status, agent_mode, workflow_mode)
      VALUES (${id}, ${params.projectId}, ${params.idempotencyKey}, 'queued', ${params.agentMode}, ${params.workflowMode})
      RETURNING *
    `;
    return this.mapRun(rows[0]);
  }

  public async updateRunStatus(
    runId: string,
    nextStatus: RunStatus,
    errorMessage?: string | null
  ): Promise<RunEntity | null> {
    await this.ensureSchema();
    const rows =
      errorMessage !== undefined
        ? await this.sql`
            UPDATE atoms_runs
            SET status = ${nextStatus}, error_message = ${errorMessage}, updated_at = NOW()
            WHERE id = ${runId}
            RETURNING *
          `
        : await this.sql`
            UPDATE atoms_runs
            SET status = ${nextStatus}, updated_at = NOW()
            WHERE id = ${runId}
            RETURNING *
          `;
    return rows.length > 0 ? this.mapRun(rows[0]) : null;
  }

  public async publishProject(
    projectId: string,
    preferredSlug?: string
  ): Promise<PublishedSnapshot | null> {
    await this.ensureSchema();
    const detail = await this.getProjectDetail(projectId);
    if (!detail || !detail.project.activeVersionId) return null;
    const version = detail.versions.find((v) => v.id === detail.project.activeVersionId);
    if (!version) return null;

    let slug = detail.project.publishSlug;
    if (preferredSlug?.trim()) {
      const cleaned = preferredSlug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 32);
      if (cleaned.length >= 4) {
        const existing = await this.sql`
          SELECT id FROM atoms_projects WHERE publish_slug = ${cleaned} AND id <> ${projectId} LIMIT 1
        `;
        if (existing.length === 0) slug = cleaned;
      }
    }
    if (!slug) {
      slug = slugifyTitle(detail.project.title);
    }

    const updated = await this.updateProject(projectId, {
      publishSlug: slug,
      publishedVersionId: version.id,
    });
    if (!updated) return null;
    return { project: updated, version };
  }

  public async getPublishedBySlug(slug: string): Promise<PublishedSnapshot | null> {
    await this.ensureSchema();
    const projRows = await this.sql`SELECT * FROM atoms_projects WHERE publish_slug = ${slug} LIMIT 1`;
    if (projRows.length === 0) return null;
    const project = this.mapProject(projRows[0]);
    if (!project.publishedVersionId) return null;
    const version = await this.getVersion(project.publishedVersionId);
    if (!version) return null;
    return { project, version };
  }
}
