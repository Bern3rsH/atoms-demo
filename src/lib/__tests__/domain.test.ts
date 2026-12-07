import { describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import {
  isSafeProjectPath,
  ProjectFileMapSchema,
  RunRequestSchema,
  VisualEditDraftSchema,
} from "@/lib/agent/schemas";
import {
  canTransitionRunStatus,
  InvalidStateTransitionError,
  isRunStale,
  transitionRunStatus,
} from "@/lib/agent/state-machine";
import { executeRegisteredTool } from "@/lib/agent/tools";
import { buildPreviewHtml, compileProjectFiles } from "@/lib/sandbox/compiler";
import { SlidingWindowRateLimiter } from "@/lib/security/rate-limit";
import { FileStorageAdapter } from "@/lib/db/file-adapter";
import { DISCOVER_TEMPLATES } from "@/lib/templates/discover-templates";
import { extractFallbackCodeBlock, parseToolArguments } from "@/lib/agent/orchestrator";

describe("1. Schema & Security Validation", () => {
  it("rejects path traversal and unsupported file extensions", () => {
    expect(isSafeProjectPath("App.tsx")).toBe(true);
    expect(isSafeProjectPath("components/Card.tsx")).toBe(true);
    expect(isSafeProjectPath("../secret.env")).toBe(false);
    expect(isSafeProjectPath("/etc/passwd")).toBe(false);
    expect(isSafeProjectPath("script.sh")).toBe(false);
  });

  it("validates RunRequest and enforces Visual Edit max pin cap of 5", () => {
    const valid = RunRequestSchema.safeParse({
      prompt: "做一个待办应用",
      idempotencyKey: "req_123456",
      agentMode: "team",
      workflowMode: "build",
    });
    expect(valid.success).toBe(true);

    const tooManyPins = Array.from({ length: 6 }, (_, i) => ({
      id: `p${i}`,
      selector: `h1:nth-of-type(${i + 1})`,
      tagName: "h1",
      currentText: "hi",
    }));
    const invalid = RunRequestSchema.safeParse({
      prompt: "应用修改",
      idempotencyKey: "req_123456",
      visualEdits: tooManyPins,
    });
    expect(invalid.success).toBe(false);

    expect(
      VisualEditDraftSchema.safeParse({
        id: "pin1",
        selector: "header > h1",
        tagName: "h1",
        newText: "新标题",
        styles: { color: "#4f7cff", textAlign: "center" },
      }).success
    ).toBe(true);
  });

  it("rejects oversized project file maps", () => {
    const huge = "x".repeat(600 * 1024);
    const res = ProjectFileMapSchema.safeParse({ "App.tsx": huge });
    expect(res.success).toBe(false);
  });
});

describe("2. Explicit AgentRun State Machine", () => {
  it("allows valid lifecycle transitions and blocks illegal jumps", () => {
    expect(transitionRunStatus("queued", "planning")).toBe("planning");
    expect(transitionRunStatus("planning", "awaiting_approval")).toBe("awaiting_approval");
    expect(transitionRunStatus("awaiting_approval", "executing")).toBe("executing");
    expect(transitionRunStatus("executing", "awaiting_approval")).toBe("awaiting_approval");
    expect(transitionRunStatus("executing", "validating")).toBe("validating");
    expect(transitionRunStatus("validating", "executing")).toBe("executing");
    expect(transitionRunStatus("validating", "completed")).toBe("completed");

    expect(canTransitionRunStatus("completed", "executing")).toBe(false);
    expect(canTransitionRunStatus("queued", "completed")).toBe(false);
    expect(() => transitionRunStatus("completed", "failed")).toThrow(InvalidStateTransitionError);
  });

  it("detects stale active runs for automatic unlock", () => {
    const now = Date.now();
    expect(
      isRunStale({ status: "executing", updatedAt: new Date(now - 120_000).toISOString() }, now)
    ).toBe(true);
    expect(
      isRunStale({ status: "executing", updatedAt: new Date(now - 5_000).toISOString() }, now)
    ).toBe(false);
    expect(
      isRunStale({ status: "completed", updatedAt: new Date(now - 999_000).toISOString() }, now)
    ).toBe(false);
  });
});

describe("3. Tool Registry & Multi-File Sandbox Compiler", () => {
  it("blocks file mutation tools when Plan approval gate is active", () => {
    const staging: Record<string, string> = {};
    const out = executeRegisteredTool(
      "write_files",
      {
        files: [{ path: "App.tsx", content: "export default function App(){return <div/>}" }],
        versionLabel: "test",
        summary: "test",
      },
      { agentName: "Alex", stagingFiles: staging, allowMutations: false }
    );
    expect(out.ok).toBe(false);
    expect(Object.keys(staging)).toHaveLength(0);
  });

  it("compiles multi-file TSX + relative imports + lucide-react cleanly and catches disallowed packages", () => {
    const good = compileProjectFiles({
      "components/Badge.tsx": `import React from "react"; export function Badge({ text }: { text: string }) { return <span>{text}</span>; }`,
      "App.tsx": `import React from "react"; import { Sparkles } from "lucide-react"; import { Badge } from "./components/Badge"; export default function App() { return <div><Sparkles /><Badge text="ok" /></div>; }`,
    });
    expect(good.ok).toBe(true);
    expect(good.entryFile).toBe("App.tsx");
    expect(Object.keys(good.compiledModules)).toHaveLength(2);

    const badPkg = compileProjectFiles({
      "App.tsx": `import axios from "axios"; export default function App() { return <div>{String(axios)}</div>; }`,
    });
    expect(badPkg.ok).toBe(false);
    expect(badPkg.errors[0]?.message).toContain("axios");

    const badSyntax = compileProjectFiles({
      "App.tsx": `export default function App() { return <div><span></div>; }`,
    });
    expect(badSyntax.ok).toBe(false);

    const missingRootEntry = compileProjectFiles({
      "data.ts": `export const items = [1, 2, 3];`,
      "components/Header.tsx": `import React from "react"; export default function Header() { return <header>Nav</header>; }`,
    });
    expect(missingRootEntry.ok).toBe(false);
    expect(missingRootEntry.entryFile).toBeNull();
  });

  it("all built-in Discover templates compile cleanly with zero errors", () => {
    expect(DISCOVER_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    for (const tpl of DISCOVER_TEMPLATES) {
      const compiled = compileProjectFiles(tpl.files);
      expect(compiled.ok, `Template ${tpl.id} failed: ${JSON.stringify(compiled.errors)}`).toBe(
        true
      );
      const { html } = buildPreviewHtml(tpl.files, { origin: "http://localhost:3000" });
      expect(html).toContain("/vendor/sandbox-libs.js");
      expect(html).toContain("atoms:element-selected");
      expect(html).toContain("__ATOMS_SAFE_STORAGE__");
    }
  });

  it("extracts fallback TSX code blocks when model skips tool calling", () => {
    const extracted = extractFallbackCodeBlock(
      "这是代码：\n```tsx\nexport default function App() { return <h1>Hello</h1>; }\n```"
    );
    expect(extracted?.path).toBe("App.tsx");
    expect(extracted?.content).toContain("Hello");
  });

  it("reports truncated tool JSON explicitly instead of swallowing into empty object, and supports write_file + map normalization", () => {
    const truncated = parseToolArguments('{"files":[{"path":"App.tsx","content":"unterminated', "length");
    expect(truncated.ok).toBe(false);
    if (!truncated.ok) {
      expect(truncated.error).toContain("截断");
      expect(truncated.error).toContain("write_file");
    }

    const staging: Record<string, string> = {};
    const singleOut = executeRegisteredTool(
      "write_file",
      {
        path: "App.tsx",
        content: "export default function App() { return <div>ok</div>; }",
        versionLabel: "单文件写入",
      },
      { agentName: "Alex", stagingFiles: staging, allowMutations: true }
    );
    expect(singleOut.ok).toBe(true);
    expect(staging["App.tsx"]).toContain("ok");

    const mapOut = executeRegisteredTool(
      "write_files",
      {
        files: { "styles.css": "body { color: #fff; }" },
        versionLabel: "字典归一化",
        summary: "测试兼容字典格式",
      },
      { agentName: "Alex", stagingFiles: staging, allowMutations: true }
    );
    expect(mapOut.ok).toBe(true);
    expect(staging["styles.css"]).toContain("#fff");

    let emittedClarificationId: string | null = null;
    const clrOut = executeRegisteredTool(
      "ask_clarification",
      {
        question: "请选择你想做的项目方向",
        options: ["网页工具", "互动小游戏", "数据看板"],
      },
      {
        agentName: "Alex",
        stagingFiles: staging,
        allowMutations: true,
        onClarificationEmitted: (c) => {
          emittedClarificationId = c.id;
        },
      }
    );
    expect(clrOut.ok).toBe(true);
    expect(clrOut.clarification?.status).toBe("pending");
    expect(emittedClarificationId).toBe(clrOut.clarification?.id);
  });
});

describe("4. Rate Limiter & Storage Persistence (CRUD, Restore, Remix, Publish, Corrupt Recovery)", () => {
  it("enforces sliding window rate limits cleanly", () => {
    const limiter = new SlidingWindowRateLimiter(10_000, 2);
    expect(limiter.check("1.2.3.4", 1000).allowed).toBe(true);
    expect(limiter.check("1.2.3.4", 2000).allowed).toBe(true);
    const third = limiter.check("1.2.3.4", 3000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
    expect(limiter.check("1.2.3.4", 12_000).allowed).toBe(true);
  });

  it("persists projects/versions, supports restore/remix/publish isolation, and recovers from corrupt JSON", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "atoms-demo-test-"));
    const dbFile = path.join(tmpDir, "db.json");
    const db = new FileStorageAdapter(dbFile);

    const created = await db.createProject({
      title: "记账本",
      initialFiles: { "App.tsx": "export default function App(){return <div>V1</div>}" },
      initialVersionLabel: "初始版",
    });
    expect(created.versions).toHaveLength(1);
    const v1 = created.versions[0];

    const v2 = await db.createVersion({
      projectId: created.project.id,
      label: "第二版",
      summary: "新增统计",
      files: { "App.tsx": "export default function App(){return <div>V2</div>}" },
    });
    expect(v2.versionNumber).toBe(2);

    // Publish V2
    const pub = await db.publishProject(created.project.id, "my-ledger");
    expect(pub?.project.publishSlug).toBe("my-ledger");
    expect(pub?.version.id).toBe(v2.id);

    // Create V3 without re-publishing -> published snapshot must stay at V2
    const v3 = await db.createVersion({
      projectId: created.project.id,
      label: "第三版草稿",
      summary: "测试隔离",
      files: { "App.tsx": "export default function App(){return <div>V3</div>}" },
    });
    const fetchedPub = await db.getPublishedBySlug("my-ledger");
    expect(fetchedPub?.version.id).toBe(v2.id);
    expect(fetchedPub?.version.id).not.toBe(v3.id);

    // Restore V1 -> active becomes V1 while keeping all 3 versions
    const restored = await db.restoreVersion(created.project.id, v1.id);
    expect(restored?.activeVersionId).toBe(v1.id);
    const detailAfterRestore = await db.getProjectDetail(created.project.id);
    expect(detailAfterRestore?.versions).toHaveLength(3);

    // Remix from V2 -> creates independent project
    const remixed = await db.remixFromVersion(created.project.id, v2.id, "记账本副本");
    expect(remixed?.project.id).not.toBe(created.project.id);
    expect(remixed?.versions[0]?.files["App.tsx"]).toContain("V2");

    // Corrupt file recovery -> should not crash
    await fs.writeFile(dbFile, "{broken json!!!", "utf8");
    const recoveredList = await db.listProjects();
    expect(Array.isArray(recoveredList)).toBe(true);

    await fs.rm(tmpDir, { recursive: true, force: true });
  });
});
