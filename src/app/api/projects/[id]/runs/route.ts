import { NextResponse } from "next/server";
import { RunRequestSchema } from "@/lib/agent/schemas";
import { executeAgentRun, type AgentStreamEvent } from "@/lib/agent/orchestrator";
import { getStorage } from "@/lib/db";
import { extractClientIp, runRateLimiter } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;

  // 1. Rate limit guard
  const clientIp = extractClientIp(request.headers);
  const limit = runRateLimiter.check(clientIp);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `请求过于频繁，请在 ${limit.retryAfterSeconds} 秒后重试。`,
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  // 2. Input Schema validation
  const rawBody = await request.json().catch(() => null);
  const parsed = RunRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues.map((i) => i.message).join("; ") },
      { status: 400 }
    );
  }

  const storage = getStorage();
  const detail = await storage.getProjectDetail(projectId);
  if (!detail) {
    return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  }

  // 3. Idempotency & concurrency lock
  const existingByKey = await storage.getRunByIdempotencyKey(projectId, parsed.data.idempotencyKey);
  if (existingByKey) {
    return NextResponse.json(
      { error: "重复请求已被幂等拦截，请勿重复提交。", runId: existingByKey.id },
      { status: 409 }
    );
  }

  const activeRun = await storage.getActiveRun(projectId);
  if (activeRun) {
    return NextResponse.json(
      { error: "当前项目已有任务正在执行，请等待完成或先点击停止。", runId: activeRun.id },
      { status: 409 }
    );
  }

  const run = await storage.createRun({
    projectId,
    idempotencyKey: parsed.data.idempotencyKey,
    agentMode: parsed.data.agentMode,
    workflowMode: parsed.data.workflowMode,
  });

  // 4. SSE stream for real-time agent narration, tool receipts, and version commits
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const sendEvent = (event: AgentStreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };

      try {
        await executeAgentRun({
          storage,
          detail,
          request: parsed.data,
          runId: run.id,
          signal: request.signal,
          emit: sendEvent,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "执行异常";
        sendEvent({ type: "run_error", runId: run.id, message });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
