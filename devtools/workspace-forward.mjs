// Exercise a forwarded browser connection entirely on loopback. Preserve
// the original port, HTTP Host and Origin. Never serve on a LAN address.
import { createServer, connect } from "node:net";
import { once } from "node:events";
import assert from "node:assert/strict";

export async function withForward(url, run) {
  const { hostname, port } = new URL(url);
  assert.equal(hostname, "127.0.0.1");
  const sockets = new Set();
  let connections = 0;
  const relay = createServer((client) => {
    const upstream = connect(Number(port), hostname);
    connections++;
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        sockets.delete(socket);
        client.destroy();
        upstream.destroy();
      });
    }
    client.pipe(upstream).pipe(client);
  });
  relay.listen(Number(port), "127.0.0.2");
  await once(relay, "listening");
  try {
    await run({ forwardedLoopback: true });
    assert(connections > 0);
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise((done) => relay.close(done));
  }
}
