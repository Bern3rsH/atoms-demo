import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  MessageEntitySchema,
  ProjectEntitySchema,
  RunEntitySchema,
  VersionEntitySchema,
  type MessageEntity,
  type ProjectEntity,
  type RunEntity,
  type RunStatus,
  type VersionEntity,
} from "@/lib/agent/schemas";
import { isActiveRunStatus, isRunStale } from "@/lib/agent/state-machine";
import type {
  CreateMessageParams,
  CreateProjectParams,
  CreateRunParams,
  CreateVersionParams,
  ProjectDetail,
  PublishedSnapshot,
  StorageAdapter,
} from "./types";

interface StoreData {
  projects: ProjectEntity[];
  versions: VersionEntity[];
  messages: MessageEntity[];
  runs: RunEntity[];
}

const EMPTY_STORE: StoreData = {
  projects: [],
  versions: [],
  messages: [],
  runs: [],
};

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

export class FileStorageAdapter implements StorageAdapter {
  public readonly mode = "local-file" as const;
  private readonly filePath: string;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(customPath?: string) {
    this.filePath = customPath ?? path.resolve(process.cwd(), ".data/atoms-demo.json");
  }

  private async readStore(): Promise<StoreData> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      return {
        projects: Array.isArray(parsed.projects)
          ? parsed.projects
              .map((p) => ProjectEntitySchema.safeParse(p))
              .filter((r) => r.success)
              .map((r) => r.data)
          : [],
        versions: Array.isArray(parsed.versions)
          ? parsed.versions
              .map((v) => VersionEntitySchema.safeParse(v))
              .filter((r) => r.success)
              .map((r) => r.data)
          : [],
        messages: Array.isArray(parsed.messages)
          ? parsed.messages
              .map((m) => MessageEntitySchema.safeParse(m))
              .filter((r) => r.success)
              .map((r) => r.data)
          : [],
        runs: Array.isArray(parsed.runs)
          ? parsed.runs
              .map((r) => RunEntitySchema.safeParse(r))
              .filter((res) => res.success)
              .map((res) => res.data)
          : [],
      };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === "ENOENT") {
        return structuredClone(EMPTY_STORE);
      }
      // Corrupted JSON recovery: quarantine corrupt file instead of crashing
      try {
        const backupPath = `${this.filePath}.corrupt.${Date.now()}.json`;
        await fs.rename(this.filePath, backupPath);
      } catch {
        // Ignore backup failure
      }
      return structuredClone(EMPTY_STORE);
    }
  }

  private async writeStore(data: StoreData): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), "utf8");
    await fs.rename(tmpPath, this.filePath);
  }

  private withWriteLock<T>(fn: (store: StoreData) => Promise<T> | T): Promise<T> {
    const next = this.writeChain.then(async () => {
      const store = await this.readStore();
      const result = await fn(store);
      await this.writeStore(store);
      return result;
    });
    this.writeChain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  public async listProjects(): Promise<ProjectEntity[]> {
    const store = await this.readStore();
    return [...store.projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async getProjectDetail(projectId: string): Promise<ProjectDetail | null> {
    const store = await this.readStore();
    const project = store.projects.find((p) => p.id === projectId);
    if (!project) return null;

    let mutated = false;
    let activeRun: RunEntity | null = null;
    for (const run of store.runs) {
      if (run.projectId !== projectId) continue;
      if (isActiveRunStatus(run.status)) {
        if (isRunStale(run)) {
          run.status = "failed";
          run.errorMessage = "任务因超时或连接中断已自动释放";
          run.updatedAt = new Date().toISOString();
          mutated = true;
        } else {
          activeRun = run;
        }
      }
    }
    if (mutated) {
      await this.writeStore(store);
    }

    const versions = store.versions
      .filter((v) => v.projectId === projectId)
      .sort((a, b) => a.versionNumber - b.versionNumber);
    const messages = store.messages
      .filter((m) => m.projectId === projectId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    return { project, versions, messages, activeRun };
  }

  public async createProject(params: CreateProjectParams): Promise<ProjectDetail> {
    return this.withWriteLock((store) => {
      const now = new Date().toISOString();
      const projectId = makeId("proj");
      const versions: VersionEntity[] = [];
      const messages: MessageEntity[] = [];
      let activeVersionId: string | null = null;

      if (params.initialFiles && Object.keys(params.initialFiles).length > 0) {
        const versionId = makeId("ver");
        const ver: VersionEntity = {
          id: versionId,
          projectId,
          versionNumber: 1,
          label: params.initialVersionLabel ?? "初始版本",
          summary: params.initialVersionSummary ?? "从模板或克隆初始化项目",
          files: params.initialFiles,
          parentVersionId: null,
          createdAt: now,
        };
        store.versions.push(ver);
        versions.push(ver);
        activeVersionId = versionId;

        if (params.initialAgentMessage) {
          const msg: MessageEntity = {
            id: makeId("msg"),
            projectId,
            runId: null,
            role: "agent",
            agentName: "Alex",
            agentRole: "工程师",
            content: params.initialAgentMessage,
            steps: [],
            plan: null,
            clarification: null,
            versionId,
            versionNumber: 1,
            versionLabel: ver.label,
            createdAt: now,
          };
          store.messages.push(msg);
          messages.push(msg);
        }
      }

      const project: ProjectEntity = {
        id: projectId,
        title: params.title.trim().slice(0, 120) || "未命名项目",
        description: params.description ?? "",
        defaultMode: params.defaultMode ?? "engineer",
        activeVersionId,
        publishedVersionId: null,
        publishSlug: null,
        themeId: params.themeId ?? "atoms-dark",
        remixedFromId: params.remixedFromId ?? null,
        createdAt: now,
        updatedAt: now,
      };
      store.projects.push(project);
      return { project, versions, messages, activeRun: null };
    });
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
    return this.withWriteLock((store) => {
      const project = store.projects.find((p) => p.id === projectId);
      if (!project) return null;
      Object.assign(project, patch, { updatedAt: new Date().toISOString() });
      return { ...project };
    });
  }

  public async deleteProject(projectId: string): Promise<boolean> {
    return this.withWriteLock((store) => {
      const idx = store.projects.findIndex((p) => p.id === projectId);
      if (idx === -1) return false;
      store.projects.splice(idx, 1);
      store.versions = store.versions.filter((v) => v.projectId !== projectId);
      store.messages = store.messages.filter((m) => m.projectId !== projectId);
      store.runs = store.runs.filter((r) => r.projectId !== projectId);
      return true;
    });
  }

  public async createVersion(params: CreateVersionParams): Promise<VersionEntity> {
    return this.withWriteLock((store) => {
      const project = store.projects.find((p) => p.id === params.projectId);
      if (!project) {
        throw new Error(`项目不存在: ${params.projectId}`);
      }
      const existing = store.versions.filter((v) => v.projectId === params.projectId);
      const nextNum = existing.reduce((max, v) => Math.max(max, v.versionNumber), 0) + 1;
      const now = new Date().toISOString();
      const version: VersionEntity = {
        id: makeId("ver"),
        projectId: params.projectId,
        versionNumber: nextNum,
        label: params.label,
        summary: params.summary,
        files: params.files,
        parentVersionId: params.parentVersionId ?? project.activeVersionId,
        createdAt: now,
      };
      store.versions.push(version);
      project.activeVersionId = version.id;
      project.updatedAt = now;
      return version;
    });
  }

  public async getVersion(versionId: string): Promise<VersionEntity | null> {
    const store = await this.readStore();
    return store.versions.find((v) => v.id === versionId) ?? null;
  }

  public async restoreVersion(projectId: string, versionId: string): Promise<ProjectEntity | null> {
    return this.withWriteLock((store) => {
      const project = store.projects.find((p) => p.id === projectId);
      const target = store.versions.find((v) => v.id === versionId && v.projectId === projectId);
      if (!project || !target) return null;
      const now = new Date().toISOString();
      project.activeVersionId = target.id;
      project.updatedAt = now;
      store.messages.push({
        id: makeId("msg"),
        projectId,
        runId: null,
        role: "agent",
        agentName: "Alex",
        agentRole: "工程师",
        content: `已将当前工作区恢复至 **Version ${target.versionNumber}：${target.label}**。后续修改将基于该版本继续演进，原有版本历史已完整保留。`,
        steps: [],
        plan: null,
        clarification: null,
        versionId: target.id,
        versionNumber: target.versionNumber,
        versionLabel: target.label,
        createdAt: now,
      });
      return { ...project };
    });
  }

  public async remixFromVersion(
    projectId: string,
    versionId: string,
    newTitle?: string
  ): Promise<ProjectDetail | null> {
    const store = await this.readStore();
    const sourceProject = store.projects.find((p) => p.id === projectId);
    const sourceVersion = store.versions.find((v) => v.id === versionId && v.projectId === projectId);
    if (!sourceProject || !sourceVersion) return null;

    return this.createProject({
      title: newTitle?.trim() || `${sourceProject.title} (Remix)`,
      description: sourceProject.description,
      defaultMode: sourceProject.defaultMode,
      themeId: sourceProject.themeId,
      remixedFromId: `${sourceProject.id}:${sourceVersion.id}`,
      initialFiles: { ...sourceVersion.files },
      initialVersionLabel: `Remix · ${sourceVersion.label}`,
      initialVersionSummary: `克隆自「${sourceProject.title}」Version ${sourceVersion.versionNumber}`,
      initialAgentMessage: `已从 **${sourceProject.title} (Version ${sourceVersion.versionNumber})** 克隆出独立新项目。你可以直接继续迭代修改，原项目不受任何影响。`,
    });
  }

  public async createMessage(params: CreateMessageParams): Promise<MessageEntity> {
    return this.withWriteLock((store) => {
      const now = new Date().toISOString();
      const message: MessageEntity = {
        id: makeId("msg"),
        projectId: params.projectId,
        runId: params.runId ?? null,
        role: params.role,
        agentName: params.agentName ?? null,
        agentRole: params.agentRole ?? null,
        content: params.content,
        steps: params.steps ?? [],
        plan: params.plan ?? null,
        clarification: params.clarification ?? null,
        versionId: params.versionId ?? null,
        versionNumber: params.versionNumber ?? null,
        versionLabel: params.versionLabel ?? null,
        createdAt: now,
      };
      store.messages.push(message);
      const project = store.projects.find((p) => p.id === params.projectId);
      if (project) project.updatedAt = now;
      return message;
    });
  }

  public async updateMessagePlanStatus(
    projectId: string,
    planId: string,
    status: "approved" | "declined"
  ): Promise<MessageEntity | null> {
    return this.withWriteLock((store) => {
      const msg = store.messages.find((m) => m.projectId === projectId && m.plan?.id === planId);
      if (!msg || !msg.plan) return null;
      msg.plan.status = status;
      return { ...msg };
    });
  }

  public async updateMessageClarificationStatus(
    projectId: string,
    clarificationId: string,
    status: "answered" | "skipped",
    selectedAnswer?: string
  ): Promise<MessageEntity | null> {
    return this.withWriteLock((store) => {
      const msg = store.messages.find(
        (m) => m.projectId === projectId && m.clarification?.id === clarificationId
      );
      if (!msg || !msg.clarification) return null;
      msg.clarification.status = status;
      if (selectedAnswer !== undefined) {
        msg.clarification.selectedAnswer = selectedAnswer;
      }
      return { ...msg };
    });
  }

  public async getRunByIdempotencyKey(
    projectId: string,
    idempotencyKey: string
  ): Promise<RunEntity | null> {
    const store = await this.readStore();
    return (
      store.runs.find((r) => r.projectId === projectId && r.idempotencyKey === idempotencyKey) ??
      null
    );
  }

  public async getActiveRun(projectId: string): Promise<RunEntity | null> {
    const store = await this.readStore();
    for (const run of store.runs) {
      if (run.projectId === projectId && isActiveRunStatus(run.status)) {
        if (!isRunStale(run)) return run;
      }
    }
    return null;
  }

  public async createRun(params: CreateRunParams): Promise<RunEntity> {
    return this.withWriteLock((store) => {
      const now = new Date().toISOString();
      const run: RunEntity = {
        id: makeId("run"),
        projectId: params.projectId,
        idempotencyKey: params.idempotencyKey,
        status: "queued",
        agentMode: params.agentMode,
        workflowMode: params.workflowMode,
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
      };
      store.runs.push(run);
      return run;
    });
  }

  public async updateRunStatus(
    runId: string,
    nextStatus: RunStatus,
    errorMessage?: string | null
  ): Promise<RunEntity | null> {
    return this.withWriteLock((store) => {
      const run = store.runs.find((r) => r.id === runId);
      if (!run) return null;
      run.status = nextStatus;
      if (errorMessage !== undefined) {
        run.errorMessage = errorMessage;
      }
      run.updatedAt = new Date().toISOString();
      return { ...run };
    });
  }

  public async publishProject(
    projectId: string,
    preferredSlug?: string
  ): Promise<PublishedSnapshot | null> {
    return this.withWriteLock((store) => {
      const project = store.projects.find((p) => p.id === projectId);
      if (!project || !project.activeVersionId) return null;
      const version = store.versions.find(
        (v) => v.id === project.activeVersionId && v.projectId === projectId
      );
      if (!version) return null;

      let slug = project.publishSlug;
      if (preferredSlug?.trim()) {
        const cleaned = preferredSlug
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 32);
        if (cleaned.length >= 4) {
          const conflict = store.projects.find(
            (p) => p.id !== projectId && p.publishSlug === cleaned
          );
          if (!conflict) {
            slug = cleaned;
          }
        }
      }
      if (!slug) {
        slug = slugifyTitle(project.title);
      }

      project.publishSlug = slug;
      project.publishedVersionId = version.id;
      project.updatedAt = new Date().toISOString();
      return { project: { ...project }, version: { ...version } };
    });
  }

  public async getPublishedBySlug(slug: string): Promise<PublishedSnapshot | null> {
    const store = await this.readStore();
    const project = store.projects.find((p) => p.publishSlug === slug);
    if (!project || !project.publishedVersionId) return null;
    const version = store.versions.find((v) => v.id === project.publishedVersionId);
    if (!version) return null;
    return { project, version };
  }
}
