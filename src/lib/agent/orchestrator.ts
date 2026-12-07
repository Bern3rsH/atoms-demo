import crypto from "node:crypto";
import {
  LLM_REQUEST_TIMEOUT_MS,
  MAX_BUILD_RETRIES,
  MAX_TOOL_STEPS,
  type AgentName,
  type ClarificationCard,
  type MessageEntity,
  type PlanCard,
  type ProjectFileMap,
  type RunRequest,
  type RunStatus,
  type ToolReceipt,
  type VersionEntity,
} from "./schemas";
import { isTerminalRunStatus, transitionRunStatus } from "./state-machine";
import { executeRegisteredTool, getOpenAIToolDefinitions } from "./tools";
import type { ProjectDetail, StorageAdapter } from "@/lib/db/types";
import { compileProjectFiles, findEntryFile, getThemePreset } from "@/lib/sandbox/compiler";

export type AgentStreamEvent =
  | { type: "run_started"; runId: string; status: RunStatus }
  | { type: "status"; runId: string; status: RunStatus; label: string }
  | { type: "agent_turn"; agentName: AgentName; agentRole: string }
  | { type: "step_receipt"; receipt: ToolReceipt }
  | { type: "agent_message"; message: MessageEntity }
  | { type: "version_created"; version: VersionEntity }
  | { type: "run_completed"; runId: string; status: RunStatus; activeVersionId: string | null }
  | { type: "run_error"; runId: string; message: string };

interface OpenAIMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
}

interface DeepSeekResponse {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }>;
    };
  }>;
  error?: { message?: string };
}

interface DeepSeekCallResult {
  message: NonNullable<NonNullable<DeepSeekResponse["choices"]>[number]["message"]>;
  finishReason: string | null;
}

export function parseToolArguments(
  rawArguments: string | undefined,
  finishReason?: string | null
): { ok: true; args: unknown } | { ok: false; error: string } {
  const text = (rawArguments ?? "").trim();
  if (!text) {
    return { ok: true, args: {} };
  }
  try {
    return { ok: true, args: JSON.parse(text) };
  } catch (err) {
    const parseMsg = err instanceof Error ? err.message : String(err);
    const truncated = finishReason === "length" || text.length > 4000;
    return {
      ok: false,
      error: truncated
        ? `工具参数 JSON 因单次输出过长被截断（${text.length} 字符，finish_reason=${finishReason ?? "unknown"}）。请改用 write_file 每次仅写入 1 个精简文件，分多次调用完成。`
        : `工具参数不是合法 JSON（${parseMsg}）。请重新严格按 JSON Schema 调用工具，大文件请拆分为多次 write_file。`,
    };
  }
}

function getDeepSeekConfig() {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  const baseUrl = (process.env.DEEPSEEK_BASE_URL?.trim() || "https://api.deepseek.com/v1").replace(
    /\/$/,
    ""
  );
  const model = process.env.DEEPSEEK_MODEL?.trim() || "deepseek-chat";
  return { apiKey, baseUrl, model };
}

async function callDeepSeekChat(params: {
  messages: OpenAIMessage[];
  tools?: ReturnType<typeof getOpenAIToolDefinitions>;
  toolChoice?: "auto" | { type: "function"; function: { name: string } };
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<DeepSeekCallResult> {
  const { apiKey, baseUrl, model } = getDeepSeekConfig();
  if (!apiKey) {
    throw new Error("服务端未配置 DEEPSEEK_API_KEY 环境变量，请在 .env.local 或 Vercel 环境变量中配置。");
  }

  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), LLM_REQUEST_TIMEOUT_MS);

  const onParentAbort = () => timeoutController.abort();
  params.signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const body: Record<string, unknown> = {
      model,
      messages: params.messages,
      temperature: params.temperature ?? 0.35,
      max_tokens: params.maxTokens ?? 8192,
    };
    if (params.tools && params.tools.length > 0) {
      body.tools = params.tools;
      body.tool_choice = params.toolChoice ?? "auto";
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: timeoutController.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`DeepSeek API 请求失败 (${res.status}): ${errText.slice(0, 300)}`);
    }

    const json = (await res.json()) as DeepSeekResponse;
    const choice = json.choices?.[0];
    const msg = choice?.message;
    if (!msg) {
      throw new Error(json.error?.message || "DeepSeek 返回空响应");
    }
    return { message: msg, finishReason: choice?.finish_reason ?? null };
  } catch (err) {
    if (params.signal?.aborted) {
      throw new Error("RUN_ABORTED");
    }
    if (timeoutController.signal.aborted) {
      throw new Error("模型请求超时（超过 55 秒），请重试或简化需求");
    }
    throw err;
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener("abort", onParentAbort);
  }
}

