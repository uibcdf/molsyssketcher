// Development-only static receiving. The application owns production transport.
import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import {
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(readFileSync(join(root, "handoff-manifest.json")));
if (
  manifest.schemaVersion !== 1 ||
  ![
    "molecular-source-example",
    "interaction-navigation-example",
    "linked-interaction-example",
    "frame-latency-example",
    "scientific-layer-example",
    "interaction-investigation-example",
    "molecular-reading-example",
    "molecular-import-example",
    "ligand-contact-example",
    "interface-surface-example",
    "peptide-interface-example",
    "open-fragments-example",
    "workspace-example",
    "editor-draft-experiment",
  ].includes(manifest.kind) ||
  !Array.isArray(manifest.files) ||
  manifest.files.length > 256
)
  throw Error("Supply a finite staged 2D example manifest.");
const files = new Map();
let bytes = 0;
for (const entry of manifest.files) {
  if (
    typeof entry.path !== "string" ||
    entry.path.split("/").some((p) => !p || p === "." || p === "..") ||
    files.has(entry.path)
  )
    throw Error("Unsafe or duplicate example asset path.");
  const path = resolve(root, entry.path);
  if (
    !path.startsWith(root + sep) ||
    realpathSync(path) !== path ||
    !lstatSync(path).isFile()
  )
    throw Error("Use in-tree regular example assets.");
  const data = readFileSync(path);
  bytes += data.length;
  if (
    bytes > 16 * 1024 ** 2 ||
    createHash("sha256").update(data).digest("hex") !== entry.sha256
  )
    throw Error("Example asset budget or digest mismatch.");
  files.set(entry.path, data);
}
let preparation;
let verification;
let draftPreparation;
let inventory;
const workspace = manifest.kind === "workspace-example";
if (workspace && files.has("system-catalogue.mjs")) {
  if (!files.has("provider-route.mjs"))
    throw Error("Missing inventory provider.");
  const { createInventoryEndpoint } = await import("./provider-route.mjs");
  inventory = createInventoryEndpoint();
}
if (
  manifest.kind === "molecular-import-example" ||
  (workspace && files.has("draft-editor.mjs"))
) {
  if (!files.has("provider-route.mjs")) throw Error("Missing local provider.");
  const { createPreparationEndpoint } = await import("./provider-route.mjs");
  preparation = createPreparationEndpoint();
}
if (
  (manifest.kind === "interaction-investigation-example" ||
    (workspace &&
      (inventory ||
        files.get("index.html").includes('name="verify-quantities"')))) &&
  files.has("provider-route.mjs")
) {
  const { createQuantityVerificationEndpoint } = await import(
    "./provider-route.mjs"
  );
  verification = createQuantityVerificationEndpoint();
}
if (manifest.kind === "workspace-example" && files.has("draft-editor.mjs")) {
  if (!files.has("provider-route.mjs"))
    throw Error("Missing local draft provider.");
  const { createDraftPreparationEndpoint } = await import(
    "./provider-route.mjs"
  );
  draftPreparation = createDraftPreparationEndpoint();
}
const token = randomBytes(24).toString("hex"),
  prefix = `/${token}/`;
const runtime = mkdtempSync(join(tmpdir(), "molsyssketcher-example-access-"));
let origin;
const server = createServer((request, response) => {
  const target = new URL(request.url, "http://127.0.0.1");
  const reject = (code) => {
    response.writeHead(code);
    response.end();
  };
  if (
    request.headers.host !== new URL(origin).host ||
    (request.headers.origin && request.headers.origin !== origin) ||
    request.headers["sec-fetch-site"] === "cross-site"
  )
    return reject(403);
  if (!target.pathname.startsWith(prefix)) return reject(404);
  const path = target.pathname.slice(prefix.length) || "index.html";
  if ((path === "system-inventory" || path === "system-structure") && inventory)
    return request.method === "POST"
      ? void inventory.handle(request, response, path === "system-structure")
      : reject(405);
  if (path === "prepare" && preparation)
    return request.method === "POST"
      ? void preparation.handle(request, response)
      : reject(405);
  if (path === "verify-quantities" && verification)
    return request.method === "POST"
      ? void verification.handle(request, response)
      : reject(405);
  if (path === "prepare-draft" && draftPreparation)
    return request.method === "POST"
      ? void draftPreparation.handle(request, response)
      : reject(405);
  if (!["GET", "HEAD"].includes(request.method)) return reject(405);
  const data = files.get(path);
  if (!data) return reject(404);
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; object-src 'none'; frame-ancestors 'self'" +
      (manifest.kind === "linked-interaction-example" ||
      (workspace && files.has("system-viewer.mjs") && path === "index.html")
        ? "; frame-src 'self'"
        : ""),
  );
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader(
    "Content-Type",
    /\.(?:m?js)$/.test(path)
      ? "application/javascript"
      : path.endsWith(".json")
        ? "application/json"
        : path.endsWith(".html")
          ? "text/html"
          : "text/plain",
  );
  response.writeHead(200);
  response.end(request.method === "HEAD" ? undefined : data);
});
try {
  await new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", done);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  const accessFile = join(runtime, "access.json");
  writeFileSync(
    accessFile,
    JSON.stringify({ url: origin + prefix, pid: process.pid }) + "\n",
    { mode: 0o600, flag: "wx" },
  );
  // The credential-bearing URL is deliberately kept out of logs and exports.
  console.log(JSON.stringify({ ready: true, accessFile }));
} catch (error) {
  server.close();
  rmSync(runtime, { recursive: true, force: true });
  throw error;
}
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  const native = [preparation, verification, draftPreparation, inventory].map(
    (endpoint) => endpoint?.stop(),
  );
  const listener = new Promise((done) => server.close(done));
  server.closeAllConnections();
  void Promise.all([listener, ...native]).then(() => {
    rmSync(runtime, { recursive: true, force: true });
    process.exit(0);
  });
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
