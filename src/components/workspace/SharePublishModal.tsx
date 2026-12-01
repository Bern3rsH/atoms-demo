"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Globe, Rocket, Share2, X } from "lucide-react";
import type { ProjectEntity, VersionEntity } from "@/lib/agent/schemas";

interface SharePublishModalProps {
  mode: "share" | "publish" | null;
  project: ProjectEntity;
  activeVersion: VersionEntity | null;
  publishedVersion: VersionEntity | null;
  onClose: () => void;
  onPublish: (slug?: string) => Promise<{ slug: string; path: string } | null>;
  onRemixProject: () => void;
}

export function SharePublishModal({
  mode,
  project,
  activeVersion,
  publishedVersion,
  onClose,
  onPublish,
  onRemixProject,
}: SharePublishModalProps) {
  const [slugInput, setSlugInput] = useState(project.publishSlug ?? "");
  const [publishing, setPublishing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  if (!mode) return null;

  const workspaceUrl = `${origin}/project/${project.id}`;
  const publishedUrl = project.publishSlug ? `${origin}/p/${project.publishSlug}` : null;
  const hasUnpublishedChanges =
    Boolean(activeVersion && publishedVersion && activeVersion.id !== publishedVersion.id);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handlePublish = async () => {
    if (!activeVersion || publishing) return;
    setPublishing(true);
    setErrorMsg(null);
    try {
      const res = await onPublish(slugInput.trim() || undefined);
      if (res) {
        setSlugInput(res.slug);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "发布失败");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-atoms-surface border border-atoms-border shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-atoms-border flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            {mode === "publish" ? (
              <>
                <Rocket className="w-4 h-4 text-atoms-accent" />
                <span>发布应用（Publish）</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4 text-atoms-accent" />
                <span>分享工作区（Share）</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-atoms-muted hover:text-white"
            aria-label="关闭弹窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {mode === "publish" ? (
            <>
              <p className="text-atoms-muted leading-relaxed">
                发布后会生成一个独立只读公网地址（<code className="text-zinc-200">/p/[slug]</code>
                ），与工作区开发态严格隔离。后续修改不会影响线上版本，直到你再次点击「更新线上版本」。
              </p>

              <div className="rounded-xl bg-atoms-bg border border-atoms-border p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-atoms-subtle">当前工作区版本</span>
                  <span className="text-zinc-200 font-medium">
                    {activeVersion ? `Version ${activeVersion.versionNumber} · ${activeVersion.label}` : "暂无可发布版本"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-atoms-subtle">线上运行版本</span>
                  <span className={publishedVersion ? "text-emerald-400 font-medium" : "text-atoms-subtle"}>
                    {publishedVersion
                      ? `Version ${publishedVersion.versionNumber}${hasUnpublishedChanges ? "（有新改动未同步）" : "（已是最新）"}`
                      : "尚未发布"}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-atoms-muted">自定义访问路径（可选，字母/数字/连字符）</label>
                <div className="flex items-center rounded-xl bg-atoms-bg border border-atoms-border overflow-hidden">
                  <span className="px-3 py-2 text-atoms-subtle border-r border-atoms-border">/p/</span>
                  <input
                    value={slugInput}
                    onChange={(e) => setSlugInput(e.target.value)}
                    placeholder="留空自动生成，如 my-demo-app"
                    className="flex-1 bg-transparent px-3 py-2 text-white focus:outline-none"
                  />
                </div>
              </div>

              {errorMsg && <div className="text-rose-400">{errorMsg}</div>}

              {publishedUrl && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-emerald-300 font-medium">
                    <Globe className="w-3.5 h-3.5" /> 线上链接已就绪
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={publishedUrl}
                      className="flex-1 bg-atoms-bg border border-atoms-border rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-zinc-200"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(publishedUrl, "pub")}
                      className="px-2.5 py-1.5 rounded-lg bg-atoms-elevated hover:bg-atoms-border text-white"
                    >
                      {copiedKey === "pub" ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <a
                      href={publishedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-atoms-elevated hover:bg-atoms-border text-white"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!activeVersion || publishing}
                onClick={handlePublish}
                className="w-full py-2.5 rounded-xl bg-atoms-accent hover:bg-atoms-accentHover disabled:opacity-40 text-white font-semibold transition"
              >
                {publishing
                  ? "发布中..."
                  : publishedVersion
                    ? "更新线上版本（Update）"
                    : "立即发布（Publish）"}
              </button>
            </>
          ) : (
            <>
              <p className="text-atoms-muted leading-relaxed">
                将当前工作区链接发送给评审或协作者（免登录即可查看对话历史、源码与实时预览，并验证跨设备持久化）。
              </p>

              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={workspaceUrl}
                  className="flex-1 bg-atoms-bg border border-atoms-border rounded-xl px-3 py-2 font-mono text-[11px] text-zinc-200"
                />
                <button
                  type="button"
                  onClick={() => copyText(workspaceUrl, "ws")}
                  className="px-3 py-2 rounded-xl bg-atoms-accent hover:bg-atoms-accentHover text-white font-medium flex items-center gap-1"
                >
                  {copiedKey === "ws" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === "ws" ? "已复制" : "复制链接"}
                </button>
              </div>

              <div className="pt-2 border-t border-atoms-border flex items-center justify-between">
                <span className="text-atoms-subtle">想基于当前状态分叉实验？</span>
                <button
                  type="button"
                  onClick={() => {
                    onRemixProject();
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-atoms-elevated hover:bg-atoms-border text-zinc-200 font-medium"
                >
                  克隆为新项目（Remix）
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