export function extractFallbackCodeBlock(content: string): { path: string; content: string } | null {
  const match = content.match(/```(?:tsx|jsx|typescript|ts)\s*\n([\s\S]*?)```/i);
  if (!match || !match[1]) return null;
  const code = match[1].trim();
  if (!code.includes("export default") && !code.includes("function App")) {
    return null;
  }
  return { path: "App.tsx", content: code };
}

function buildExistingFilesContext(files: ProjectFileMap): string {
  const entries = Object.entries(files);
  if (entries.length === 0) {
    return "当前是一个全新的空项目，尚未生成任何文件。";
  }
  const chunks: string[] = [`当前项目已有 ${entries.length} 个文件：`];
  let budget = 24000;
  for (const [filePath, content] of entries) {
    if (budget <= 0) {
      chunks.push(`- ${filePath}（内容较长，可通过 read_file 读取）`);
      continue;
    }
    const snippet = content.slice(0, budget);
    budget -= snippet.length;
    chunks.push(`\n### ${filePath}\n\`\`\`\n${snippet}\n\`\`\``);
  }
  return chunks.join("\n");
}

function buildVisualEditsPromptBlock(request: RunRequest): string {
  if (!request.visualEdits || request.visualEdits.length === 0) return "";
  const lines = [
    "\n\n【Visual Edit 精准元素修改清单（用户已在预览中点选并固定草稿，必须逐条精确落入源代码）】",
  ];
  request.visualEdits.forEach((draft, idx) => {
    lines.push(
      `${idx + 1}. 目标元素: <${draft.tagName}> | 选择器: ${draft.selector} | 当前类名: "${draft.className}" | 原文案: "${draft.currentText}"`
    );
    if (draft.newText !== undefined && draft.newText !== draft.currentText) {
      lines.push(`   - 将文案修改为: "${draft.newText}"`);
    }
    if (draft.styles && Object.keys(draft.styles).length > 0) {
      lines.push(`   - 样式调整: ${JSON.stringify(draft.styles)}`);
    }
    if (draft.instruction?.trim()) {
      lines.push(`   - 额外修改要求: ${draft.instruction.trim()}`);
    }
  });
  return lines.join("\n");
}

const ALEX_SYSTEM_PROMPT = `你是 Atoms 平台的首席全栈工程师 Alex。你的任务是通过调用工具为用户构建或增量修改可立即在浏览器沙箱运行的高质量 React + TypeScript + Tailwind CSS 网页应用。

严格工程与运行时约束（违反将导致构建失败）：
1. 入口文件必须是 \`App.tsx\`，且必须使用 \`export default function App() { ... }\` 导出根组件。
2. 仅允许使用以下内置依赖包：\`react\`、\`react-dom\`、\`lucide-react\`，以及项目内部相对路径模块（如 \`./components/Header\`、\`./utils/helpers\`、\`./styles.css\`）。严禁导入任何其他第三方 npm 包（禁止 axios、recharts、framer-motion、dayjs、antd 等）。图表请用纯 SVG 或 CSS 实现。
3. 所有代码必须完整、可直接编译运行，严禁使用 \`// ... 其余代码省略\` 或占位注释。
4. 视觉设计要达到现代产品级水准：信息层级清晰、留白克制、交互真实可用（表单、筛选、弹窗、状态切换、模拟数据全部真实运作，不做死页面），默认支持响应式布局。
5. 修改已有项目时，请保留用户未要求删除的既有功能，按需增量修改并写回完整文件内容。
6. 写入策略（关键，兼顾速度与防截断）：
   - 当前项目文件清单与源码已在用户消息中完整给出，**切勿先调用 \`list_files\` 浪费轮次**，直接开始写入代码。
   - **严禁输出超长单文件（每个文件严格控制在 240 行 / 10000 字符以内，避免 JSON 参数截断）**。
   - 新建应用推荐 1–2 个精炼文件完成（例如先写 \`data.ts\` 放静态文案/数据，最后写 \`App.tsx\` 集成主界面与全部交互；简单应用直接 1 个 \`App.tsx\`）。
   - **必须最后写入入口文件 \`App.tsx\`**；只要尚未写入 \`App.tsx\`，构建预检不会结束，写入 \`App.tsx\` 后服务端会自动完成构建预检与发布。
7. 主动澄清机制（\`ask_clarification\`）：
   - 仅当用户的输入极其模糊、缺少最基本的应用方向（例如只输入数字、单词、如「11」「做个网站」「帮我做个工具」等），或存在明显且关键的功能方向分歧导致没把握时，优先调用 \`ask_clarification\` 给出 3-4 个具体方向选项询问用户并暂停等待回答（不要同时写文件）。
   - 如果用户已经描述了清晰的应用主题与基本功能，**不要多余提问**，直接开始编写代码。`;

