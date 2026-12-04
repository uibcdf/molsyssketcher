import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const warmupCycles = 2;
const cyclesPerBlock = 6;

export async function configureQtLifetimeNetwork(send) {
  const recording = process.env.MOLSYSSKETCHER_LIFETIME_RECORD_NETWORK === "1";
  if (!recording) await send("Network.disable");
  return recording;
}

function anonymousMappingBytes(smaps) {
  const bytes = {};
  let label;
  for (const line of smaps.split("\n")) {
    const header =
      /^[a-f\d]+-[a-f\d]+\s+\S+\s+[a-f\d]+\s+[a-f\d]+:[a-f\d]+\s+\d+(?:\s+(.*))?$/u.exec(
        line,
      );
    if (header) {
      const name = header[1] ?? "";
      if (!name) label = "unnamed";
      else if (name === "[heap]") label = "heap";
      else if (name === "[stack]") label = "stack";
      else if (/^\[anon(?:_shmem)?:/u.test(name)) label = name;
      else label = "other";
      continue;
    }
    const anonymous = /^Anonymous:\s+(\d+) kB$/u.exec(line);
    if (anonymous && label !== undefined)
      bytes[label] = (bytes[label] ?? 0) + Number(anonymous[1]) * 1024;
  }
  return Object.keys(bytes).length ? bytes : null;
}

const missingProcess = (error) =>
  ["ENOENT", "ESRCH", "EACCES", "EPERM"].includes(error.code);

function processRole(command, name) {
  const engineRole = command.match(
    /(?:^|[\0 ])--type=(renderer|gpu-process|utility|zygote)(?=[\0 ]|$)/u,
  )?.[1];
  if (engineRole) return engineRole;
  if (/^python[\d.]*$/u.test(name ?? "")) {
    return /(?:^|\0)-m\0sabueso\.explorer\._service(?:\0|$)/u.test(command)
      ? "sabueso-service"
      : "qt-host";
  }
  if (name === "Xvfb") return "xvfb";
  const executable = basename(command.split(/[\0 ]/u, 1)[0]);
  return name === "node" || executable === "node" ? "node" : "other";
}

function readProcessMemory(read, name) {
  try {
    return read(name);
  } catch (error) {
    if (!missingProcess(error)) throw error;
    return "";
  }
}

function processAnonymousMemory(pids, group, afterCollection, mappings) {
  const roles = {};
  let unavailable = 0;
  for (const pid of pids) {
    const read = (name) => readFileSync(`/proc/${pid}/${name}`, "utf8");
    try {
      if (!read("cgroup").split("\n").includes(`0::${group}`)) {
        unavailable++;
        continue;
      }
      const status = read("status");
      const rss = status.match(/^RssAnon:\s+(\d+) kB$/m);
      if (!rss) {
        unavailable++;
        continue;
      }
      const command = read("cmdline");
      const name = status.match(/^Name:\s+([^\n]+)$/m)?.[1];
      const role = processRole(command, name);
      const aggregate = (roles[role] ??= {
        processes: 0,
        rssAnonymousBytes: 0,
      });
      aggregate.processes++;
      aggregate.rssAnonymousBytes += Number(rss[1]) * 1024;
      if (afterCollection) {
        const proportional = (aggregate.proportional ??= {
          observed: 0,
          unavailable: 0,
          anonymousBytes: 0,
        });
        const rollup = readProcessMemory(read, "smaps_rollup");
        const pss = rollup.match(/^Pss_Anon:\s+(\d+) kB$/m);
        if (pss) {
          proportional.observed++;
          proportional.anonymousBytes += Number(pss[1]) * 1024;
        } else proportional.unavailable++;
      }
      if (
        mappings &&
        ["qt-host", "sabueso-service", "renderer"].includes(role)
      ) {
        const inventory = (aggregate.mappings ??= {
          observed: 0,
          unavailable: 0,
          anonymousBytes: {},
        });
        const bytes = anonymousMappingBytes(readProcessMemory(read, "smaps"));
        if (!bytes) {
          inventory.unavailable++;
          continue;
        }
        inventory.observed++;
        for (const [label, amount] of Object.entries(bytes))
          inventory.anonymousBytes[label] =
            (inventory.anonymousBytes[label] ?? 0) + amount;
      }
    } catch (error) {
      if (!missingProcess(error)) throw error;
      unavailable++;
    }
  }
  const sample = { roles, unavailable };
  if (afterCollection) {
    const { heapUsed, heapTotal, external, arrayBuffers } =
      process.memoryUsage();
    sample.receiverHeap = {
      usedBytes: heapUsed,
      totalBytes: heapTotal,
      externalBytes: external,
      arrayBufferBytes: arrayBuffers,
    };
  }
  return sample;
}

/** Sample the complete task-owned Linux unit established before launching a host. */
export function lifecycleUnitSampler(
  unit,
  { processMemory = false, anonymousMappings = false } = {},
) {
  if (!unit) return undefined;
  const group = readFileSync("/proc/self/cgroup", "utf8")
    .split("\n")
    .find((line) => line.startsWith("0::/"))
    ?.slice(3);
  assert.ok(
    /^[A-Za-z0-9_.@-]+\.service$/u.test(unit) && group?.endsWith(`/${unit}`),
    "Run the receiver directly inside its named, dedicated cgroup v2 service",
  );
  const directory = join("/sys/fs/cgroup", group);
  const read = (name) => readFileSync(join(directory, name), "utf8").trim();
  const taskEventsAvailable = existsSync(join(directory, "pids.events"));
  function natural(value) {
    const number = Number(value);
    assert.ok(
      /^\d+$/u.test(value) && Number.isSafeInteger(number),
      "Expected a nonnegative integer from cgroup v2",
    );
    return number;
  }
  const counter = (name) => natural(read(name));
  const statistics = (name) =>
    new Map(
      read(name)
        .split("\n")
        .map((row) => row.split(" ")),
    );
  assert.deepEqual(
    read("cgroup.procs").split("\n").map(natural),
    [process.pid],
    "The service must contain only the receiver before launch",
  );
  const limits = {
    cpuMax: read("cpu.max"),
    memoryHigh: read("memory.high"),
    memoryMax: read("memory.max"),
    pidsMax: read("pids.max"),
  };
  return {
    limits,
    sample({ afterCollection = false } = {}) {
      const memory = statistics("memory.stat");
      const events = statistics("memory.events");
      return {
        memoryBytes: counter("memory.current"),
        peakMemoryBytes: counter("memory.peak"),
        anonymousBytes: natural(memory.get("anon")),
        fileBytes: natural(memory.get("file")),
        kernelBytes: natural(memory.get("kernel")),
        tasks: counter("pids.current"),
        peakTasks: counter("pids.peak"),
        ...(taskEventsAvailable && {
          taskLimitEvents: natural(statistics("pids.events").get("max")),
        }),
        memoryHighEvents: natural(events.get("high")),
        outOfMemoryEvents: natural(events.get("oom")),
        outOfMemoryKills: natural(events.get("oom_kill")),
        ...(processMemory && {
          processAnonymousMemory: processAnonymousMemory(
            read("cgroup.procs").split("\n").map(natural),
            group,
            afterCollection,
            anonymousMappings && afterCollection,
          ),
        }),
      };
    },
  };
}

async function readRendererCounters(send) {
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
}

export async function collectRendererLifetime(send, unit) {
  const beforeCollection = await readRendererCounters(send);
  const unitBeforeCollection = unit?.sample();
  await send("HeapProfiler.collectGarbage");
  const afterCollection = await readRendererCounters(send);
  const unitAfterCollection = unit?.sample({ afterCollection: true });
  return {
    beforeCollection,
    afterCollection,
    ...(unit && {
      unitBeforeCollection,
      unitAfterCollection,
    }),
  };
}

export async function measureRendererLifetime({
  send,
  exercise,
  measuredCycles,
  unit,
  inspect,
}) {
  const samples = [];
  const sample = async (completedCycles) => {
    samples.push({
      completedCycles,
      ...(await collectRendererLifetime(send, unit)),
      ...(inspect && { inspection: await inspect(completedCycles) }),
    });
  };

  await exercise(warmupCycles);
  await sample(0);
  for (let completed = 0; completed < measuredCycles; ) {
    const block = Math.min(cyclesPerBlock, measuredCycles - completed);
    await exercise(block);
    completed += block;
    await sample(completed);
  }
  return { warmupCycles, ...(unit && { unitLimits: unit.limits }), samples };
}

export async function receiveLifecycle({
  page,
  send,
  output,
  check,
  scenario,
  measuredCycles = 24,
  unit,
}) {
  await page.waitForFunction(() => !!window.frameLatency);
  const interactionLayout = await page.evaluate(
    () => frameLatency.interactionLayout,
  );
  const measurement = await measureRendererLifetime({
    send,
    measuredCycles,
    unit,
    async exercise(cycles) {
      const completed = await page.evaluate(
        (request) => frameLatency.exerciseLifecycle(request),
        { scenario, cycles },
      );
      assert.equal(completed, cycles);
    },
  });
  check("fresh_replacement_and_disposal_in_each_cycle", true);
  writeFileSync(
    join(output, "lifecycle-memory.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        scenario,
        ...(interactionLayout && { interactionLayout }),
        ...measurement,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log(`Received ${measuredCycles} complete ${scenario} view cycles.`);
}
