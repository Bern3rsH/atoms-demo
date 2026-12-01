import React from "react";
import Link from "next/link";
import { getStorage } from "@/lib/db";
import { PublishedAppClient } from "@/components/published/PublishedAppClient";

export const dynamic = "force-dynamic";

export default async function PublishedPage(props: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const storage = getStorage();
  const snapshot = await storage.getPublishedBySlug(slug);

  if (!snapshot) {
    return (
      <div className="min-h-screen bg-atoms-bg text-atoms-text flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-atoms-surface border border-atoms-border p-6 text-center space-y-3">
          <h1 className="text-base font-semibold text-white">未找到已发布的应用</h1>
          <p className="text-xs text-atoms-muted">
            地址 <code className="text-zinc-200">/p/{slug}</code> 尚未发布或已被移除。
          </p>
          <Link
            href="/"
            className="inline-block px-4 py-2 rounded-xl bg-atoms-accent hover:bg-atoms-accentHover text-white text-xs font-medium"
          >
            前往 Atoms Demo 首页
          </Link>
        </div>
      </div>
    );
  }

  return <PublishedAppClient project={snapshot.project} version={snapshot.version} />;
}
