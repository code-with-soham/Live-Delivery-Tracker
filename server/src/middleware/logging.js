import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

export const writeLog = (event) => console.info(JSON.stringify(event));
export function requestLog(log) {
  return (req, res, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    res.locals.requestId = requestId;
    res.set("X-Request-Id", requestId);
    function complete() {
      res.off("finish", complete);
      res.off("close", complete);
      log({
        event: "http",
        requestId,
        method: req.method,
        route: req.route?.path ?? "unmatched",
        status: res.writableFinished ? res.statusCode : null,
        outcome: res.writableFinished ? "finished" : "aborted",
        durationMs: Math.round(performance.now() - start),
        code: res.locals.errorCode,
        securityEvent: res.locals.securityEvent,
      });
    }
    res.once("finish", complete);
    res.once("close", complete);
    next();
  };
}
