import assert from "node:assert/strict";
import { once } from "node:events";

const markerPrefix = "molsyssketcher-pointer-input-";
const clockToleranceMs = 0.25;

export async function startPointerEventTrace(session) {
  const markers = [];
  const clicks = [];
  const collect = ({ value }) => {
    for (const event of value) {
      if (event.name.startsWith(markerPrefix)) markers.push(event);
      if (
        event.name === "EventTiming" &&
        event.ph === "b" &&
        event.args?.data?.type === "click"
      )
        clicks.push(event);
    }
  };
  session.on("Tracing.dataCollected", collect);
  try {
    await session.send("Tracing.start", {
      categories: "blink.user_timing,devtools.timeline",
      transferMode: "ReportEvents",
    });
  } catch (error) {
    session.off("Tracing.dataCollected", collect);
    throw error;
  }
  return {
    markerPrefix,
    async finish(samples) {
      try {
        const [result] = await Promise.all([
          once(session, "Tracing.tracingComplete", {
            signal: AbortSignal.timeout(8000),
          }),
          session.send("Tracing.end"),
        ]);
        assert.ok(!result[0].dataLossOccurred, "Chromium trace lost events");
        if (samples === undefined) return;
        assert.equal(
          markers.length,
          samples,
          "Every measured click needs a mark",
        );
        return Array.from({ length: samples }, (_, index) => {
          const found = markers.filter(
            ({ name }) => name === markerPrefix + index,
          );
          assert.equal(found.length, 1, "Expected a unique click mark");
          const [marker] = found;
          const close = clicks.filter(
            ({ pid, tid, ts }) =>
              pid === marker.pid &&
              tid === marker.tid &&
              Math.abs(ts - marker.ts) <= clockToleranceMs * 1000,
          );
          if (close.length !== 1)
            return { status: close.length ? "ambiguous" : "unreported" };
          const { timeStamp, commitFinishTime, duration } = close[0].args.data;
          assert.ok(
            Math.abs(timeStamp - marker.args.data.startTime) <=
              clockToleranceMs,
            "Renderer-relative click time must match the marked input",
          );
          assert.ok(Number.isFinite(duration) && duration >= 0);
          return {
            status: "recorded",
            inputToEventTimingEndMs: duration,
            inputToBrowserCommitFinishMs:
              Number.isFinite(commitFinishTime) && commitFinishTime >= timeStamp
                ? commitFinishTime - timeStamp
                : null,
          };
        });
      } finally {
        session.off("Tracing.dataCollected", collect);
      }
    },
  };
}
