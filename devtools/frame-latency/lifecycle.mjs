import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const warmupCycles = 2;
const blockCount = 4;
const cyclesPerBlock = 6;

export async function receiveLifecycle({
  page,
  send,
  output,
  check,
  scenario,
}) {
  await page.waitForFunction(() => !!window.frameLatency);
  const interactionLayout = await page.evaluate(
    () => frameLatency.interactionLayout,
  );
  const counters = async () => {
    const usage = await send("Runtime.getHeapUsage");
    const dom = await send("Memory.getDOMCounters");
    for (const value of [
      usage.usedSize,
      usage.totalSize,
      dom.documents,
      dom.nodes,
      dom.jsEventListeners,
    ])
      assert.ok(
        Number.isFinite(value) && value >= 0,
        "Expected renderer heap and DOM counters",
      );
    return { ...usage, ...dom };
  };
  async function exercise(cycles) {
    const completed = await page.evaluate(
      (request) => frameLatency.exerciseLifecycle(request),
      { scenario, cycles },
    );
    assert.equal(completed, cycles);
  }

  const samples = [];
  const sample = async (completedCycles) => {
    const beforeCollection = await counters();
    await send("HeapProfiler.collectGarbage");
    samples.push({
      completedCycles,
      beforeCollection,
      afterCollection: await counters(),
    });
  };

  await exercise(warmupCycles);
  await sample(0);
  for (let block = 1; block <= blockCount; block++) {
    await exercise(cyclesPerBlock);
    await sample(block * cyclesPerBlock);
  }
  check("fresh_replacement_and_disposal_in_each_cycle", true);
  writeFileSync(
    join(output, "lifecycle-memory.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        scenario,
        warmupCycles,
        ...(interactionLayout && { interactionLayout }),
        samples,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log(
    `Received ${blockCount * cyclesPerBlock} complete ${scenario} view cycles.`,
  );
}
