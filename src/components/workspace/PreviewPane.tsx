"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ExternalLink,
  Monitor,
  MousePointerClick,
  Palette,
  Pin,
  RefreshCw,
  Send,
  Smartphone,
  Terminal,
  Wrench,
  X,
} from "lucide-react";
import {
  MAX_VISUAL_EDIT_PINS,
  type ProjectFileMap,
  type VisualEditDraft,
  type VisualEditStylePatch,
} from "@/lib/agent/schemas";
import { buildPreviewHtml, THEME_PRESETS } from "@/lib/sandbox/compiler";

interface ConsoleEntry {
  id: string;
  level: "log" | "warn" | "error";
  message: string;
  timestamp: number;
}

interface SelectedElementInfo {
  selector: string;
  tagName: string;
  className: string;
  currentText: string;
  computedStyles?: {
    color?: string;
    backgroundColor?: string;
    fontSize?: string;
    textAlign?: string;
    borderRadius?: string;
  };
}

interface PreviewPaneProps {
  files: ProjectFileMap | null;
  themeId: string;
  isRunning: boolean;
  pinnedEdits: VisualEditDraft[];
  onChangePinnedEdits: React.Dispatch<React.SetStateAction<VisualEditDraft[]>>;
  onApplyVisualEditsNow: (drafts: VisualEditDraft[]) => void;
  onResolveError: (errorMessage: string) => void;
  onSelectTheme: (themeId: string) => void;
}

const COLOR_SWATCHES = ["#ffffff", "#f4f4f5", "#9ca3af", "#4f7cff", "#10b981", "#f59e0b", "#f43f5e", "#0f172a"];
const BG_SWATCHES = ["transparent", "#18181b", "#27272d", "#4f7cff", "#10b981", "#7c3aed", "#f59e0b", "#ffffff"];
const FONT_SIZES = ["12px", "14px", "16px", "20px", "28px", "36px"];

