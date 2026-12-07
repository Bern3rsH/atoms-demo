"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Loader2,
  MousePointerClick,
  Plus,
  Square,
  Users,
  XCircle,
} from "lucide-react";
import type {
  AgentMode,
  AgentName,
  ClarificationCard,
  MessageEntity,
  PlanCard,
  ToolReceipt,
  VisualEditDraft,
  WorkflowMode,
} from "@/lib/agent/schemas";
import { AgentAvatar } from "@/components/shared/AtomsLogo";

const IME_COMPOSING_KEY_CODE = 229;

interface ChatPanelProps {
  messages: MessageEntity[];
  activeVersionId: string | null;
  isRunning: boolean;
  liveStatusLabel: string;
  liveAgent: { name: AgentName; role: string } | null;
  liveReceipts: ToolReceipt[];
  agentMode: AgentMode;
  workflowMode: WorkflowMode;
  pinnedEdits: VisualEditDraft[];
  highlightMessageId: string | null;
  onChangeAgentMode: (mode: AgentMode) => void;
  onChangeWorkflowMode: (mode: WorkflowMode) => void;
  onSendPrompt: (prompt: string) => void;
  onStopRun: () => void;
  onApprovePlan: (plan: PlanCard) => void;
  onDeclinePlan: (plan: PlanCard) => void;
  onAnswerClarification: (card: ClarificationCard, answer: string, skipped: boolean) => void;
  onSelectVersion: (versionId: string) => void;
  onClearPinnedEdits: () => void;
}

function FormattedMessageText({ text }: { text: string }) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <div className="text-xs text-zinc-200 whitespace-pre-wrap leading-relaxed">
      {tokens.map((tok, i) => {
        if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
          return (
            <strong key={i} className="font-semibold text-white">
              {tok.slice(2, -2)}
            </strong>
          );
        }
        if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
          return (
            <code
              key={i}
              className="px-1 py-0.5 rounded bg-atoms-bg border border-atoms-border font-mono text-[11px] text-blue-300"
            >
              {tok.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={i}>{tok}</React.Fragment>;
      })}
    </div>
  );
}