const MIKE_SYSTEM_PROMPT = `你是 Atoms 平台的团队负责人 Mike（Team Leader）。
请用精炼的中文（150-220 字内，切勿冗长）将用户需求转化为可执行简报（目标用户 + 3-4 个核心模块 + 关键交互），调用 \`delegate_brief\` 工具派发给 Sarah（验收要点 3 条即可）。`;

const PLAN_SYSTEM_PROMPT = `你是 Atoms 平台的架构师与规划负责人 Mike。当前处于 Plan 模式（只规划，不写代码）。
请基于用户需求和当前项目状态，调用 \`emit_plan\` 工具输出一份结构清晰、可落地的执行计划卡，等待用户审批。不要输出大段源码。`;

export interface RunOrchestratorOptions {
  storage: StorageAdapter;
  detail: ProjectDetail;
  request: RunRequest;
  runId: string;
  signal?: AbortSignal;
  emit: (event: AgentStreamEvent) => void;
}

export async function executeAgentRun(opts: RunOrchestratorOptions): Promise<void> {
  const { storage, detail, request, runId, signal, emit } = opts;
  const project = detail.project;
  const theme = getThemePreset(project.themeId);

  const statusRef: { current: RunStatus } = { current: "queued" };
  const setStatus = async (next: RunStatus, label: string, errMsg?: string | null) => {
    statusRef.current = transitionRunStatus(statusRef.current, next);
    await storage.updateRunStatus(runId, statusRef.current, errMsg);
    emit({ type: "status", runId, status: statusRef.current, label });
  };

  emit({ type: "run_started", runId, status: statusRef.current });

  const activeVersion = detail.versions.find((v) => v.id === project.activeVersionId) ?? null;
  const stagingFiles: ProjectFileMap = activeVersion ? { ...activeVersion.files } : {};

  // Record user message unless this is an approval continuation that already has one
  const userMessageText =
    request.resolveError
      ? `请修复当前应用的构建/运行错误：\n${request.resolveError}`
      : request.visualEdits && request.visualEdits.length > 0
        ? `${request.prompt}（包含 ${request.visualEdits.length} 条 Visual Edit 元素修改草稿）`
        : request.prompt;

  await storage.createMessage({
    projectId: project.id,
    runId,
    role: "user",
    content: userMessageText,
  });

  if (request.approvedPlanId) {
    await storage.updateMessagePlanStatus(project.id, request.approvedPlanId, "approved");
  }
  if (request.clarificationId) {
    const hasAnswer = Boolean(request.clarificationAnswer?.trim());
    await storage.updateMessageClarificationStatus(
      project.id,
      request.clarificationId,
      hasAnswer ? "answered" : "skipped",
      hasAnswer ? request.clarificationAnswer?.trim() : undefined
    );
  }

  try {
    // 1. PLAN MODE (Human-in-the-loop approval gate)
    if (request.workflowMode === "plan" && !request.approvedPlanId) {
      await setStatus("planning", "Mike 正在制定执行计划...");
      emit({ type: "agent_turn", agentName: "Mike", agentRole: "团队负责人" });

      const planReceipts: ToolReceipt[] = [];
      let emittedPlan: PlanCard | null = null;

      const { message: reply, finishReason: planFinish } = await callDeepSeekChat({
        messages: [
          { role: "system", content: PLAN_SYSTEM_PROMPT },
          {
            role: "user",
            content: `项目主题：${theme.name}\n${buildExistingFilesContext(stagingFiles)}\n\n用户需求：${request.prompt}`,
          },
        ],
        tools: getOpenAIToolDefinitions(["emit_plan"]),
        toolChoice: { type: "function", function: { name: "emit_plan" } },
        signal,
      });

      const toolCall = reply.tool_calls?.[0];
      if (toolCall) {
        const parsedCall = parseToolArguments(toolCall.function.arguments, planFinish);
        if (parsedCall.ok) {
          const out = executeRegisteredTool(toolCall.function.name, parsedCall.args, {
            agentName: "Mike",
            stagingFiles,
            allowMutations: false,
            onPlanEmitted: (p) => {
              emittedPlan = p;
            },
          });
          planReceipts.push(out.receipt);
          emit({ type: "step_receipt", receipt: out.receipt });
        }
      }

      if (!emittedPlan) {
        emittedPlan = {
          id: `plan_${crypto.randomUUID().slice(0, 8)}`,
          title: `${project.title} 执行方案`,
          summary: reply.content?.trim() || `根据你的需求规划可交互 Web 应用：${request.prompt.slice(0, 120)}`,
          sections: ["核心页面布局与导航", "交互业务功能模块", "状态管理与视觉细节优化"],
          techNotes: ["入口 App.tsx + 模块化组件拆分", "纯前端响应式 Tailwind UI + 沙箱编译校验"],
          status: "pending",
        };
      }

      await setStatus("awaiting_approval", "等待确认执行计划");
      const msg = await storage.createMessage({
        projectId: project.id,
        runId,
        role: "agent",
        agentName: "Mike",
        agentRole: "团队负责人",
        content: `已根据你的需求起草了执行计划 **「${emittedPlan.title}」**。确认后将交由工程师 Alex 写入代码并实时渲染预览。`,
        steps: planReceipts,
        plan: emittedPlan,
      });
      emit({ type: "agent_message", message: msg });
      emit({
        type: "run_completed",
        runId,
        status: statusRef.current,
        activeVersionId: project.activeVersionId,
      });
      return;
    }

    // 2. TEAM MODE (Mike -> Sarah -> Alex multi-agent handoff)
    let teamBriefForAlex = "";
    if (request.agentMode === "team" && !request.resolveError) {
      await setStatus("planning", "Mike 正在拆解需求并制定 Brief...");
      emit({ type: "agent_turn", agentName: "Mike", agentRole: "团队负责人" });

      const mikeReceipts: ToolReceipt[] = [];
      const { message: mikeReply, finishReason: mikeFinish } = await callDeepSeekChat({
        messages: [
          { role: "system", content: MIKE_SYSTEM_PROMPT },
          {
            role: "user",
            content: `当前项目：${project.title}\n风格主题：${theme.name}\n用户需求：${request.prompt}${buildVisualEditsPromptBlock(request)}`,
          },
        ],
        tools: getOpenAIToolDefinitions(["delegate_brief"]),
        toolChoice: { type: "function", function: { name: "delegate_brief" } },
        maxTokens: 900,
        signal,
      });

      let briefText = mikeReply.content?.trim() || "";
      let criteria: string[] = [];
      const mikeCall = mikeReply.tool_calls?.[0];
      if (mikeCall) {
        const parsedCall = parseToolArguments(mikeCall.function.arguments, mikeFinish);
        if (parsedCall.ok) {
          const parsed = parsedCall.args as {
            brief?: string;
            acceptanceCriteria?: string[];
          };
          const out = executeRegisteredTool(mikeCall.function.name, parsed, {
            agentName: "Mike",
            stagingFiles,
            allowMutations: false,
          });
          mikeReceipts.push(out.receipt);
          emit({ type: "step_receipt", receipt: out.receipt });
          if (parsed.brief) briefText = parsed.brief;
          if (Array.isArray(parsed.acceptanceCriteria)) criteria = parsed.acceptanceCriteria;
        }
      }

      const mikeContent = [
        briefText || `已分析需求「${request.prompt.slice(0, 80)}」，整理开发简报并交接团队执行。`,
        criteria.length > 0
          ? `\n**验收要点：**\n${criteria.map((c, i) => `${i + 1}. ${c}`).join("\n")}`
          : "",
        `\n@Sarah 请基于简报补齐页面信息架构与关键交互设计，随后交由 @Alex 编码落地。`,
      ]
        .filter(Boolean)
        .join("\n");

      const mikeMsg = await storage.createMessage({
        projectId: project.id,
        runId,
        role: "agent",
        agentName: "Mike",
        agentRole: "团队负责人",
        content: mikeContent,
        steps: mikeReceipts,
      });
      emit({ type: "agent_message", message: mikeMsg });

      if (signal?.aborted) throw new Error("RUN_ABORTED");

      // Sarah (Product & UX Designer)
      emit({ type: "agent_turn", agentName: "Sarah", agentRole: "产品与交互设计师" });
      const sarahStart = Date.now();
      const { message: sarahReply } = await callDeepSeekChat({
        messages: [
          {
            role: "system",
            content:
              "你是 Atoms 平台的产品与交互设计师 Sarah。根据 Mike 的 Brief，用 100-160 字精炼中文输出页面区块顺序与核心交互要点，最后 @Alex 开始编码实现。不要写代码。",
          },
          {
            role: "user",
            content: `Mike 简报：\n${mikeContent}\n\n当前主题风格：${theme.name}（${theme.description}）`,
          },
        ],
        temperature: 0.4,
        maxTokens: 550,
        signal,
      });
      const sarahReceipt: ToolReceipt = {
        id: `tr_${crypto.randomUUID().slice(0, 8)}`,
        toolName: "design_spec",
        agentName: "Sarah",
        status: "success",
        summary: "输出页面结构与交互规格",
        durationMs: Math.max(0, Date.now() - sarahStart),
      };
      emit({ type: "step_receipt", receipt: sarahReceipt });
      const sarahContent =
        sarahReply.content?.trim() ||
        "已完成页面信息架构、交互状态流转与暗色高对比视觉规范设计。@Alex 请按此规格编写多文件 React 代码。";
      const sarahMsg = await storage.createMessage({
        projectId: project.id,
        runId,
        role: "agent",
        agentName: "Sarah",
        agentRole: "产品与交互设计师",
        content: sarahContent,
        steps: [sarahReceipt],
      });
      emit({ type: "agent_message", message: sarahMsg });

      teamBriefForAlex = `\n\n【团队协同上下文】\nMike 需求简报：\n${mikeContent}\n\nSarah 交互设计：\n${sarahContent}`;
    }

    if (signal?.aborted) throw new Error("RUN_ABORTED");

    // 3. ALEX EXECUTION + VALIDATION LOOP
    await setStatus("executing", "Alex 正在编写与组装应用代码...");
    emit({ type: "agent_turn", agentName: "Alex", agentRole: "工程师" });

    const alexReceipts: ToolReceipt[] = [];
    let versionMeta: { label: string; summary: string } | null = null;
    let filesWritten = false;
    let buildRetries = 0;

    const recentHistory = detail.messages
      .slice(-6)
      .map((m) => `${m.role === "user" ? "用户" : m.agentName ?? "Alex"}: ${m.content.slice(0, 300)}`)
      .join("\n");

    const userTaskPrompt = [
      `项目名称：${project.title}`,
      `主题预设：${theme.name}（${theme.description}）`,
      recentHistory ? `近期对话背景：\n${recentHistory}` : "",
      buildExistingFilesContext(stagingFiles),
      teamBriefForAlex,
      request.resolveError
        ? `\n【需要紧急修复的构建/运行报错】\n${request.resolveError}\n请精准定位原因，通过 write_files 修复相关文件并调用 validate_build 验证通过。`
        : `\n【本次用户需求】\n${request.prompt}`,
      buildVisualEditsPromptBlock(request),
    ]
      .filter(Boolean)
      .join("\n\n");

    const conversation: OpenAIMessage[] = [
      { role: "system", content: ALEX_SYSTEM_PROMPT },
      { role: "user", content: userTaskPrompt },
    ];

    const canAskClarification =
      !request.skipClarification &&
      !request.clarificationId &&
      !request.approvedPlanId &&
      !request.resolveError &&
      !(request.visualEdits && request.visualEdits.length > 0);

    const alexToolNames = [
      "list_files",
      "read_file",
      "write_file",
      "write_files",
      "delete_file",
      "validate_build",
      ...(canAskClarification ? ["ask_clarification"] : []),
    ];
    const alexTools = getOpenAIToolDefinitions(alexToolNames);

    let finalNarrative = "";
    let emittedClarification: ClarificationCard | null = null;

    for (let step = 0; step < MAX_TOOL_STEPS; step++) {
      if (signal?.aborted) throw new Error("RUN_ABORTED");

      const { message: reply, finishReason } = await callDeepSeekChat({
        messages: conversation,
        tools: alexTools,
        toolChoice: "auto",
        temperature: 0.25,
        signal,
      });

      const toolCalls = reply.tool_calls ?? [];

      if (toolCalls.length === 0) {
        // Fallback: if model output code block instead of calling write_file(s)
        if (!filesWritten && reply.content) {
          const fallback = extractFallbackCodeBlock(reply.content);
          if (fallback) {
            const out = executeRegisteredTool(
              "write_files",
              {
                files: [fallback],
                versionLabel: request.prompt.slice(0, 16) || "更新应用",
                summary: "通过源码提取写入 App.tsx",
              },
              { agentName: "Alex", stagingFiles, allowMutations: true }
            );
            alexReceipts.push(out.receipt);
            emit({ type: "step_receipt", receipt: out.receipt });
            if (out.ok) {
              filesWritten = true;
              versionMeta = out.versionMeta ?? versionMeta;
            }
          }
        }
        finalNarrative = reply.content?.trim() || finalNarrative;
        break;
      }

      conversation.push({
        role: "assistant",
        content: reply.content ?? null,
        tool_calls: toolCalls,
      });

      let validatedInThisStep = false;
      let wroteRootEntryInThisStep = false;

      for (const tc of toolCalls) {
        if (signal?.aborted) throw new Error("RUN_ABORTED");
        const parsedCall = parseToolArguments(tc.function.arguments, finishReason);
        if (!parsedCall.ok) {
          const parseReceipt: ToolReceipt = {
            id: `tr_${crypto.randomUUID().slice(0, 8)}`,
            toolName: tc.function.name,
            agentName: "Alex",
            status: "error",
            summary: "单次工具输出截断，正在拆分为逐文件写入",
            error: parsedCall.error,
            durationMs: 0,
          };
          alexReceipts.push(parseReceipt);
          emit({ type: "step_receipt", receipt: parseReceipt });
          conversation.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify({ ok: false, error: parsedCall.error }),
          });
          continue;
        }

        const out = executeRegisteredTool(tc.function.name, parsedCall.args, {
          agentName: "Alex",
          stagingFiles,
          allowMutations: true,
          onClarificationEmitted: (clr) => {
            emittedClarification = clr;
          },
        });

        alexReceipts.push(out.receipt);
        emit({ type: "step_receipt", receipt: out.receipt });

        if (tc.function.name === "ask_clarification" && out.ok && out.clarification) {
          emittedClarification = out.clarification;
          break;
        }

        if ((tc.function.name === "write_files" || tc.function.name === "write_file") && out.ok) {
          filesWritten = true;
          versionMeta = out.versionMeta ?? versionMeta;
          const entry = findEntryFile(stagingFiles);
          const writtenPaths = Array.isArray(out.resultForModel.writtenPaths)
            ? (out.resultForModel.writtenPaths as string[])
            : [];
          if (entry && writtenPaths.includes(entry)) {
            wroteRootEntryInThisStep = true;
          }
        }
        if (tc.function.name === "validate_build") {
          validatedInThisStep = out.ok;
        }

        conversation.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(out.resultForModel),
        });
      }

      // Pause run cleanly if Alex requested user clarification before mutating files
      if (emittedClarification && !filesWritten) {
        await setStatus("awaiting_approval", "等待你确认需求方向...");
        const clrCard: ClarificationCard = emittedClarification;
        const clrMsg = await storage.createMessage({
          projectId: project.id,
          runId,
          role: "agent",
          agentName: "Alex",
          agentRole: "工程师",
          content:
            clrCard.contextHint?.trim() ||
            "在开始写代码前，有 1 个关键方向想先和你确认，以确保做出来符合你的预期：",
          steps: alexReceipts,
          clarification: clrCard,
        });
        emit({ type: "agent_message", message: clrMsg });
        emit({
          type: "run_completed",
          runId,
          status: statusRef.current,
          activeVersionId: project.activeVersionId,
        });
        return;
      }

      // Fast-path exit: exit early only when Alex explicitly validated the build, OR when
      // Alex wrote the root entry file (App.tsx) in this step on a normal build and everything compiles.
      // Never break early during Resolve or right after writing an auxiliary helper file like storage.ts.
      const hasRootEntry = Boolean(findEntryFile(stagingFiles));
      const canFastExit =
        validatedInThisStep ||
        (wroteRootEntryInThisStep && !request.resolveError && compileProjectFiles(stagingFiles).ok);
      if (filesWritten && hasRootEntry && canFastExit) {
        finalNarrative =
          versionMeta?.summary ||
          `已完成「${versionMeta?.label ?? "应用更新"}」的代码编写并通过构建预检。`;
        break;
      }
    }

    if (signal?.aborted) throw new Error("RUN_ABORTED");

    // 4. AUTOMATIC SERVER BUILD VALIDATION & SELF-HEAL RETRY GATE
    let savedVersion: VersionEntity | null = null;
    if (filesWritten) {
      await setStatus("validating", "正在运行构建预检（TypeScript/JSX & 依赖校验）...");
      let check = executeRegisteredTool(
        "validate_build",
        {},
        { agentName: "Alex", stagingFiles, allowMutations: true }
      );
      alexReceipts.push(check.receipt);
      emit({ type: "step_receipt", receipt: check.receipt });

      while (!check.ok && buildRetries < MAX_BUILD_RETRIES) {
        if (signal?.aborted) throw new Error("RUN_ABORTED");
        buildRetries += 1;
        await setStatus(
          "executing",
          `构建预检未通过，Alex 正在自动修复（第 ${buildRetries}/${MAX_BUILD_RETRIES} 次）...`
        );

        conversation.push({
          role: "user",
          content: `服务端 validate_build 预检失败，错误如下：\n${JSON.stringify(check.resultForModel)}\n请立刻调用 write_files 修复所有问题，不要遗漏任何引用文件或不支持的外部包。`,
        });

        const { message: fixReply, finishReason: fixFinish } = await callDeepSeekChat({
          messages: conversation,
          tools: getOpenAIToolDefinitions(["write_file", "write_files", "read_file"]),
          toolChoice: "auto",
          temperature: 0.15,
          signal,
        });

        const fixCalls = fixReply.tool_calls ?? [];
        if (fixCalls.length > 0) {
          conversation.push({
            role: "assistant",
            content: fixReply.content ?? null,
            tool_calls: fixCalls,
          });
          for (const tc of fixCalls) {
            const parsedCall = parseToolArguments(tc.function.arguments, fixFinish);
            if (!parsedCall.ok) {
              const parseReceipt: ToolReceipt = {
                id: `tr_${crypto.randomUUID().slice(0, 8)}`,
                toolName: tc.function.name,
                agentName: "Alex",
                status: "error",
                summary: "修复写入参数截断，要求改用 write_file 单文件写入",
                error: parsedCall.error,
                durationMs: 0,
              };
              alexReceipts.push(parseReceipt);
              emit({ type: "step_receipt", receipt: parseReceipt });
              conversation.push({
                role: "tool",
                tool_call_id: tc.id,
                content: JSON.stringify({ ok: false, error: parsedCall.error }),
              });
              continue;
            }
            const fixOut = executeRegisteredTool(tc.function.name, parsedCall.args, {
              agentName: "Alex",
              stagingFiles,
              allowMutations: true,
            });
            alexReceipts.push(fixOut.receipt);
            emit({ type: "step_receipt", receipt: fixOut.receipt });
            if (fixOut.versionMeta) versionMeta = fixOut.versionMeta;
            conversation.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify(fixOut.resultForModel),
            });
          }
        }

        await setStatus("validating", "重新运行构建预检...");
        check = executeRegisteredTool(
          "validate_build",
          {},
          { agentName: "Alex", stagingFiles, allowMutations: true }
        );
        alexReceipts.push(check.receipt);
        emit({ type: "step_receipt", receipt: check.receipt });
      }

      if (!check.ok) {
        const failErr = check.receipt.error ?? "构建预检未通过";
        await setStatus("failed", "构建预检失败", failErr);
        const failMsg = await storage.createMessage({
          projectId: project.id,
          runId,
          role: "agent",
          agentName: "Alex",
          agentRole: "工程师",
          content: `自动修复 ${MAX_BUILD_RETRIES} 次后仍存在构建错误，未覆盖当前可用版本：\n\`${failErr}\`\n你可以继续补充说明或重试生成。`,
          steps: alexReceipts,
        });
        emit({ type: "agent_message", message: failMsg });
        emit({ type: "run_error", runId, message: failErr });
        return;
      }

      // Build passed -> commit atomic new Version!
      const label =
        versionMeta?.label ||
        (request.resolveError
          ? "自动修复报错"
          : request.visualEdits?.length
            ? "Visual Edit 样式与文案更新"
            : request.prompt.slice(0, 18));
      const summary = versionMeta?.summary || finalNarrative || "已完成代码生成并通过预检";

      savedVersion = await storage.createVersion({
        projectId: project.id,
        label,
        summary,
        files: stagingFiles,
        parentVersionId: project.activeVersionId,
      });

      // Auto-rename untitled project on first version
      if (detail.versions.length === 0 && (project.title === "未命名项目" || project.title === "新应用")) {
        await storage.updateProject(project.id, { title: label });
      }

      emit({ type: "version_created", version: savedVersion });
    } else {
      // Pure Q&A reply without code changes -> transition executing -> validating -> completed
      await setStatus("validating", "整理回复结果...");
    }

    const closingMessage = await storage.createMessage({
      projectId: project.id,
      runId,
      role: "agent",
      agentName: "Alex",
      agentRole: "工程师",
      content:
        finalNarrative ||
        (savedVersion
          ? `已完成 **Version ${savedVersion.versionNumber}：${savedVersion.label}**，所有文件已通过 TypeScript/JSX 编译预检，你可以在右侧 Preview 直接交互体验。`
          : "已收到你的消息，如有需要请描述想要新增或修改的具体功能。"),
      steps: alexReceipts,
      versionId: savedVersion?.id ?? null,
      versionNumber: savedVersion?.versionNumber ?? null,
      versionLabel: savedVersion?.label ?? null,
    });
    emit({ type: "agent_message", message: closingMessage });

    await setStatus("completed", "任务已完成");
    emit({
      type: "run_completed",
      runId,
      status: "completed",
      activeVersionId: savedVersion?.id ?? project.activeVersionId,
    });
  } catch (err) {
    const isAborted =
      signal?.aborted || (err instanceof Error && err.message === "RUN_ABORTED");
    if (isAborted) {
      if (!isTerminalRunStatus(statusRef.current)) {
        await storage.updateRunStatus(runId, "cancelled", "用户主动停止生成");
      }
      const cancelMsg = await storage.createMessage({
        projectId: project.id,
        runId,
        role: "agent",
        agentName: "Alex",
        agentRole: "工程师",
        content: "已停止本次生成。当前工作区版本保持完整，你可以随时补充说明继续。",
      });
      emit({ type: "agent_message", message: cancelMsg });
      emit({
        type: "run_completed",
        runId,
        status: "cancelled",
        activeVersionId: project.activeVersionId,
      });
      return;
    }

    const message = err instanceof Error ? err.message : "未知服务端错误";
    if (!isTerminalRunStatus(statusRef.current)) {
      await storage.updateRunStatus(runId, "failed", message);
    }
    const errMsg = await storage.createMessage({
      projectId: project.id,
      runId,
      role: "agent",
      agentName: "Alex",
      agentRole: "工程师",
      content: `执行过程中遇到异常：${message}`,
    });
    emit({ type: "agent_message", message: errMsg });
    emit({ type: "run_error", runId, message });
  }
}
