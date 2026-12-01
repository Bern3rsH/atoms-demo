import crypto from "node:crypto";
import {
  AskClarificationInputSchema,
  DelegateBriefInputSchema,
  DeleteFileInputSchema,
  EmitPlanInputSchema,
  ProjectFileMapSchema,
  ReadFileInputSchema,
  WriteFilesInputSchema,
  normalizeProjectPath,
  type AgentName,
  type ClarificationCard,
  type PlanCard,
  type ProjectFileMap,
  type ToolReceipt,
} from "./schemas";
import { compileProjectFiles, type CompileResult } from "@/lib/sandbox/compiler";

export interface ToolExecutionContext {
  agentName: AgentName;
  stagingFiles: ProjectFileMap;
  allowMutations: boolean;
  onPlanEmitted?: (plan: PlanCard) => void;
  onClarificationEmitted?: (clarification: ClarificationCard) => void;
}

export interface ToolExecutionOutput {
  ok: boolean;
  receipt: ToolReceipt;
  resultForModel: Record<string, unknown>;
  versionMeta?: { label: string; summary: string };
  compileResult?: CompileResult;
  plan?: PlanCard;
  clarification?: ClarificationCard;
}

export interface RegisteredTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (rawArgs: unknown, ctx: ToolExecutionContext) => ToolExecutionOutput;
}

function makeReceipt(
  partial: Omit<ToolReceipt, "id" | "durationMs"> & { startMs: number }
): ToolReceipt {
  return {
    id: `tr_${crypto.randomUUID().slice(0, 8)}`,
    toolName: partial.toolName,
    agentName: partial.agentName,
    status: partial.status,
    summary: partial.summary,
    detail: partial.detail,
    error: partial.error,
    durationMs: Math.max(0, Date.now() - partial.startMs),
  };
}

function normalizeWriteFilesInput(rawArgs: unknown): unknown {
  if (!rawArgs || typeof rawArgs !== "object") return rawArgs;
  const obj = rawArgs as Record<string, unknown>;

  // Case 1: Model passed single-file shape { path, content, ... } into write_files
  if (!("files" in obj) && typeof obj.path === "string" && typeof obj.content === "string") {
    return {
      files: [{ path: obj.path, content: obj.content }],
      versionLabel: typeof obj.versionLabel === "string" ? obj.versionLabel : "更新应用",
      summary: typeof obj.summary === "string" ? obj.summary : `写入 ${obj.path}`,
    };
  }

  // Case 2: Model passed files as a map { "App.tsx": "code..." } instead of array
  if (obj.files && typeof obj.files === "object" && !Array.isArray(obj.files)) {
    const entries = Object.entries(obj.files as Record<string, unknown>)
      .filter(([, val]) => typeof val === "string")
      .map(([p, content]) => ({ path: p, content: content as string }));
    return {
      ...obj,
      files: entries,
    };
  }

  return rawArgs;
}

