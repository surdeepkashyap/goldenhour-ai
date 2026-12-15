import handler from "vinext/server/fetch-handler";
import {
  setRuntimeDurableObjectNamespace,
  type DurableObjectNamespaceLike,
} from "./lib/cf-env";
export { HandoverCoordinatorDO } from "./lib/handover-do";

interface WorkerCtxWithExports {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
  exports?: {
    HandoverCoordinatorDO?: DurableObjectNamespaceLike;
  };
}

const workerEntry = {
  async fetch(
    request: Request,
    env: Record<string, unknown>,
    ctx: WorkerCtxWithExports
  ): Promise<Response> {
    if (ctx?.exports?.HandoverCoordinatorDO) {
      setRuntimeDurableObjectNamespace(ctx.exports.HandoverCoordinatorDO);
    }
    return handler.fetch(request, env, ctx);
  },
};

export default workerEntry;
