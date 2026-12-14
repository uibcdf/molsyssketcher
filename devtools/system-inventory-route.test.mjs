// Exercise the real worker lifecycle with a deliberately stalled local reader.
import assert from "node:assert/strict";
import { once } from "node:events";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createInventoryEndpoint } from "./source-preparation-route.mjs";

test(
  "the loopback host retires the inventory process and its partial file",
  { timeout: 25000 },
  async () => {
    const directory = mkdtempSync(join(tmpdir(), "sketcher-route-"));
    const before = {
      TMPDIR: process.env.TMPDIR,
      MOLSYSSKETCHER_PROVIDER_ROOT: process.env.MOLSYSSKETCHER_PROVIDER_ROOT,
    };
    const endpoint = createInventoryEndpoint();
    const server = createServer(
      (request, response) => void endpoint.handle(request, response),
    );
    const jobs = () =>
      readdirSync(directory).filter((s) => s.startsWith("sketcher-h5msm-"));
    const wait = async (condition) => {
      for (let i = 0; i < 200; i++) {
        if (condition()) return;
        await delay(15);
      }
      assert.fail("Unexpected inventory worker lifetime.");
    };
    try {
      process.env.TMPDIR = process.env.MOLSYSSKETCHER_PROVIDER_ROOT = directory;
      const pkg = join(directory, "devtools");
      mkdirSync(pkg);
      writeFileSync(join(pkg, "__init__.py"), "");
      writeFileSync(
        join(pkg, "system_inventory_worker.py"),
        `
import os,sys,time
from pathlib import Path
raw = sys.stdin.buffer.read()
if raw == b"overflow":
    sys.stdout.buffer.write(b"x" * 2000001)
else:
    (Path(os.environ["TMPDIR"])/"source.h5msm").write_bytes(raw)
    time.sleep(30)
`,
      );
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const post = (body, signal, type = "application/octet-stream") =>
        fetch("http://127.0.0.1:" + server.address().port, {
          method: "POST",
          headers: { "Content-Type": type },
          signal,
          body,
        });
      assert.equal((await post("file", null, "application/json")).status, 415);
      assert.equal((await post("")).status, 413);
      assert.equal((await post("overflow")).status, 502);
      const controller = new AbortController();
      const first = post("cancel", controller.signal);
      await wait(() =>
        jobs().some((path) =>
          readdirSync(join(directory, path)).includes("source.h5msm"),
        ),
      );
      assert.equal((await post("busy")).status, 429);
      controller.abort();
      await assert.rejects(first, { name: "AbortError" });
      await wait(() => !jobs().length);
      const timeout = await post("timeout");
      assert.equal(timeout.status, 504);
      assert.equal((await timeout.json()).code, "provider-timeout");
      assert.deepEqual(jobs(), []);
      const pending = post("stop");
      await wait(() =>
        jobs().some((path) =>
          readdirSync(join(directory, path)).includes("source.h5msm"),
        ),
      );
      await endpoint.stop();
      assert.equal((await pending).status, 502);
      assert.deepEqual(jobs(), []);
    } finally {
      await endpoint.stop();
      server.closeAllConnections();
      server.close();
      for (const [key, value] of Object.entries(before))
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
