"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { buildPreviewHtml } from "@/lib/sandbox/compiler";
import type { ProjectEntity, VersionEntity } from "@/lib/agent/schemas";
import { AtomsLogo } from "@/components/shared/AtomsLogo";

export function PublishedAppClient({
  project,
  version,
}: {
  project: ProjectEntity;
  version: VersionEntity;
}) {
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const html = useMemo(() => {
    if (!origin) return "";
    return buildPreviewHtml(version.files, {
      origin,
      themeId: project.themeId,
      enableVisualBridge: false,
    }).html;
  }, [origin, version.files, project.themeId]);

  return (
    <div className="w-screen h-screen bg-black relative overflow-hidden">
      {html ? (
        <iframe
          title={project.title}
          srcDoc={html}
          sandbox="allow-scripts allow-forms allow-modals allow-popups"
          className="w-full h-full border-0"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
          正在加载已发布应用...
        </div>
      )}

      {/* Subtle Atoms badge */}
      <Link
        href={`/project/${project.id}`}
        className="fixed bottom-3 right-3 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-200 shadow-lg backdrop-blur transition"
      >
        <AtomsLogo className="w-4 h-4" />
        <span>Built with Atoms Demo · V{version.versionNumber}</span>
      </Link>
    </div>
  );
}
