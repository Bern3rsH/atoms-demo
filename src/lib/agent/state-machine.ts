import { RUN_STALE_TIMEOUT_MS, type RunEntity, type RunStatus } from "./schemas";

export const ALLOWED_RUN_TRANSITIONS: Record<RunStatus, readonly RunStatus[]> = {
  queued: ["planning", "executing", "cancelled", "failed"],
  planning: ["awaiting_approval", "executing", "cancelled", "failed"],
  awaiting_approval: ["executing", "cancelled", "failed"],
  executing: ["awaiting_approval", "validating", "cancelled", "failed"],
  validating: ["executing", "completed", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
};

export const ACTIVE_RUN_STATUSES: ReadonlySet<RunStatus> = new Set([
  "queued",
  "planning",
  "executing",
  "validating",
]);

export const TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus> = new Set([
  "completed",
  "failed",
  "cancelled",
]);

export class InvalidStateTransitionError extends Error {
  public readonly from: RunStatus;
  public readonly to: RunStatus;

  constructor(from: RunStatus, to: RunStatus) {
    super(`非法状态转移: ${from} -> ${to}`);
    this.name = "InvalidStateTransitionError";
    this.from = from;
    this.to = to;
  }
}

export function canTransitionRunStatus(from: RunStatus, to: RunStatus): boolean {
  return ALLOWED_RUN_TRANSITIONS[from].includes(to);
}

export function transitionRunStatus(from: RunStatus, to: RunStatus): RunStatus {
  if (!canTransitionRunStatus(from, to)) {
    throw new InvalidStateTransitionError(from, to);
  }
  return to;
}

export function isActiveRunStatus(status: RunStatus): boolean {
  return ACTIVE_RUN_STATUSES.has(status);
}

export function isTerminalRunStatus(status: RunStatus): boolean {
  return TERMINAL_RUN_STATUSES.has(status);
}

export function isRunStale(run: Pick<RunEntity, "status" | "updatedAt">, nowMs: number = Date.now()): boolean {
  if (!isActiveRunStatus(run.status)) {
    return false;
  }
  const updatedMs = Date.parse(run.updatedAt);
  if (Number.isNaN(updatedMs)) {
    return true;
  }
  return nowMs - updatedMs > RUN_STALE_TIMEOUT_MS;
}