export function PreviewPane({
  files,
  themeId,
  isRunning,
  pinnedEdits,
  onChangePinnedEdits,
  onApplyVisualEditsNow,
  onResolveError,
  onSelectTheme,
}: PreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const rawReactId = useId();
  const channelId = useMemo(() => `atoms_${rawReactId.replace(/[^a-zA-Z0-9]/g, "")}`, [rawReactId]);
  const [origin, setOrigin] = useState("");
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [showConsole, setShowConsole] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  // Visual Edit state
  const [visualMode, setVisualMode] = useState(false);
  const [selectedEl, setSelectedEl] = useState<SelectedElementInfo | null>(null);
  const [editText, setEditText] = useState("");
  const [editStyles, setEditStyles] = useState<VisualEditStylePatch>({});
  const [editInstruction, setEditInstruction] = useState("");
  const [showThemePicker, setShowThemePicker] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const built = useMemo(() => {
    if (!files || Object.keys(files).length === 0 || !origin) return null;
    return buildPreviewHtml(files, {
      origin,
      themeId,
      channelId,
      enableVisualBridge: true,
    });
  }, [files, themeId, origin, channelId]);

  // Reset transient error/selection when files or reload changes
  useEffect(() => {
    setRuntimeError(null);
    setSelectedEl(null);
    setConsoleLogs([]);
  }, [files, reloadNonce, themeId]);

  // Sync visual edit mode into iframe
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ type: "atoms:visual-edit-mode", channelId, enabled: visualMode }, "*");
  }, [visualMode, channelId, reloadNonce, built]);

  // Listen for iframe bridge events
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || data.channelId !== channelId) return;
      if (data.type === "atoms:ready") {
        // Re-sync visual edit mode after iframe finishes mounting
        if (visualMode) {
          iframeRef.current?.contentWindow?.postMessage(
            { type: "atoms:visual-edit-mode", channelId, enabled: true },
            "*"
          );
        }
      } else if (data.type === "atoms:console") {
        setConsoleLogs((prev) => [
          ...prev.slice(-80),
          {
            id: `${Date.now()}_${Math.random()}`,
            level: data.level === "error" || data.level === "warn" ? data.level : "log",
            message: String(data.message ?? ""),
            timestamp: Number(data.timestamp ?? Date.now()),
          },
        ]);
      } else if (data.type === "atoms:runtime-error") {
        const msg = String(data.message ?? "未知运行时错误");
        setRuntimeError(msg);
        setConsoleLogs((prev) => [
          ...prev.slice(-80),
          {
            id: `${Date.now()}_${Math.random()}`,
            level: "error",
            message: msg,
            timestamp: Date.now(),
          },
        ]);
      } else if (data.type === "atoms:element-selected") {
        const info: SelectedElementInfo = {
          selector: String(data.selector ?? ""),
          tagName: String(data.tagName ?? "div"),
          className: String(data.className ?? ""),
          currentText: String(data.currentText ?? ""),
          computedStyles: data.computedStyles,
        };
        setSelectedEl(info);
        setEditText(info.currentText);
        setEditStyles({});
        setEditInstruction("");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [channelId, visualMode]);

  const sendTempPreview = (
    nextText: string,
    nextStyles: VisualEditStylePatch,
    targetSelector?: string
  ) => {
    const selector = targetSelector ?? selectedEl?.selector;
    if (!selector) return;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: "atoms:apply-temp-preview",
        channelId,
        selector,
        newText: nextText,
        styles: nextStyles,
      },
      "*"
    );
  };

  const buildCurrentDraft = (): VisualEditDraft | null => {
    if (!selectedEl) return null;
    const hasStyleChange = Object.keys(editStyles).length > 0;
    const hasTextChange = editText !== selectedEl.currentText;
    const hasInstruction = editInstruction.trim().length > 0;
    if (!hasStyleChange && !hasTextChange && !hasInstruction) return null;

    return {
      id: `ve_${Date.now().toString(36)}`,
      selector: selectedEl.selector,
      tagName: selectedEl.tagName,
      className: selectedEl.className,
      currentText: selectedEl.currentText,
      newText: hasTextChange ? editText : undefined,
      styles: hasStyleChange ? editStyles : undefined,
      instruction: hasInstruction ? editInstruction.trim() : undefined,
    };
  };

  const handlePinDraft = () => {
    const draft = buildCurrentDraft();
    if (!draft) return;
    onChangePinnedEdits((prev) => {
      const withoutDup = prev.filter((d) => d.selector !== draft.selector);
      return [...withoutDup, draft].slice(0, MAX_VISUAL_EDIT_PINS);
    });
    setSelectedEl(null);
  };

  const handleApplyImmediate = () => {
    const current = buildCurrentDraft();
    const combined = current
      ? [...pinnedEdits.filter((d) => d.selector !== current.selector), current].slice(
          0,
          MAX_VISUAL_EDIT_PINS
        )
      : pinnedEdits;
    if (combined.length === 0) return;
    setSelectedEl(null);
    setVisualMode(false);
    onApplyVisualEditsNow(combined);
  };

  const handleOpenInNewTab = () => {
    if (!built?.html) return;
    const blob = new Blob([built.html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const errorCount = consoleLogs.filter((c) => c.level === "error").length;

  return (
    <div className="h-full flex flex-col bg-atoms-bg relative">
      {/* Top Preview Toolbar */}
      <div className="h-11 px-3 border-b border-atoms-border bg-atoms-sidebar/60 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewport("desktop")}
            className={`p-1.5 rounded-lg transition ${
              viewport === "desktop"
                ? "bg-atoms-elevated text-white"
                : "text-atoms-muted hover:text-white"
            }`}
            title="桌面视图"
            aria-label="桌面视图"
          >
            <Monitor className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewport("mobile")}
            className={`p-1.5 rounded-lg transition ${
              viewport === "mobile"
                ? "bg-atoms-elevated text-white"
                : "text-atoms-muted hover:text-white"
            }`}
            title="移动端视图"
            aria-label="移动端视图"
          >
            <Smartphone className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-atoms-border mx-1" />
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="p-1.5 rounded-lg text-atoms-muted hover:text-white hover:bg-atoms-elevated transition"
            title="刷新预览"
            aria-label="刷新预览"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="px-3 py-1 rounded-full bg-atoms-surface border border-atoms-border text-[11px] text-atoms-muted truncate max-w-xs">
          {built?.compileResult.entryFile ? `/${built.compileResult.entryFile}` : "等待生成应用..."}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowConsole((v) => !v)}
            className={`px-2 py-1 rounded-lg text-xs flex items-center gap-1.5 transition ${
              showConsole
                ? "bg-atoms-elevated text-white"
                : "text-atoms-muted hover:text-white hover:bg-atoms-surface"
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Console</span>
            {errorCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-semibold">
                {errorCount}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={!built}
            onClick={handleOpenInNewTab}
            className="p-1.5 rounded-lg text-atoms-muted hover:text-white hover:bg-atoms-elevated disabled:opacity-40 transition"
            title="在新标签页打开预览"
            aria-label="在新标签页打开预览"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Sandbox Area */}
      <div className="flex-1 relative overflow-hidden flex items-center justify-center bg-[#09090b]">
        {!built ? (
          <div className="text-center space-y-3 p-6">
            <div className="w-12 h-12 rounded-2xl bg-atoms-surface border border-atoms-border flex items-center justify-center mx-auto text-atoms-accent">
              <Monitor className="w-6 h-6" />
            </div>
            <div className="text-sm font-medium text-white">
              {isRunning ? "AI 团队正在生成应用，完成后将自动渲染..." : "实时可视化预览区"}
            </div>
            <p className="text-xs text-atoms-subtle max-w-sm mx-auto">
              在左侧输入你的想法，Alex 将自动编写多文件代码并通过沙箱预检，随后在此实时可交互展示。
            </p>
          </div>
        ) : (
          <div
            className={`h-full transition-all duration-200 ${
              viewport === "mobile"
                ? "w-[390px] max-w-full my-3 h-[calc(100%-24px)] rounded-[28px] border-4 border-zinc-800 overflow-hidden shadow-2xl"
                : "w-full"
            }`}
          >
            <iframe
              key={`${reloadNonce}_${themeId}`}
              ref={iframeRef}
              title="Atoms Live Preview"
              srcDoc={built.html}
              sandbox="allow-scripts allow-forms allow-modals allow-popups"
              className="w-full h-full border-0 bg-white"
            />
          </div>
        )}

        {/* Contextual Visual Edit Floating Popover */}
        {visualMode && selectedEl && (
          <div className="absolute right-4 top-4 z-30 w-80 rounded-2xl bg-atoms-surface/95 backdrop-blur-md border border-atoms-accent/50 shadow-2xl p-3.5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2 border-b border-atoms-border pb-2">
              <div className="min-w-0">
                <div className="font-semibold text-white flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-atoms-accent/20 text-blue-300 font-mono text-[11px]">
                    &lt;{selectedEl.tagName}&gt;
                  </span>
                  <span>Visual Editor</span>
                </div>
                <div className="text-[10px] font-mono text-atoms-subtle truncate mt-0.5">
                  {selectedEl.selector}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEl(null)}
                className="text-atoms-subtle hover:text-white"
                aria-label="关闭元素编辑框"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] text-atoms-muted mb-1">编辑文本（实时预览）</label>
                <input
                  value={editText}
                  onChange={(e) => {
                    setEditText(e.target.value);
                    sendTempPreview(e.target.value, editStyles);
                  }}
                  className="w-full rounded-lg bg-atoms-bg border border-atoms-border px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-atoms-accent"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-atoms-muted mb-1">字号</label>
                  <select
                    value={editStyles.fontSize ?? ""}
                    onChange={(e) => {
                      const next = { ...editStyles, fontSize: e.target.value || undefined };
                      setEditStyles(next);
                      sendTempPreview(editText, next);
                    }}
                    className="w-full rounded-lg bg-atoms-bg border border-atoms-border px-2 py-1.5 text-xs text-white"
                  >
                    <option value="">保持原样</option>
                    {FONT_SIZES.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-atoms-muted mb-1">对齐</label>
                  <div className="flex gap-1">
                    {(
                      [
                        { id: "left", Icon: AlignLeft },
                        { id: "center", Icon: AlignCenter },
                        { id: "right", Icon: AlignRight },
                      ] as const
                    ).map(({ id, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          const next = { ...editStyles, textAlign: id };
                          setEditStyles(next);
                          sendTempPreview(editText, next);
                        }}
                        className={`flex-1 py-1.5 rounded-lg border flex items-center justify-center transition ${
                          editStyles.textAlign === id
                            ? "bg-atoms-accent/20 border-atoms-accent text-white"
                            : "bg-atoms-bg border-atoms-border text-atoms-muted hover:text-white"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-atoms-muted mb-1">文字颜色</label>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        const next = { ...editStyles, color: c };
                        setEditStyles(next);
                        sendTempPreview(editText, next);
                      }}
                      className={`w-5 h-5 rounded-full border transition ${
                        editStyles.color === c ? "ring-2 ring-atoms-accent scale-110" : "border-white/25"
                      }`}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-atoms-muted mb-1">背景颜色</label>
                <div className="flex flex-wrap gap-1.5">
                  {BG_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        const next = { ...editStyles, backgroundColor: c };
                        setEditStyles(next);
                        sendTempPreview(editText, next);
                      }}
                      className={`w-5 h-5 rounded-full border transition ${
                        editStyles.backgroundColor === c
                          ? "ring-2 ring-atoms-accent scale-110"
                          : "border-white/25"
                      }`}
                      style={{
                        backgroundColor: c === "transparent" ? "#0f0f11" : c,
                        backgroundImage:
                          c === "transparent"
                            ? "linear-gradient(45deg, #ef4444 25%, transparent 25%)"
                            : undefined,
                      }}
                      title={c}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-atoms-muted mb-1">自然语言局部修改要求（可选）</label>
                <input
                  value={editInstruction}
                  onChange={(e) => setEditInstruction(e.target.value)}
                  placeholder="例如：改成渐变圆角按钮并加图标"
                  className="w-full rounded-lg bg-atoms-bg border border-atoms-border px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-atoms-accent"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-atoms-border">
              <button
                type="button"
                disabled={pinnedEdits.length >= MAX_VISUAL_EDIT_PINS}
                onClick={handlePinDraft}
                className="flex-1 py-1.5 rounded-lg bg-atoms-elevated hover:bg-atoms-border text-zinc-200 font-medium flex items-center justify-center gap-1 transition disabled:opacity-40"
              >
                <Pin className="w-3.5 h-3.5 text-atoms-accent" />
                Pin 草稿 ({pinnedEdits.length}/{MAX_VISUAL_EDIT_PINS})
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={handleApplyImmediate}
                className="flex-1 py-1.5 rounded-lg bg-atoms-accent hover:bg-atoms-accentHover text-white font-medium flex items-center justify-center gap-1 transition disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                立即写入源码
              </button>
            </div>
          </div>
        )}

        {/* Issue Report Floating Banner (Atoms Self-Healing Resolve) */}
        {runtimeError && (
          <div className="absolute left-4 bottom-4 z-30 max-w-md rounded-xl bg-atoms-surface/95 border border-rose-500/50 shadow-2xl p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Issue Report · 检测到预览错误</span>
              </div>
              <button
                type="button"
                onClick={() => setRuntimeError(null)}
                className="text-atoms-subtle hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="text-[11px] font-mono text-rose-200/90 line-clamp-3 break-all">
              {runtimeError}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConsole(true)}
                className="px-2.5 py-1 rounded-lg bg-atoms-elevated text-[11px] text-atoms-muted hover:text-white"
              >
                查看 Console
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => onResolveError(runtimeError)}
                className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-medium flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <Wrench className="w-3.5 h-3.5" />
                Resolve 一键修复
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Console Panel */}
      {showConsole && (
        <div className="h-36 border-t border-atoms-border bg-atoms-sidebar flex flex-col shrink-0">
          <div className="px-3 py-1.5 border-b border-atoms-border flex items-center justify-between text-[11px] text-atoms-muted">
            <span>Preview Console ({consoleLogs.length})</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConsoleLogs([])}
                className="hover:text-white"
              >
                清空
              </button>
              <button type="button" onClick={() => setShowConsole(false)} className="hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2.5 font-mono text-[11px] space-y-1">
            {consoleLogs.length === 0 ? (
              <div className="text-atoms-subtle">暂无运行时日志</div>
            ) : (
              consoleLogs.map((log) => (
                <div
                  key={log.id}
                  className={
                    log.level === "error"
                      ? "text-rose-400"
                      : log.level === "warn"
                        ? "text-amber-300"
                        : "text-zinc-300"
                  }
                >
                  [{log.level.toUpperCase()}] {log.message}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Atoms Bottom Design Toolbar (Select Element + Pin Slots + Theme) */}
      <div className="h-12 px-3 border-t border-atoms-border bg-atoms-sidebar flex items-center justify-between gap-2 shrink-0 relative">
        <div className="flex items-center gap-2 min-w-0 overflow-x-auto">
          <button
            type="button"
            disabled={!built || isRunning}
            onClick={() => {
              setVisualMode((v) => !v);
              setSelectedEl(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition shrink-0 disabled:opacity-40 ${
              visualMode
                ? "bg-atoms-accent text-white border-atoms-accent"
                : "bg-atoms-surface hover:bg-atoms-elevated text-zinc-200 border-atoms-border"
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            {visualMode ? "退出选择元素" : "选择元素 (Visual Edit)"}
          </button>

          {/* Pinned Draft Slots (up to 5, matching Atoms docs) */}
          {pinnedEdits.length > 0 && (
            <div className="flex items-center gap-1.5">
              {pinnedEdits.map((draft, idx) => (
                <span
                  key={draft.id}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-atoms-accent/15 border border-atoms-accent/40 text-[11px] text-blue-200 shrink-0"
                  title={`${draft.selector} ${draft.newText ?? draft.instruction ?? ""}`}
                >
                  <span className="font-mono font-bold text-atoms-accent">#{idx + 1}</span>
                  <span>&lt;{draft.tagName}&gt;</span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangePinnedEdits((prev) => prev.filter((d) => d.id !== draft.id))
                    }
                    className="hover:text-white"
                    aria-label="移除草稿"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                disabled={isRunning}
                onClick={handleApplyImmediate}
                className="px-2.5 py-1 rounded-lg bg-atoms-accent hover:bg-atoms-accentHover text-white text-[11px] font-medium flex items-center gap-1 shrink-0 transition"
              >
                <Send className="w-3 h-3" />
                统一发送给 Alex ({pinnedEdits.length})
              </button>
            </div>
          )}

          {visualMode && pinnedEdits.length === 0 && !selectedEl && (
            <span className="text-[11px] text-blue-300 hidden sm:inline">
              悬停并点击预览中的任意元素进行可视化编辑（最多 Pin 5 条草稿一次发送）
            </span>
          )}
        </div>

        {/* Global Theme Selector */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setShowThemePicker((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg bg-atoms-surface hover:bg-atoms-elevated border border-atoms-border text-xs text-atoms-muted hover:text-white flex items-center gap-1.5 transition"
          >
            <Palette className="w-3.5 h-3.5 text-violet-400" />
            <span>主题</span>
          </button>

          {showThemePicker && (
            <div className="absolute right-0 bottom-11 z-40 w-64 rounded-xl bg-atoms-elevated border border-atoms-border shadow-2xl p-2 space-y-1.5">
              <div className="px-2 py-1 text-[11px] font-medium text-atoms-subtle">
                全局 Theme 预设（切换即持久化）
              </div>
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onSelectTheme(preset.id);
                    setShowThemePicker(false);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg border transition space-y-1 ${
                    themeId === preset.id
                      ? "bg-atoms-accent/15 border-atoms-accent/50"
                      : "bg-atoms-surface/60 border-transparent hover:border-atoms-border"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-white">{preset.name}</span>
                    <span className="flex gap-1">
                      {preset.swatches.map((s) => (
                        <span
                          key={s}
                          className="w-3 h-3 rounded-full border border-white/20"
                          style={{ backgroundColor: s }}
                        />
                      ))}
                    </span>
                  </div>
                  <div className="text-[10px] text-atoms-subtle">{preset.description}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
