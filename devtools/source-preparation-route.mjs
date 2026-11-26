// Bounded, loopback-only example route. The containing server owns access.
import { spawn } from "node:child_process";

const INPUT_BYTES = 1_000_000;
const OUTPUT_BYTES = 2_000_000;
const NATIVE_DEADLINE_MS = 10_000;

const errors = new Map([
  ["MSS-RDKIT-ARGUMENT", 400],
  ["MSS-RDKIT-MALFORMED", 422],
  ["MSS-RDKIT-UNSUPPORTED", 422],
  ["MSS-RDKIT-MISSING", 503],
  ["MSS-RDKIT-EXECUTION", 500],
]);

function reply(response, status, payload) {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}
const fail = (response, status, code) =>
  reply(response, status, { status: "failed", code });

async function readInput(request) {
  const length = request.headers["content-length"];
  if (length !== undefined && Number(length) > INPUT_BYTES) return null;
  const parts = [];
  let size = 0;
  const deadline = setTimeout(() => request.destroy(), NATIVE_DEADLINE_MS);
  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > INPUT_BYTES) return null;
      parts.push(chunk);
    }
    return Buffer.concat(parts, size);
  } finally {
    clearTimeout(deadline);
  }
}

function prepare(body, response, onChild) {
  return new Promise((done) => {
    const child = spawn("python", ["-m", "devtools.rdkit_adapter", "--stdio"], {
      cwd: process.env.MOLSYSSKETCHER_PROVIDER_ROOT ?? process.cwd(),
      stdio: ["pipe", "pipe", "ignore"],
    });
    onChild(child);
    let timedOut = false;
    let size = 0;
    const parts = [];
    const stop = () => child.kill("SIGKILL");
    const timeout = setTimeout(() => {
      timedOut = true;
      stop();
    }, NATIVE_DEADLINE_MS);
    const onClose = () => {
      if (!response.writableEnded) stop();
    };
    response.once("close", onClose);
    child.stdin.on("error", () => {});
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size > OUTPUT_BYTES) stop();
      else parts.push(chunk);
    });
    child.once("error", () => {});
    child.once("close", (code) => {
      clearTimeout(timeout);
      response.off("close", onClose);
      if (timedOut) {
        done([504, { status: "failed", code: "provider-timeout" }]);
        return;
      }
      if (size <= OUTPUT_BYTES) {
        try {
          const value = JSON.parse(Buffer.concat(parts));
          if (code === 0 && value?.kind === "molecular-preparation-result") {
            done([200, value]);
            return;
          }
          if (
            code === 2 &&
            value?.status === "failed" &&
            errors.has(value.code)
          ) {
            done([
              errors.get(value.code),
              { status: "failed", code: value.code },
            ]);
            return;
          }
        } catch {
          // Leave unexpected process output with the owner.
        }
      }
      done([502, { status: "failed", code: "provider-failed" }]);
    });
    child.stdin.end(body);
  });
}

export function createPreparationEndpoint() {
  let occupied = false;
  let child = null;
  return {
    async handle(request, response) {
      if (
        request.headers["content-type"]?.split(";")[0]?.trim() !==
        "application/json"
      )
        return fail(response, 415, "expected-json");
      if (occupied) return fail(response, 429, "provider-busy");
      occupied = true;
      try {
        const body = await readInput(request);
        if (body === null) {
          response.setHeader("Connection", "close");
          return fail(response, 413, "input-limit");
        }
        if (response.destroyed) return;
        const [status, result] = await prepare(body, response, (active) => {
          child = active;
        });
        reply(response, status, result);
      } catch {
        fail(response, 400, "invalid-request");
      } finally {
        child = null;
        occupied = false;
      }
    },
    stop() {
      const active = child;
      if (!active) return Promise.resolve();
      return new Promise((done) => {
        active.once("close", done);
        active.kill("SIGKILL");
      });
    },
  };
}
