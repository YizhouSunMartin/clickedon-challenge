import { extractJson } from "./extract-json";
import { mockStream, type MockBehavior, type MockState } from "./anthropic-mock";

export interface GenerateInput {
  /** Drives the mock streaming client (see anthropic-mock.ts). */
  behavior: MockBehavior;
  /** Hands the finished draft to the next pipeline stage. May reject. */
  advanceToNextStage: () => Promise<void>;
  /** Returns true once the draft passes review. Scripted by callers/tests. */
  reviewPasses: (attempt: number) => boolean;
}

export interface GenerateResult {
  status: "ok" | "error";
  attempts: number;
}

const MAX_REVISIONS = 3;

/**
 * Runs one content-generation pass: stream a draft, extract it, revise until it
 * passes review, then hand off to the next stage.
 *
 * This is a faithful (stripped-down) reproduction of the real pipeline — and it
 * ships with three real bugs from that pipeline. Your job is to fix them so the
 * test suite passes. See the README for the symptoms. (Do not edit the tests.)
 */
export async function generate(input: GenerateInput): Promise<GenerateResult> {
  const state: MockState = { calls: 0 };

  let extracted = false;

  for (let attempt = 0; attempt < MAX_REVISIONS; attempt += 1) {
    try {
      const text = await mockStream(input.behavior, state);
      extractJson(text);
      extracted = true;
      break;
    } catch {
      // Retry transient failures such as 429 errors or truncated streams.
    }
  }

  if (!extracted) {
    return { status: "error", attempts: MAX_REVISIONS };
  }

  let attempt = 0;

  while (!input.reviewPasses(attempt)) {
    attempt += 1;

    if (attempt >= MAX_REVISIONS) {
      return { status: "error", attempts: attempt };
    }
  }

  try {
    await input.advanceToNextStage();
  } catch {
    return { status: "error", attempts: attempt };
  }

  return { status: "ok", attempts: attempt };
}

export { MAX_REVISIONS };
