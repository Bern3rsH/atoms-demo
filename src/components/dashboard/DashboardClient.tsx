"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  Database,
  Eye,
  FolderKanban,
  GitBranch,
  Home,
  Layers,
  LayoutGrid,
  MousePointerClick,
  Palette,
  PanelLeft,
  Plug,
  Plus,
  Rocket,
  Sparkles,
  Timer,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { AgentMode, ProjectEntity, WorkflowMode } from "@/lib/agent/schemas";
import { buildPreviewHtml, THEME_PRESETS } from "@/lib/sandbox/compiler";
import { DISCOVER_TEMPLATES, type DiscoverTemplate } from "@/lib/templates/discover-templates";
import { AgentAvatar, AtomsLogo } from "@/components/shared/AtomsLogo";
import { TemplateThumbnail } from "./TemplateThumbnail";

interface DashboardClientProps {
  initialProjects: ProjectEntity[];
  storageMode: "postgres" | "local-file";
  llmConfigured: boolean;
}

const SHORTCUT_PILLS = [
  {
    label: "记账仪表盘",
    Icon: Wallet,
    prompt:
      "做一个深色现代风格的个人月度记账与预算分析工具，支持快速记一笔、分类筛选、预算进度条与支出汇总统计",
  },
  {
    label: "产品落地页",
    Icon: Sparkles,
    prompt:
      "做一个 AI 效率产品的官网落地页，包含 Hero 卖点展示、交互式月/年付定价对比表、客户评价和可折叠 FAQ",
  },
  {
    label: "看板任务",
    Icon: LayoutGrid,
    prompt:
      "做一个轻量级个人看板应用（待办 / 进行中 / 已完成），支持新增任务、切换优先级标签、流转状态与关键词搜索",
  },
  {
    label: "专注番茄钟",
    Icon: Timer,
    prompt:
      "做一个极简专注番茄钟网页应用，支持 25/5/15 分钟模式倒计时、暂停重置、今日专注统计和右侧待办清单",
  },
];

