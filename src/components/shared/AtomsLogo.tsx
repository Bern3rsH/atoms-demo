"use client";

import React from "react";
import type { AgentName } from "@/lib/agent/schemas";

export function AtomsLogo({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="#18181b" stroke="#3a3a44" strokeWidth="1.5" />
      <circle cx="16" cy="11" r="4" fill="#f4f4f5" />
      <circle cx="11.2" cy="19.5" r="3.4" fill="#4f7cff" />
      <circle cx="20.8" cy="19.5" r="3.4" fill="#a78bfa" />
    </svg>
  );
}

export function AgentAvatar({ name }: { name: AgentName | null }) {
  const agent = name ?? "Alex";
  if (agent === "Mike") {
    return (
      <div className="w-7 h-7 rounded-full bg-violet-500/20 border border-violet-400/40 text-violet-300 flex items-center justify-center text-xs font-bold shrink-0">
        M
      </div>
    );
  }
  if (agent === "Sarah") {
    return (
      <div className="w-7 h-7 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center text-xs font-bold shrink-0">
        S
      </div>
    );
  }
  return (
    <div className="w-7 h-7 rounded-full bg-atoms-accent/20 border border-atoms-accent/50 text-blue-300 flex items-center justify-center text-xs font-bold shrink-0">
      A
    </div>
  );
}
