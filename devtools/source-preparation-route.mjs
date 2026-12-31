// Bounded, loopback-only example route. The containing server owns access.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";

const INPUT_BYTES = 1_000_000;
const OUTPUT_BYTES = 2_000_000;
const NATIVE_DEADLINE_MS = 10_000;

const errors = new Map([
  ["MSS-RDKIT-ARGUMENT", 400],
  ["MSS-RDKIT-MALFORMED", 422],
  ["MSS-RDKIT-UNSUPPORTED", 422],
  ["MSS-RDKIT-DRAFT-STEREO", 422],
  ["MSS-RDKIT-MISSING", 503],
  ["MSS-RDKIT-EXECUTION", 500],
  ["MSS-MSM-ARGUMENT", 400],
  ["MSS-MSM-CORRESPONDENCE", 422],
  ["MSS-MSM-QUANTITY", 422],
  ["MSS-MSM-NEGATIVE-LENGTH", 422],
  ["MSS-MSM-CHARGE-SIGN", 422],
  ["MSS-MSM-ANGLE-UNIT", 422],
  ["MSS-MSM-ANGLE-RANGE", 422],
  ["MSS-MSM-READER", 422],
  ["MSS-MSM-CRITERIA", 422],
  ["MSS-MSM-IONIC-DISTANCE", 422],
  ["MSS-MSM-HYDROGEN-DISTANCE", 422],
  ["MSS-MSM-HYDROGEN-ANGLE", 422],
  ["MSS-MSM-GEOMETRY", 422],
  ["MSS-MSM-GEOMETRY-UNAVAILABLE", 422],
  ["MSS-MSM-UNSUPPORTED", 422],
  ["MSS-MSM-EXECUTION", 422],
  ["MSS-MSM-MISSING", 503],
  ["quantity-verification-failed", 422],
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

async function readInput(request, limit) {
  const length = request.headers["content-length"];
  if (length !== undefined && Number(length) > limit) return null;
  const parts = [];
  let size = 0;
  const deadline = setTimeout(() => request.destroy(), NATIVE_DEADLINE_MS);
  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > limit) return null;
      parts.push(chunk);
    }
    return Buffer.concat(parts, size);
  } finally {
    clearTimeout(deadline);
  }
}

function prepare(body, response, onChild, module, resultKind, scratch) {
  return new Promise((done) => {
    const child = spawn("python", module, {
      cwd: process.env.MOLSYSSKETCHER_PROVIDER_ROOT ?? process.cwd(),
      env: scratch ? { ...process.env, TMPDIR: scratch } : process.env,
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
          if (code === 0 && value?.kind === resultKind) {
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

function createEndpoint(module, resultKind, { binary = false } = {}) {
  let occupied = false;
  let child = null;
  return {
    async handle(request, response, structure = false) {
      if (
        request.headers["content-type"]?.split(";")[0]?.trim() !==
        (binary ? "application/octet-stream" : "application/json")
      )
        return fail(
          response,
          415,
          binary ? "expected-binary" : "expected-json",
        );
      if (occupied) return fail(response, 429, "provider-busy");
      occupied = true;
      let scratch;
      try {
        const body = await readInput(
          request,
          binary ? 8 * 1024 ** 2 + (structure ? 4096 : 0) : INPUT_BYTES,
        );
        if (body === null || (binary && !body.length)) {
          response.setHeader("Connection", "close");
          return fail(response, 413, "input-limit");
        }
        if (response.destroyed) return;
        // The parent owns the file even when a timeout kills the reader.
        if (binary) scratch = mkdtempSync(join(tmpdir(), "sketcher-h5msm-"));
        const [status, result] = await prepare(
          body,
          response,
          (active) => {
            child = active;
          },
          binary && structure ? [...module, "--structure"] : module,
          resultKind,
          scratch,
        );
        reply(response, status, result);
      } catch {
        fail(response, 400, "invalid-request");
      } finally {
        child = null;
        occupied = false;
        if (scratch) rmSync(scratch, { recursive: true, force: true });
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

export function createInventoryEndpoint() {
  return createEndpoint(
    ["-B", "-m", "devtools.system_inventory_worker"],
    "h5msm-analysis-inventory",
    { binary: true },
  );
}

export function createPreparationEndpoint() {
  const archive = process.env.MOLSYSSKETCHER_PREPARATION_ARCHIVE;
  if (archive && !isAbsolute(archive))
    throw Error("Supply the absolute path to the staged preparation archive.");
  return createEndpoint(
    archive
      ? ["-I", "-B", archive, "--stdio"]
      : ["-m", "devtools.rdkit_adapter", "--stdio"],
    "molecular-preparation-result",
  );
}

export function createQuantityVerificationEndpoint() {
  return createEndpoint(
    ["-m", "devtools.molsysmt_adapter.verify_page"],
    "interaction-page-verification",
  );
}

export function createDraftPreparationEndpoint() {
  return createEndpoint(
    ["-B", "-m", "devtools.rdkit_adapter", "--draft-stdio"],
    "molecular-draft-result",
  );
}
