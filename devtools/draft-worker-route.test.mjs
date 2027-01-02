import assert from "node:assert/strict";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createDraftPreparationEndpoint } from "./source-preparation-route.mjs";

// A task-owned worker exercises the real HTTP boundary and leaves a marker
// only when it has accepted a deliberately stalled request.
const script = String.raw`import base64,json,os,sys,time
from pathlib import Path
for line in sys.stdin.buffer:
    key=json.loads(base64.b64decode(line))["revision"]
    if key.startswith("stall"):
        Path(key).touch()
        time.sleep(40)
    if key=="crash": sys.exit(1)
    if key=="bad": print("{",flush=True); continue
    if key=="large": print("a"*2000001,flush=True); continue
    if key=="duplicate": print("{}\n{}",flush=True); continue
    if key=="typed":
        print(json.dumps(dict(status="failed",code="MSS-RDKIT-MALFORMED")),flush=True)
        continue
    print(json.dumps(dict(kind="molecular-draft-result",revision="other" if key=="wrong" else key,pid=os.getpid())),flush=True)
`;

test(
  "the loopback draft route bounds, recycles and retires its own process",
  { timeout: 50000 },
  async () => {
    const root = mkdtempSync(join(tmpdir(), "draft-worker-"));
    const prior = process.env.MOLSYSSKETCHER_PROVIDER_ROOT;
    const endpoint = createDraftPreparationEndpoint();
    const server = createServer(
      (request, response) => void endpoint.handle(request, response),
    );
    const post = (revision, signal) =>
      fetch("http://127.0.0.1:" + server.address().port, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision }),
        signal,
      });
    const good = async (key) => {
      const response = await post(key);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.revision, key);
      return data.pid;
    };
    const waitFor = async (name) => {
      for (let i = 0; i < 200 && !existsSync(join(root, name)); i++)
        await delay(10);
      assert.ok(existsSync(join(root, name)));
    };
    try {
      process.env.MOLSYSSKETCHER_PROVIDER_ROOT = root;
      const mod = join(root, "devtools");
      mkdirSync(mod);
      writeFileSync(join(mod, "__init__.py"), "");
      writeFileSync(join(mod, "rdkit_adapter.py"), script);
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const first = await good("first");
      assert.equal((await post("typed")).status, 422);
      for (let i = 2; i < 16; i++) assert.equal(await good("r" + i), first);
      assert.notEqual(await good("next"), first);
      for (const key of ["bad", "wrong", "duplicate", "large", "crash"]) {
        const before = await good("before-" + key);
        const rejected = await post(key);
        assert.equal(rejected.status, 502);
        assert.equal((await rejected.json()).code, "provider-failed");
        assert.notEqual(await good("after-" + key), before);
      }
      const active = await good("before-cancel");
      const controller = new AbortController();
      const pending = post("stall-cancel", controller.signal);
      await waitFor("stall-cancel");
      assert.equal((await post("busy")).status, 429);
      controller.abort();
      await assert.rejects(pending, { name: "AbortError" });
      await delay(150);
      assert.notEqual(await good("recovered"), active);
      const timeout = await post("stall-timeout");
      assert.equal(timeout.status, 504);
      assert.equal((await timeout.json()).code, "provider-timeout");
      const idle = await good("idle");
      await delay(15_200);
      assert.notEqual(await good("after-idle"), idle);
      const stopped = post("stall-stop");
      await waitFor("stall-stop");
      await endpoint.stop();
      assert.equal((await stopped).status, 502);
      assert.equal((await post("closed")).status, 502);
    } finally {
      await endpoint.stop();
      server.closeAllConnections();
      server.close();
      if (prior === undefined) delete process.env.MOLSYSSKETCHER_PROVIDER_ROOT;
      else process.env.MOLSYSSKETCHER_PROVIDER_ROOT = prior;
      rmSync(root, { recursive: true, force: true });
    }
  },
);