export const TOOL_REGISTRY: Record<string, RegisteredTool> = {
  list_files: {
    name: "list_files",
    description: "列出当前项目工作区中的所有文件路径及字符长度。",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: (_rawArgs, ctx) => {
      const startMs = Date.now();
      const entries = Object.entries(ctx.stagingFiles).map(([path, content]) => ({
        path,
        bytes: Buffer.byteLength(content, "utf8"),
      }));
      return {
        ok: true,
        receipt: makeReceipt({
          toolName: "list_files",
          agentName: ctx.agentName,
          status: "success",
          summary: `扫描项目文件（共 ${entries.length} 个）`,
          detail: entries.map((e) => e.path).join(", ") || "空项目",
          startMs,
        }),
        resultForModel: { ok: true, files: entries },
      };
    },
  },

  read_file: {
    name: "read_file",
    description: "读取当前工作区指定文件的完整源代码内容。",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "相对文件路径，例如 App.tsx 或 components/Header.tsx" },
      },
      required: ["path"],
      additionalProperties: false,
    },
    execute: (rawArgs, ctx) => {
      const startMs = Date.now();
      const parsed = ReadFileInputSchema.safeParse(rawArgs);
      if (!parsed.success) {
        const msg = parsed.error.issues.map((i) => i.message).join("; ");
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "read_file",
            agentName: ctx.agentName,
            status: "error",
            summary: "读取文件参数校验失败",
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }
      const target = normalizeProjectPath(parsed.data.path);
      const content = ctx.stagingFiles[target];
      if (typeof content !== "string") {
        const msg = `文件不存在: ${target}`;
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "read_file",
            agentName: ctx.agentName,
            status: "error",
            summary: `未找到 ${target}`,
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }
      return {
        ok: true,
        receipt: makeReceipt({
          toolName: "read_file",
          agentName: ctx.agentName,
          status: "success",
          summary: `读取 ${target}`,
          detail: `${content.length} 字符`,
          startMs,
        }),
        resultForModel: { ok: true, path: target, content },
      };
    },
  },

  write_file: {
    name: "write_file",
    description:
      "创建或更新单个项目文件（推荐用于较大项目逐文件写入，避免单次 JSON 过长被截断）。必须提供完整文件内容。",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "相对路径，如 App.tsx、components/Card.tsx、styles.css" },
        content: { type: "string", description: "该文件完整源代码" },
        versionLabel: { type: "string", description: "简短的版本标题（4-18字），如：咖啡冲煮计算器" },
        summary: { type: "string", description: "本次写入的改动摘要" },
      },
      required: ["path", "content"],
      additionalProperties: false,
    },
    execute: (rawArgs, ctx) => {
      return TOOL_REGISTRY.write_files.execute(normalizeWriteFilesInput(rawArgs), ctx);
    },
  },

  write_files: {
    name: "write_files",
    description:
      "批量创建或更新 1-2 个轻量项目文件（写入暂存工作区）。若代码较长，请改用 write_file 逐文件写入以免截断。",
    parameters: {
      type: "object",
      properties: {
        files: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string", description: "相对路径，如 App.tsx、components/Card.tsx、styles.css" },
              content: { type: "string", description: "该文件完整源代码" },
            },
            required: ["path", "content"],
          },
        },
        versionLabel: { type: "string", description: "简短的版本标题（4-18字），如：初始记账应用" },
        summary: { type: "string", description: "本次写入的改动摘要" },
      },
      required: ["files", "versionLabel", "summary"],
      additionalProperties: false,
    },
    execute: (rawArgs, ctx) => {
      const startMs = Date.now();
      if (!ctx.allowMutations) {
        const msg = "当前处于 Plan 审批门禁状态，禁止写入文件";
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "write_files",
            agentName: ctx.agentName,
            status: "error",
            summary: "文件写入被 Plan 门禁拦截",
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }

      const parsed = WriteFilesInputSchema.safeParse(normalizeWriteFilesInput(rawArgs));
      if (!parsed.success) {
        const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "write_files",
            agentName: ctx.agentName,
            status: "error",
            summary: "写入文件参数未通过 Schema 校验",
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }

      const candidateMap: ProjectFileMap = { ...ctx.stagingFiles };
      const writtenPaths: string[] = [];
      for (const item of parsed.data.files) {
        const safePath = normalizeProjectPath(item.path);
        candidateMap[safePath] = item.content;
        writtenPaths.push(safePath);
      }

      const mapCheck = ProjectFileMapSchema.safeParse(candidateMap);
      if (!mapCheck.success) {
        const msg = mapCheck.error.issues.map((i) => i.message).join("; ");
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "write_files",
            agentName: ctx.agentName,
            status: "error",
            summary: "项目文件约束校验失败",
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }

      // Commit to staging workspace
      for (const path of writtenPaths) {
        ctx.stagingFiles[path] = candidateMap[path];
      }

      return {
        ok: true,
        receipt: makeReceipt({
          toolName: "write_files",
          agentName: ctx.agentName,
          status: "success",
          summary: `写入 ${writtenPaths.length} 个文件（${writtenPaths.join(", ")}）`,
          detail: parsed.data.summary,
          startMs,
        }),
        resultForModel: {
          ok: true,
          writtenPaths,
          totalFiles: Object.keys(ctx.stagingFiles).length,
        },
        versionMeta: {
          label: parsed.data.versionLabel,
          summary: parsed.data.summary,
        },
      };
    },
  },

  delete_file: {
    name: "delete_file",
    description: "从暂存工作区删除不再需要的非入口文件。",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "要删除的文件相对路径" },
      },
      required: ["path"],
      additionalProperties: false,
    },
    execute: (rawArgs, ctx) => {
      const startMs = Date.now();
      if (!ctx.allowMutations) {
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "delete_file",
            agentName: ctx.agentName,
            status: "error",
            summary: "删除操作被 Plan 门禁拦截",
            error: "当前禁止修改文件",
            startMs,
          }),
          resultForModel: { ok: false, error: "当前禁止修改文件" },
        };
      }
      const parsed = DeleteFileInputSchema.safeParse(rawArgs);
      if (!parsed.success) {
        const msg = parsed.error.issues.map((i) => i.message).join("; ");
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "delete_file",
            agentName: ctx.agentName,
            status: "error",
            summary: "删除文件参数无效",
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }
      const target = normalizeProjectPath(parsed.data.path);
      if (target === "App.tsx" || target === "src/App.tsx") {
        const msg = "禁止删除入口文件 App.tsx";
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "delete_file",
            agentName: ctx.agentName,
            status: "error",
            summary: msg,
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }
      delete ctx.stagingFiles[target];
      return {
        ok: true,
        receipt: makeReceipt({
          toolName: "delete_file",
          agentName: ctx.agentName,
          status: "success",
          summary: `删除文件 ${target}`,
          startMs,
        }),
        resultForModel: { ok: true, deletedPath: target },
      };
    },
  },

  validate_build: {
    name: "validate_build",
    description: "对当前暂存工作区运行 TypeScript/JSX 编译与依赖导入预检，返回编译状态与详细错误。",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: (_rawArgs, ctx) => {
      const startMs = Date.now();
      const compileResult = compileProjectFiles(ctx.stagingFiles);
      if (!compileResult.ok) {
        const errText = compileResult.errors.map((e) => `${e.file}: ${e.message}`).join(" | ");
        return {
          ok: false,
          compileResult,
          receipt: makeReceipt({
            toolName: "validate_build",
            agentName: ctx.agentName,
            status: "error",
            summary: `构建预检发现 ${compileResult.errors.length} 个错误`,
            error: errText,
            startMs,
          }),
          resultForModel: {
            ok: false,
            errors: compileResult.errors,
            hint: "请立刻修正上述编译/依赖错误后重新调用 write_files。",
          },
        };
      }
      return {
        ok: true,
        compileResult,
        receipt: makeReceipt({
          toolName: "validate_build",
          agentName: ctx.agentName,
          status: "success",
          summary: `编译预检通过（入口 ${compileResult.entryFile}，共 ${Object.keys(compileResult.compiledModules).length} 个模块）`,
          startMs,
        }),
        resultForModel: {
          ok: true,
          entryFile: compileResult.entryFile,
          moduleCount: Object.keys(compileResult.compiledModules).length,
        },
      };
    },
  },

  emit_plan: {
    name: "emit_plan",
    description: "在 Plan 模式下输出结构化执行计划卡，等待用户审批后再实施代码写入。",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "计划标题" },
        summary: { type: "string", description: "总体实现思路与核心体验摘要" },
        sections: {
          type: "array",
          items: { type: "string" },
          description: "规划的页面区块或核心功能模块列表",
        },
        techNotes: {
          type: "array",
          items: { type: "string" },
          description: "关键文件拆分与交互/状态设计说明",
        },
      },
      required: ["title", "summary", "sections"],
      additionalProperties: false,
    },
    execute: (rawArgs, ctx) => {
      const startMs = Date.now();
      const parsed = EmitPlanInputSchema.safeParse(rawArgs);
      if (!parsed.success) {
        const msg = parsed.error.issues.map((i) => i.message).join("; ");
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "emit_plan",
            agentName: ctx.agentName,
            status: "error",
            summary: "计划卡片格式校验失败",
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }
      const plan: PlanCard = {
        id: `plan_${crypto.randomUUID().slice(0, 8)}`,
        title: parsed.data.title,
        summary: parsed.data.summary,
        sections: parsed.data.sections,
        techNotes: parsed.data.techNotes,
        status: "pending",
      };
      ctx.onPlanEmitted?.(plan);
      return {
        ok: true,
        plan,
        receipt: makeReceipt({
          toolName: "emit_plan",
          agentName: ctx.agentName,
          status: "success",
          summary: `生成执行计划「${plan.title}」（待确认）`,
          detail: `${plan.sections.length} 个模块`,
          startMs,
        }),
        resultForModel: { ok: true, planId: plan.id },
      };
    },
  },

  delegate_brief: {
    name: "delegate_brief",
    description: "Team Mode 下由 Mike 将需求转化为结构化 Brief 并派发给专家角色。",
    parameters: {
      type: "object",
      properties: {
        targetAgent: { type: "string", enum: ["Sarah", "Alex"] },
        brief: { type: "string", description: "给目标角色的清晰任务简报" },
        acceptanceCriteria: {
          type: "array",
          items: { type: "string" },
          description: "验收要点",
        },
      },
      required: ["targetAgent", "brief", "acceptanceCriteria"],
      additionalProperties: false,
    },
    execute: (rawArgs, ctx) => {
      const startMs = Date.now();
      const parsed = DelegateBriefInputSchema.safeParse(rawArgs);
      if (!parsed.success) {
        const msg = parsed.error.issues.map((i) => i.message).join("; ");
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "delegate_brief",
            agentName: ctx.agentName,
            status: "error",
            summary: "任务派发参数无效",
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }
      return {
        ok: true,
        receipt: makeReceipt({
          toolName: "delegate_brief",
          agentName: ctx.agentName,
          status: "success",
          summary: `派发任务给 @${parsed.data.targetAgent}`,
          detail: parsed.data.brief.slice(0, 140),
          startMs,
        }),
        resultForModel: { ok: true, delegatedTo: parsed.data.targetAgent },
      };
    },
  },

  ask_clarification: {
    name: "ask_clarification",
    description:
      "当用户需求高度模糊、缺少核心方向或存在重大产品形态分歧时，向用户弹出结构化单选/自定义问题卡片并暂停等待回复。需求清晰时切勿调用。",
    parameters: {
      type: "object",
      properties: {
        question: {
          type: "string",
          description: "清晰友好的一句话核心澄清问题，例如：请选择您想做的项目类型，并说明主要使用场景",
        },
        options: {
          type: "array",
          items: { type: "string" },
          description: "2-5 个具体明确的单选建议方向，例如：['网页应用', '互动小游戏', '数据看板', '作品集官网']",
        },
        allowCustom: {
          type: "boolean",
          description: "是否允许用户选择「其他」并自由补充说明，默认 true",
        },
        contextHint: {
          type: "string",
          description: "简短说明为什么需要澄清（可选）",
        },
      },
      required: ["question", "options"],
      additionalProperties: false,
    },
    execute: (rawArgs, ctx) => {
      const startMs = Date.now();
      const parsed = AskClarificationInputSchema.safeParse(rawArgs);
      if (!parsed.success) {
        const msg = parsed.error.issues.map((i) => i.message).join("; ");
        return {
          ok: false,
          receipt: makeReceipt({
            toolName: "ask_clarification",
            agentName: ctx.agentName,
            status: "error",
            summary: "澄清问题参数未通过 Schema 校验",
            error: msg,
            startMs,
          }),
          resultForModel: { ok: false, error: msg },
        };
      }
      const clarification: ClarificationCard = {
        id: `clr_${crypto.randomUUID().slice(0, 8)}`,
        question: parsed.data.question,
        options: parsed.data.options,
        allowCustom: parsed.data.allowCustom,
        contextHint: parsed.data.contextHint,
        status: "pending",
      };
      ctx.onClarificationEmitted?.(clarification);
      return {
        ok: true,
        clarification,
        receipt: makeReceipt({
          toolName: "ask_clarification",
          agentName: ctx.agentName,
          status: "success",
          summary: "需求存在不确定点，向用户发起澄清提问",
          detail: clarification.question,
          startMs,
        }),
        resultForModel: { ok: true, clarificationId: clarification.id },
      };
    },
  },
};

export function executeRegisteredTool(
  toolName: string,
  rawArgs: unknown,
  ctx: ToolExecutionContext
): ToolExecutionOutput {
  const tool = TOOL_REGISTRY[toolName];
  if (!tool) {
    return {
      ok: false,
      receipt: {
        id: `tr_${crypto.randomUUID().slice(0, 8)}`,
        toolName,
        agentName: ctx.agentName,
        status: "error",
        summary: `未知工具: ${toolName}`,
        error: `Tool "${toolName}" is not registered`,
        durationMs: 0,
      },
      resultForModel: { ok: false, error: `Unknown tool: ${toolName}` },
    };
  }
  return tool.execute(rawArgs, ctx);
}

export function getOpenAIToolDefinitions(toolNames: string[]) {
  return toolNames
    .map((name) => TOOL_REGISTRY[name])
    .filter((t): t is RegisteredTool => Boolean(t))
    .map((tool) => ({
      type: "function" as const,
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    }));
}
