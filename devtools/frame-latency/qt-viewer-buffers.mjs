import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const bufferPartition = "partition_alloc/partitions/buffer";
const bucketPrefix = bufferPartition + "/buckets/";

function rendererPidInOwnedUnit() {
  const group = readFileSync("/proc/self/cgroup", "utf8")
    .split("\n")
    .find((line) => line.startsWith("0::/"))
    ?.slice(3);
  const unit = process.env.MOLSYSSKETCHER_LIFETIME_UNIT;
  assert.ok(unit && group?.endsWith(`/${unit}`), "Use the dedicated Qt unit");
  const ids = readFileSync(
    join("/sys/fs/cgroup", group, "cgroup.procs"),
    "utf8",
  )
    .trim()
    .split("\n");
  const renderers = ids.filter((pid) => {
    try {
      const argv = readFileSync(`/proc/${pid}/cmdline`, "utf8");
      return /(?:^|[\0 ])--type=renderer(?=[\0 ]|$)/u.test(argv);
    } catch (error) {
      if (!["ENOENT", "ESRCH"].includes(error.code)) throw error;
      return false;
    }
  });
  assert.equal(renderers.length, 1, "Expected one task-owned Qt renderer");
  return Number(renderers[0]);
}

async function receiveTraceStream(page, handle) {
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { data, base64Encoded, eof } = await page.send("IO.read", {
        handle,
        size: 128 * 1024,
      });
      const chunk = Buffer.from(data, base64Encoded ? "base64" : "utf8");
      size += chunk.length;
      assert.ok(
        size <= 12 * 1024 ** 2,
        "Qt memory trace exceeded its output limit",
      );
      chunks.push(chunk);
      if (eof) return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    }
  } finally {
    await page.send("IO.close", { handle });
  }
}

/** Read one detailed buffer inventory from a task-owned Qt renderer. */
export async function receiveQtViewerBuffers(page) {
  const pid = rendererPidInOwnedUnit();
  const socket = page.socket;
  assert.ok(socket, "Use the Sabueso Qt receiving driver");
  let finish;
  const listener = ({ data }) => {
    if (typeof data !== "string" || !data.includes("Tracing.tracingComplete"))
      return;
    const event = JSON.parse(data);
    if (event.method === "Tracing.tracingComplete") finish?.(event.params);
  };
  socket.addEventListener("message", listener);
  try {
    await page.send("Tracing.start", {
      traceConfig: {
        recordMode: "recordUntilFull",
        traceBufferSizeInKb: 32 * 1024,
        includedCategories: ["disabled-by-default-memory-infra"],
        memoryDumpConfig: { triggers: [] },
      },
      transferMode: "ReturnAsStream",
      streamFormat: "json",
    });
    let request;
    let trace;
    try {
      request = await page.send("Tracing.requestMemoryDump", {
        deterministic: false,
        levelOfDetail: "detailed",
      });
    } finally {
      let timer;
      try {
        const completed = new Promise((resolve, reject) => {
          finish = resolve;
          timer = setTimeout(
            () => reject(Error("Qt memory trace timed out")),
            8_000,
          );
        });
        const [end] = await Promise.all([completed, page.send("Tracing.end")]);
        assert.ok(end.stream, "Qt memory trace did not return a stream");
        trace = await receiveTraceStream(page, end.stream);
        assert.equal(
          end.dataLossOccurred,
          false,
          "Qt memory trace lost events",
        );
      } finally {
        clearTimeout(timer);
      }
    }
    assert.ok(request.success, "Qt memory dump was refused");
    assert.equal(
      rendererPidInOwnedUnit(),
      pid,
      "The renderer changed during the dump",
    );
    const events = trace.traceEvents ?? trace;
    const inventories = events
      .filter((event) => event.pid === pid)
      .map((event) => event.args?.dumps?.allocators)
      .filter((entries) => entries?.[bufferPartition]);
    // This Qt exporter labels the dump events with ID zero. The unique
    // process and the single request in each short trace bind the inventory.
    assert.equal(
      inventories.length,
      1,
      "Missing or ambiguous Qt buffer inventory",
    );
    const [inventory] = inventories;
    const allocated = (row) => {
      const field = row.attrs.allocated_objects_size;
      assert.ok(
        field?.type === "scalar" &&
          field.units === "bytes" &&
          /^[0-9a-f]+$/u.test(field.value),
        "Expected a native allocated byte count",
      );
      const bytes = Number.parseInt(field.value, 16);
      assert.ok(Number.isSafeInteger(bytes));
      return bytes;
    };
    const directMapBytes = [];
    let ordinaryBucketBytes = 0;
    for (const [key, row] of Object.entries(inventory)) {
      if (!key.startsWith(bucketPrefix)) continue;
      const name = key.slice(bucketPrefix.length);
      assert.match(name, /^(?:bucket_\d+|directMap_\d+)$/u);
      if (name.startsWith("directMap_")) directMapBytes.push(allocated(row));
      else ordinaryBucketBytes += allocated(row);
    }
    const allocatedBytes = allocated(inventory[bufferPartition]);
    assert.equal(
      allocatedBytes,
      ordinaryBucketBytes + directMapBytes.reduce((sum, size) => sum + size, 0),
    );
    return {
      requestedGuid: request.dumpGuid,
      allocatedBytes,
      ordinaryBucketBytes,
      directMapBytes: directMapBytes.sort((a, b) => a - b),
    };
  } finally {
    socket.removeEventListener("message", listener);
  }
}
