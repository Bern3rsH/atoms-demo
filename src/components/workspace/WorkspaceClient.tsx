"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronLeft,
  Code2,
  Eye,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Rocket,
  Share2,
} from "lucide-react";
import type {
  AgentMode,
  AgentName,
  ClarificationCard,
  MessageEntity,
  PlanCard,
  ProjectEntity,
  ProjectFileMap,
  ToolReceipt,
  VersionEntity,
  VisualEditDraft,
  WorkflowMode,
} from "@/lib/agent/schemas";
import type { AgentStreamEvent } from "@/lib/agent/orchestrator";
import type { ProjectDetail } from "@/lib/db/types";
import { AtomsLogo } from "@/components/shared/AtomsLogo";
import { ChatPanel } from "./ChatPanel";
import { PreviewPane } from "./PreviewPane";
import { CodePane } from "./CodePane";
import { HistoryDrawer } from "./HistoryDrawer";
import { SharePublishModal } from "./SharePublishModal";

interface WorkspaceClientProps {
  initialDetail: ProjectDetail;
}

export function WorkspaceClient({ initialDetail }: WorkspaceClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [project, setProject] = useState<ProjectEntity>(initialDetail.project);
  const [versions, setVersions] = useState<VersionEntity[]>(initialDetail.versions);
  const [messages, setMessages] = useState<MessageEntity[]>(initialDetail.messages);

  const [rightTab, setRightTab] = useState<"preview" | "code">("preview");
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"share" | "publish" | null>(null);
  const [highlightMessageId, setHighlightMessageId] = useState<string | null>(null);

  const [agentMode, setAgentMode] = useState<AgentMode>(initialDetail.project.defaultMode);
  const [workflowMode, setWorkflowMode] = useState<WorkflowMode>("build");
  const [pinnedEdits, setPinnedEdits] = useState<VisualEditDraft[]>([]);

  const [isRunning, setIsRunning] = useState(false);
  const [liveStatusLabel, setLiveStatusLabel] = useState("");
  const [liveAgent, setLiveAgent] = useState<{ name: AgentName; role: string } | null>(null);
  const [liveReceipts, setLiveReceipts] = useState<ToolReceipt[]>([]);
  const [savingCode, setSavingCode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const initDispatchedRef = useRef(false);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast((curr) => (curr === text ? null : curr)), 3200);
  }, []);

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === project.activeVersionId) ?? versions[versions.length - 1] ?? null,
    [versions, project.activeVersionId]
  );

  const previousVersion = useMemo(() => {
    if (!activeVersion) return null;
    if (activeVersion.parentVersionId) {
      return versions.find((v) => v.id === activeVersion.parentVersionId) ?? null;
    }
    const idx = versions.findIndex((v) => v.id === activeVersion.id);
    return idx > 0 ? versions[idx - 1] : null;
  }, [versions, activeVersion]);

  const publishedVersion = useMemo(
    () => versions.find((v) => v.id === project.publishedVersionId) ?? null,
    [versions, project.publishedVersionId]
  );

  const refreshFromServer = useCallback(async () => {
    const res = await fetch(`/api/projects/${project.id}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as ProjectDetail;
    setProject(data.project);
    setVersions(data.versions);
    setMessages(data.messages);
  }, [project.id]);

  const executeRun = useCallback(
    async (opts: {
      prompt: string;
      agentMode?: AgentMode;
      workflowMode?: WorkflowMode;
      visualEdits?: VisualEditDraft[];
      approvedPlanId?: string;
      clarificationId?: string;
      clarificationAnswer?: string;
      skipClarification?: boolean;
      resolveError?: string;
    }) => {
      if (isRunning) return;
      const runAgentMode = opts.agentMode ?? agentMode;
      const runWorkflowMode = opts.workflowMode ?? workflowMode;
      const idempotencyKey = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      // Optimistic user message display
      const optimisticMsg: MessageEntity = {
        id: `temp_${idempotencyKey}`,
        projectId: project.id,
        runId: null,
        role: "user",
        agentName: null,
        agentRole: null,
        content: opts.resolveError
          ? `请修复当前应用的构建/运行错误：\n${opts.resolveError}`
          : opts.visualEdits?.length
            ? `${opts.prompt}（包含 ${opts.visualEdits.length} 条 Visual Edit 元素修改草稿）`
            : opts.prompt,
        steps: [],
        plan: null,
        clarification: null,
        versionId: null,
        versionNumber: null,
        versionLabel: null,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticMsg]);
      setIsRunning(true);
      setLiveReceipts([]);
      setLiveAgent({ name: runAgentMode === "team" || runWorkflowMode === "plan" ? "Mike" : "Alex", role: runAgentMode === "team" || runWorkflowMode === "plan" ? "团队负责人" : "工程师" });
      setLiveStatusLabel("正在连接智能体工作流...");

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch(`/api/projects/${project.id}/runs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: opts.prompt,
            idempotencyKey,
            agentMode: runAgentMode,
            workflowMode: runWorkflowMode,
            visualEdits: opts.visualEdits && opts.visualEdits.length > 0 ? opts.visualEdits : undefined,
            approvedPlanId: opts.approvedPlanId,
            clarificationId: opts.clarificationId,
            clarificationAnswer: opts.clarificationAnswer,
            skipClarification: opts.skipClarification,
            resolveError: opts.resolveError,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `请求失败 (${res.status})`);
        }

        if (!res.body) {
          throw new Error("服务端未返回事件流");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let receivedTerminalEvent = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const line = frame
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (!line) continue;
            try {
              const ev = JSON.parse(line.slice(6)) as AgentStreamEvent;
              if (ev.type === "status") {
                setLiveStatusLabel(ev.label);
              } else if (ev.type === "agent_turn") {
                setLiveAgent({ name: ev.agentName, role: ev.agentRole });
              } else if (ev.type === "step_receipt") {
                setLiveReceipts((prev) => [...prev, ev.receipt]);
              } else if (ev.type === "version_created") {
                setVersions((prev) => [...prev, ev.version]);
                setProject((prev) => ({ ...prev, activeVersionId: ev.version.id }));
                setRightTab("preview");
              } else if (ev.type === "agent_message") {
                setMessages((prev) => [...prev, ev.message]);
                setLiveReceipts([]);
              } else if (ev.type === "run_completed") {
                receivedTerminalEvent = true;
              } else if (ev.type === "run_error") {
                receivedTerminalEvent = true;
                showToast(ev.message);
              }
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        }

        if (!receivedTerminalEvent && !controller.signal.aborted) {
          showToast("连接在完成前意外中断（可能因服务端超时），请重试或切换 Alex 单体模式直接构建");
        }

        if (opts.visualEdits?.length) {
          setPinnedEdits([]);
        }
        await refreshFromServer();
      } catch (err) {
        if (controller.signal.aborted) {
          showToast("已停止生成");
          await refreshFromServer();
        } else {
          const message = err instanceof Error ? err.message : "运行异常";
          showToast(message);
          await refreshFromServer();
        }
      } finally {
        abortRef.current = null;
        setIsRunning(false);
        setLiveReceipts([]);
        setLiveStatusLabel("");
        setLiveAgent(null);
      }
    },
    [isRunning, agentMode, workflowMode, project.id, refreshFromServer, showToast]
  );

  // Auto-dispatch initial prompt when arriving from Dashboard
  useEffect(() => {
    if (initDispatchedRef.current) return;
    const initPrompt = searchParams.get("initPrompt");
    if (!initPrompt || initialDetail.messages.length > 0) return;

    initDispatchedRef.current = true;
    const qAgentMode = searchParams.get("agentMode") === "team" ? "team" : "engineer";
    const qWorkflowMode = searchParams.get("workflowMode") === "plan" ? "plan" : "build";
    setAgentMode(qAgentMode);
    setWorkflowMode(qWorkflowMode);

    // Strip query params so refresh won't re-trigger initial run
    router.replace(`/project/${project.id}`, { scroll: false });

    void executeRun({
      prompt: initPrompt,
      agentMode: qAgentMode,
      workflowMode: qWorkflowMode,
    });
  }, [searchParams, initialDetail.messages.length, project.id, router, executeRun]);

  const handleStopRun = () => {
    abortRef.current?.abort();
  };

  const handleApprovePlan = (plan: PlanCard) => {
    void executeRun({
      prompt: `请严格按已审批计划「${plan.title}」编码实现以下模块：${plan.sections.join("；")}`,
      agentMode,
      workflowMode: "build",
      approvedPlanId: plan.id,
    });
  };

  const handleDeclinePlan = async (plan: PlanCard) => {
    const res = await fetch(`/api/projects/${project.id}/plans/${plan.id}/decline`, {
      method: "POST",
    });
    if (res.ok) {
      showToast("已取消执行该计划，你可以继续调整需求");
      await refreshFromServer();
    }
  };

  const handleAnswerClarification = (
    card: ClarificationCard,
    answer: string,
    skipped: boolean
  ) => {
    void executeRun({
      prompt: skipped
        ? "跳过澄清提问，请直接按你认为最实用、完整且美观的默认方案开始构建应用。"
        : `针对问题「${card.question}」，我的选择与补充是：${answer}。请直接开始编写代码并生成应用。`,
      agentMode,
      workflowMode: "build",
      clarificationId: card.id,
      clarificationAnswer: skipped ? undefined : answer,
      skipClarification: true,
    });
  };

  const handleSaveManualCode = async (nextFiles: ProjectFileMap, label: string) => {
    setSavingCode(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: nextFiles, label }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "保存失败");
      setVersions((prev) => [...prev, data.version]);
      setProject((prev) => ({ ...prev, activeVersionId: data.version.id }));
      showToast(`已保存为 Version ${data.version.versionNumber}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSavingCode(false);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    const res = await fetch(`/api/projects/${project.id}/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ versionId }),
    });
    if (res.ok) {
      const data = (await res.json()) as ProjectDetail;
      setProject(data.project);
      setVersions(data.versions);
      setMessages(data.messages);
      setHistoryOpen(false);
      showToast("已恢复到选定版本");
    }
  };

  const handleRemixVersion = async (versionId?: string) => {
    const res = await fetch(`/api/projects/${project.id}/remix`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ versionId }),
    });
    if (res.ok) {
      const data = (await res.json()) as ProjectDetail;
      showToast("已克隆为独立新项目，正在跳转...");
      router.push(`/project/${data.project.id}`);
    }
  };

  const handleSelectTheme = async (themeId: string) => {
    setProject((prev) => ({ ...prev, themeId }));
    const res = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ themeId }),
    });
    if (res.ok) {
      showToast("全局主题已更新并持久化");
    }
  };

  const handlePublish = async (slug?: string) => {
    const res = await fetch(`/api/projects/${project.id}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "发布失败");
    setProject(data.project);
    showToast(`已发布 Version ${data.versionNumber} 到 /p/${data.slug}`);
    return { slug: data.slug as string, path: data.path as string };
  };

  return (
    <div className="h-screen flex flex-col bg-atoms-bg text-atoms-text overflow-hidden">
      {/* Top Atoms Workspace Header */}
      <header className="h-12 px-3 border-b border-atoms-border bg-atoms-sidebar flex items-center justify-between gap-2 shrink-0">
        {/* Left: Back + Project Name + History + Toggle Chat */}
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-atoms-elevated text-atoms-muted hover:text-white transition shrink-0"
            title="返回首页"
          >
            <AtomsLogo className="w-5 h-5" />
            <ChevronLeft className="w-3.5 h-3.5" />
          </Link>

          <span className="text-xs sm:text-sm font-semibold text-white truncate max-w-[160px] sm:max-w-[240px]">
            {project.title}
          </span>

          {activeVersion && (
            <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-atoms-elevated border border-atoms-border text-[10px] font-mono text-atoms-muted">
              V{activeVersion.versionNumber}
            </span>
          )}

          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="p-1.5 rounded-lg hover:bg-atoms-elevated text-atoms-muted hover:text-white transition"
            title="历史版本与消息（History）"
            aria-label="打开历史面板"
          >
            <History className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setChatCollapsed((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-atoms-elevated text-atoms-muted hover:text-white transition"
            title={chatCollapsed ? "展开聊天栏" : "折叠聊天栏"}
            aria-label="切换聊天栏"
          >
            {chatCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Center: Workspace Tools Switcher (预览 / 代码) */}
        <div className="inline-flex items-center rounded-xl bg-atoms-bg border border-atoms-border p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setRightTab("preview")}
            className={`px-3 py-1 rounded-lg flex items-center gap-1.5 transition ${
              rightTab === "preview"
                ? "bg-atoms-accent/20 text-blue-200 font-medium"
                : "text-atoms-muted hover:text-white"
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>预览</span>
          </button>
          <button
            type="button"
            onClick={() => setRightTab("code")}
            className={`px-3 py-1 rounded-lg flex items-center gap-1.5 transition ${
              rightTab === "code"
                ? "bg-atoms-accent/20 text-blue-200 font-medium"
                : "text-atoms-muted hover:text-white"
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>代码</span>
          </button>
        </div>

        {/* Right: Share + Publish */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setModalMode("share")}
            className="px-3 py-1.5 rounded-lg bg-atoms-surface hover:bg-atoms-elevated border border-atoms-border text-xs text-zinc-200 flex items-center gap-1.5 transition"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">分享</span>
          </button>
          <button
            type="button"
            onClick={() => setModalMode("publish")}
            className="px-3.5 py-1.5 rounded-lg bg-atoms-accent hover:bg-atoms-accentHover text-white text-xs font-medium flex items-center gap-1.5 transition"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>{project.publishSlug ? "更新发布" : "发布"}</span>
          </button>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {!chatCollapsed && (
          <div className="w-full md:w-[390px] lg:w-[420px] shrink-0 h-full">
            <ChatPanel
              messages={messages}
              activeVersionId={activeVersion?.id ?? null}
              isRunning={isRunning}
              liveStatusLabel={liveStatusLabel}
              liveAgent={liveAgent}
              liveReceipts={liveReceipts}
              agentMode={agentMode}
              workflowMode={workflowMode}
              pinnedEdits={pinnedEdits}
              highlightMessageId={highlightMessageId}
              onChangeAgentMode={setAgentMode}
              onChangeWorkflowMode={setWorkflowMode}
              onSendPrompt={(promptText) =>
                void executeRun({
                  prompt: promptText,
                  visualEdits: pinnedEdits.length > 0 ? pinnedEdits : undefined,
                })
              }
              onStopRun={handleStopRun}
              onApprovePlan={handleApprovePlan}
              onDeclinePlan={(plan) => void handleDeclinePlan(plan)}
              onAnswerClarification={handleAnswerClarification}
              onSelectVersion={(versionId) => void handleRestoreVersion(versionId)}
              onClearPinnedEdits={() => setPinnedEdits([])}
            />
          </div>
        )}

        <div className="flex-1 min-w-0 h-full hidden md:block">
          {rightTab === "preview" ? (
            <PreviewPane
              files={activeVersion?.files ?? null}
              themeId={project.themeId}
              isRunning={isRunning}
              pinnedEdits={pinnedEdits}
              onChangePinnedEdits={setPinnedEdits}
              onApplyVisualEditsNow={(drafts) =>
                void executeRun({
                  prompt: `请根据我通过 Visual Editor 点选固定的 ${drafts.length} 处修改精确更新源代码`,
                  agentMode: "engineer",
                  workflowMode: "build",
                  visualEdits: drafts,
                })
              }
              onResolveError={(errorMessage) =>
                void executeRun({
                  prompt: "修复当前预览报错",
                  agentMode: "engineer",
                  workflowMode: "build",
                  resolveError: errorMessage,
                })
              }
              onSelectTheme={(tid) => void handleSelectTheme(tid)}
            />
          ) : (
            <CodePane
              projectTitle={project.title}
              files={activeVersion?.files ?? null}
              previousFiles={previousVersion?.files ?? null}
              saving={savingCode}
              onSaveFiles={handleSaveManualCode}
            />
          )}
        </div>
      </div>

      {/* History Drawer */}
      <HistoryDrawer
        open={historyOpen}
        versions={versions}
        messages={messages}
        activeVersionId={activeVersion?.id ?? null}
        publishedVersionId={project.publishedVersionId}
        isRunning={isRunning}
        onClose={() => setHistoryOpen(false)}
        onRestoreVersion={(vId) => void handleRestoreVersion(vId)}
        onRemixVersion={(vId) => void handleRemixVersion(vId)}
        onJumpToMessage={(mId) => {
          setChatCollapsed(false);
          setHighlightMessageId(mId);
          setTimeout(() => setHighlightMessageId(null), 2600);
        }}
      />

      {/* Share / Publish Modal */}
      <SharePublishModal
        mode={modalMode}
        project={project}
        activeVersion={activeVersion}
        publishedVersion={publishedVersion}
        onClose={() => setModalMode(null)}
        onPublish={handlePublish}
        onRemixProject={() => void handleRemixVersion(activeVersion?.id)}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-atoms-elevated border border-atoms-borderHover text-xs text-white shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