export function DashboardClient({
  initialProjects,
  storageMode,
  llmConfigured,
}: DashboardClientProps) {
  const router = useRouter();
  const galleryRef = useRef<HTMLElement | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [projects, setProjects] = useState<ProjectEntity[]>(initialProjects);
  const [prompt, setPrompt] = useState("");
  const [agentMode, setAgentMode] = useState<AgentMode>("engineer");
  const [workflowMode, setWorkflowMode] = useState<WorkflowMode>("build");
  const [themeId, setThemeId] = useState<string>("atoms-dark");
  const [activeTab, setActiveTab] = useState<"discover" | "projects" | "templates">("discover");
  const [showCapabilityStrip, setShowCapabilityStrip] = useState(true);

  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showWorkflowMenu, setShowWorkflowMenu] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cloningId, setCloningId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<DiscoverTemplate | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const previewHtml = useMemo(() => {
    if (!previewTemplate || !origin) return "";
    return buildPreviewHtml(previewTemplate.files, {
      origin,
      themeId: previewTemplate.themeId,
      enableVisualBridge: false,
    }).html;
  }, [previewTemplate, origin]);

  const scrollToGallery = (tab: "discover" | "projects" | "templates") => {
    setActiveTab(tab);
    galleryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleStartProject = async () => {
    const trimmed = prompt.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          defaultMode: agentMode,
          themeId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "创建项目失败");
      }
      const projId = data.project.id as string;
      const params = new URLSearchParams({
        initPrompt: trimmed,
        agentMode,
        workflowMode,
      });
      router.push(`/project/${projId}?${params.toString()}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "创建项目失败");
      setSubmitting(false);
    }
  };

  const handleRemixTemplate = async (tpl: DiscoverTemplate) => {
    if (cloningId) return;
    setCloningId(tpl.id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: tpl.id,
          title: tpl.title,
          defaultMode: agentMode,
          themeId: tpl.themeId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "克隆模板失败");
      }
      router.push(`/project/${data.project.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "克隆模板失败");
      setCloningId(null);
    }
  };

  const handleDeleteProject = async (e: React.MouseEvent, projectId: string) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
      if (res.ok) {
        setProjects((prev) => prev.filter((p) => p.id !== projectId));
      }
    } catch {
      // Ignore delete error
    }
  };

  const currentTheme = THEME_PRESETS.find((t) => t.id === themeId) ?? THEME_PRESETS[0];

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#111113] text-[#f4f4f5]">
      {/* Left Sidebar (matching atoms.dev deep obsidian rail) */}
      {sidebarOpen && (
        <aside className="hidden md:flex w-[244px] shrink-0 bg-[#111113] flex-col justify-between px-3 py-3.5 select-none">
          <div className="space-y-4 min-h-0 flex flex-col flex-1">
            {/* Brand + Collapse */}
            <div className="flex items-center justify-between px-1.5">
              <div className="flex items-center gap-2 font-semibold text-[16px] tracking-tight text-white">
                <AtomsLogo className="w-[22px] h-[22px]" />
                <span>Atoms</span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition"
                title="收起侧边栏"
                aria-label="收起侧边栏"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            </div>

            {/* Workspace Switcher Pill */}
            <div className="px-2.5 py-2 rounded-xl bg-[#18181b] border border-[#2a2a2f] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-5 h-5 rounded-md bg-[#4f7cff] text-white font-semibold flex items-center justify-center text-[11px] shrink-0">
                  A
                </div>
                <span className="truncate font-medium text-zinc-100">Atoms Demo</span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            </div>

            {/* Primary Nav */}
            <nav className="space-y-0.5 text-[13px]">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("discover");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl transition ${
                  activeTab === "discover"
                    ? "bg-[#27272b] text-white font-medium"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <Home className="w-4 h-4" />
                <span>首页</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToGallery("templates")}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl transition ${
                  activeTab === "templates"
                    ? "bg-[#27272b] text-white font-medium"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <Compass className="w-4 h-4" />
                <span>资源</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToGallery("projects")}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl transition ${
                  activeTab === "projects"
                    ? "bg-[#27272b] text-white font-medium"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <FolderKanban className="w-4 h-4" />
                <span>项目</span>
                {projects.length > 0 && (
                  <span className="ml-auto text-[11px] text-zinc-500">{projects.length}</span>
                )}
              </button>
            </nav>

            {/* Recent Projects Section */}
            <div className="pt-3 space-y-1.5 flex-1 min-h-0 flex flex-col">
              <div className="px-3 text-[11px] font-medium text-zinc-500">最近</div>
              {projects.length === 0 ? (
                <div className="px-3 py-1.5 text-xs text-zinc-500">
                  暂无历史项目
                </div>
              ) : (
                <div className="space-y-0.5 overflow-y-auto pr-1">
                  {projects.slice(0, 14).map((p) => (
                    <div
                      key={p.id}
                      onClick={() => router.push(`/project/${p.id}`)}
                      className="group flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[13px] text-zinc-300 hover:text-white hover:bg-white/[0.05] cursor-pointer transition"
                    >
                      <span className="truncate">{p.title}</span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteProject(e, p.id)}
                        className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-rose-400 transition shrink-0"
                        aria-label="删除项目"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Cards (matching Atoms sidebar dual-card rhythm with real status) */}
          <div className="space-y-2 pt-3">
            <button
              type="button"
              onClick={() => setAgentMode((m) => (m === "team" ? "engineer" : "team"))}
              className="w-full text-left px-3 py-2.5 rounded-xl bg-[#18181b] hover:bg-[#1f1f24] border border-[#28282d] flex items-center justify-between gap-2 transition"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Users className="w-4 h-4 text-zinc-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-zinc-100 truncate">AI 团队协作</div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    {agentMode === "team" ? "当前: Mike·Sarah·Alex" : "点击切换 Team Mode"}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            </button>

            <div className="px-3 py-2.5 rounded-xl bg-[#18181b] border border-[#28282d] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Database className="w-4 h-4 text-zinc-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-zinc-100 truncate">
                    {storageMode === "postgres" ? "Neon Postgres" : "本地 JSON 持久化"}
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    免注册直连 · 数据自动落盘
                  </div>
                </div>
              </div>
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            </div>
          </div>
        </aside>
      )}

      {/* Right Main Rounded Canvas (matching atoms.dev #1c1c1e elevated shell) */}
      <main className="flex-1 m-0 md:m-2 md:ml-0 md:rounded-[18px] bg-[#1c1c1e] md:border md:border-[#2a2a2f] overflow-y-auto relative flex flex-col">
        {/* Top Floating Status Bar (no harsh divider line, matching atoms.dev top-right pills) */}
        <div className="px-5 pt-4 pb-2 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition"
                title="展开侧边栏"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            )}
            <div className="flex items-center gap-2 md:hidden font-semibold text-sm text-white">
              <AtomsLogo className="w-5 h-5" />
              <span>Atoms</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <div className="inline-flex items-center rounded-full bg-[#242428] border border-[#323238] px-3 py-1.5 text-zinc-300 gap-2">
              <span className="text-zinc-400">开放测试版</span>
              <span className="w-px h-3 bg-zinc-700" />
              <span className="text-white font-medium">免注册体验</span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#242428] border border-[#323238] px-3 py-1.5 text-zinc-200">
              <span
                className={`w-2 h-2 rounded-full ${llmConfigured ? "bg-emerald-400" : "bg-amber-400"}`}
              />
              <span>{llmConfigured ? "DeepSeek 就绪" : "待配置 Key"}</span>
            </div>
          </div>
        </div>

        {/* First Viewport Hero + Centered Prompt Composer */}
        <section className="min-h-[calc(100vh-140px)] flex flex-col items-center justify-center px-5 py-8">
          <div className="w-full max-w-[740px] space-y-6">
            {/* Meet Your AI Team mini header + Atoms bold title */}
            <div className="text-center space-y-3.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#242428]/90 border border-[#323238] text-xs text-zinc-300">
                <div className="flex -space-x-1.5">
                  <div className="scale-75 origin-left">
                    <AgentAvatar name="Mike" />
                  </div>
                  <div className="scale-75 origin-left">
                    <AgentAvatar name="Sarah" />
                  </div>
                  <div className="scale-75 origin-left">
                    <AgentAvatar name="Alex" />
                  </div>
                </div>
                <span>Mike · Sarah · Alex AI 团队已就绪</span>
              </div>

              <h1 className="text-[32px] sm:text-[40px] font-bold tracking-tight text-white leading-tight">
                输入想法，产出产品。
              </h1>
            </div>

            {/* Composer Stack (Main Box + Attached Capability Sub-bar matching atoms.dev) */}
            <div>
              <div className="relative z-10 rounded-[22px] bg-[#242428] border border-[#35353c] focus-within:border-[#4b4b57] shadow-[0_14px_40px_rgba(0,0,0,0.35)] transition">
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      e.preventDefault();
                      handleStartProject();
                    }
                  }}
                  rows={3}
                  placeholder={
                    agentMode === "team"
                      ? "描述你的产品想法，Mike 将拆解 Brief、Sarah 设计结构、Alex 编码交付。"
                      : "让 Alex 将你的想法变为现实。支持多轮迭代与 Visual Edit 点选微调。"
                  }
                  className="w-full bg-transparent px-5 pt-4 pb-2 text-[14px] text-white placeholder:text-zinc-500 focus:outline-none resize-none leading-relaxed"
                />

                <div className="px-4 pb-3.5 pt-1 flex flex-wrap items-center justify-between gap-2">
                  {/* Left composer tools */}
                  <div className="flex flex-wrap items-center gap-2 relative">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu((v) => !v);
                          setShowWorkflowMenu(false);
                        }}
                        className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition"
                        aria-label="更多模式与主题"
                      >
                        <Plus className="w-[18px] h-[18px]" />
                      </button>

                      {showMoreMenu && (
                        <div className="absolute left-0 top-10 z-30 w-64 rounded-2xl bg-[#26262b] border border-[#383842] shadow-2xl p-2 space-y-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAgentMode((m) => (m === "team" ? "engineer" : "team"));
                              setShowMoreMenu(false);
                            }}
                            className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-white/[0.06] text-xs transition"
                          >
                            <span className="flex items-center gap-2 text-white">
                              <Users className="w-4 h-4 text-violet-400" />
                              <span>
                                Team Mode
                                <span className="block text-[10px] text-zinc-400">
                                  Mike → Sarah → Alex 协同
                                </span>
                              </span>
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                                agentMode === "team"
                                  ? "bg-[#4f7cff] text-white"
                                  : "bg-[#18181b] text-zinc-400"
                              }`}
                            >
                              {agentMode === "team" ? "已开启" : "关闭"}
                            </span>
                          </button>

                          <div className="border-t border-[#34343c] pt-2 px-1.5">
                            <div className="text-[11px] text-zinc-400 mb-1.5 px-1 flex items-center gap-1.5">
                              <Palette className="w-3.5 h-3.5" /> 视觉主题预设
                            </div>
                            <div className="space-y-1">
                              {THEME_PRESETS.map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => {
                                    setThemeId(t.id);
                                    setShowMoreMenu(false);
                                  }}
                                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs transition ${
                                    themeId === t.id
                                      ? "bg-[#4f7cff]/20 text-blue-200 border border-[#4f7cff]/40"
                                      : "hover:bg-white/[0.05] text-zinc-300"
                                  }`}
                                >
                                  <span>{t.name}</span>
                                  <span className="flex gap-1">
                                    {t.swatches.slice(0, 3).map((c) => (
                                      <span
                                        key={c}
                                        className="w-2.5 h-2.5 rounded-full border border-white/20"
                                        style={{ backgroundColor: c }}
                                      />
                                    ))}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Soft blue active pill matching atoms.dev */}
                    {agentMode === "team" ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-[#4f7cff]/20 border border-[#4f7cff]/40 text-blue-200">
                        <Users className="w-3.5 h-3.5" />
                        <span>Team Mode</span>
                        <button
                          type="button"
                          onClick={() => setAgentMode("engineer")}
                          className="hover:text-white ml-0.5"
                          aria-label="关闭 Team Mode"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAgentMode("team")}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-[#2c2c32] hover:bg-[#34343c] border border-[#3a3a42] text-zinc-300 transition"
                      >
                        <Users className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Alex 工程师</span>
                      </button>
                    )}

                    {themeId !== "atoms-dark" && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-[#2c2c32] border border-[#3a3a42] text-zinc-200">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: currentTheme.swatches[2] }}
                        />
                        <span>{currentTheme.name}</span>
                        <button
                          type="button"
                          onClick={() => setThemeId("atoms-dark")}
                          className="text-zinc-400 hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                  </div>

                  {/* Right composer tools: 构建/计划 + Send */}
                  <div className="flex items-center gap-2 relative">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowWorkflowMenu((v) => !v);
                          setShowMoreMenu(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-white/[0.06] transition"
                      >
                        <span>{workflowMode === "build" ? "构建" : "计划"}</span>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                      </button>
                      {showWorkflowMenu && (
                        <div className="absolute right-0 top-9 z-30 w-48 rounded-xl bg-[#26262b] border border-[#383842] shadow-2xl p-1.5 space-y-1 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setWorkflowMode("build");
                              setShowWorkflowMenu(false);
                            }}
                            className={`w-full text-left px-2.5 py-2 rounded-lg transition ${
                              workflowMode === "build"
                                ? "bg-[#4f7cff]/20 text-white"
                                : "hover:bg-white/[0.05] text-zinc-300"
                            }`}
                          >
                            <div className="font-medium">构建（Build）</div>
                            <div className="text-[10px] text-zinc-400">直接生成代码并渲染预览</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setWorkflowMode("plan");
                              setShowWorkflowMenu(false);
                            }}
                            className={`w-full text-left px-2.5 py-2 rounded-lg transition ${
                              workflowMode === "plan"
                                ? "bg-[#4f7cff]/20 text-white"
                                : "hover:bg-white/[0.05] text-zinc-300"
                            }`}
                          >
                            <div className="font-medium">计划（Plan）</div>
                            <div className="text-[10px] text-zinc-400">先出执行方案卡，审批后写码</div>
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!prompt.trim() || submitting}
                      onClick={handleStartProject}
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                        prompt.trim() && !submitting
                          ? "bg-white hover:bg-zinc-200 text-zinc-950"
                          : "bg-[#4a4a52] text-zinc-900 cursor-not-allowed"
                      }`}
                      aria-label="发送需求"
                    >
                      <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Attached Sub-bar matching atoms.dev's "将你的工具连接到 Atoms" */}
              {showCapabilityStrip && (
                <div className="mx-3 -mt-3 pt-5 pb-2.5 px-4 rounded-b-[16px] bg-[#202024] border border-t-0 border-[#2e2e35] flex items-center justify-between gap-3 text-xs text-zinc-400">
                  <div className="flex items-center gap-2 truncate">
                    <Plug className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <span className="truncate">已内置 Atoms 核心工作台能力</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      title="Visual Edit 可视化元素点选编辑"
                      className="w-5 h-5 rounded-md bg-blue-500/20 text-blue-300 flex items-center justify-center"
                    >
                      <MousePointerClick className="w-3 h-3" />
                    </span>
                    <span
                      title="版本历史回滚与 Remix 克隆"
                      className="w-5 h-5 rounded-md bg-emerald-500/20 text-emerald-300 flex items-center justify-center"
                    >
                      <GitBranch className="w-3 h-3" />
                    </span>
                    <span
                      title="多智能体 Team Mode"
                      className="w-5 h-5 rounded-md bg-violet-500/20 text-violet-300 flex items-center justify-center"
                    >
                      <Users className="w-3 h-3" />
                    </span>
                    <span
                      title="一键 Publish 独立公网页"
                      className="w-5 h-5 rounded-md bg-amber-500/20 text-amber-300 flex items-center justify-center"
                    >
                      <Rocket className="w-3 h-3" />
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCapabilityStrip(false)}
                      className="ml-1 text-zinc-500 hover:text-zinc-200 transition"
                      aria-label="关闭能力提示条"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-300">
                {errorMsg}
              </div>
            )}

            {/* Quick Shortcut Pills (matching atoms.dev 幻灯片 / 游戏 / 视频 style) */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {SHORTCUT_PILLS.map(({ label, Icon, prompt: ideaPrompt }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setPrompt(ideaPrompt)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#242428] hover:bg-[#2d2d33] border border-[#323239] text-xs text-zinc-300 hover:text-white transition"
                >
                  <Icon className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom Discover / Projects / Templates Gallery (matching atoms-discover.png 3-col grid) */}
        <section ref={galleryRef} className="w-full max-w-[1080px] mx-auto px-5 pb-14">
          <div className="rounded-[22px] bg-[#17171a] border border-[#2a2a30] p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="inline-flex items-center gap-1 rounded-full bg-[#212125] border border-[#2e2e35] p-1 text-xs">
                {[
                  { id: "discover", label: "发现" },
                  { id: "projects", label: `项目${projects.length > 0 ? ` (${projects.length})` : ""}` },
                  { id: "templates", label: "模板" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as typeof activeTab)}
                    className={`px-3.5 py-1.5 rounded-full transition ${
                      activeTab === tab.id
                        ? "bg-[#323238] text-white font-medium"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-zinc-400 flex items-center gap-1">
                <span>悬停卡片可实时预览或一键克隆 Remix</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>

            {activeTab === "projects" ? (
              projects.length === 0 ? (
                <div className="py-14 text-center space-y-2">
                  <Layers className="w-8 h-8 text-zinc-600 mx-auto" />
                  <div className="text-sm text-zinc-300">还没有创建过项目</div>
                  <div className="text-xs text-zinc-500">
                    在上方输入想法，或切换到「发现」克隆一个应用开始体验
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {projects.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => router.push(`/project/${p.id}`)}
                      className="group rounded-2xl bg-[#1f1f23] border border-[#2d2d34] hover:border-[#42424d] p-4 cursor-pointer transition flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-white truncate">{p.title}</h3>
                          {p.publishSlug && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] shrink-0">
                              已发布
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 line-clamp-2">
                          {p.description || "Atoms AI 生成的可交互网页应用"}
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-2 border-t border-[#2c2c33]">
                        <span>{p.defaultMode === "team" ? "Team Mode" : "Alex 工程师"}</span>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteProject(e, p.id)}
                          className="text-zinc-500 hover:text-rose-400 transition"
                          aria-label="删除项目"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {DISCOVER_TEMPLATES.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="group rounded-2xl bg-[#1e1e22] border border-[#2b2b32] hover:border-[#41414b] overflow-hidden transition flex flex-col"
                  >
                    {/* 16:10 Miniature Live-Look Thumbnail + Hover Actions */}
                    <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[#2a2a30]">
                      <TemplateThumbnail templateId={tpl.id} />

                      {/* Hover Overlay */}
                      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2.5 p-3">
                        <button
                          type="button"
                          onClick={() => setPreviewTemplate(tpl)}
                          className="px-3 py-1.5 rounded-xl bg-zinc-900/95 hover:bg-zinc-800 border border-zinc-600 text-xs text-white font-medium flex items-center gap-1.5 transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          预览
                        </button>
                        <button
                          type="button"
                          disabled={cloningId === tpl.id}
                          onClick={() => handleRemixTemplate(tpl)}
                          className="px-3.5 py-1.5 rounded-xl bg-[#4f7cff] hover:bg-[#3d69eb] text-white text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-60"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {cloningId === tpl.id ? "克隆中..." : "克隆"}
                        </button>
                      </div>
                    </div>

                    {/* Compact Footer matching atoms-discover.png */}
                    <div className="px-3.5 py-3 flex items-center gap-3">
                      <div
                        className="w-8 h-8 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: tpl.avatarColor }}
                      >
                        {tpl.author.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-zinc-100 truncate">
                          {tpl.title}
                        </div>
                        <div className="text-[11px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
                          <span className="truncate">{tpl.author}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <Eye className="w-3 h-3" /> {tpl.views}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Live Template Preview Modal */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-5xl h-[84vh] rounded-2xl bg-[#18181b] border border-[#2f2f37] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#2a2a31] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">{previewTemplate.title}</h3>
                <p className="text-[11px] text-zinc-400">{previewTemplate.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleRemixTemplate(previewTemplate)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#4f7cff] hover:bg-[#3d69eb] text-white text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <Copy className="w-3.5 h-3.5" />
                  克隆到工作台继续改造
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition"
                  aria-label="关闭预览"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-black">
              <iframe
                title={previewTemplate.title}
                srcDoc={previewHtml}
                sandbox="allow-scripts allow-forms allow-modals allow-popups"
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
