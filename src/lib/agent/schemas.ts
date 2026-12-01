import { z } from "zod";

export const MAX_PROMPT_LENGTH = 4000;
export const MAX_FILES_PER_PROJECT = 30;
export const MAX_TOTAL_CODE_BYTES = 512 * 1024;
export const MAX_TOOL_STEPS = 10;
export const MAX_BUILD_RETRIES = 2;
export const MAX_VISUAL_EDIT_PINS = 5;
export const RUN_STALE_TIMEOUT_MS = 90_000;
export const LLM_REQUEST_TIMEOUT_MS = 55_000;

export const ALLOWED_FILE_EXTENSIONS = [
  ".tsx",
  ".ts",
  ".jsx",
  ".js",
  ".css",
  ".html",
  ".json",
  ".md",
] as const;

export const AgentModeSchema = z.enum(["engineer", "team"]);
export type AgentMode = z.infer<typeof AgentModeSchema>;

export const WorkflowModeSchema = z.enum(["build", "plan"]);
export type WorkflowMode = z.infer<typeof WorkflowModeSchema>;

export const RunStatusSchema = z.enum([
  "queued",
  "planning",
  "awaiting_approval",
  "executing",
  "validating",
  "completed",
  "failed",
  "cancelled",
]);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const AgentNameSchema = z.enum(["Mike", "Sarah", "Alex"]);
export type AgentName = z.infer<typeof AgentNameSchema>;

export const ToolReceiptSchema = z.object({
  id: z.string().min(1),
  toolName: z.string().min(1),
  agentName: AgentNameSchema,
  status: z.enum(["running", "success", "error"]),
  summary: z.string(),
  durationMs: z.number().int().nonnegative().optional(),
  detail: z.string().optional(),
  error: z.string().optional(),
});
export type ToolReceipt = z.infer<typeof ToolReceiptSchema>;

export const PlanCardSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  sections: z.array(z.string().min(1)).min(1).max(12),
  techNotes: z.array(z.string().min(1)).max(10).default([]),
  status: z.enum(["pending", "approved", "declined"]),
});
export type PlanCard = z.infer<typeof PlanCardSchema>;

export const ClarificationCardSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1).max(300),
  options: z.array(z.string().min(1).max(120)).min(2).max(5),
  allowCustom: z.boolean().default(true),
  contextHint: z.string().max(300).optional(),
  status: z.enum(["pending", "answered", "skipped"]),
  selectedAnswer: z.string().max(500).optional(),
});
export type ClarificationCard = z.infer<typeof ClarificationCardSchema>;

export const AskClarificationInputSchema = z.object({
  question: z.string().min(1).max(300),
  options: z.array(z.string().min(1).max(120)).min(2).max(5),
  allowCustom: z.boolean().default(true),
  contextHint: z.string().max(300).optional(),
});
export type AskClarificationInput = z.infer<typeof AskClarificationInputSchema>;

export const VisualEditStylePatchSchema = z.object({
  color: z.string().max(64).optional(),
  backgroundColor: z.string().max(64).optional(),
  fontSize: z.string().max(32).optional(),
  textAlign: z.enum(["left", "center", "right"]).optional(),
  borderRadius: z.string().max(32).optional(),
});
export type VisualEditStylePatch = z.infer<typeof VisualEditStylePatchSchema>;

export const VisualEditDraftSchema = z.object({
  id: z.string().min(1),
  selector: z.string().min(1).max(500),
  tagName: z.string().min(1).max(40),
  className: z.string().max(500).default(""),
  currentText: z.string().max(1000).default(""),
  newText: z.string().max(1000).optional(),
  styles: VisualEditStylePatchSchema.optional(),
  instruction: z.string().max(600).optional(),
});
export type VisualEditDraft = z.infer<typeof VisualEditDraftSchema>;

export function isSafeProjectPath(filePath: string): boolean {
  const normalized = filePath.trim().replace(/\\/g, "/");
  if (!normalized || normalized.startsWith("/") || normalized.includes("..")) {
    return false;
  }
  if (/[\0<>:"|?*]/.test(normalized)) {
    return false;
  }
  return ALLOWED_FILE_EXTENSIONS.some((ext) => normalized.toLowerCase().endsWith(ext));
}

export function normalizeProjectPath(filePath: string): string {
  return filePath
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/^\/+/, "");
}

