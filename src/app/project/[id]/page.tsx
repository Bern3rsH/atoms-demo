import React, { Suspense } from "react";
import Link from "next/link";
import { getStorage } from "@/lib/db";
import { WorkspaceClient } from "@/components/workspace/WorkspaceClient";

export const dynamic = "force-dynamic";

export default async function ProjectPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const storage = getStorage();
  const detail = await storage.getProjectDetail(id);

  if (!detail) {
    return (
      <div className="min-h-screen bg-atoms-bg text-atoms-text flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-atoms-surface border border-atoms-border p-6 text-center space-y-3">
          <h1 className="text-base font-semibold text-white">未找到该项目</h1>
          <p className="text-xs text-atoms-muted">项目可能已被删除或链接无效。</p>
          <Link
            href="/"
            className="inline-block px-4 py-2 rounded-xl bg-atoms-accent hover:bg-atoms-accentHover text-white text-xs font-medium"
          >
            返回 Atoms 首页
          </Link>
        </div>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="h-screen bg-atoms-bg text-atoms-muted flex items-center justify-center text-xs">
          正在加载工作台...
        </div>
      }
    >
      <WorkspaceClient initialDetail={detail} />
    </Suspense>
  );
}
