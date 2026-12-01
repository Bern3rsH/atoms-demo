import React from "react";
import { getStorage } from "@/lib/db";
import { DashboardClient } from "@/components/dashboard/DashboardClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const storage = getStorage();
  const projects = await storage.listProjects();
  const llmConfigured = Boolean(process.env.DEEPSEEK_API_KEY?.trim());

  return (
    <DashboardClient
      initialProjects={projects}
      storageMode={storage.mode}
      llmConfigured={llmConfigured}
    />
  );
}