export const ProjectFileMapSchema = z
  .record(z.string(), z.string())
  .refine((files) => Object.keys(files).length <= MAX_FILES_PER_PROJECT, {
    message: `项目文件数量不能超过 ${MAX_FILES_PER_PROJECT} 个`,
  })
  .refine(
    (files) => Object.keys(files).every((path) => isSafeProjectPath(path)),
    {
      message: "包含非法文件路径或不支持的扩展名",
    }
  )
  .refine(
    (files) => {
      const totalBytes = Object.values(files).reduce(
        (sum, content) => sum + Buffer.byteLength(content, "utf8"),
        0
      );
      return totalBytes <= MAX_TOTAL_CODE_BYTES;
    },
    {
      message: `项目代码总大小不能超过 ${Math.round(MAX_TOTAL_CODE_BYTES / 1024)}KB`,
    }
  );
export type ProjectFileMap = z.infer<typeof ProjectFileMapSchema>;

export const EmitPlanInputSchema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(800),
  sections: z.array(z.string().min(1).max(200)).min(1).max(10),
  techNotes: z.array(z.string().min(1).max(200)).max(8).default([]),
});
export type EmitPlanInput = z.infer<typeof EmitPlanInputSchema>;

export const DelegateBriefInputSchema = z.object({
  targetAgent: z.enum(["Sarah", "Alex"]),
  brief: z.string().min(1).max(2000),
  acceptanceCriteria: z.array(z.string().min(1).max(300)).min(1).max(8),
});
export type DelegateBriefInput = z.infer<typeof DelegateBriefInputSchema>;

export const ReadFileInputSchema = z.object({
  path: z.string().min(1).refine(isSafeProjectPath, "非法文件路径"),
});

export const WriteFilesInputSchema = z.object({
  files: z
    .array(
      z.object({
        path: z.string().min(1).refine(isSafeProjectPath, "非法文件路径"),
        content: z.string(),
      })
    )
    .min(1)
    .max(20),
  versionLabel: z.string().min(1).max(80).default("更新应用"),
  summary: z.string().min(1).max(600).default("已完成代码更新"),
});
export type WriteFilesInput = z.infer<typeof WriteFilesInputSchema>;

export const DeleteFileInputSchema = z.object({
  path: z.string().min(1).refine(isSafeProjectPath, "非法文件路径"),
});

export const CreateProjectInputSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  prompt: z.string().max(MAX_PROMPT_LENGTH).optional(),
  defaultMode: AgentModeSchema.default("engineer"),
  themeId: z.string().max(64).default("atoms-dark"),
  templateId: z.string().max(64).optional(),
});

export const RunRequestSchema = z.object({
  prompt: z.string().trim().min(1, "请输入需求描述").max(MAX_PROMPT_LENGTH),
  idempotencyKey: z.string().min(4).max(128),
  agentMode: AgentModeSchema.default("engineer"),
  workflowMode: WorkflowModeSchema.default("build"),
  visualEdits: z.array(VisualEditDraftSchema).max(MAX_VISUAL_EDIT_PINS).optional(),
  approvedPlanId: z.string().min(1).max(128).optional(),
  clarificationId: z.string().min(1).max(128).optional(),
  clarificationAnswer: z.string().max(500).optional(),
  skipClarification: z.boolean().optional(),
  resolveError: z.string().max(3000).optional(),
});
export type RunRequest = z.infer<typeof RunRequestSchema>;

export const ProjectEntitySchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().default(""),
  defaultMode: AgentModeSchema.default("engineer"),
  activeVersionId: z.string().nullable(),
  publishedVersionId: z.string().nullable(),
  publishSlug: z.string().nullable(),
  themeId: z.string().default("atoms-dark"),
  remixedFromId: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectEntity = z.infer<typeof ProjectEntitySchema>;

export const VersionEntitySchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  versionNumber: z.number().int().positive(),
  label: z.string().min(1),
  summary: z.string().default(""),
  files: ProjectFileMapSchema,
  parentVersionId: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type VersionEntity = z.infer<typeof VersionEntitySchema>;

export const MessageEntitySchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  runId: z.string().nullable().default(null),
  role: z.enum(["user", "agent"]),
  agentName: AgentNameSchema.nullable().default(null),
  agentRole: z.string().nullable().default(null),
  content: z.string(),
  steps: z.array(ToolReceiptSchema).default([]),
  plan: PlanCardSchema.nullable().default(null),
  clarification: ClarificationCardSchema.nullable().default(null),
  versionId: z.string().nullable().default(null),
  versionNumber: z.number().int().positive().nullable().default(null),
  versionLabel: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type MessageEntity = z.infer<typeof MessageEntitySchema>;

export const RunEntitySchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  idempotencyKey: z.string().min(1),
  status: RunStatusSchema,
  agentMode: AgentModeSchema,
  workflowMode: WorkflowModeSchema,
  errorMessage: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RunEntity = z.infer<typeof RunEntitySchema>;
