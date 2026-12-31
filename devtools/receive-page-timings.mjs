import { writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { openSystem } from "./receive-system-structures.mjs";

// Measure the actual transport for both hosts. Keep all payloads and
// responses intact and retain only the time and name of each operation.
async function observeRequests() {
  const marks = (window.pageTimings = {});
  const begin = (name) => {
    const timing = (marks[name] = { start: performance.now() });
    return () => {
      timing.end = performance.now();
    };
  };
  if (window.molsyssketcherProvider) {
    const bridge = await window.molsyssketcherProvider;
    for (const name of ["inspectSystem", "inspectStructure", "verifyPage"]) {
      const original = bridge[name].bind(bridge);
      bridge[name] = (key, body) => {
        const finish = begin(name);
        function received(replyKey) {
          if (replyKey !== key) return;
          bridge.prepared.disconnect(received);
          finish();
        }
        bridge.prepared.connect(received);
        original(key, body);
      };
    }
  } else {
    const names = new Map([
      ["./system-inventory", "inspectSystem"],
      ["./system-structure", "inspectStructure"],
      ["./verify-quantities", "verifyPage"],
    ]);
    const fetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const name = names.get(args[0]);
      if (!name) return fetch(...args);
      const finish = begin(name);
      const response = await fetch(...args);
      const json = response.json.bind(response);
      response.json = async () => {
        const data = await json();
        finish();
        return data;
      };
      return response;
    };
  }
}

export async function receivePageTimings(ctx) {
  const { page, click, output, check } = ctx;
  await page.waitForFunction(() => !!window.workspaceExample);
  await page.evaluate(observeRequests);
  const results = [];
  for (const [name, expected] of [
    ["temporal-presence", [0, 1]],
    ["1iep-cation-pi", []],
    ["1brs-ionic", [0]],
    ["4g0c-water-bridge", [0]],
    ["1brs-historical", [0, 1, 2, 3, 4, 5, 6, 7]],
  ]) {
    await page.evaluate(() => {
      for (const key of Object.keys(window.pageTimings))
        delete window.pageTimings[key];
    });
    await openSystem(ctx, name);
    await click("#system-open");
    await page.waitForFunction(
      () => document.querySelector("#system-cancel").disabled,
    );
    const result = await page.evaluate(async () => {
      const status = document.querySelector("#system-status").textContent;
      if (status) throw Error(status);
      const { accepted } = workspaceExample.workspace.views.interaction.state;
      const { inspectSystem, inspectStructure, verifyPage } =
        window.pageTimings;
      const settled = performance.now();
      await new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
      const ms = (t) => Math.round(t * 10) / 10;
      const complete = performance.now();
      return {
        verified: accepted.pageVerifiedByHost,
        occurrences: accepted.document.page.native.page.occurrence_indices,
        catalogue: ms(inspectSystem.end - inspectSystem.start),
        structure: ms(inspectStructure.end - inspectStructure.start),
        verification: ms(verifyPage.end - verifyPage.start),
        beforeVerification: ms(verifyPage.start - inspectStructure.end),
        afterVerification: ms(settled - verifyPage.end),
        settle: ms(complete - settled),
        total: ms(complete - inspectStructure.start),
        ordered:
          inspectSystem.end <= inspectStructure.start &&
          inspectStructure.end <= verifyPage.start &&
          verifyPage.end <= settled,
      };
    });
    check(
      name + "_verified",
      result.verified &&
        result.ordered &&
        isDeepStrictEqual(result.occurrences, expected),
    );
    results.push({ name, ...result });
  }
  await ctx.save("#interaction-svg", "timed.svg");
  writeFileSync(
    join(output, "page-ms.json"),
    JSON.stringify(results, null, 2) + "\n",
  );
}
