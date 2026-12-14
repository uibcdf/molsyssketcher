// Each Qt request owns its signal subscription until completion or cancellation.
export function requestQt(channel, method, key, body, deadline) {
  return new Promise((resolve, reject) => {
    let bridge;
    function release() {
      deadline.removeEventListener("abort", abort);
      bridge?.prepared.disconnect(receive);
    }
    function abort() {
      release();
      bridge?.cancel(key);
      reject(deadline.reason);
    }
    function receive(revision, reply) {
      if (revision !== key) return;
      release();
      try {
        resolve(JSON.parse(reply));
      } catch (error) {
        reject(error);
      }
    }
    deadline.throwIfAborted();
    deadline.addEventListener("abort", abort, { once: true });
    channel
      .then((provider) => {
        if (deadline.aborted) return;
        bridge = provider;
        bridge.prepared.connect(receive);
        bridge[method](key, body);
      })
      .catch((error) => {
        release();
        reject(error);
      });
  });
}
