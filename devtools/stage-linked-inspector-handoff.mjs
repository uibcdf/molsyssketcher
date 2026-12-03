import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { resourceRoot } from "./conda-build/installed-resources.mjs";
import { stageExample } from "./staged-example.mjs";

const [admittedSite, resourcePrefix, destination, ...extra] =
  process.argv.slice(2);
assert.ok(
  admittedSite && resourcePrefix && destination && !extra.length,
  "Supply the admitted 1BRS site, qualified resource prefix and new site path.",
);

const admittedDigest =
  "52273eff7f7a1f9cdc962453c99a164fd081e876b4e4cdaaf7f10b6322476a6c";
const sha = (value) => createHash("sha256").update(value).digest("hex");
const readAdmitted = (path) => readFileSync(join(admittedSite, path));
const originalManifest = readAdmitted("handoff-manifest.json");
assert.equal(
  sha(originalManifest),
  admittedDigest,
  "Use 1brs-native-controls@1.",
);
const browserManifest = JSON.parse(originalManifest);
const declared = new Map(
  browserManifest.files.map((row) => [row.path, row.sha256]),
);
const bindingBytes = readAdmitted("sabueso-link.json");
assert.equal(
  sha(bindingBytes),
  "d6a8316f3a808359d4bf5c2bd5c67dcfd3a244603c5f6ca8d738e97d6dd2f7d0",
  "Use the original Sabueso 1BRS Card/Deck binding.",
);
const binding = JSON.parse(bindingBytes);
assert.equal(binding.handoffSha256, admittedDigest);
assert.equal(
  sha(readFileSync(join(resourcePrefix, resourceRoot, "asset-manifest.json"))),
  "6c4c842fb7b679f28b67064d91cb938539993baae17ab7c8e5e8d9a9a5d985a9",
  "Use the qualified D49 resource prefix with the native inspector.",
);

const retainedFiles = [
  "index.html",
  "structure.html",
  "structure.mjs",
  "viewer.js",
  "linked.json",
];
const files = {};
for (const path of [...retainedFiles, "linked.mjs"]) {
  const bytes = readAdmitted(path);
  assert.equal(
    sha(bytes),
    declared.get(path),
    `Admitted 1BRS file changed: ${path}`,
  );
  files[path] = bytes;
}
assert.equal(
  sha(readFileSync(new URL("./serve-staged-example.mjs", import.meta.url))),
  declared.get("server.mjs"),
);

// The admitted preview owns the frame, model and view lifecycle. Attach the
// inspector to that view and retire it before disposing the view on Close.
const edits = [
  [
    "import {\n  createInteractionSvgView,",
    "import {\n  createInteractionInspector,\n  createInteractionSvgView,",
  ],
  [
    'const diagram = createInteractionSvgView(document.querySelector("#diagram"), {',
    `const diagramHost = document.querySelector("#diagram");
const inspectorHost = document.createElement("div");
inspectorHost.id = "interaction-inspector";
diagramHost.after(inspectorHost);
let inspector;
const diagram = createInteractionSvgView(diagramHost, {`,
  ],
  [
    "  unlock();\n  bindButton.click();",
    `  inspector = createInteractionInspector(inspectorHost, diagram, {
    search: true,
    announceSelection(message) {
      return !document.dispatchEvent(
        new CustomEvent("molsyssketcher-inspector-announcement", {
          detail: message,
          cancelable: true,
        }),
      );
    },
  });
  unlock();
  bindButton.click();`,
  ],
  [
    "  try {\n    diagram.dispose();",
    "  try {\n    inspector?.dispose();\n    inspectorHost.remove();\n    diagram.dispose();",
  ],
];
let app = files["linked.mjs"].toString("utf8");
for (const [original, replacement] of edits) {
  assert.ok(
    app.includes(original) &&
      app.indexOf(original) === app.lastIndexOf(original),
  );
  app = app.replace(original, replacement);
}
files["linked.mjs"] = app;

const site = resolve(destination);
stageExample(site, {
  kind: browserManifest.kind,
  installedPrefix: resourcePrefix,
  files,
});
try {
  const handoffSha256 = sha(readFileSync(join(site, "handoff-manifest.json")));
  writeFileSync(
    join(site, "sabueso-link.json"),
    JSON.stringify({ ...binding, handoffSha256 }, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      handoff: "1brs-inspector-announcements@1",
      site,
      baseManifestSha256: admittedDigest,
      manifestSha256: handoffSha256,
      modelSha256: declared.get("linked.json"),
      viewerSha256: declared.get("viewer.js"),
    }),
  );
} catch (error) {
  rmSync(site, { recursive: true, force: true });
  throw error;
}
