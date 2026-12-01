import type {
  AgentMode,
  ClarificationCard,
  MessageEntity,
  PlanCard,
  ProjectEntity,
  ProjectFileMap,
  RunEntity,
  RunStatus,
  ToolReceipt,
  VersionEntity,
  WorkflowMode,
} from "@/lib/agent/schemas";

export interface ProjectDetail {
  project: ProjectEntity;
  versions: VersionEntity[];
  messages: MessageEntity[];
  activeRun: RunEntity | null;
}

export interface CreateProjectParams {
  title: string;
  description?: string;
  defaultMode?: AgentMode;
  themeId?: string;
  remixedFromId?: string | null;
  initialFiles?: ProjectFileMap;
  initialVersionLabel?: string;
  initialVersionSummary?: string;
  initialAgentMessage?: string;
}

export interface CreateVersionParams {
  projectId: string;
  label: string;
  summary: string;
  files: ProjectFileMap;
  parentVersionId?: string | null;
}

export interface CreateMessageParams {
  projectId: string;
  runId?: string | null;
  role: "user" | "agent";
  agentName?: "Mike" | "Sarah" | "Alex" | null;
  agentRole?: string | null;
  content: string;
  steps?: ToolReceipt[];
  plan?: PlanCard | null;
  clarification?: ClarificationCard | null;
  versionId?: string | null;
  versionNumber?: number | null;
  versionLabel?: string | null;
}

export interface CreateRunParams {
  projectId: string;
  idempotencyKey: string;
  agentMode: AgentMode;
  workflowMode: WorkflowMode;
}

export interface PublishedSnapshot {
  project: ProjectEntity;
  version: VersionEntity;
}

export interface StorageAdapter {
  readonly mode: "postgres" | "local-file";

  listProjects(): Promise<ProjectEntity[]>;
  getProjectDetail(projectId: string): Promise<ProjectDetail | null>;
  createProject(params: CreateProjectParams): Promise<ProjectDetail>;
  updateProject(
    projectId: string,
    patch: Partial<
      Pick<
        ProjectEntity,
        "title" | "description" | "defaultMode" | "themeId" | "activeVersionId" | "publishedVersionId" | "publishSlug"
      >
    >
  ): Promise<ProjectEntity | null>;
  deleteProject(projectId: string): Promise<boolean>;

  createVersion(params: CreateVersionParams): Promise<VersionEntity>;
  getVersion(versionId: string): Promise<VersionEntity | null>;
  restoreVersion(projectId: string, versionId: string): Promise<ProjectEntity | null>;
  remixFromVersion(projectId: string, versionId: string, newTitle?: string): Promise<ProjectDetail | null>;

  createMessage(params: CreateMessageParams): Promise<MessageEntity>;
  updateMessagePlanStatus(
    projectId: string,
    planId: string,
    status: "approved" | "declined"
  ): Promise<MessageEntity | null>;
  updateMessageClarificationStatus(
    projectId: string,
    clarificationId: string,
    status: "answered" | "skipped",
    selectedAnswer?: string
  ): Promise<MessageEntity | null>;

  getRunByIdempotencyKey(projectId: string, idempotencyKey: string): Promise<RunEntity | null>;
  getActiveRun(projectId: string): Promise<RunEntity | null>;
  createRun(params: CreateRunParams): Promise<RunEntity>;
  updateRunStatus(
    runId: string,
    nextStatus: RunStatus,
    errorMessage?: string | null
  ): Promise<RunEntity | null>;

  publishProject(projectId: string, preferredSlug?: string): Promise<PublishedSnapshot | null>;
  getPublishedBySlug(slug: string): Promise<PublishedSnapshot | null>;
}