function ClarificationQuestionCard({
  card,
  disabled,
  onSubmit,
}: {
  card: ClarificationCard;
  disabled: boolean;
  onSubmit: (answer: string, skipped: boolean) => void;
}) {
  const [selected, setSelected] = useState<string>(card.selectedAnswer ?? card.options[0] ?? "");
  const [useCustom, setUseCustom] = useState(false);
  const [customText, setCustomText] = useState("");
  const isPending = card.status === "pending";

  const handleConfirm = () => {
    const finalAnswer = useCustom ? customText.trim() : selected;
    if (!finalAnswer) return;
    onSubmit(finalAnswer, false);
  };

  return (
    <div className="rounded-xl bg-atoms-surface border border-atoms-border overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-atoms-border flex items-center justify-between text-xs">
        <span className="font-medium text-zinc-200">问题</span>
        {card.status !== "pending" && (
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
              card.status === "answered"
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-zinc-700/60 text-zinc-400"
            }`}
          >
            {card.status === "answered" ? `已选：${card.selectedAnswer ?? "已回复"}` : "已跳过"}
          </span>
        )}
      </div>

      <div className="p-3.5 space-y-3 text-xs">
        <div className="text-zinc-100 leading-relaxed">
          <span className="font-medium">{card.question}</span>
          <span className="text-atoms-subtle ml-1">(单项选择)</span>
        </div>

        <div className="space-y-2">
          {card.options.map((opt) => {
            const active = !useCustom && selected === opt;
            return (
              <label
                key={opt}
                className={`flex items-center gap-2.5 cursor-pointer select-none ${
                  !isPending ? "opacity-75 pointer-events-none" : ""
                }`}
              >
                <input
                  type="radio"
                  name={`clr-${card.id}`}
                  checked={active}
                  disabled={!isPending || disabled}
                  onChange={() => {
                    setUseCustom(false);
                    setSelected(opt);
                  }}
                  className="accent-[#4f7cff]"
                />
                <span className={active ? "text-white font-medium" : "text-zinc-300"}>{opt}</span>
              </label>
            );
          })}

          {card.allowCustom && (
            <div
              className={`flex items-center gap-2.5 ${
                !isPending ? "opacity-75 pointer-events-none" : ""
              }`}
            >
              <input
                type="radio"
                name={`clr-${card.id}`}
                checked={useCustom}
                disabled={!isPending || disabled}
                onChange={() => setUseCustom(true)}
                className="accent-[#4f7cff]"
              />
              <input
                type="text"
                value={customText}
                disabled={!isPending || disabled}
                onFocus={() => setUseCustom(true)}
                onChange={(e) => {
                  setUseCustom(true);
                  setCustomText(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== IME_COMPOSING_KEY_CODE
                  ) {
                    e.preventDefault();
                    handleConfirm();
                  }
                }}
                placeholder="其他（自定义补充需求方向）"
                className="flex-1 rounded-lg bg-atoms-bg border border-atoms-border px-2.5 py-1.5 text-xs text-white placeholder:text-atoms-subtle focus:outline-none focus:border-atoms-accent"
              />
            </div>
          )}
        </div>

        {isPending && (
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-atoms-border">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSubmit("", true)}
              className="px-3 py-1.5 rounded-lg hover:bg-atoms-elevated text-xs text-atoms-muted hover:text-white transition"
            >
              全部跳过
            </button>
            <button
              type="button"
              disabled={disabled || (useCustom && !customText.trim())}
              onClick={handleConfirm}
              className="px-3.5 py-1.5 rounded-lg bg-atoms-accent hover:bg-atoms-accentHover disabled:opacity-40 text-white text-xs font-medium transition"
            >
              确认并继续
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ActivityStepsCard({
  steps,
  defaultOpen = false,
}: {
  steps: ToolReceipt[];
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (steps.length === 0) return null;

  return (
    <div className="rounded-xl bg-atoms-bg/80 border border-atoms-border overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-atoms-muted hover:text-white transition"
      >
        <span className="flex items-center gap-1.5 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          已处理 {steps.length} 步
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="border-t border-atoms-border/80 px-3 py-2 space-y-1.5">
          {steps.map((s) => (
            <div key={s.id} className="flex items-start gap-2 text-[11px]">
              {s.status === "error" ? (
                <XCircle className="w-3.5 h-3.5 text-rose-400 mt-0.5 shrink-0" />
              ) : s.status === "running" ? (
                <Loader2 className="w-3.5 h-3.5 text-atoms-accent animate-spin mt-0.5 shrink-0" />
              ) : (
                <Check className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-200 font-medium truncate">{s.summary}</span>
                  <span className="text-[10px] font-mono text-atoms-subtle shrink-0">
                    {s.toolName}
                    {typeof s.durationMs === "number" ? ` · ${s.durationMs}ms` : ""}
                  </span>
                </div>
                {s.detail && <div className="text-atoms-subtle truncate mt-0.5">{s.detail}</div>}
                {s.error && <div className="text-rose-400 break-words mt-0.5">{s.error}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChatPanel({
  messages,
  activeVersionId,
  isRunning,
  liveStatusLabel,
  liveAgent,
  liveReceipts,
  agentMode,
  workflowMode,
  pinnedEdits,
  highlightMessageId,
  onChangeAgentMode,
  onChangeWorkflowMode,
  onSendPrompt,
  onStopRun,
  onApprovePlan,
  onDeclinePlan,
  onAnswerClarification,
  onSelectVersion,
  onClearPinnedEdits,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [showWorkflow, setShowWorkflow] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, liveReceipts.length, isRunning]);

  useEffect(() => {
    if (!highlightMessageId) return;
    const node = document.getElementById(`msg-${highlightMessageId}`);
    if (node) {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightMessageId]);

  const handleSubmit = () => {
    if (isRunning) return;
    const trimmed = input.trim();
    if (!trimmed && pinnedEdits.length === 0) return;
    onSendPrompt(trimmed || "请按我固定的 Visual Edit 草稿精确修改对应元素");
    setInput("");
  };

  return (
    <div className="h-full flex flex-col bg-atoms-sidebar border-r border-atoms-border">
      {/* Message List */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {messages.length === 0 && !isRunning && (
          <div className="py-12 text-center space-y-2">
            <div className="w-10 h-10 rounded-full bg-atoms-accent/15 border border-atoms-accent/40 text-blue-300 font-bold flex items-center justify-center mx-auto">
              A
            </div>
            <div className="text-sm font-medium text-white">Alex 已就绪</div>
            <p className="text-xs text-atoms-muted max-w-xs mx-auto">
              在下方描述你想创建或修改的网页功能，支持开启 Team Mode 让 Mike / Sarah / Alex 协同交付。
            </p>
          </div>
        )}

        {messages.map((msg) => {
          const isHighlighted = highlightMessageId === msg.id;
          if (msg.role === "user") {
            return (
              <div
                key={msg.id}
                id={`msg-${msg.id}`}
                className={`flex justify-end transition ${isHighlighted ? "ring-2 ring-atoms-accent rounded-2xl" : ""}`}
              >
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-atoms-elevated border border-atoms-border px-3.5 py-2.5 text-xs text-zinc-100 whitespace-pre-wrap leading-relaxed">
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              id={`msg-${msg.id}`}
              className={`space-y-2.5 transition ${isHighlighted ? "ring-2 ring-atoms-accent rounded-xl p-1" : ""}`}
            >
              <div className="flex items-center gap-2">
                <AgentAvatar name={msg.agentName} />
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold text-white">{msg.agentName ?? "Alex"}</span>
                  <span className="text-[11px] text-atoms-subtle">{msg.agentRole ?? "工程师"}</span>
                  <span className="text-[10px] text-atoms-subtle" suppressHydrationWarning>
                    {new Date(msg.createdAt).toLocaleTimeString("zh-CN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              </div>

              <div className="pl-9 space-y-2.5">
                {msg.steps.length > 0 && <ActivityStepsCard steps={msg.steps} />}

                <FormattedMessageText text={msg.content} />

                {/* Plan Card (Human-in-the-loop) */}
                {msg.plan && (
                  <div className="rounded-xl bg-atoms-surface border border-atoms-border p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{msg.plan.title}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          msg.plan.status === "approved"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : msg.plan.status === "declined"
                              ? "bg-zinc-700/60 text-zinc-400"
                              : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {msg.plan.status === "approved"
                          ? "已确认执行"
                          : msg.plan.status === "declined"
                            ? "已取消"
                            : "待审批"}
                      </span>
                    </div>
                    <p className="text-[11px] text-atoms-muted leading-relaxed">{msg.plan.summary}</p>
                    <div className="space-y-1">
                      <div className="text-[10px] font-medium text-atoms-subtle uppercase">规划模块</div>
                      <ul className="space-y-1 text-[11px] text-zinc-300 list-disc list-inside">
                        {msg.plan.sections.map((sec) => (
                          <li key={sec}>{sec}</li>
                        ))}
                      </ul>
                    </div>
                    {msg.plan.techNotes.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-medium text-atoms-subtle uppercase">技术说明</div>
                        <ul className="space-y-1 text-[11px] text-atoms-muted list-disc list-inside">
                          {msg.plan.techNotes.map((n) => (
                            <li key={n}>{n}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {msg.plan.status === "pending" && (
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-atoms-border">
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => onDeclinePlan(msg.plan!)}
                          className="px-3 py-1.5 rounded-lg bg-atoms-elevated hover:bg-atoms-border text-xs text-atoms-muted hover:text-white transition"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => onApprovePlan(msg.plan!)}
                          className="px-3.5 py-1.5 rounded-lg bg-atoms-accent hover:bg-atoms-accentHover text-white text-xs font-medium transition"
                        >
                          确认执行（Approve）
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Clarification Question Card (Atoms Human-in-the-loop) */}
                {msg.clarification && (
                  <ClarificationQuestionCard
                    card={msg.clarification}
                    disabled={isRunning}
                    onSubmit={(answer, skipped) =>
                      onAnswerClarification(msg.clarification!, answer, skipped)
                    }
                  />
                )}

                {/* Version Milestone Card */}
                {msg.versionId && msg.versionNumber && (
                  <button
                    type="button"
                    onClick={() => onSelectVersion(msg.versionId!)}
                    className={`w-full text-left rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 transition ${
                      activeVersionId === msg.versionId
                        ? "bg-atoms-accent/10 border-atoms-accent/50"
                        : "bg-atoms-surface border-atoms-border hover:border-atoms-borderHover"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <GitBranch className="w-4 h-4 text-atoms-accent shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">
                          Version {msg.versionNumber}：{msg.versionLabel || "应用快照"}
                        </div>
                        <div className="text-[10px] text-atoms-subtle">
                          {activeVersionId === msg.versionId ? "当前正在预览此版本" : "点击切换到此版本预览"}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-atoms-elevated text-atoms-muted shrink-0">
                      V{msg.versionNumber}
                    </span>
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Live Running Indicator */}
        {isRunning && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <AgentAvatar name={liveAgent?.name ?? "Alex"} />
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white">{liveAgent?.name ?? "Alex"}</span>
                <span className="text-[11px] text-atoms-subtle">{liveAgent?.role ?? "工程师"}</span>
                <Loader2 className="w-3.5 h-3.5 text-atoms-accent animate-spin" />
              </div>
            </div>
            <div className="pl-9 space-y-2">
              <div className="text-xs text-blue-300">{liveStatusLabel || "正在思考并执行工具..."}</div>
              {liveReceipts.length > 0 && <ActivityStepsCard steps={liveReceipts} defaultOpen />}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Composer */}
      <div className="p-3 border-t border-atoms-border space-y-2">
        {pinnedEdits.length > 0 && (
          <div className="rounded-xl bg-atoms-accent/10 border border-atoms-accent/35 px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 text-blue-200">
              <MousePointerClick className="w-3.5 h-3.5 text-atoms-accent" />
              已附带 {pinnedEdits.length} 条 Visual Edit 元素修改草稿
            </span>
            <button
              type="button"
              onClick={onClearPinnedEdits}
              className="text-[11px] text-atoms-muted hover:text-white"
            >
              清空
            </button>
          </div>
        )}

        <div className="rounded-2xl bg-atoms-surface border border-atoms-border focus-within:border-atoms-borderHover transition">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== IME_COMPOSING_KEY_CODE
              ) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            rows={2}
            disabled={isRunning}
            placeholder={
              pinnedEdits.length > 0
                ? "可补充说明，或直接按 Enter 将已固定的 Visual Edit 草稿写回源码..."
                : agentMode === "team"
                  ? "向团队（Mike · Sarah · Alex）发送需求或迭代指令（Enter 发送，Shift + Enter 换行）..."
                  : "让 Alex 将你的想法变为现实（Enter 发送，Shift + Enter 换行）..."
            }
            className="w-full bg-transparent px-3.5 pt-3 pb-1 text-xs text-white placeholder:text-atoms-subtle focus:outline-none resize-none disabled:opacity-60"
          />

          <div className="px-2.5 pb-2.5 pt-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 relative">
              <button
                type="button"
                onClick={() => {
                  setShowMore((v) => !v);
                  setShowWorkflow(false);
                }}
                className="w-7 h-7 rounded-full bg-atoms-elevated hover:bg-atoms-border border border-atoms-border flex items-center justify-center text-atoms-muted hover:text-white transition"
                aria-label="更多设置"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              {showMore && (
                <div className="absolute left-0 bottom-9 z-30 w-56 rounded-xl bg-atoms-elevated border border-atoms-border shadow-2xl p-1.5 space-y-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeAgentMode(agentMode === "team" ? "engineer" : "team");
                      setShowMore(false);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-atoms-surface transition"
                  >
                    <span className="flex items-center gap-2 text-white">
                      <Users className="w-3.5 h-3.5 text-violet-400" />
                      Team Mode
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] ${
                        agentMode === "team"
                          ? "bg-atoms-accent text-white"
                          : "bg-atoms-bg text-atoms-subtle"
                      }`}
                    >
                      {agentMode === "team" ? "开" : "关"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeAgentMode("team");
                      setInput((prev) => (prev.includes("@Mike") ? prev : `@Mike ${prev}`));
                      setShowMore(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-atoms-surface text-atoms-muted hover:text-white"
                  >
                    @Mike 拆解复杂需求
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInput((prev) => (prev.includes("@Alex") ? prev : `@Alex ${prev}`));
                      setShowMore(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-atoms-surface text-atoms-muted hover:text-white"
                  >
                    @Alex 直接改代码
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => onChangeAgentMode(agentMode === "team" ? "engineer" : "team")}
                className={`px-2 py-1 rounded-full text-[11px] border transition ${
                  agentMode === "team"
                    ? "bg-violet-500/15 border-violet-400/40 text-violet-200"
                    : "bg-atoms-elevated border-atoms-border text-atoms-muted hover:text-white"
                }`}
              >
                {agentMode === "team" ? "Team" : "Alex"}
              </button>
            </div>

            <div className="flex items-center gap-1.5 relative">
              <button
                type="button"
                onClick={() => {
                  setShowWorkflow((v) => !v);
                  setShowMore(false);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-atoms-muted hover:text-white hover:bg-atoms-elevated transition"
              >
                <span>{workflowMode === "build" ? "构建" : "计划"}</span>
                <ChevronDown className="w-3 h-3" />
              </button>

              {showWorkflow && (
                <div className="absolute right-8 bottom-9 z-30 w-44 rounded-xl bg-atoms-elevated border border-atoms-border shadow-2xl p-1 space-y-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeWorkflowMode("build");
                      setShowWorkflow(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg ${
                      workflowMode === "build" ? "bg-atoms-accent/20 text-white" : "text-atoms-muted hover:bg-atoms-surface"
                    }`}
                  >
                    构建（直接写码）
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeWorkflowMode("plan");
                      setShowWorkflow(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg ${
                      workflowMode === "plan" ? "bg-atoms-accent/20 text-white" : "text-atoms-muted hover:bg-atoms-surface"
                    }`}
                  >
                    计划（先审批）
                  </button>
                </div>
              )}

              {isRunning ? (
                <button
                  type="button"
                  onClick={onStopRun}
                  className="w-7 h-7 rounded-full bg-rose-500 hover:bg-rose-400 text-white flex items-center justify-center transition"
                  aria-label="停止生成"
                  title="停止当前生成"
                >
                  <Square className="w-3 h-3 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!input.trim() && pinnedEdits.length === 0}
                  onClick={handleSubmit}
                  className="w-7 h-7 rounded-full bg-atoms-accent hover:bg-atoms-accentHover disabled:bg-atoms-elevated disabled:text-atoms-subtle text-white flex items-center justify-center transition"
                  aria-label="发送"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
