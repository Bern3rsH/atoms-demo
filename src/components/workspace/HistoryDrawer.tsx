"use client";

import React, { useMemo, useState } from "react";
import { Copy, GitBranch, MessageSquare, RotateCcw, Search, X } from "lucide-react";
import type { MessageEntity, VersionEntity } from "@/lib/agent/schemas";

interface HistoryDrawerProps {
  open: boolean;
  versions: VersionEntity[];
  messages: MessageEntity[];
  activeVersionId: string | null;
  publishedVersionId: string | null;
  isRunning: boolean;
  onClose: () => void;
  onRestoreVersion: (versionId: string) => void;
  onRemixVersion: (versionId: string) => void;
  onJumpToMessage: (messageId: string) => void;
}

export function HistoryDrawer({
  open,
  versions,
  messages,
  activeVersionId,
  publishedVersionId,
  isRunning,
  onClose,
  onRestoreVersion,
  onRemixVersion,
  onJumpToMessage,
}: HistoryDrawerProps) {
  const [tab, setTab] = useState<"versions" | "messages">("versions");
  const [query, setQuery] = useState("");

  const userMessages = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messages
      .filter((m) => m.role === "user")
      .filter((m) => (!q ? true : m.content.toLowerCase().includes(q)))
      .reverse();
  }, [messages, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="relative z-10 w-80 max-w-[90vw] h-full bg-atoms-sidebar border-r border-atoms-border flex flex-col shadow-2xl">
        <div className="px-4 py-3 border-b border-atoms-border flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">项目历史（History）</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-atoms-elevated text-atoms-muted hover:text-white"
            aria-label="关闭历史面板"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-atoms-border">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-atoms-bg border border-atoms-border text-xs">
            <button
              type="button"
              onClick={() => setTab("versions")}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition ${
                tab === "versions" ? "bg-atoms-elevated text-white font-medium" : "text-atoms-muted"
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              版本 ({versions.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("messages")}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition ${
                tab === "messages" ? "bg-atoms-elevated text-white font-medium" : "text-atoms-muted"
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              消息 ({messages.filter((m) => m.role === "user").length})
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {tab === "versions" ? (
            versions.length === 0 ? (
              <div className="py-10 text-center text-xs text-atoms-subtle">暂无版本快照</div>
            ) : (
              [...versions].reverse().map((v) => {
                const isActive = v.id === activeVersionId;
                const isPublished = v.id === publishedVersionId;
                return (
                  <div
                    key={v.id}
                    className={`rounded-xl border p-3 space-y-2 transition ${
                      isActive
                        ? "bg-atoms-accent/10 border-atoms-accent/50"
                        : "bg-atoms-surface border-atoms-border"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-white">
                          Version {v.versionNumber} · {v.label}
                        </div>
                        <div className="text-[10px] text-atoms-subtle mt-0.5">
                          {new Date(v.createdAt).toLocaleString("zh-CN")} · {Object.keys(v.files).length} 个文件
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {isActive && (
                          <span className="px-1.5 py-0.5 rounded bg-atoms-accent text-white text-[10px]">
                            当前
                          </span>
                        )}
                        {isPublished && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
                            线上版
                          </span>
                        )}
                      </div>
                    </div>

                    {v.summary && (
                      <p className="text-[11px] text-atoms-muted leading-relaxed line-clamp-2">
                        {v.summary}
                      </p>
                    )}

                    <div className="flex items-center gap-2 pt-1.5 border-t border-atoms-border/70">
                      <button
                        type="button"
                        disabled={isActive || isRunning}
                        onClick={() => onRestoreVersion(v.id)}
                        className="flex-1 py-1.5 rounded-lg bg-atoms-elevated hover:bg-atoms-border disabled:opacity-40 text-[11px] text-zinc-200 flex items-center justify-center gap-1 transition"
                      >
                        <RotateCcw className="w-3 h-3" />
                        恢复 Restore
                      </button>
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => onRemixVersion(v.id)}
                        className="flex-1 py-1.5 rounded-lg bg-atoms-elevated hover:bg-atoms-border disabled:opacity-40 text-[11px] text-zinc-200 flex items-center justify-center gap-1 transition"
                      >
                        <Copy className="w-3 h-3" />
                        克隆 Remix
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-atoms-subtle absolute left-2.5 top-2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索历史消息指令..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-atoms-surface border border-atoms-border text-xs text-white placeholder:text-atoms-subtle focus:outline-none focus:border-atoms-accent"
                />
              </div>

              {userMessages.length === 0 ? (
                <div className="py-8 text-center text-xs text-atoms-subtle">未找到匹配消息</div>
              ) : (
                userMessages.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl bg-atoms-surface border border-atoms-border p-3 space-y-2"
                  >
                    <div className="text-[10px] text-atoms-subtle">
                      {new Date(m.createdAt).toLocaleString("zh-CN")}
                    </div>
                    <p className="text-xs text-zinc-200 line-clamp-3">{m.content}</p>
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToMessage(m.id);
                        onClose();
                      }}
                      className="text-[11px] text-atoms-accent hover:underline"
                    >
                      跳转到该消息 →
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
