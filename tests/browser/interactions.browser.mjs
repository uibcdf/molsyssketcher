import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { startBrowserServer } from "../../devtools/browser-server.mjs";
import { createSyntheticInteractionExtent } from "../helpers/interaction-extent.mjs";
import { readSvgAccessibility } from "../helpers/svg-accessibility.mjs";
const evidence = resolve(
  process.env.MOLSYSSKETCHER_INTERACTION_EVIDENCE_DIR ??
    "/tmp/molsyssketcher-interaction-review",
);
mkdirSync(evidence, { recursive: true });
let server, browser;
const drawings = [];
before(async () => {
  server = await startBrowserServer();
  browser = await chromium.launch({
    headless: true,
    ...(process.env.MOLSYSSKETCHER_BROWSER_EXECUTABLE
      ? { executablePath: process.env.MOLSYSSKETCHER_BROWSER_EXECUTABLE }
      : {}),
  });
  console.log(`Interaction browser: ${browser.version()}`);
});
after(async () => {
  writeFileSync(
    join(evidence, "drawings.json"),
    JSON.stringify(drawings, null, 2),
  );
  writeFileSync(
    join(evidence, "browser.json"),
    JSON.stringify(
      {
        browser: browser?.version(),
        fragments: drawings.length,
        scope: "finite native diagram SVG composition",
      },
      null,
      2,
    ),
  );
  await browser?.close();
  await server?.close();
});

test("the local diagram gallery switches modes/themes and toggles native group summaries", async () =>
  withPage(async (page) => {
    await page.goto(`${server.url}/examples/interaction-gallery.html`);
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        ?.textContent.includes("ligand-centered"),
    );
    await page.selectOption("#case", "one-water-interface-centered");
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        .textContent.includes("interface-centered"),
    );
    assert.equal(await page.locator("[data-group-id]").count(), 1);
    await page.click("#grouping");
    await page.waitForFunction(
      () =>
        document.querySelector("#grouping").textContent ===
        "Show group summaries",
    );
    assert.equal(await page.locator("[data-group-id]").count(), 0);
    await page.selectOption("#theme", "dark");
    await page.waitForFunction(
      () =>
        document.querySelector("#diagram > svg")?.style.background ===
        "rgb(21, 32, 43)",
    );
    assert.equal(
      await page.locator("[data-molsyssketcher-measurement]").count(),
      1,
    );
  }));
async function withPage(work, options = {}) {
  const context = await browser.newContext({
      viewport: { width: 1300, height: 1100 },
      ...options,
    }),
    page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === server.url ? r.continue() : r.abort(),
  );
  try {
    await page.goto(`${server.url}/tests/browser/harness.html`);
    await page.waitForFunction(() => window.ready);
    await page.evaluate(async () => {
      window.diagrams = (
        await (await fetch("/tests/data/interaction-diagrams.json")).json()
      ).cases;
      document.querySelector("#a").style.cssText = "width:1100px;height:900px";
    });
    await work(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

// An embedding can recycle the same DOM slot before a non-cooperative
// preparer or verifier answers. No workspace controller owns these views.
for (const kind of ["molecular", "interaction"])
  test(`independent ${kind} inspectors survive a sibling's late reply and remount`, async () =>
    withPage(async (page) => {
      const result = await page.evaluate(async (kind) => {
        const molecular = kind === "molecular";
        const makeView = molecular
          ? api.createMolecularSvgView
          : api.createInteractionSvgView;
        const inspect = molecular
          ? api.createMolecularInspector
          : api.createInteractionInspector;
        const input = molecular ? corpus[0].document : diagrams[0].input;
        const later = corpus[1].document;
        const held = Promise.withResolvers();
        const entered = Promise.withResolvers();
        const host = document.querySelector("#a");
        const other = document.querySelector("#b");
        const marker = host.appendChild(document.createElement("span"));
        const first = makeView(
          host,
          { instanceId: "first" },
          async (_, { signal }) => {
            if (!molecular && !first.state.accepted) return true;
            entered.resolve(signal);
            await held.promise;
            return molecular
              ? {
                  schemaVersion: 1,
                  kind: "molecular-preparation-result",
                  document: later,
                  exports: {
                    smiles: later.original.data,
                    mol: "opaque-owner-mol",
                  },
                }
              : true;
          },
        );
        await first.replace(input);
        const inspector = inspect(host, first);
        const select = host.querySelector("fieldset button");
        select.click();
        const firstPick = first.state.selection;
        const sibling = makeView(other, { instanceId: "sibling" });
        await sibling.replace(input);
        const adjacent = inspect(other, sibling);
        other.querySelector("fieldset button").click();
        const before = sibling.state;
        const snapshot = JSON.stringify(sibling.exportSnapshot());
        const surface = other.querySelector(":scope > svg");
        const pending = first.replace(
          molecular
            ? {
                schemaVersion: 1,
                kind: "molecular-preparation-request",
                documentId: later.id,
                original: later.original,
                context: later.context,
              }
            : diagrams[1].input,
        );
        const signal = await Promise.race([
          entered.promise,
          pending.then(() => {
            throw Error("Replacement never reached the host");
          }),
        ]);
        const owner = (pick) =>
          molecular ? pick.instanceId : pick.native.instanceId;
        const kept =
          first.state.selection === firstPick &&
          owner(firstPick) === "first" &&
          owner(before.selection) === "sibling" &&
          (molecular ||
            (first.state.accepted.pageVerifiedByHost &&
              !before.accepted.pageVerifiedByHost));
        inspector.dispose();
        first.dispose();
        const retired = await Promise.race([
          pending.then((r) => r.status),
          new Promise((resolve) =>
            requestAnimationFrame(() => resolve("still pending")),
          ),
        ]);
        const onlyHost = host.childNodes.length === 1 && marker.isConnected;
        const fresh = makeView(host, { instanceId: "fresh" });
        await fresh.replace(input);
        const replacement = inspect(host, fresh);
        const scene = fresh.state.accepted;
        select.click();
        held.resolve();
        await pending;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const report = {
          kept,
          retired,
          aborted: signal.aborted,
          onlyHost,
          fresh:
            fresh.state.accepted === scene &&
            !fresh.state.selection &&
            host.querySelectorAll(":scope > svg").length === 1 &&
            host.querySelectorAll(":scope > fieldset").length === 1,
          independent:
            before.selection === sibling.state.selection &&
            before.accepted === sibling.state.accepted &&
            surface === other.querySelector(":scope > svg") &&
            JSON.stringify(sibling.exportSnapshot()) === snapshot,
        };
        replacement.dispose();
        fresh.dispose();
        adjacent.dispose();
        sibling.dispose();
        return report;
      }, kind);
      assert.deepEqual(result, {
        kept: true,
        retired: "disposed",
        aborted: true,
        onlyHost: true,
        fresh: true,
        independent: true,
      });
    }));

test("canceling a single diagram ignores late verification and keeps the selected role", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const held = Promise.withResolvers();
      const entered = Promise.withResolvers();
      let calls = 0;
      const workspace = api.createSketcherWorkspace(
        document.querySelector("#a"),
        { instanceId: "single-verify" },
        async (_page, { signal }) => {
          if (++calls === 2) {
            entered.resolve(signal);
            await held.promise;
          }
          return true;
        },
      );
      try {
        const { interaction, molecular } = workspace.views;
        await interaction.replace(diagrams[0].input);
        const { scene } = interaction.state.accepted;
        interaction.setSelection(scene.incidences[0].id, scene.generation);
        const before = interaction.state;
        const snapshot = interaction.exportSnapshot();
        const pending = interaction.replace(snapshot);
        const signal = await entered.promise;
        const canceled = interaction.cancelPending();
        held.resolve();
        const retired = await pending;
        const kept =
          interaction.state.selection === before.selection &&
          interaction.state.accepted === before.accepted &&
          !interaction.cancelPending();
        const next = await interaction.replace(snapshot);
        return [
          canceled,
          signal.aborted,
          retired.status,
          kept,
          next.status,
          calls,
          molecular.state.accepted,
        ];
      } finally {
        held.resolve();
        workspace.dispose();
      }
    });
    assert.deepEqual(result, [
      true,
      true,
      "superseded",
      true,
      "accepted",
      3,
      null,
    ]);
  }));

test("workspace structure verification follows only the requested candidate and respects strict policy", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const input = diagrams[0].input;
      const mount = document.querySelector("#a");
      const workspace = api.createSketcherWorkspace(mount, {
        instanceId: "structure-policy",
      });
      const held = Promise.withResolvers(),
        entered = Promise.withResolvers();
      const calls = [];
      try {
        const v = workspace.views.interaction;
        const select = async () => {
          calls.push("local");
          return true;
        };
        const first = await v.replace(input, { verifyPage: select });
        const before = v.state.accepted;
        const snapshot = v.exportSnapshot();
        const refused = await v.replace(snapshot, {
          verifyPage: async () => false,
        });
        const preserved = v.state.accepted === before;
        const pending = v.replace(input, {
          verifyPage: async () => {
            entered.resolve();
            await held.promise;
            return true;
          },
        });
        await entered.promise;
        const stale = v.replace(snapshot, { verifyPage: select });
        const plain = v.replace(snapshot);
        held.resolve();
        const states = await Promise.all([pending, stale, plain]);
        return [
          first.accepted.pageVerifiedByHost,
          refused.status,
          preserved,
          states.map((r) => r.status),
          !!v.state.accepted.pageVerifiedByHost,
          calls,
        ];
      } finally {
        held.resolve();
        workspace.dispose();
      }
    });
    assert.deepEqual(result, [
      true,
      "failed",
      true,
      ["superseded", "superseded", "accepted"],
      false,
      ["local"],
    ]);
    assert.equal(
      await page.evaluate(async () => {
        const workspace = api.createSketcherWorkspace(
          document.querySelector("#a"),
          { instanceId: "strict-policy" },
          async () => false,
        );
        try {
          const v = workspace.views.interaction;
          return (
            await v.replace(diagrams[0].input, { verifyPage: async () => true })
          ).status;
        } finally {
          workspace.dispose();
        }
      }),
      "failed",
    );
  }));

test("workspace session verifier is atomic, cancellable and confined to one opening", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const mount = document.querySelector("#a");
      const w = api.createSketcherWorkspace(mount, { instanceId: "session" });
      const entered = Promise.withResolvers(),
        held = Promise.withResolvers();
      let snapshot;
      const results = [];
      try {
        const before = w.views;
        await before.molecular.replace(corpus[0].document);
        await before.interaction.replace(diagrams[0].input);
        snapshot = w.exportSnapshot();
        const denied = await w.replace(snapshot, {
          verifyPage: async () => false,
        });
        results.push(denied.status, before === w.views);
        const pending = w.replace(snapshot, {
          verifyPage: async (_page, { signal }) => {
            entered.resolve(signal);
            await held.promise;
            return true;
          },
        });
        const signal = await entered.promise;
        w.cancel();
        results.push(
          (await pending).status,
          signal.aborted,
          before === w.views,
        );
        const fresh = w.replace(snapshot, { verifyPage: async () => true });
        held.resolve();
        results.push(
          (await fresh).status,
          w.views.interaction.state.accepted.pageVerifiedByHost,
        );
        results.push(
          (await w.replace(snapshot)).status,
          !!w.views.interaction.state.accepted.pageVerifiedByHost,
        );
      } finally {
        held.resolve();
        w.dispose();
      }
      const strict = api.createSketcherWorkspace(
        mount,
        { instanceId: "always-check" },
        async () => false,
      );
      try {
        results.push(
          (await strict.replace(snapshot, { verifyPage: async () => true }))
            .status,
        );
        return results;
      } finally {
        strict.dispose();
      }
    });
    assert.deepEqual(result, [
      "failed",
      true,
      "superseded",
      true,
      true,
      "accepted",
      true,
      "accepted",
      false,
      "failed",
    ]);
  }));

test("workspace cancellation settles before a held page verifier and preserves its slot", async () =>
  withPage(async (page) => {
    for (const deadline of [null, 10_000]) {
      const result = await page.evaluate(async (deadline) => {
        const mount = document.querySelector("#a");
        const ligand = diagrams[0].input;
        const molecule = corpus[0].document;
        const entered = Promise.withResolvers();
        const held = Promise.withResolvers();
        let verifications = 0;
        const workspace = api.createSketcherWorkspace(
          mount,
          {
            instanceId: "cancel-held-verification",
            rememberPrevious: true,
            ...(deadline !== null && {
              interaction: { preparationDeadlineMs: deadline },
            }),
          },
          async (_page, { signal }) => {
            if (++verifications === 2) {
              entered.resolve(signal);
              await held.promise;
            }
            return true;
          },
        );
        try {
          const before = workspace.views;
          await before.molecular.replace(molecule);
          await before.interaction.replace(ligand);
          const { scene } = before.molecular.state.accepted;
          before.molecular.setSelection(
            { kind: "atom", semanticId: scene.atoms[0].semanticId },
            scene.generation,
          );
          const selection = before.molecular.state.selection;
          const snapshot = workspace.exportSnapshot();
          const pending = workspace.replace(snapshot);
          const signal = await entered.promise;
          workspace.cancel();
          const next = workspace.replace(snapshot);
          const openingOutcome = await Promise.race([
            pending.then(({ status }) => status),
            new Promise((resolve) => setTimeout(() => resolve("pending"), 0)),
          ]);
          await new Promise((resolve) => setTimeout(resolve, 80));
          const beforeRelease = {
            openingOutcome,
            aborted: signal.aborted,
            viewsPreserved: workspace.views === before,
            selectionPreserved: before.molecular.state.selection === selection,
            mounted: mount.childElementCount,
            verifications,
            ...workspace.work,
          };
          held.resolve();
          const [canceled, recovered] = await Promise.all([pending, next]);
          return {
            beforeRelease,
            finalCanceled: canceled.status,
            recovery: recovered.status,
            verifications,
            mounted: mount.childElementCount,
            restored:
              workspace.views !== before &&
              JSON.stringify(workspace.exportSnapshot()) ===
                JSON.stringify(snapshot),
            canUndo: workspace.canUndo,
          };
        } finally {
          held.resolve();
          workspace.dispose();
        }
      }, deadline);
      assert.deepEqual(result, {
        beforeRelease: {
          openingOutcome: "superseded",
          aborted: true,
          viewsPreserved: true,
          selectionPreserved: true,
          mounted: 1,
          verifications: 2,
          running: 1,
          queued: 0,
        },
        finalCanceled: "superseded",
        recovery: "accepted",
        verifications: 3,
        mounted: 1,
        restored: true,
        canUndo: true,
      });
    }
  }));

test("disposing a workspace releases mounts and callers while its verifier drains", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const mount = document.querySelector("#a");
      const entered = Promise.withResolvers();
      const held = Promise.withResolvers();
      let verifications = 0;
      const workspace = api.createSketcherWorkspace(
        mount,
        { instanceId: "dispose-held-verification" },
        async (_page, { signal }) => {
          if (++verifications === 2) {
            entered.resolve(signal);
            await held.promise;
          }
          return true;
        },
      );
      try {
        await workspace.views.molecular.replace(corpus[0].document);
        await workspace.views.interaction.replace(diagrams[0].input);
        const snapshot = workspace.exportSnapshot();
        const running = workspace.replace(snapshot);
        const signal = await entered.promise;
        const queued = workspace.replace(snapshot);
        workspace.dispose();
        const runningStatus = await Promise.race([
          running.then(({ status }) => status),
          new Promise((resolve) => setTimeout(() => resolve("pending"), 0)),
        ]);
        const queuedStatus = (await queued).status;
        await new Promise((resolve) => setTimeout(resolve, 0));
        const beforeRelease = {
          runningStatus,
          queuedStatus,
          aborted: signal.aborted,
          mounted: mount.childElementCount,
          ...workspace.work,
        };
        held.resolve();
        const lateStatus = (await running).status;
        await new Promise((resolve) => setTimeout(resolve, 0));
        return {
          beforeRelease,
          lateStatus,
          retryStatus: (await workspace.replace(snapshot)).status,
          verifications,
          mounted: mount.childElementCount,
          ...workspace.work,
        };
      } finally {
        held.resolve();
        workspace.dispose();
      }
    });
    assert.deepEqual(result, {
      beforeRelease: {
        runningStatus: "disposed",
        queuedStatus: "disposed",
        aborted: true,
        mounted: 0,
        running: 1,
        queued: 0,
      },
      lateStatus: "disposed",
      retryStatus: "disposed",
      verifications: 2,
      mounted: 0,
      running: 0,
      queued: 0,
    });
  }));

test("workspace replacement handles closure during blur and restored focus", async () =>
  withPage(async (page) => {
    const results = await page.evaluate(async () => {
      const host = document.querySelector("#a");
      const outside = document.querySelector("#b");
      const control = outside.appendChild(document.createElement("button"));
      control.textContent = "Host focus target";
      const root = "[data-molsyssketcher-workspace]";
      const results = [];
      try {
        for (const action of [
          "close-on-blur",
          "close-on-focus",
          "move-focus",
        ]) {
          const mount = host.appendChild(document.createElement("div"));
          const workspace = api.createSketcherWorkspace(mount, {
            instanceId: action,
            rememberPrevious: true,
          });
          const hostSibling = mount.appendChild(document.createElement("span"));
          try {
            const previous = workspace.views;
            await previous.molecular.replace(corpus[0].document);
            await previous.interaction.replace(diagrams[0].input);
            const snapshot = workspace.exportSnapshot();
            const previousMount = mount.querySelector(root);
            const previousSvg = previousMount.querySelector("svg");
            previousSvg.focus();
            if (document.activeElement !== previousSvg)
              throw Error("The outgoing workspace drawing must have focus.");
            let during;
            const handleFocusChange = () => {
              const incoming = [...mount.querySelectorAll(root)].find(
                (element) => element !== previousMount,
              );
              during = {
                newerPair: workspace.views !== previous,
                visible: !!incoming?.isConnected && !incoming.hidden,
                canUndo: workspace.canUndo,
                exactPair:
                  JSON.stringify(workspace.exportSnapshot()) ===
                  JSON.stringify(snapshot),
              };
              if (action.startsWith("close-")) workspace.dispose();
              else control.focus();
            };
            if (action === "close-on-focus")
              mount.addEventListener("focusin", handleFocusChange, {
                once: true,
              });
            else
              previousSvg.addEventListener("blur", handleFocusChange, {
                once: true,
              });
            const outcome = await workspace.replace(snapshot);
            const active = mount.querySelector(root);
            results.push({
              action,
              status: outcome.status,
              during,
              remainingMounts: mount.querySelectorAll(root).length,
              originalPosition: active
                ? active.nextElementSibling === hostSibling
                : mount.firstElementChild === hostSibling,
              previousDisposed:
                previous.molecular.state.lifecycle === "disposed" &&
                previous.interaction.state.lifecycle === "disposed",
              hostFocused: document.activeElement === control,
              ...workspace.work,
            });
          } finally {
            workspace.dispose();
            mount.remove();
          }
        }
      } finally {
        control.remove();
      }
      return results;
    });
    assert.equal(results.length, 3);
    for (const row of results) {
      const open = row.action === "move-focus";
      assert.deepEqual(row, {
        action: row.action,
        status: open ? "accepted" : "disposed",
        during: {
          newerPair: true,
          visible: true,
          canUndo: true,
          exactPair: true,
        },
        remainingMounts: open ? 1 : 0,
        originalPosition: true,
        previousDisposed: true,
        hostFocused: open,
        running: 0,
        queued: 0,
      });
    }
  }));

test("focus callbacks can retire a replacement or select a target in a new layout", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const mount = document.querySelector("#a");
      const input = diagrams.find(
        ({ id }) => id === "two-water-interface-centered",
      ).input;
      const root = () => mount.querySelector(":scope > svg");
      const observations = input.page.native.page.occurrence_indices;

      async function replaceOnFocus(action) {
        const view = api.createInteractionSvgView(mount, {
          instanceId: `replace-${action}`,
        });
        try {
          await view.replace(input);
          root().focus();
          mount.addEventListener(
            "focusin",
            () => {
              if (action === "dispose") view.dispose();
              else {
                const { scene } = view.state.accepted;
                view.invalidate({
                  kind: "frame",
                  instanceId: scene.instanceId,
                  sceneGeneration: scene.generation,
                });
              }
            },
            { once: true },
          );
          const replacement = await view.replace(input);
          return {
            status: replacement.status,
            hasAccepted: Boolean(view.state.accepted),
            hasHistorical: Boolean(view.state.historical),
            hasSvg: Boolean(root()),
          };
        } finally {
          view.dispose();
        }
      }

      const disposed = await replaceOnFocus("dispose");
      const invalidated = await replaceOnFocus("invalidate");
      const view = api.createInteractionSvgView(mount, {
        instanceId: "filter-focus",
      });
      try {
        await view.replace(input);
        const { scene } = view.state.accepted;
        root().focus();
        view.setSelection(scene.incidences[0].id, scene.generation);
        let selected;
        mount.addEventListener(
          "focusin",
          () => {
            const current = view.state.accepted.scene;
            selected = current.incidences[0].id;
            view.setSelection(selected, current.generation);
          },
          { once: true },
        );
        const filtered = view.setFilter(
          { occurrenceIndices: observations.slice(0, 1) },
          scene.generation,
        );
        const selectedDuringFilter =
          Boolean(selected) && view.state.selection?.visualId === selected;
        const filterPublished = view.state.accepted === filtered;
        const focusRetained = document.activeElement === root();
        mount.addEventListener("focusin", () => view.dispose(), { once: true });
        const retired = view.setFilter(
          { occurrenceIndices: [] },
          filtered.scene.generation,
        );
        return {
          disposed,
          invalidated,
          selectedDuringFilter,
          filterPublished,
          focusRetained,
          retiredFilterKeepsPublication:
            retired.scene.filter.occurrenceIndices.length === 0 &&
            view.state.lifecycle === "disposed" &&
            view.state.accepted === null &&
            root() === null,
        };
      } finally {
        view.dispose();
      }
    });
    assert.deepEqual(result, {
      disposed: {
        status: "disposed",
        hasAccepted: false,
        hasHistorical: false,
        hasSvg: false,
      },
      invalidated: {
        status: "superseded",
        hasAccepted: false,
        hasHistorical: true,
        hasSvg: false,
      },
      selectedDuringFilter: true,
      filterPublished: true,
      focusRetained: true,
      retiredFilterKeepsPublication: true,
    });
  }));

test("retiring a focused SVG publishes the new state before host blur callbacks", async () =>
  withPage(async (page) => {
    const results = await page.evaluate(async () => {
      const mount = document.querySelector("#a");
      const control = document.body.appendChild(
        document.createElement("button"),
      );
      control.textContent = "Host focus target";
      const results = [];
      try {
        for (const [name, create, input] of [
          ["molecular", api.createMolecularSvgView, corpus[0].document],
          ["interaction", api.createInteractionSvgView, diagrams[0].input],
        ]) {
          for (const action of ["dispose", "move-focus"]) {
            const view = create(mount, {
              instanceId: `retire-${name}-${action}`,
            });
            try {
              const first = (await view.replace(input)).accepted;
              const previous = mount.querySelector(":scope > svg");
              previous.focus();
              if (document.activeElement !== previous)
                throw Error("The retiring SVG must have keyboard focus.");
              let publishedDuringBlur = false;
              previous.addEventListener(
                "blur",
                () => {
                  const { scene } = view.state.accepted;
                  publishedDuringBlur =
                    scene.generation !== first.scene.generation &&
                    !!mount.querySelector(
                      `:scope > svg[data-scene-generation="${scene.generation}"]`,
                    );
                  if (action === "dispose") view.dispose();
                  else control.focus();
                },
                { once: true },
              );
              const result = await view.replace(input);
              results.push({
                name,
                action,
                publishedDuringBlur,
                status: result.status,
                open: view.state.accepted !== null,
                drawings: mount.querySelectorAll(":scope > svg").length,
                hostFocused: document.activeElement === control,
              });
            } finally {
              view.dispose();
            }
          }
        }
      } finally {
        control.remove();
      }
      return results;
    });
    assert.equal(results.length, 4);
    for (const row of results) {
      const live = row.action === "move-focus";
      assert.deepEqual(row, {
        name: row.name,
        action: row.action,
        publishedDuringBlur: true,
        status: live ? "accepted" : "disposed",
        open: live,
        drawings: live ? 1 : 0,
        hostFocused: live,
      });
    }
  }));

test("printed measurements use the original filtered columns and fit in the complete figure", async () =>
  withPage(async (page) => {
    const source = await page.evaluate(
      () => diagrams.find((c) => c.id === "one-water-interface-centered").input,
    );
    const result = await page.evaluate(async (extent) => {
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "measurements",
        theme: "dark",
      });
      const input = (id) =>
        structuredClone(diagrams.find((c) => c.id === id).input);
      function inspect() {
        const svg = new DOMParser().parseFromString(
          view.exportFigureSvg(),
          "image/svg+xml",
        ).documentElement;
        const root = document.body.appendChild(document.importNode(svg, true));
        try {
          const tables = [
            ...root.querySelectorAll('[data-layer="measurement-table"]'),
          ];
          const { width, height } = root.viewBox.baseVal;
          const boxes = tables.flatMap((table) =>
            [...table.querySelectorAll("text")].map((node) => node.getBBox()),
          );
          const fits = boxes.every(
            (b, i) =>
              b.x >= 0 &&
              b.y >= 0 &&
              b.width > 0 &&
              b.x + b.width <= width &&
              b.y + b.height <= height &&
              boxes
                .slice(0, i)
                .every(
                  (a) =>
                    a.x + a.width <= b.x ||
                    b.x + b.width <= a.x ||
                    a.y + a.height <= b.y ||
                    b.y + b.height <= a.y,
                ),
          );
          return {
            fits,
            cells: tables.flatMap((t) =>
              Array.from(t.querySelectorAll("text"), (n) => n.textContent),
            ),
            legend: root.querySelector('[data-layer="figure-legend"]')
              .textContent,
            display: JSON.parse(root.querySelector("metadata").textContent)
              .inspection.display,
          };
        } finally {
          root.remove();
        }
      }
      try {
        const bonds = input("hydrogen-bonds-interface-centered");
        // Distinct synthetic values make a mistaken use of filtered position
        // as the native row observable. No host verification is requested.
        bonds.page.native.page.measurements.hydrogen_acceptor_distance = [
          0.175, 0.227,
        ];
        await view.replace(bonds);
        view.setFilter(
          { occurrenceIndices: [1] },
          view.state.accepted.scene.generation,
        );
        const subset = inspect();
        view.setFilter(
          { occurrenceIndices: [] },
          view.state.accepted.scene.generation,
        );
        const hidden = inspect();
        await view.replace(input("rings-empty-interface-centered"));
        const empty = inspect();
        await view.replace(input("two-water-interface-centered"));
        const bridge = inspect();
        bonds.page.native.page.measure_units.hda_angle = "W".repeat(500);
        await view.replace(bonds);
        const wide = inspect();
        // A contract-only extent with 8 occurrences and 17 columns exceeds
        // the 128-value budget. A smaller selection must print in full.
        const { page, quantityRecords } = extent.page.native;
        for (let i = 0; i < 7; i++) {
          const name = "extra_" + i;
          page.measure_units[name] = "nm";
          page.measurements[name] = Array(8).fill(i);
          const row = structuredClone(
            quantityRecords.leg_1_donor_hydrogen_distance,
          );
          row.manifest.field = name;
          quantityRecords[name] = row;
        }
        await view.replace(extent);
        const large = inspect();
        view.setFilter(
          { occurrenceIndices: [6] },
          view.state.accepted.scene.generation,
        );
        const reduced = inspect();
        return { subset, hidden, empty, bridge, wide, large, reduced };
      } finally {
        view.dispose();
      }
    }, createSyntheticInteractionExtent(source));
    const { subset, hidden, empty, bridge, wide } = result;
    assert.ok(subset.fits && bridge.fits);
    assert.deepEqual(subset.display.visibleOccurrenceIndices, [1]);
    assert.deepEqual(subset.display.hiddenOccurrenceIndices, [0]);
    assert.deepEqual(subset.cells.slice(0, 3), [
      "Occurrence 1",
      "Measurement (unit)",
      "Relation 1",
    ]);
    assert.ok(
      subset.cells.includes("0.227") && !subset.cells.includes("0.175"),
    );
    assert.match(subset.legend, /Unverified page measurements/);
    const retained = /SVG metadata includes observations hidden by the filter/;
    assert.match(subset.legend, retained);
    assert.deepEqual(hidden.cells, []);
    assert.match(hidden.legend, /filter hides all retained/);
    assert.match(hidden.legend, retained);
    assert.deepEqual(empty.cells, []);
    assert.doesNotMatch(empty.legend, /filter hides|Visible measurements/);
    assert.doesNotMatch(empty.legend, retained);
    assert.doesNotMatch(bridge.legend, retained);
    assert.equal(bridge.cells.length, 33);
    assert.ok(bridge.cells.includes("leg 3 D–H–A angle (radians)"));
    assert.deepEqual(wide.cells, []);
    assert.match(wide.legend, /complete table does not fit/);
    assert.deepEqual(result.large.cells, []);
    assert.match(result.large.legend, /complete table does not fit/);
    assert.equal(result.reduced.cells[0], "Occurrence 6");
    assert.equal(result.reduced.cells.length, 37);
    assert.ok(result.reduced.fits);
  }));

test("revisited route geometry keeps fresh native scope, pins, focus and figure metadata", async () =>
  withPage(async (page) => {
    const fixture = JSON.parse(
      readFileSync(
        new URL("../data/interaction-diagrams.json", import.meta.url),
      ),
    );
    const input = createSyntheticInteractionExtent(
      fixture.cases.find(({ id }) => id === "one-water-interface-centered")
        .input,
    );
    const received = await page.evaluate(async (input) => {
      const mount = document.querySelector("#a");
      const view = api.createInteractionSvgView(mount, {
        instanceId: "revisit",
      });
      const root = () => mount.querySelector(":scope > svg");
      const paths = () =>
        [
          ...root().querySelectorAll(
            '[data-layer="native-connections"] polyline',
          ),
        ].map((line) => line.getAttribute("points"));
      try {
        await view.replace(input);
        const first = view.state.accepted.scene;
        const firstRoot = root();
        const firstPaths = paths();
        firstRoot.focus();
        view.setSelection(first.incidences[0].id, first.generation);
        const other = structuredClone(input);
        other.id = "same-geometry-second-document";
        other.page.document.id = "same-geometry-second-document";
        await view.replace(other);
        const second = view.state.accepted.scene;
        const secondPaths = paths();
        const snapshot = view.exportSnapshot();
        const ownsScope =
          second.document.id === other.id &&
          second.generation === first.generation + 1 &&
          !firstRoot.isConnected &&
          document.activeElement === root() &&
          view.state.selection === null;
        const observation = second.observations[0];
        view.setLayoutPins(
          [
            {
              kind: "observation",
              occurrenceIndex: observation.occurrenceIndex,
              position: { x: 3800, y: -1300 },
            },
          ],
          second.generation,
        );
        const changedPaths = paths();
        await view.replace(snapshot);
        const restored = view.state.accepted.scene;
        const svg = new DOMParser().parseFromString(
          view.exportFigureSvg(),
          "image/svg+xml",
        );
        const metadata = JSON.parse(svg.querySelector("metadata").textContent);
        return {
          ownsScope,
          originalLayout:
            JSON.stringify(secondPaths) === JSON.stringify(firstPaths),
          pinChangesLayout:
            JSON.stringify(changedPaths) !== JSON.stringify(firstPaths),
          restoredLayout:
            JSON.stringify(paths()) === JSON.stringify(firstPaths),
          qualityPreserved:
            JSON.stringify(restored.routeQuality) ===
            JSON.stringify(first.routeQuality),
          figurePreserved:
            metadata.documentId === other.id &&
            metadata.inspection.display.retainedCount === 8 &&
            JSON.stringify(metadata.routeQuality) ===
              JSON.stringify(first.routeQuality),
          paths: paths().length,
        };
      } finally {
        view.dispose();
      }
    }, input);
    assert.deepEqual(received, {
      ownsScope: true,
      originalLayout: true,
      pinChangesLayout: true,
      restoredLayout: true,
      qualityPreserved: true,
      figurePreserved: true,
      paths: 48,
    });
  }));

test("inspector search binds all atom terms to one ring member and selects the full role", async () =>
  withPage(async (page) => {
    await page.evaluate(async () => {
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "ring-search",
      });
      await view.replace(
        diagrams.find((c) => c.id === "rings-parallel-ligand-centered").input,
      );
      api.createInteractionInspector(document.querySelector("#b"), view, {
        search: true,
      });
      window.ringView = view;
    });
    const field = page.locator("#b input");
    const list = page.locator("#b select");
    const apply = page.locator("#b button").first();
    for (const q of [
      "atom:0 source 1",
      "source 0 analysis 1",
      "topology 0",
      "deposited 0",
    ]) {
      await field.fill(q);
      assert.equal(await list.locator("option").count(), 0, q);
      assert.ok(await apply.isDisabled());
    }
    await field.fill("ring a atom:0 SOURCE 0 analysis 0");
    assert.equal(await list.locator("option").count(), 1);
    assert.match(
      await page.locator("#b [data-inspector-atom]").textContent(),
      /Matching atom · atom:0/,
    );
    await apply.click();
    await field.fill("source 0 source 1");
    assert.ok(await list.isDisabled());
    assert.equal(
      await page.locator("#b [data-inspector-atom]").textContent(),
      "",
    );
    assert.deepEqual(
      await page.evaluate(() =>
        ringView.state.selection.member.atoms.map((a) => a.index),
      ),
      [0, 1, 2, 3, 4, 5],
    );
    await field.fill("ring a");
    assert.equal(
      await page.locator("#b [data-inspector-atom]").textContent(),
      "",
    );
  }));

test("locating diagram targets frames each card, group, summary or fragment and expires with its scene", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const host = document.querySelector("#a");
      const view = api.createInteractionSvgView(host, {
        instanceId: "locator",
      });
      await view.replace(
        diagrams.find((c) => c.id === "two-water-interface-centered").input,
      );
      view.resize(330, 310);
      const empty = view.locateSelection() === null;
      function frame(target) {
        const { accepted } = view.state;
        view.panBy(1400, 170);
        view.setSelection(target, accepted.scene.generation);
        const { selection, viewport } = view.state;
        const saved = JSON.stringify(view.exportSnapshot());
        const svg = host.querySelector(":scope > svg");
        const back = view.locateSelection();
        const layer = svg.querySelector(
          ':scope > [data-layer="diagram-selection"]',
        );
        const mark = layer.querySelector(
          "[data-target-outline], [data-summary-parent-index], [data-atom-outline]",
        );
        const r = mark.getBoundingClientRect(),
          bounds = svg.getBoundingClientRect();
        const visible =
          r.width > 0 &&
          r.height > 0 &&
          r.left >= bounds.left &&
          r.top >= bounds.top &&
          r.right <= bounds.right &&
          r.bottom <= bounds.bottom;
        return (
          visible &&
          selection === view.state.selection &&
          saved === JSON.stringify(view.exportSnapshot()) &&
          back() &&
          view.state.viewport === viewport &&
          !back()
        );
      }
      const scene = view.state.accepted.scene;
      const observation = frame(scene.observations[0].id);
      const group = frame(scene.groups[0].id);
      const f = scene.fragments.find((item) => item.scene);
      const atom = frame({
        parentIndex: f.parentIndex,
        atomId: f.scene.atoms[0].semanticId,
      });
      const stale = view.locateSelection();
      const real = await (
        await fetch("/tests/data/real-interface.json")
      ).json();
      await view.replace(real.cases[0].input);
      const current = view.state.viewport;
      const retired = !stale() && view.state.viewport === current;
      const summary = frame(view.state.accepted.scene.fragments[0].summary.id);
      const close = view.locateSelection();
      view.dispose();
      return {
        empty,
        observation,
        group,
        atom,
        retired,
        summary,
        disposed: !close(),
      };
    });
    assert.deepEqual(result, {
      empty: true,
      observation: true,
      group: true,
      atom: true,
      retired: true,
      summary: true,
      disposed: true,
    });
  }));

test("crowded native connections expose masked complete selection/focus traces and clean exports", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "route-traces",
      });
      await view.replace(
        diagrams.find((c) => c.id === "two-water-interface-centered").input,
      );
      const scene = view.state.accepted.scene,
        root = document.querySelector("#a > svg"),
        edges = root.querySelector('[data-layer="native-connections"]'),
        mask = edges.getAttribute("mask");
      if (!mask || !root.querySelector('mask rect[fill="black"]'))
        throw Error("Chemical labels need connector cutouts");
      const received = [];
      for (const incidence of scene.incidences) {
        view.setSelection(incidence.id, scene.generation);
        const traces = root.querySelectorAll(
          '[data-layer="diagram-selection"] polyline',
        );
        const outline = root.querySelector(
          '[data-layer="diagram-selection"] [data-target-outline]',
        );
        received.push(
          outline?.dataset.targetOutline === incidence.id &&
            ["x", "y", "width", "height"].every(
              (key) => Number(outline.getAttribute(key)) === incidence.row[key],
            ) &&
            traces.length === 1 &&
            traces[0].dataset.incidenceId === incidence.id &&
            traces[0].getAttribute("points") ===
              [...edges.querySelectorAll("polyline")]
                .find((line) => line.dataset.incidenceId === incidence.id)
                .getAttribute("points") &&
            traces[0].getAttribute("mask") === mask &&
            view.state.selection.member.role === incidence.member.role,
        );
      }
      root.focus();
      root.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      );
      const focus = root.querySelectorAll(
        '[data-layer="diagram-focus"] polyline',
      ).length;
      view.setSelection(scene.groups[0].id, scene.generation);
      const group = root.querySelectorAll(
        '[data-layer="diagram-selection"] polyline',
      ).length;
      const exported = new DOMParser().parseFromString(
          view.exportSvg(),
          "image/svg+xml",
        ),
        metadata = JSON.parse(exported.querySelector("metadata").textContent);
      const answer = {
        received,
        focus,
        group,
        roleCount: scene.incidences.length,
        notice: root.querySelector('[data-layer="diagram-header"]').textContent,
        description: root.querySelector("desc").textContent,
        status: scene.routeQuality.status,
        quality: scene.routeQuality,
        exportQuality: metadata.routeQuality,
        transient:
          exported.querySelector('[data-layer="diagram-selection"]').children
            .length +
          exported.querySelector('[data-layer="diagram-focus"]').children
            .length,
        sourceUnchanged:
          JSON.stringify(scene.document) ===
          JSON.stringify(
            diagrams.find((c) => c.id === "two-water-interface-centered").input,
          ),
      };
      view.dispose();
      return answer;
    });
    assert.equal(result.status, "crowded");
    assert.ok(result.received.every(Boolean));
    assert.equal(result.focus, result.roleCount);
    assert.ok(result.group > 1);
    assert.match(result.notice, /overlap or cross/);
    assert.match(result.description, /Use the role rows/);
    assert.deepEqual(result.exportQuality, result.quality);
    assert.equal(result.transient, 0);
    assert.equal(result.sourceUnchanged, true);
  }));

test("scattered synthetic extent remains inspectable when the browser routing search is limited", async () =>
  withPage(async (page) => {
    const source = JSON.parse(
        readFileSync(
          new URL("../data/interaction-diagrams.json", import.meta.url),
        ),
      ).cases.find((c) => c.id === "one-water-interface-centered").input,
      input = createSyntheticInteractionExtent(source);
    const result = await page.evaluate(async (input) => {
      window.view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "limited-routes",
      });
      await view.replace(input);
      const scene = view.state.accepted.scene;
      view.setLayoutPins(
        Array.from({ length: 8 }, (_, i) => ({
          kind: "observation",
          occurrenceIndex: i,
          position: { x: (i % 4) * 1800 - 4000, y: i < 4 ? -1800 : 3000 },
        })),
        scene.generation,
      );
      const accepted = view.state.accepted,
        root = document.querySelector("#a > svg");
      let inspectable = 0;
      for (const i of accepted.scene.incidences) {
        view.setSelection(i.id, accepted.scene.generation);
        if (
          view.state.selection.member.role === i.member.role &&
          root.querySelectorAll('[data-layer="diagram-selection"] polyline')
            .length === 1
        )
          inspectable++;
      }
      return {
        quality: accepted.scene.routeQuality,
        inspectable,
        notice: root.querySelector('[data-layer="diagram-header"]').textContent,
        connections: root.querySelectorAll(
          '[data-layer="native-connections"] polyline',
        ).length,
        unchanged: JSON.stringify(accepted.document) === JSON.stringify(input),
      };
    }, input);
    assert.equal(result.quality.status, "limited");
    assert.ok(result.quality.searchesLimited > 0);
    assert.equal(result.connections, 48);
    assert.equal(result.inspectable, 48);
    assert.equal(result.unchanged, true);
    assert.match(result.notice, /Routing limit reached/);
    await page.screenshot({ path: join(evidence, "limited-extent.png") });
    await page.evaluate(() => view.dispose());
  }));

test("layout pins publish atomically, retire events, retain exact compatible scope and reset deliberately", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "pins",
      });
      const input = structuredClone(diagrams[0].input);
      await view.replace(input);
      const initial = view.state.accepted,
        root = document.querySelector("#a > svg"),
        f = initial.scene.fragments.find(
          (f) => f.parentIndex !== input.composition.focusParentIndex,
        );
      let calls = 0;
      view.subscribeSelection(() => calls++);
      view.setSelection(
        initial.scene.incidences[0].id,
        initial.scene.generation,
      );
      root.focus();
      const pin = {
        kind: "parent",
        parentIndex: f.parentIndex,
        position: { x: f.box.x + 500, y: f.box.y - 60 },
      };
      const moved = view.setLayoutPins([pin], initial.scene.generation),
        newRoot = document.querySelector("#a > svg");
      const focused = document.activeElement === newRoot;
      let stale = false,
        stalePins = false,
        conflict = false;
      try {
        view.setLayoutPins([], initial.scene.generation);
      } catch {
        stalePins = true;
      }
      view.setSelection(moved.scene.incidences[0].id, moved.scene.generation);
      const selectionBeforeConflict = view.state.selection;
      try {
        view.setSelection(
          initial.scene.incidences[0].id,
          initial.scene.generation,
        );
      } catch {
        stale = true;
      }
      try {
        view.setLayoutPins(
          [
            {
              ...pin,
              position: {
                x: initial.scene.fragments[0].box.x,
                y: initial.scene.fragments[0].box.y,
              },
            },
          ],
          moved.scene.generation,
        );
      } catch {
        conflict = true;
      }
      const preserved =
        view.state.accepted === moved &&
        document.querySelector("#a > svg") === newRoot &&
        view.state.selection === selectionBeforeConflict;
      root.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: 0, clientY: 0 }),
      );
      root.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }),
      );
      const retiredCalls = calls;
      const metadata = JSON.parse(
        new DOMParser()
          .parseFromString(view.exportSvg(), "image/svg+xml")
          .querySelector("metadata").textContent,
      );
      const changed = structuredClone(input);
      changed.groups = [];
      changed.parents[0].label = "Same chemistry, new title";
      // Object insertion order carries no identity authority.
      changed.page = Object.fromEntries(Object.entries(changed.page).reverse());
      const pending = view.replace(changed);
      let pendingRefused = false;
      try {
        view.setLayoutPins([], moved.scene.generation);
      } catch {
        pendingRefused = true;
      }
      await pending;
      const retained =
        JSON.stringify(view.state.accepted.scene.pins) ===
        JSON.stringify([pin]);
      const afterCompatible = view.state.accepted;
      const bad = structuredClone(changed);
      bad.parents[0].molecule.context.chemicalState = "retired";
      const failure = await view.replace(bad),
        failureRetained = view.state.accepted === afterCompatible;
      const automaticView = api.createInteractionSvgView(
        document.querySelector("#b"),
        { instanceId: "automatic-reference" },
      );
      await automaticView.replace(changed);
      const automaticPosition =
        automaticView.state.accepted.scene.fragments.find(
          (p) => p.parentIndex === f.parentIndex,
        ).box;
      automaticView.dispose();
      const reset = view.setLayoutPins([], afterCompatible.scene.generation);
      const resetPosition = reset.scene.fragments.find(
        (p) => p.parentIndex === f.parentIndex,
      ).box;
      view.setLayoutPins([pin], reset.scene.generation);
      const newDepiction = structuredClone(changed);
      newDepiction.parents[1].molecule.depiction.generation =
        "changed-depiction";
      await view.replace(newDepiction);
      const depictionInvalidated = view.state.accepted.scene.pins.length === 0;
      view.setLayoutPins([pin], view.state.accepted.scene.generation);
      await view.replace(
        diagrams.find((c) => c.id === "rings-parallel-interface-centered")
          .input,
      );
      const invalidated = view.state.accepted.scene.pins.length === 0;
      view.dispose();
      let disposed = false;
      try {
        view.setLayoutPins([], 1);
      } catch (e) {
        disposed = e.code === "disposed";
      }
      return {
        focused,
        stale,
        stalePins,
        depictionInvalidated,
        conflict,
        preserved,
        retiredCalls,
        pendingRefused,
        retained,
        failure: failure.status,
        failureRetained,
        invalidated,
        disposed,
        sourceUnchanged:
          JSON.stringify(moved.document) === JSON.stringify(initial.document),
        sameDocumentGeneration:
          moved.documentGeneration === initial.documentGeneration,
        advanced: moved.scene.generation > initial.scene.generation,
        resetPosition,
        initialPosition: automaticPosition,
        metadata,
      };
    });
    for (const key of [
      "focused",
      "stale",
      "stalePins",
      "depictionInvalidated",
      "conflict",
      "preserved",
      "pendingRefused",
      "retained",
      "failureRetained",
      "invalidated",
      "disposed",
      "sourceUnchanged",
      "sameDocumentGeneration",
      "advanced",
    ])
      assert.equal(result[key], true, key);
    assert.equal(result.failure, "failed");
    assert.equal(result.retiredCalls, 3);
    assert.deepEqual(result.resetPosition, result.initialPosition);
    assert.equal(result.metadata.pins.length, 1);
    assert.equal(result.metadata.routing.algorithm, "rectilinear-congestion@2");
  }));

test("layout selection clearing tolerates callback reentry and independent-instance disposal", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const a = api.createInteractionSvgView(document.querySelector("#a"), {
          instanceId: "pin-reentry-a",
        }),
        b = api.createInteractionSvgView(document.querySelector("#b"), {
          instanceId: "pin-reentry-b",
        });
      await a.replace(diagrams[0].input);
      await b.replace(diagrams[0].input);
      const untouched = b.state.accepted;
      const s = a.state.accepted.scene;
      a.setSelection(s.incidences[0].id, s.generation);
      let first = 0,
        later = 0;
      a.subscribeSelection((p) => {
        if (p === null) {
          first++;
          a.setLayoutPins([], a.state.accepted.scene.generation);
        }
      });
      a.subscribeSelection(() => later++);
      a.setLayoutPins([], s.generation);
      const reentered = first === 1 && later === 0;
      a.dispose();
      const isolated = b.state.accepted === untouched;
      b.dispose();
      return {
        reentered,
        isolated,
        roots: document.querySelectorAll("[data-molsyssketcher-view]").length,
        probes: document.querySelectorAll("[data-molsyssketcher-measurement]")
          .length,
      };
    });
    assert.deepEqual(result, {
      reentered: true,
      isolated: true,
      roots: 0,
      probes: 0,
    });
  }));

test("gallery panel controls fix positions, survive theme/summary changes and restore automatic positions", async () =>
  withPage(async (page) => {
    await page.goto(`${server.url}/examples/interaction-gallery.html`);
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        ?.textContent.includes("ligand-centered"),
    );
    await page.getByRole("button", { name: "Move panel right" }).click();
    await page.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("1 fixed panel"),
    );
    const pins = () =>
      page.evaluate(
        () =>
          JSON.parse(
            document.querySelector("#diagram > svg > metadata").textContent,
          ).pins,
      );
    const fixed = await pins();
    assert.equal(fixed.length, 1);
    await page.click("#grouping");
    await page.waitForFunction(
      () =>
        document.querySelector("#grouping").textContent ===
        "Show group summaries",
    );
    assert.deepEqual(await pins(), fixed);
    await page.selectOption("#theme", "dark");
    await page.waitForFunction(
      () =>
        document.querySelector("#diagram > svg")?.style.background ===
        "rgb(21, 32, 43)",
    );
    assert.deepEqual(await pins(), fixed);
    await page.screenshot({ path: join(evidence, "pinned-ligand-dark.png") });
    await page.click("#reset-layout");
    assert.deepEqual(await pins(), []);
  }));

test("diagram text/export remain inert and callback disposal retires owned resources", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const input = structuredClone(diagrams[0].input);
      input.parents[0].label = "<img src=x onerror=alert(1)>";
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "safe",
      });
      await view.replace(input);
      const root = document.querySelector("#a > svg"),
        before = view.exportSvg();
      let first = 0,
        later = 0;
      let remove;
      view.subscribeSelection(() => {
        first++;
        remove();
        view.dispose();
      });
      remove = view.subscribeSelection(() => later++);
      const scene = view.state.accepted.scene;
      view.setSelection(scene.incidences[0].id, scene.generation);
      root.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 10 }),
      );
      return {
        literal: before.includes("&lt;img"),
        nodes: root.querySelectorAll("img,script").length,
        first,
        later,
        disposed: view.state.lifecycle,
        probes: document.querySelectorAll("[data-molsyssketcher-measurement]")
          .length,
      };
    });
    assert.equal(result.literal, true);
    assert.equal(result.nodes, 0);
    assert.equal(result.first, 1);
    assert.equal(result.later, 0);
    assert.equal(result.disposed, "disposed");
    assert.equal(result.probes, 0);
  }));

test("nine real native two-mode diagrams have measured labels, complete roles and actual mapped fragment geometry", async () =>
  withPage(async (page) => {
    const received = await page.evaluate(async () => {
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "native-diagrams",
      });
      const results = [];
      for (const c of diagrams) {
        const started = performance.now();
        const result = await view.replace(c.input);
        const baselineMs = performance.now() - started;
        if (result.status !== "accepted") throw Error(c.id);
        for (const variant of [
          "baseline",
          "pinned",
          "restored",
          "reopened",
          "filtered",
        ]) {
          const changeStarted = performance.now();
          if (variant === "filtered") {
            view.setFilter(
              {
                occurrenceIndices:
                  c.input.page.native.page.occurrence_indices.slice(-1),
              },
              view.state.accepted.scene.generation,
            );
            const saved = view.exportSnapshot();
            if (
              saved.schemaVersion !== 2 ||
              (await view.replace(JSON.parse(JSON.stringify(saved)))).status !==
                "accepted"
            )
              throw Error("Filtered snapshot failed");
          }
          if (variant === "reopened") {
            const saved = view.exportSnapshot();
            const result = await view.replace(
              JSON.parse(JSON.stringify(saved)),
            );
            if (
              result.status !== "accepted" ||
              JSON.stringify(view.exportSnapshot()) !== JSON.stringify(saved)
            )
              throw Error("Reopened snapshot differs");
            view.zoomBy(1.4);
            view.panBy(25, -15);
          }
          if (variant === "restored") {
            const old = view.state.accepted.scene;
            view.setPresentation(
              {
                collapsedParents: c.input.parents
                  .map((p) => p.parentIndex)
                  .filter(
                    (i) =>
                      c.input.composition.mode !== "ligand-centered" ||
                      i !== c.input.composition.focusParentIndex,
                  ),
              },
              old.generation,
            );
            const collapsed = view.state.accepted.scene;
            if (
              document.querySelectorAll('#a [data-parent-detail="summary"]')
                .length !== collapsed.presentation.collapsedParents.length
            )
              throw Error("Summary DOM missing");
            if (
              document.querySelectorAll(
                '#a [data-layer="native-connections"] polyline',
              ).length !== old.incidences.length
            )
              throw Error("Hidden role in summary");
            view.setPresentation(
              { collapsedParents: [] },
              collapsed.generation,
            );
          }
          if (variant === "pinned") {
            const initial = view.state.accepted.scene,
              fragment = initial.fragments.find(
                (f) =>
                  c.input.composition.mode !== "ligand-centered" ||
                  f.parentIndex !== c.input.composition.focusParentIndex,
              ),
              observation = initial.observations[0];
            view.setLayoutPins(
              [
                {
                  kind: "parent",
                  parentIndex: fragment.parentIndex,
                  position: {
                    x: fragment.box.x + 1200,
                    y: fragment.box.y - 80,
                  },
                },
                ...(observation
                  ? [
                      {
                        kind: "observation",
                        occurrenceIndex: observation.occurrenceIndex,
                        position: {
                          x: observation.box.x - 600,
                          y: observation.box.y + 400,
                        },
                      },
                    ]
                  : []),
              ],
              initial.generation,
            );
          }
          const scene = view.state.accepted.scene,
            root = document.querySelector("#a > svg");
          if (
            root.querySelectorAll('[data-layer="native-connections"] polyline')
              .length !== scene.incidences.length
          )
            throw Error("Missing native incidence");
          const mask = root.querySelector("mask");
          if (!mask) throw Error("Missing shared label mask");
          const headers = [
            ...root
              .querySelector('[data-layer="diagram-header"]')
              .querySelectorAll("text"),
          ];
          headers.forEach((node, i) => {
            const box = node.getBBox(),
              g = scene.header[i];
            if (Math.abs(box.width - g.box.width) > 0.01)
              throw Error("Header metric mismatch");
          });
          for (const fragment of scene.fragments) {
            const nested = [
              ...root.querySelector('[data-layer="molecular-fragments"]')
                .children,
            ].find(
              (n) => Number(n.dataset.parentIndex) === fragment.parentIndex,
            );
            const matrix = nested.getScreenCTM();
            const world = (x, y) => {
              const p = new DOMPoint(x, y).matrixTransform(matrix);
              return { x: p.x, y: p.y };
            };
            const global = (x, y) => {
              const p = new DOMPoint(
                x + fragment.offset.x,
                y + fragment.offset.y,
              ).matrixTransform(root.getScreenCTM());
              return { x: p.x, y: p.y };
            };
            for (const atom of fragment.scene.atoms) {
              const a = world(atom.position.x, atom.position.y),
                b = global(atom.position.x, atom.position.y);
              if (Math.hypot(a.x - b.x, a.y - b.y) > 0.01)
                throw Error("Fragment/anchor transform differs");
            }
            results.push({
              id: `${c.id}/${variant}/parent-${fragment.parentIndex}`,
              presentationMs:
                variant === "baseline"
                  ? baselineMs
                  : performance.now() - changeStarted,
              document: c.input.parents.find(
                (p) => p.parentIndex === fragment.parentIndex,
              ).molecule,
              referenceSmiles: c.references.find(
                (r) => r.parentIndex === fragment.parentIndex,
              ).referenceSmiles,
              sceneAtoms: fragment.scene.atoms.map((a) => ({
                semanticId: a.semanticId,
                position: world(a.position.x, a.position.y),
              })),
              bonds: [
                ...nested.querySelector('[data-layer="chemical-bonds"]')
                  .children,
              ].map((group) => ({
                semanticId: group.dataset.bondId,
                shapes: [...group.children].map((shape) => ({
                  tag: shape.localName,
                  points:
                    shape.localName === "line"
                      ? [
                          world(
                            Number(shape.getAttribute("x1")),
                            Number(shape.getAttribute("y1")),
                          ),
                          world(
                            Number(shape.getAttribute("x2")),
                            Number(shape.getAttribute("y2")),
                          ),
                        ]
                      : shape
                          .getAttribute("points")
                          .split(" ")
                          .map((p) => {
                            const [x, y] = p.split(",").map(Number);
                            return world(x, y);
                          }),
                })),
              })),
            });
          }
        }
      }
      view.dispose();
      return results;
    });
    drawings.push(...received);
    assert.equal(received.length, 130);
  }));

test("native roles, repeated mediators and chemical atoms are inspectable after CSS resize", async () =>
  withPage(async (page) => {
    await page.evaluate(async () => {
      window.view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "picks",
      });
      window.events = [];
      view.subscribeSelection((p) => events.push(p));
      await view.replace(
        diagrams.find((c) => c.id === "two-water-interface-centered").input,
      );
    });
    for (const width of [560, 1100]) {
      const point = await page.evaluate((width) => {
        view.resize(width, 760);
        const root = document.querySelector("#a > svg"),
          r = view.state.accepted.scene.incidences[2].row,
          p = new DOMPoint(r.x + 30, r.y + 12).matrixTransform(
            root.getScreenCTM(),
          );
        return { x: p.x, y: p.y };
      }, width);
      await page.mouse.click(point.x, point.y);
      const pick = await page.evaluate(() => events.at(-1));
      assert.equal(pick.kind, "participant");
      assert.equal(pick.member.role, "leg_1_acceptor");
      assert.equal(pick.native.parents.length, 4);
    }
    const atom = await page.evaluate(() => {
      const s = view.state.accepted.scene,
        f = s.fragments[1],
        a = f.scene.atoms[0],
        p = new DOMPoint(
          a.position.x + f.offset.x,
          a.position.y + f.offset.y,
        ).matrixTransform(document.querySelector("#a > svg").getScreenCTM());
      return {
        x: p.x,
        y: p.y,
        predicted: api.hitTestInteractionDiagramScene(
          s,
          { x: p.x, y: p.y },
          document.querySelector("#a > svg").getScreenCTM(),
        ).kind,
      };
    });

    assert.equal(atom.predicted, "molecular");
    await page.mouse.click(atom.x, atom.y);
    const pick = await page.evaluate(() => events.at(-1));
    assert.equal(pick.kind, "molecular");
    assert.equal(pick.parentIndex, 1);
    assert.equal(pick.memberships.length, 2);
  }));

test("keyboard and generation-bound API inspect every native observation without source mutation", async () =>
  withPage(async (page) => {
    await page.evaluate(async () => {
      window.view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "keys",
      });
      window.events = [];
      view.subscribeSelection((p) => events.push(p));
      await view.replace(
        diagrams.find((c) => c.id === "hydrogen-bonds-interface-centered")
          .input,
      );
      window.original = JSON.stringify(view.state.accepted.document);
    });
    const root = "#a > svg";
    const initial = await readSvgAccessibility(page, root);
    assert.match(initial.name, /^interface-centered: 2 displayed/);
    assert.match(initial.description, /Arrow keys choose native observations/);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(`${root}:focus`).count(), 1);
    await page.keyboard.press("ArrowRight");
    const first = await readSvgAccessibility(page, root);
    assert.equal(first.name, initial.name);
    assert.match(
      first.description,
      /^Focused Hydrogen bond, occurrence 0, 3 roles,/,
    );
    await page.keyboard.press("Enter");
    assert.equal(
      await page.evaluate(() => events.at(-1).native.memberships.length),
      3,
    );
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    assert.equal(
      await page.evaluate(
        () => events.at(-1).native.memberships[0].occurrenceIndex,
      ),
      1,
    );
    await page.keyboard.press("ArrowRight");
    const role = await readSvgAccessibility(page, root);
    assert.equal(role.name, initial.name);
    assert.match(role.description, /^Focused donor, occurrence 0, Ammonia A/);
    const cleanExport = await page.evaluate(() => {
      const exportDocument = new DOMParser().parseFromString(
        view.exportSvg(),
        "image/svg+xml",
      );
      const svg = exportDocument.documentElement;
      return {
        targetDescriptions: svg.querySelectorAll("[data-keyboard-target]")
          .length,
        keepsStaticDescription:
          svg.getAttribute("aria-describedby") ===
          svg.querySelector(":scope > desc").id,
      };
    });
    assert.deepEqual(cleanExport, {
      targetDescriptions: 0,
      keepsStaticDescription: true,
    });
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => view.state.selection), null);
    assert.deepEqual(await readSvgAccessibility(page, root), initial);
    const state = await page.evaluate(() => {
      const s = view.state.accepted.scene;
      view.setSelection(s.incidences[0].id, s.generation);
      let refused = false;
      try {
        view.setSelection(s.incidences[0].id, s.generation - 1);
      } catch {
        refused = true;
      }
      return {
        refused,
        unchanged: original === JSON.stringify(view.state.accepted.document),
        selected: view.state.selection.member.role,
      };
    });
    assert.equal(state.refused, true);
    assert.equal(state.unchanged, true);
    assert.equal(state.selected, "donor");
  }));

test("atomic failed/burst replacement retires old DOM events and preserves independent instances", async () =>
  withPage(async (page) => {
    const state = await page.evaluate(async () => {
      const a = document.querySelector("#a"),
        b = document.querySelector("#b");
      const sentinel = document.createElement("span");
      sentinel.textContent = "Host";
      a.append(sentinel);
      const first = api.createInteractionSvgView(a, { instanceId: "one" }),
        second = api.createInteractionSvgView(b, { instanceId: "two" });
      let calls = 0;
      first.subscribeSelection(() => calls++);
      const accepted = await first.replace(diagrams[0].input);
      await second.replace(diagrams.at(-1).input);
      const old = a.querySelector("svg"),
        before = first.state.accepted;
      const bad = structuredClone(diagrams[0].input);
      bad.parents[0].molecule.context.chemicalState = "stale";
      const failure = await first.replace(bad),
        retained =
          first.state.accepted === before && a.querySelector("svg") === old;
      const results = await Promise.all(
        diagrams.slice(1, 5).map((c) => first.replace(c.input)),
      );
      old.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: 0, clientY: 0 }),
      );
      first.dispose();
      first.dispose();
      const other = second.state.accepted.document.id,
        host = sentinel.parentNode === a;
      second.dispose();
      return {
        accepted: accepted.status,
        failure: failure.status,
        retained,
        results: results.map((r) => r.status),
        calls,
        other,
        host,
        probes: document.querySelectorAll("[data-molsyssketcher-measurement]")
          .length,
      };
    });
    assert.equal(state.accepted, "accepted");
    assert.equal(state.failure, "failed");
    assert.equal(state.retained, true);
    assert.equal(state.results.at(-1), "accepted");
    assert.ok(state.results.slice(0, -1).every((s) => s === "superseded"));
    assert.equal(state.calls, 0);
    assert.equal(state.host, true);
    assert.equal(state.probes, 0);
  }));

test("light/dark two-mode gallery and SVG export retain native context while excluding transient state", async () =>
  withPage(async (page) => {
    for (const theme of ["light", "dark"]) {
      await page.evaluate(async (theme) => {
        window.view = api.createInteractionSvgView(
          document.querySelector("#a"),
          { instanceId: `gallery-${theme}`, theme },
        );
        await view.replace(
          diagrams.find((c) => c.id === "one-water-interface-centered").input,
        );
        const s = view.state.accepted.scene;
        view.setSelection(s.groups[0].id, s.generation);
      }, theme);
      const exported = await page.evaluate(() => {
        const doc = new DOMParser().parseFromString(
            view.exportSvg(),
            "image/svg+xml",
          ),
          m = JSON.parse(doc.querySelector("metadata").textContent);
        return {
          kind: m.kind,
          analysis: m.analysis,
          units: m.measureUnits,
          selection: doc.querySelector('[data-layer="diagram-selection"]')
            .children.length,
          fonts: doc.documentElement.outerHTML.includes("@font-face"),
        };
      });
      assert.equal(exported.kind, "molsyssketcher-interaction-figure-context");
      assert.equal(exported.selection, 0);
      assert.equal(exported.units.leg_1_dha_angle, "radians");
      await page.screenshot({ path: join(evidence, `interface-${theme}.png`) });
      await page.evaluate(() => view.dispose());
      await page.evaluate(async (theme) => {
        window.view = api.createInteractionSvgView(
          document.querySelector("#a"),
          { instanceId: `ligand-${theme}`, theme },
        );
        await view.replace(diagrams[0].input);
      }, theme);
      await page.screenshot({ path: join(evidence, `ligand-${theme}.png`) });
      await page.evaluate(() => view.dispose());
    }
  }));

test("summary presentation is atomic, generation-bound and source-exact across selection, replacement and disposal", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const container = document.querySelector("#a"),
        view = api.createInteractionSvgView(container, {
          instanceId: "summary-life",
        }),
        other = api.createInteractionSvgView(document.querySelector("#b"), {
          instanceId: "summary-other",
        });
      const input = diagrams.find(
        (c) => c.id === "two-water-interface-centered",
      ).input;
      await view.replace(input);
      await other.replace(input);
      const otherAccepted = other.state.accepted;
      const initial = view.state.accepted,
        f = initial.scene.fragments[1];
      const pin = {
        kind: "parent",
        parentIndex: f.parentIndex,
        position: { x: f.box.x + 1200, y: f.box.y - 80 },
      };
      view.setLayoutPins([pin], initial.scene.generation);
      const before = view.state.accepted;
      const oldSvg = container.querySelector("svg");
      oldSvg.focus();
      let calls = 0;
      view.subscribeSelection(() => calls++);
      view.setSelection(
        before.scene.observations[0].id,
        before.scene.generation,
      );
      const accepted = view.setPresentation(
        { collapsedParents: [f.parentIndex] },
        before.scene.generation,
      );
      const svg = container.querySelector("svg"),
        summary = accepted.scene.fragments.find(
          (p) => p.parentIndex === f.parentIndex,
        ).summary;
      const metadata = JSON.parse(
        new DOMParser()
          .parseFromString(view.exportSvg(), "image/svg+xml")
          .querySelector("metadata").textContent,
      );
      const focused = document.activeElement === svg,
        cleared = calls === 2 && view.state.selection === null;
      oldSvg.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
      const retired = calls === 2;
      let stale = false,
        invalid = false;
      try {
        view.setPresentation({ collapsedParents: [] }, before.scene.generation);
      } catch {
        stale = true;
      }
      try {
        view.setPresentation(
          { collapsedParents: [999] },
          accepted.scene.generation,
        );
      } catch {
        invalid =
          view.state.accepted === accepted &&
          container.querySelector("svg") === svg;
      }
      view.setSelection(summary.id, accepted.scene.generation);
      const selected = view.state.selection;
      const outline =
        svg.querySelector(
          '[data-layer="diagram-selection"] [data-summary-parent-index]',
        ) !== null;
      const changed = structuredClone(input);
      changed.parents[1].label = "Retained source, new display label";
      const pending = view.replace(changed);
      let pendingRefused = false;
      try {
        view.setPresentation(
          { collapsedParents: [] },
          accepted.scene.generation,
        );
      } catch {
        pendingRefused = true;
      }
      await pending;
      const retained =
        JSON.stringify(view.state.accepted.scene.presentation) ===
        JSON.stringify({ collapsedParents: [f.parentIndex] });
      const restored = view.setPresentation(
        { collapsedParents: [] },
        view.state.accepted.scene.generation,
      );
      const detailRestored =
        container.querySelectorAll('[data-layer="molecular-fragments"] > svg')
          .length === input.parents.length;
      view.setPresentation(
        { collapsedParents: [f.parentIndex] },
        restored.scene.generation,
      );
      changed.parents[1].molecule.depiction.generation = "new-depiction";
      await view.replace(changed);
      const reset =
        view.state.accepted.scene.presentation.collapsedParents.length === 0;
      const independent = other.state.accepted === otherAccepted;
      other.dispose();
      view.dispose();
      let disposed = false;
      try {
        view.setPresentation({ collapsedParents: [] }, 1);
      } catch (e) {
        disposed = e.code === "disposed";
      }
      return {
        focused,
        cleared,
        retired,
        stale,
        invalid,
        outline,
        pendingRefused,
        retained,
        detailRestored,
        reset,
        independent,
        disposed,
        selected,
        metadata,
        pins: accepted.scene.pins,
        expectedPins: [pin],
        sameGeneration:
          accepted.documentGeneration === before.documentGeneration,
        sameSource:
          JSON.stringify(accepted.document) === JSON.stringify(before.document),
        roles: accepted.scene.incidences.length,
      };
    });
    for (const key of [
      "focused",
      "cleared",
      "retired",
      "stale",
      "invalid",
      "outline",
      "pendingRefused",
      "retained",
      "detailRestored",
      "reset",
      "independent",
      "disposed",
      "sameGeneration",
      "sameSource",
    ])
      assert.equal(result[key], true, key);
    assert.equal(result.selected.kind, "parent-summary");
    assert.ok(result.selected.memberships.length);
    assert.deepEqual(result.metadata.presentation.collapsedParents, [1]);
    assert.deepEqual(result.pins, result.expectedPins);
    assert.equal(result.roles, 9);
  }));

test("gallery compares summarized and full chemical detail with reversible parent controls in both themes", async () =>
  withPage(async (page) => {
    await page.goto(`${server.url}/examples/interaction-gallery.html`);
    await page.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("ligand-centered"),
    );
    await page.selectOption("#case", "one-water-interface-centered");
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        .textContent.includes("interface-centered"),
    );
    await page.selectOption("#detail", "summary");
    await page.waitForFunction(
      () =>
        document.querySelectorAll('#diagram [data-parent-detail="summary"]')
          .length === 3,
    );
    await page.check("#compare");
    await page.waitForFunction(
      () =>
        document.querySelectorAll('#comparison [data-parent-detail="chemical"]')
          .length === 3,
    );
    assert.equal(
      await page
        .locator('#diagram [data-layer="native-connections"] polyline')
        .count(),
      6,
    );
    await page.screenshot({
      path: join(evidence, "dense-comparison-light.png"),
      fullPage: true,
    });
    await page.selectOption("#theme", "dark");
    await page.waitForFunction(
      () =>
        document.querySelector("#comparison > svg")?.style.background ===
        "rgb(21, 32, 43)",
    );
    await page.screenshot({
      path: join(evidence, "dense-comparison-dark.png"),
      fullPage: true,
    });
    await page.selectOption("#panel", "parent:0");
    await page.click("#toggle-detail");
    await page.waitForFunction(
      () =>
        document.querySelectorAll('#diagram [data-parent-detail="summary"]')
          .length === 2,
    );
    assert.equal(
      await page.locator('#comparison [data-parent-detail="chemical"]').count(),
      3,
    );
    assert.equal(
      await page.locator("[data-molsyssketcher-measurement]").count(),
      2,
    );
  }));

test("actual pointer and keyboard reach an exact summarized parent in both diagram modes", async () =>
  withPage(async (page) => {
    for (const id of [
      "rings-parallel-ligand-centered",
      "one-water-interface-centered",
    ]) {
      const expected = await page.evaluate(async (id) => {
        window.summaryView?.dispose();
        window.summaryView = api.createInteractionSvgView(
          document.querySelector("#a"),
          { instanceId: "summary-input" },
        );
        const input = diagrams.find((c) => c.id === id).input;
        await summaryView.replace(input);
        const index = input.composition.mode === "ligand-centered" ? 1 : 0;
        summaryView.setPresentation(
          { collapsedParents: [index] },
          summaryView.state.accepted.scene.generation,
        );
        summaryView.resize(560, 760);
        const scene = summaryView.state.accepted.scene,
          f = scene.fragments.find((f) => f.parentIndex === index),
          root = document.querySelector("#a > svg");
        const p = new DOMPoint(
          f.box.x + f.box.width / 2,
          f.box.y + f.box.height / 2,
        ).matrixTransform(root.getScreenCTM());
        return {
          x: p.x,
          y: p.y,
          index,
          focusedSummary: `Focused ${f.title.text}, ${f.summary.title.text}.`,
          steps:
            scene.observations.length +
            scene.incidences.length +
            scene.groups.length +
            1,
        };
      }, id);
      await page.mouse.click(expected.x, expected.y);
      const pointer = await page.evaluate(() => summaryView.state.selection);
      assert.equal(pointer.kind, "parent-summary");
      assert.equal(pointer.parentIndex, expected.index);
      assert.ok(pointer.memberships.length);
      await page.focus("#a > svg");
      for (let i = 0; i < expected.steps; i++)
        await page.keyboard.press("ArrowRight");
      assert.ok(
        (await readSvgAccessibility(page, "#a > svg")).description.startsWith(
          expected.focusedSummary,
        ),
      );
      await page.keyboard.press("Enter");
      assert.deepEqual(
        await page.evaluate(() => summaryView.state.selection),
        pointer,
      );
    }
    await page.evaluate(() => summaryView.dispose());
  }));

test("saved diagrams reopen with exact source and explicit presentation in independent live scopes", async () =>
  withPage(async (page) => {
    const results = await page.evaluate(async () => {
      const rows = [];
      for (const id of [
        "rings-parallel-ligand-centered",
        "two-water-interface-centered",
      ]) {
        const input = diagrams.find((c) => c.id === id).input;
        const writer = api.createInteractionSvgView(
          document.querySelector("#a"),
          { instanceId: "snapshot-writer" },
        );
        const reader = api.createInteractionSvgView(
          document.querySelector("#b"),
          { instanceId: "snapshot-reader" },
        );
        await writer.replace(input);
        let earlyRefused = false;
        try {
          reader.exportSnapshot();
        } catch (e) {
          earlyRefused = e.code === "invalid-input";
        }
        const original = writer.state.accepted;
        const parent = original.scene.fragments.find(
          (f) =>
            input.composition.mode !== "ligand-centered" ||
            f.parentIndex !== input.composition.focusParentIndex,
        );
        writer.setLayoutPins(
          [
            {
              kind: "parent",
              parentIndex: parent.parentIndex,
              position: { x: parent.box.x + 1200, y: parent.box.y - 80 },
            },
          ],
          original.scene.generation,
        );
        writer.setPresentation(
          { collapsedParents: [parent.parentIndex] },
          writer.state.accepted.scene.generation,
        );
        writer.setSelection(
          writer.state.accepted.scene.incidences[0].id,
          writer.state.accepted.scene.generation,
        );
        const selected = writer.state.selection,
          oldRoot = document.querySelector("#a > svg");
        const saved = writer.exportSnapshot(),
          text = JSON.stringify(saved);
        const reopened = await writer.replace(JSON.parse(text));
        let stale = false;
        try {
          writer.setSelection(selected.visualId, selected.sceneGeneration);
        } catch {
          stale = true;
        }
        let events = 0;
        writer.subscribeSelection(() => events++);
        oldRoot.dispatchEvent(
          new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 10 }),
        );
        const noOldEvents = events === 0;
        await reader.replace(JSON.parse(text));
        const pick = reader.state.accepted.scene.incidences[0];
        reader.setSelection(pick.id, reader.state.accepted.scene.generation);
        const exactMembership =
          JSON.stringify(reader.state.selection.native.memberships) ===
          JSON.stringify(selected.native.memberships);
        const doc = writer.state.accepted.document;
        const row = {
          id,
          earlyRefused,
          status: reopened.status,
          unchangedSource: JSON.stringify(doc) === JSON.stringify(input),
          exactSnapshot: JSON.stringify(writer.exportSnapshot()) === text,
          freshGeneration:
            writer.state.accepted.scene.generation > selected.sceneGeneration &&
            writer.state.accepted.documentGeneration >
              original.documentGeneration,
          selectionCleared: writer.state.selection === null,
          noOldEvents,
          stale,
          exactMembership,
          noLiveScope: !text.includes("snapshot-writer"),
          frozen:
            Object.isFrozen(saved.document.page.native) &&
            Object.isFrozen(saved.pins[0].position),
          saved,
        };
        writer.dispose();
        row.independent =
          reader.state.lifecycle === "ready" &&
          JSON.stringify(reader.exportSnapshot()) === text;
        reader.dispose();
        let disposedRefused = false;
        try {
          reader.exportSnapshot();
        } catch (e) {
          disposedRefused = e.code === "disposed";
        }
        row.disposedRefused = disposedRefused;
        rows.push(row);
      }
      return rows;
    });
    for (const row of results) {
      assert.equal(row.status, "accepted");
      for (const [key, value] of Object.entries(row))
        if (!["id", "status", "saved"].includes(key))
          assert.equal(value, true, key);
    }
    writeFileSync(
      join(evidence, "snapshot-roundtrips.json"),
      JSON.stringify(results, null, 2),
    );
  }));

test("failed, superseded and disposed snapshot replacement preserve accepted state and explicit empty layout", async () =>
  withPage(async (page) => {
    const result = await page.evaluate(async () => {
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "snapshot-failures",
      });
      await view.replace(diagrams[0].input);
      const empty = view.exportSnapshot(),
        initial = view.state.accepted;
      const partner = initial.scene.fragments[1];
      view.setLayoutPins(
        [
          {
            kind: "parent",
            parentIndex: 1,
            position: { x: partner.box.x + 1200, y: partner.box.y - 80 },
          },
        ],
        initial.scene.generation,
      );
      view.setPresentation(
        { collapsedParents: [1] },
        view.state.accepted.scene.generation,
      );
      view.setSelection(
        view.state.accepted.scene.incidences[0].id,
        view.state.accepted.scene.generation,
      );
      const accepted = view.state.accepted,
        selection = view.state.selection,
        root = document.querySelector("#a > svg"),
        saved = view.exportSnapshot();
      let getters = 0,
        refusals = 0;
      const foreign = structuredClone(saved);
      foreign.document.parents[0].molecule.context.structure = "foreign";
      const conflict = structuredClone(saved);
      conflict.pins[0].position = {
        x: accepted.scene.fragments[0].box.x,
        y: accepted.scene.fragments[0].box.y,
      };
      const unsafe = { ...saved };
      Object.defineProperty(unsafe, "document", {
        enumerable: true,
        get() {
          getters++;
          return saved.document;
        },
      });
      for (const bad of [
        { ...saved, schemaVersion: 2 },
        foreign,
        conflict,
        unsafe,
      ]) {
        const failed = await view.replace(bad);
        if (
          failed.status === "failed" &&
          view.state.accepted === accepted &&
          view.state.selection === selection &&
          document.querySelector("#a > svg") === root &&
          JSON.stringify(view.exportSnapshot()) === JSON.stringify(saved)
        )
          refusals++;
      }
      const one = view.replace(saved),
        two = view.replace(diagrams.at(-1).input),
        mutable = structuredClone(empty),
        three = view.replace(mutable);
      mutable.document.id = "caller-mutated-after-request";
      const whilePending =
        JSON.stringify(view.exportSnapshot()) === JSON.stringify(saved);
      const receipts = await Promise.all([one, two, three]);
      const explicitEmpty =
        view.state.accepted.scene.pins.length === 0 &&
        view.state.accepted.scene.presentation.collapsedParents.length === 0 &&
        view.state.accepted.document.id === empty.document.id;
      const pending = view.replace(saved);
      view.dispose();
      const disposed = await pending;
      return {
        refusals,
        getters,
        whilePending,
        statuses: receipts.map((r) => r.status),
        explicitEmpty,
        disposed: disposed.status,
        resources: document.querySelectorAll(
          "[data-molsyssketcher-measurement]",
        ).length,
      };
    });
    assert.equal(result.refusals, 4);
    assert.equal(result.getters, 0);
    assert.equal(result.whilePending, true);
    assert.deepEqual(result.statuses, ["superseded", "superseded", "accepted"]);
    assert.equal(result.explicitEmpty, true);
    assert.equal(result.disposed, "disposed");
    assert.equal(result.resources, 0);
  }));

test("gallery saves and reopens native diagram files while refusing invalid inputs without replacing the drawing", async () =>
  withPage(async (page) => {
    await page.goto(`${server.url}/examples/interaction-gallery.html`);
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        ?.textContent.includes("ligand-centered"),
    );
    await page.getByRole("button", { name: "Move panel right" }).click();
    await page
      .getByRole("button", { name: "Toggle selected fragment detail" })
      .click();
    const downloadReady = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Save diagram", exact: true })
      .click();
    const download = await downloadReady;
    const text = readFileSync(await download.path(), "utf8"),
      saved = JSON.parse(text);
    assert.equal(saved.pins.length, 1);
    assert.deepEqual(saved.presentation.collapsedParents, [1]);
    await page.selectOption("#case", "two-water-interface-centered");
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        .textContent.includes("interface-centered"),
    );
    await page.locator("#open-snapshot").setInputFiles({
      name: "saved.json",
      mimeType: "application/json",
      buffer: Buffer.from(text),
    });
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        .textContent.startsWith("Saved diagram reopened"),
    );
    const metadata = () =>
      page.evaluate(() =>
        JSON.parse(
          document.querySelector("#diagram > svg > metadata").textContent,
        ),
      );
    assert.deepEqual((await metadata()).pins, saved.pins);
    assert.deepEqual((await metadata()).presentation, saved.presentation);
    await page.selectOption("#theme", "dark");
    await page.waitForFunction(
      () =>
        document.querySelector("#diagram > svg")?.style.background ===
        "rgb(21, 32, 43)",
    );
    assert.deepEqual((await metadata()).pins, saved.pins);
    assert.deepEqual((await metadata()).presentation, saved.presentation);
    const before = await page
      .locator("#diagram > svg")
      .evaluate((node) => node.outerHTML);
    const repeated = '{"schemaVersion":99,\n' + text.slice(1);
    assert.deepEqual(JSON.parse(repeated), saved);
    for (const [name, buffer] of [
      ["repeated.json", Buffer.from(repeated)],
      ["bad.json", Buffer.from("{")],
      [
        "future.json",
        Buffer.from(JSON.stringify({ ...saved, schemaVersion: 2 })),
      ],
      ["oversized.json", Buffer.alloc(8 * 1024 ** 2 + 1, 32)],
    ]) {
      await page.locator("#status").evaluate((node) => (node.textContent = ""));
      await page
        .locator("#open-snapshot")
        .setInputFiles({ name, mimeType: "application/json", buffer });
      await page.waitForFunction(() =>
        document
          .querySelector("#status")
          .textContent.startsWith("Unable to open diagram"),
      );
      if (name === "repeated.json")
        assert.match(
          await page.locator("#status").textContent(),
          /Repeated field “schemaVersion”/,
        );
      assert.equal(
        await page.locator("#diagram > svg").evaluate((node) => node.outerHTML),
        before,
      );
    }
    await page.screenshot({
      path: join(evidence, "reopened-diagram-dark.png"),
    });
  }));

test("diagram cameras preserve scientific inputs, native selection and saved layout while exporting the current viewport", async () =>
  withPage(async (page) => {
    const rows = await page.evaluate(async () => {
      const rows = [];
      for (const id of [
        "rings-parallel-ligand-centered",
        "two-water-interface-centered",
      ]) {
        const view = api.createInteractionSvgView(
          document.querySelector("#a"),
          { instanceId: "camera-api" },
        );
        let beforeAccept = false;
        try {
          view.fit();
        } catch (e) {
          beforeAccept = e.code === "invalid-input";
        }
        await view.replace(diagrams.find((c) => c.id === id).input);
        const initial = view.state.accepted,
          parent = initial.scene.fragments.find(
            (f) =>
              initial.document.composition.mode !== "ligand-centered" ||
              f.parentIndex !== initial.document.composition.focusParentIndex,
          );
        view.setLayoutPins(
          [
            {
              kind: "parent",
              parentIndex: parent.parentIndex,
              position: { x: parent.box.x + 1200, y: parent.box.y - 80 },
            },
          ],
          initial.scene.generation,
        );
        view.setSelection(
          view.state.accepted.scene.incidences[0].id,
          view.state.accepted.scene.generation,
        );
        const accepted = view.state.accepted,
          selection = view.state.selection,
          saved = JSON.stringify(view.exportSnapshot()),
          fitted = JSON.stringify(view.state.viewport);
        const root = document.querySelector("#a > svg"),
          box = root.getBoundingClientRect();
        const anchor = {
          x: box.x + box.width * 0.65,
          y: box.y + box.height * 0.55,
        };
        const before = new DOMPoint(anchor.x, anchor.y).matrixTransform(
          root.getScreenCTM().inverse(),
        );
        view.zoomBy(1.6, anchor);
        const after = new DOMPoint(before.x, before.y).matrixTransform(
          root.getScreenCTM(),
        );
        const anchored =
          Math.hypot(anchor.x - after.x, anchor.y - after.y) < 0.01;
        view.panBy(20, -10);
        const camera = JSON.stringify(view.state.viewport),
          svg = view.exportSvg(),
          parsed = new DOMParser().parseFromString(svg, "image/svg+xml"),
          metadata = JSON.parse(parsed.querySelector("metadata").textContent);
        let invalid = 0;
        for (const op of [
          () => view.zoomBy(0),
          () => view.zoomBy(NaN),
          () => view.zoomBy(-1),
          () => view.zoomBy(2, { x: NaN, y: 1 }),
          () => view.panBy(Infinity, 0),
          () => view.panBy(16385, 0),
        ])
          try {
            op();
          } catch (e) {
            if (e.code === "invalid-input") invalid++;
          }
        const unchangedInvalid = JSON.stringify(view.state.viewport) === camera;
        const failed = await view.replace({});
        const failedRetained =
          failed.status === "failed" &&
          view.state.accepted === accepted &&
          view.state.selection === selection &&
          JSON.stringify(view.state.viewport) === camera;
        rows.push({
          id,
          beforeAccept,
          anchored,
          invalid,
          unchangedInvalid,
          failedRetained,
          sourceSame: JSON.stringify(view.exportSnapshot()) === saved,
          selectionSame: view.state.selection === selection,
          sceneSame: view.state.accepted === accepted,
          immutable:
            Object.isFrozen(view.state.viewport) &&
            Object.isFrozen(view.state.viewport.center),
          exportCamera: JSON.stringify(metadata.viewport.camera) === camera,
          exportCrop:
            parsed.documentElement.getAttribute("viewBox") ===
            root.getAttribute("viewBox"),
          cleanExport:
            !parsed.querySelector('[data-layer="diagram-selection"]')?.children
              .length && !parsed.documentElement.style.cursor,
        });
        view.fit();
        rows.at(-1).fitted = JSON.stringify(view.state.viewport) === fitted;
        view.zoomBy(1000);
        rows.at(-1).max = view.state.viewport.zoom === 8;
        view.zoomBy(1e-100);
        rows.at(-1).min = view.state.viewport.zoom === 0.25;
        await view.replace(JSON.parse(saved));
        rows.at(-1).reopenFits = view.state.viewport.zoom === 1;
        view.dispose();
        let disposed = false;
        try {
          view.panBy(1, 2);
        } catch (e) {
          disposed = e.code === "disposed";
        }
        rows.at(-1).disposed = disposed && view.state.viewport === null;
      }
      return rows;
    });
    for (const row of rows) {
      assert.equal(row.invalid, 6);
      for (const [key, value] of Object.entries(row))
        if (!["id", "invalid"].includes(key)) assert.equal(value, true, key);
    }
    writeFileSync(
      join(evidence, "navigation-api.json"),
      JSON.stringify(rows, null, 2),
    );
  }));

test("real wheel, drag capture, native role and chemical picking remain correct after camera and CSS changes", async () =>
  withPage(
    async (page) => {
      await page.evaluate(async () => {
        window.navView = api.createInteractionSvgView(
          document.querySelector("#a"),
          { instanceId: "camera-input" },
        );
        await navView.replace(
          diagrams.find((c) => c.id === "two-water-interface-centered").input,
        );
        navView.resize(760, 560);
        window.navSaved = JSON.stringify(navView.exportSnapshot());
      });
      const rect = await page.locator("#a > svg").boundingBox();
      const wheelAnchor = await page.evaluate(() => {
        const r = navView.state.accepted.scene.incidences[2].row;
        const p = new DOMPoint(r.x + 30, r.y + 12).matrixTransform(
          document.querySelector("#a > svg").getScreenCTM(),
        );
        return { x: p.x, y: p.y };
      });
      await page.mouse.move(wheelAnchor.x, wheelAnchor.y);
      await page.mouse.wheel(0, -120);
      await page.waitForFunction(() => navView.state.viewport.zoom > 1);
      const point = await page.evaluate(() => {
        const r = navView.state.accepted.scene.incidences[2].row;
        const p = new DOMPoint(r.x + 30, r.y + 12).matrixTransform(
          document.querySelector("#a > svg").getScreenCTM(),
        );
        return { x: p.x, y: p.y };
      });
      await page.mouse.click(point.x, point.y);
      assert.equal(
        await page.evaluate(() => navView.state.selection.member.role),
        "leg_1_acceptor",
      );
      const selection = await page.evaluate(() =>
        JSON.stringify(navView.state.selection),
      );
      const before = await page.evaluate(() =>
        JSON.stringify(navView.state.viewport),
      );
      await page.mouse.move(rect.x + 20, rect.y + 20);
      await page.mouse.down();
      await page.mouse.move(rect.x + 90, rect.y + 55, { steps: 5 });
      await page.mouse.up();
      assert.notEqual(
        await page.evaluate(() => JSON.stringify(navView.state.viewport)),
        before,
      );
      assert.equal(
        await page.evaluate(() => JSON.stringify(navView.state.selection)),
        selection,
      );
      await page.evaluate(() => navView.fit());
      const atom = await page.evaluate(() => {
        const f = navView.state.accepted.scene.fragments[1],
          a = f.scene.atoms[0];
        const p = new DOMPoint(
          a.position.x + f.offset.x,
          a.position.y + f.offset.y,
        ).matrixTransform(document.querySelector("#a > svg").getScreenCTM());
        return { x: p.x, y: p.y, id: a.semanticId };
      });
      await page.mouse.click(atom.x, atom.y);
      assert.equal(
        await page.evaluate(() => navView.state.selection.molecular.semanticId),
        atom.id,
      );
      const gestures = await page.evaluate(async () => {
        const root = document.querySelector("#a > svg");
        const wheel = new WheelEvent("wheel", {
          deltaY: 200,
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        });
        const before = JSON.stringify(navView.state.viewport);
        root.dispatchEvent(wheel);
        const preserved =
          !wheel.defaultPrevented &&
          JSON.stringify(navView.state.viewport) === before;
        return {
          preserved,
          source: JSON.stringify(navView.exportSnapshot()) === navSaved,
        };
      });
      assert.deepEqual(gestures, { preserved: true, source: true });
      await page.screenshot({ path: join(evidence, "navigation-water.png") });
    },
    { deviceScaleFactor: 2 },
  ));

test("keyboard camera controls retain native role focus and gesture lifetime across resize, relayout and independent disposal", async () =>
  withPage(async (page) => {
    await page.evaluate(async () => {
      window.navView = api.createInteractionSvgView(
        document.querySelector("#a"),
        { instanceId: "camera-life" },
      );
      window.otherNav = api.createInteractionSvgView(
        document.querySelector("#b"),
        { instanceId: "camera-independent" },
      );
      await navView.replace(diagrams[0].input);
      await otherNav.replace(diagrams[0].input);
      navView.resize(760, 560);
    });
    await page.locator("#a > svg").focus();
    await page.keyboard.press("+");
    assert.ok(await page.evaluate(() => navView.state.viewport.zoom > 1));
    await page.keyboard.press("d");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    assert.equal(
      await page.evaluate(() => navView.state.selection.kind),
      "observation",
    );
    const selected = await page.evaluate(() =>
      JSON.stringify(navView.state.selection),
    );
    await page.keyboard.press("Home");
    assert.equal(await page.evaluate(() => navView.state.viewport.zoom), 1);
    assert.equal(
      await page.evaluate(() => JSON.stringify(navView.state.selection)),
      selected,
    );
    const state = await page.evaluate(() => {
      const root = document.querySelector("#a > svg"),
        before = JSON.stringify(navView.state.viewport);
      const modified = new KeyboardEvent("keydown", {
        key: "d",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      root.dispatchEvent(modified);
      return (
        !modified.defaultPrevented &&
        JSON.stringify(navView.state.viewport) === before
      );
    });
    assert.equal(state, true);
    const rect = await page.locator("#a > svg").boundingBox();
    await page.mouse.move(rect.x + 30, rect.y + 20);
    await page.mouse.down();
    await page.evaluate(() => {
      document.querySelector("#a > svg").style.width = "720px";
    });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const before = await page.evaluate(() =>
      JSON.stringify(navView.state.viewport),
    );
    await page.mouse.move(rect.x + 100, rect.y + 45);
    await page.mouse.up();
    assert.equal(
      await page.evaluate(() => JSON.stringify(navView.state.viewport)),
      before,
    );
    const lifetime = await page.evaluate(async () => {
      const old = document.querySelector("#a > svg");
      navView.zoomBy(2);
      navView.setPresentation(
        { collapsedParents: [1] },
        navView.state.accepted.scene.generation,
      );
      const fit = navView.state.viewport.zoom === 1;
      const camera = JSON.stringify(navView.state.viewport);
      old.dispatchEvent(
        new WheelEvent("wheel", { deltaY: -100, bubbles: true }),
      );
      const retired = JSON.stringify(navView.state.viewport) === camera;
      navView.dispose();
      otherNav.zoomBy(2);
      return {
        fit,
        retired,
        independent: otherNav.state.viewport.zoom === 2,
        probes: document.querySelectorAll("[data-molsyssketcher-measurement]")
          .length,
      };
    });
    assert.deepEqual(lifetime, {
      fit: true,
      retired: true,
      independent: true,
      probes: 1,
    });
    await page.evaluate(() => otherNav.dispose());
  }));

test("gallery camera controls zoom and fit while preserving saved scientific inputs", async () =>
  withPage(async (page) => {
    await page.goto(`${server.url}/examples/interaction-gallery.html`);
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        ?.textContent.includes("ligand-centered"),
    );
    const fitted = await page.locator("#diagram > svg").getAttribute("viewBox");
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    assert.notEqual(
      await page.locator("#diagram > svg").getAttribute("viewBox"),
      fitted,
    );
    const ready = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Save diagram", exact: true })
      .click();
    const saved = JSON.parse(readFileSync(await (await ready).path(), "utf8"));
    assert.equal(Object.hasOwn(saved, "viewport"), false);
    await page
      .getByRole("button", { name: "Fit diagram", exact: true })
      .click();
    assert.equal(
      await page.locator("#diagram > svg").getAttribute("viewBox"),
      fitted,
    );
  }));

test("whole-observation filters preserve retained science and refuse stale, unsafe and conflicting changes atomically", async () =>
  withPage(async (page) => {
    const report = await page.evaluate(async () => {
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "filter-lifecycle",
      });
      const reports = [];
      for (const c of diagrams) {
        await view.replace(c.input);
        view.setFilter(
          { occurrenceIndices: null },
          view.state.accepted.scene.generation,
        );
        const oldSnapshot = view.exportSnapshot(),
          full = view.state.accepted;
        if (full.scene.incidences.length)
          view.setSelection(full.scene.incidences[0].id, full.scene.generation);
        view.zoomBy(1.5);
        view.panBy(20, -10);
        const accepted = view.state.accepted,
          selection = view.state.selection,
          camera = JSON.stringify(view.state.viewport),
          root = document.querySelector("#a > svg");
        let refused = 0;
        const unsafe = Object.defineProperty({}, "occurrenceIndices", {
          enumerable: true,
          get() {
            throw Error("Getter executed");
          },
        });
        for (const [filter, generation] of [
          [{ occurrenceIndices: [99999] }, accepted.scene.generation],
          [{ occurrenceIndices: [] }, accepted.scene.generation - 1],
          [unsafe, accepted.scene.generation],
        ]) {
          try {
            view.setFilter(filter, generation);
          } catch (e) {
            if (e.code !== "invalid-input") throw e;
            refused++;
          }
          if (
            view.state.accepted !== accepted ||
            view.state.selection !== selection ||
            JSON.stringify(view.state.viewport) !== camera ||
            document.querySelector("#a > svg") !== root
          )
            throw Error("Refused filter lost accepted state");
        }
        view.setFilter({ occurrenceIndices: [] }, accepted.scene.generation);
        const hidden = view.state.accepted,
          info = view.inspect();
        if (
          view.state.selection !== null ||
          view.state.viewport.zoom !== 1 ||
          hidden.scene.incidences.length ||
          hidden.scene.observations.length
        )
          throw Error("Filter publication not coherent");
        if (
          JSON.stringify(hidden.document) !==
            JSON.stringify(accepted.document) ||
          hidden.documentGeneration !== accepted.documentGeneration ||
          info.coverage !== accepted.scene.topology.coverage ||
          info.partial !== accepted.scene.topology.partial ||
          info.display.status !== "filtered-empty"
        )
          throw Error("Source changed");
        if (
          JSON.stringify(info.quantities.records) !==
          JSON.stringify(c.input.page.native.quantityRecords)
        )
          throw Error("Quantity loss");
        const metadata = JSON.parse(
          new DOMParser()
            .parseFromString(view.exportSvg(), "image/svg+xml")
            .querySelector("metadata").textContent,
        );
        if (JSON.stringify(metadata.inspection) !== JSON.stringify(info))
          throw Error("SVG inspection diverged");
        if (JSON.stringify(info).includes('"original"'))
          throw Error("Raw declaration in figure context");
        const saved = view.exportSnapshot();
        if (
          saved.schemaVersion !== 2 ||
          (await view.replace(saved)).status !== "accepted" ||
          view.inspect().display.status !== "filtered-empty"
        )
          throw Error("Filter reopen failed");
        await view.replace(oldSnapshot);
        if (
          view.exportSnapshot().schemaVersion !== 1 ||
          view.state.accepted.scene.filter.occurrenceIndices !== null
        )
          throw Error("Legacy snapshot inherited filter");
        const renamed = structuredClone(c.input);
        renamed.parents[0].label += " renamed";
        view.setFilter(
          { occurrenceIndices: [] },
          view.state.accepted.scene.generation,
        );
        await view.replace(renamed);
        if (view.inspect().display.status !== "filtered-empty")
          throw Error("Compatible replacement lost filter");
        reports.push({
          id: c.id,
          refused,
          retained: info.display.retainedCount,
          coverage: info.coverage,
        });
      }
      const c = diagrams.find(
        (c) => c.id === "hydrogen-bonds-interface-centered",
      );
      await view.replace(c.input);
      view.setFilter(
        { occurrenceIndices: null },
        view.state.accepted.scene.generation,
      );
      const old = view.state.accepted.scene,
        obs = old.observations[0];
      const pin = {
        kind: "observation",
        occurrenceIndex: obs.occurrenceIndex,
        position: { x: 2200, y: 1600 },
      };
      view.setLayoutPins([pin], old.generation);
      view.setFilter(
        { occurrenceIndices: [] },
        view.state.accepted.scene.generation,
      );
      if (JSON.stringify(view.exportSnapshot().pins) !== JSON.stringify([pin]))
        throw Error("Hidden pin lost");
      view.setFilter(
        { occurrenceIndices: null },
        view.state.accepted.scene.generation,
      );
      if (view.state.accepted.scene.observations[0].box.x !== pin.position.x)
        throw Error("Pin failed to restore");
      view.setFilter(
        { occurrenceIndices: [] },
        view.state.accepted.scene.generation,
      );
      view.setLayoutPins(
        [pin, { kind: "parent", parentIndex: 0, position: pin.position }],
        view.state.accepted.scene.generation,
      );
      const hidden = view.state.accepted,
        root = document.querySelector("#a > svg");
      try {
        view.setFilter({ occurrenceIndices: null }, hidden.scene.generation);
        throw Error("Accepted conflicting unhide");
      } catch (e) {
        if (e.code !== "invalid-input") throw e;
      }
      if (
        view.state.accepted !== hidden ||
        document.querySelector("#a > svg") !== root
      )
        throw Error("Unhide failure lost accepted data");
      const pending = view.replace(c.input);
      try {
        view.setFilter({ occurrenceIndices: [] }, hidden.scene.generation);
        throw Error("Filtered during replacement");
      } catch (e) {
        if (e.code !== "invalid-input") throw e;
      }
      await pending;
      view.dispose();
      for (const op of [
        () => view.inspect(),
        () => view.setFilter({ occurrenceIndices: null }, 1),
      ]) {
        try {
          op();
          throw Error("Disposed operation accepted");
        } catch (e) {
          if (e.code !== "disposed") throw e;
        }
      }
      return reports;
    });
    assert.equal(report.length, 9);
    assert.ok(report.every((r) => r.refused === 3));
    writeFileSync(
      join(evidence, "filter-lifecycle.json"),
      JSON.stringify(report, null, 2),
    );
  }));

test("gallery checkboxes, figure context download and schema-2 Save/Open retain the exact displayed subset across presentation changes", async () =>
  withPage(async (page) => {
    await page.goto(`${server.url}/examples/interaction-gallery.html`);
    await page.waitForFunction(
      () => window.interactionExample?.view?.state.accepted,
    );
    await page.selectOption("#case", "hydrogen-bonds-interface-centered");
    await page.waitForFunction(() =>
      interactionExample.view.state.accepted?.document.id.includes(
        "hydrogen-bonds",
      ),
    );
    await page.locator('[data-occurrence-index="0"]').uncheck();
    assert.deepEqual(
      await page.evaluate(
        () =>
          interactionExample.view.inspect().display.visibleOccurrenceIndices,
      ),
      [1],
    );
    for (const selector of ["#theme", "#detail"]) {
      await page.selectOption(
        selector,
        selector === "#theme" ? "dark" : "summary",
      );
      await page.waitForFunction(
        () =>
          interactionExample.view.state.accepted &&
          !document.querySelector("#save-snapshot").disabled,
      );
      assert.deepEqual(
        await page.evaluate(
          () =>
            interactionExample.view.inspect().display.visibleOccurrenceIndices,
        ),
        [1],
      );
    }
    await page.click("#grouping");
    await page.waitForFunction(
      () =>
        interactionExample.view.state.accepted &&
        !document.querySelector("#save-snapshot").disabled,
    );
    const contextDownload = page.waitForEvent("download");
    await page.click("#figure-context");
    const context = JSON.parse(
      readFileSync(await (await contextDownload).path(), "utf8"),
    );
    assert.equal(context.display.visibleCount, 1);
    assert.equal(context.display.retainedCount, 2);
    assert.deepEqual(context.display.hiddenOccurrenceIndices, [0]);
    assert.equal(context.observations[0].participants.length, 3);
    const snapshotDownload = page.waitForEvent("download");
    await page.click("#save-snapshot");
    const saved = readFileSync(await (await snapshotDownload).path());
    assert.equal(JSON.parse(saved).schemaVersion, 2);
    await page.click("#show-all");
    assert.equal(
      await page.locator("#observation-filter input:checked").count(),
      2,
    );
    await page.locator("#open-snapshot").setInputFiles({
      name: "filtered.json",
      mimeType: "application/json",
      buffer: saved,
    });
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        .textContent.includes("Saved diagram reopened"),
    );
    assert.equal(
      await page.locator("#observation-filter input:checked").count(),
      1,
    );
    await page.click("#show-none");
    assert.equal(
      await page.locator("#observation-filter input:checked").count(),
      0,
    );
    assert.ok(
      (await page.locator("#figure-legend").textContent()).includes(
        "Showing 0 of 2",
      ),
    );
    assert.equal(
      await page.evaluate(() => interactionExample.view.inspect().coverage),
      "evaluated",
    );
    await page.click("#show-all");
    assert.equal(
      await page.evaluate(
        () => interactionExample.view.exportSnapshot().schemaVersion,
      ),
      1,
    );
  }));

test("real interface pages render exact source summaries, native roles and schema-3 exports while refusing invented chemistry", async () =>
  withPage(async (page) => {
    const reports = await page.evaluate(async () => {
      const real = await (
        await fetch("/tests/data/real-interface.json")
      ).json();
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "real-interface",
      });
      const reports = [];
      for (const c of real.cases) {
        if ((await view.replace(c.input)).status !== "accepted")
          throw Error("Real interface refused");
        const scene = view.state.accepted.scene;
        if (
          document.querySelectorAll('#a [data-molsyssketcher-view="molecular"]')
            .length ||
          document.querySelectorAll('#a [data-parent-detail="source-summary"]')
            .length !== scene.fragments.length
        )
          throw Error("Invented/missing chemical detail");
        const f = scene.fragments[0];
        const screen = new DOMPoint(
          f.box.x + f.box.width / 2,
          f.box.y + f.box.height / 2,
        ).matrixTransform(document.querySelector("#a > svg").getScreenCTM());
        window.realSummaryPoint = { x: screen.x, y: screen.y };
        view.setSelection(f.summary.id, scene.generation);
        view.zoomBy(1.5);
        view.panBy(20, -10);
        const accepted = view.state.accepted,
          root = document.querySelector("#a > svg"),
          selection = view.state.selection,
          camera = JSON.stringify(view.state.viewport);
        const traces = root.querySelectorAll(
          '[data-layer="diagram-selection"] polyline',
        );
        if (
          root.querySelector('mask, [data-layer="native-connections"][mask]') ||
          !traces.length ||
          [...traces].some((trace) => trace.hasAttribute("mask"))
        )
          throw Error("Source summaries must retain unmasked selection paths");
        const bad = structuredClone(c.input);
        bad.parents[0].summary.atomIds.pop();
        if (
          (await view.replace(bad)).status !== "failed" ||
          view.state.accepted !== accepted ||
          view.state.selection !== selection ||
          root !== document.querySelector("#a > svg") ||
          JSON.stringify(view.state.viewport) !== camera
        )
          throw Error("Failed source replacement lost data");
        view.setFilter(
          {
            occurrenceIndices: [c.input.page.native.page.occurrence_indices[1]],
          },
          scene.generation,
        );
        const saved = view.exportSnapshot();
        if (
          saved.schemaVersion !== 3 ||
          (await view.replace(JSON.parse(JSON.stringify(saved)))).status !==
            "accepted"
        )
          throw Error("Source reopen failed");
        const info = view.inspect(),
          svg = view.exportSvg(),
          dom = new DOMParser().parseFromString(svg, "image/svg+xml");
        if (dom.querySelector('mask, [data-layer="native-connections"][mask]'))
          throw Error("Source summary exports must omit the empty mask");
        if (
          JSON.stringify(
            JSON.parse(dom.querySelector("metadata").textContent).inspection,
          ) !== JSON.stringify(info) ||
          info.display.visibleCount !== 1 ||
          info.pagination.total !== 16 ||
          !info.partial
        )
          throw Error("Source figure context lost scope");
        if (!info.depictions.every((d) => d.chemicalDetail === "unavailable"))
          throw Error("Missing unavailable status");
        reports.push({ id: c.id, parents: scene.fragments.length, info, svg });
      }
      window.realSummaryView = view;
      return reports;
    });
    assert.equal(reports.length, 8);
    writeFileSync(
      join(evidence, "real-interface-exports.json"),
      JSON.stringify(reports, null, 2),
    );
    const target = await page.evaluate(() => {
      const v = realSummaryView,
        f = v.state.accepted.scene.fragments[0];
      v.fit();
      const p = new DOMPoint(f.box.x + 10, f.box.y + 10).matrixTransform(
        document.querySelector("#a > svg").getScreenCTM(),
      );
      return { x: p.x, y: p.y };
    });
    await page.mouse.click(target.x, target.y);
    assert.equal(
      await page.evaluate(() => realSummaryView.state.selection?.kind),
      "parent-summary",
    );
    await page.screenshot({ path: join(evidence, "real-interface.png") });
    await page.evaluate(() => realSummaryView.dispose());
  }));

test("gallery Save/Open preserves real interface pages and exposes unavailable detail without discarding native membership", async () =>
  withPage(async (page) => {
    await page.goto(`${server.url}/examples/interaction-gallery.html`);
    await page.waitForFunction(
      () => window.interactionExample?.view?.state.accepted,
    );
    await page.selectOption("#case", "barnase-barstar-interface-page-14");
    await page.waitForFunction(
      () =>
        interactionExample.view.state.accepted?.document.schemaVersion === 2,
    );
    assert.equal(
      await page
        .locator('#diagram [data-parent-detail="source-summary"]')
        .count(),
      await page.evaluate(
        () => interactionExample.view.state.accepted.document.parents.length,
      ),
    );
    await page.click("#toggle-detail");
    assert.ok(
      (await page.locator("#status").textContent()).includes(
        "Chemical detail unavailable",
      ),
    );
    const first = await page
      .locator("#observation-filter input")
      .first()
      .getAttribute("data-occurrence-index");
    await page.locator(`[data-occurrence-index="${first}"]`).uncheck();
    const pending = page.waitForEvent("download");
    await page.click("#save-snapshot");
    const saved = readFileSync(await (await pending).path());
    assert.equal(JSON.parse(saved).schemaVersion, 3);
    await page.click("#show-all");
    await page.locator("#open-snapshot").setInputFiles({
      name: "real-interface.json",
      mimeType: "application/json",
      buffer: saved,
    });
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        .textContent.includes("Saved diagram reopened"),
    );
    assert.equal(
      await page.evaluate(
        () => interactionExample.view.inspect().display.visibleCount,
      ),
      1,
    );
    await page.selectOption("#theme", "dark");
    await page.waitForFunction(
      () => interactionExample.view.state.accepted?.scene.theme === "dark",
    );
    assert.equal(
      await page.evaluate(
        () => interactionExample.view.exportSnapshot().schemaVersion,
      ),
      3,
    );
    assert.ok(
      (await page.locator("#figure-legend").textContent()).includes(
        "partial page",
      ),
    );
    await page.screenshot({
      path: join(evidence, "real-interface-gallery.png"),
    });
  }));

test("a native chemical ligand stays inspectable beside a source-summary context without synthetic chemical points", async () =>
  withPage(async (page) => {
    const drawing = await page.evaluate(async () => {
      const input = structuredClone(diagrams[0].input),
        original = input.parents[1].molecule;
      input.schemaVersion = 2;
      input.parents[1] = {
        parentIndex: 1,
        label: "Declared source context",
        summary: {
          kind: "source-summary",
          atomIds: original.atoms.map((a) => a.id),
          reason: "No prepared depiction supplied for this context.",
          provenance: { profile: "mixed-supplied-contract@1" },
        },
      };
      const view = api.createInteractionSvgView(document.querySelector("#a"), {
        instanceId: "mixed-summary",
      });
      await view.replace(input);
      const scene = view.state.accepted.scene,
        root = document.querySelector("#a > svg");
      if (
        root.querySelectorAll('[data-molsyssketcher-view="molecular"]')
          .length !== 1 ||
        scene.incidences[1].visibleAtoms.length !== 0
      )
        throw Error("Source summary invented chemistry");
      view.setSelection(scene.incidences[1].id, scene.generation);
      if (
        root.querySelectorAll(
          '[data-layer="diagram-selection"] [data-summary-parent-index]',
        ).length !== 1
      )
        throw Error("Source membership not highlighted");
      const { captureMolecularDrawing } = await import(
        "/devtools/svg-drawing.mjs"
      );
      const f = scene.fragments[0],
        nested = root.querySelector('[data-layer="molecular-fragments"] svg');
      const drawing = captureMolecularDrawing(
        f.scene,
        nested,
        input.parents[0].molecule,
        diagrams[0].references[0].referenceSmiles,
        "mixed-source-summary/parent-0",
      );
      view.dispose();
      return drawing;
    });
    writeFileSync(
      join(evidence, "mixed-drawing.json"),
      JSON.stringify(drawing, null, 2),
    );
  }));

test("the gallery follows every native page forward and back without conflating filters and query rows", async () =>
  withPage(async (page) => {
    await page.goto(`${server.url}/examples/interaction-gallery.html`);
    await page.selectOption("#case", "barnase-barstar-interface-page-0");
    await page.waitForFunction(() =>
      interactionExample.view.state.accepted?.document.id.endsWith("page-0"),
    );
    assert.equal(await page.locator("#previous-page").isDisabled(), true);
    await page.click("#show-none");
    assert.equal(
      await page.locator("#page-range").textContent(),
      "1–2 of 16 query observations loaded · 0 shown",
    );
    const snapshot = await page.evaluate(() =>
      interactionExample.view.exportSnapshot(),
    );
    const seen = [];
    for (let offset = 0; offset < 16; offset += 2) {
      if (offset) await page.click("#next-page");
      await page.waitForFunction(
        (offset) =>
          interactionExample.view.inspect().pagination.offset === offset,
        offset,
      );
      const info = await page.evaluate(() => interactionExample.view.inspect());
      seen.push(...info.observations.map((o) => o.occurrenceIndex));
      assert.equal(info.partial, true);
      assert.equal(info.pagination.total, 16);
      assert.equal(
        await page.locator("#page-range").textContent(),
        `${offset + 1}–${offset + 2} of 16 query observations loaded · ${offset ? 2 : 0} shown`,
      );
    }
    assert.deepEqual(
      seen,
      Array.from({ length: 16 }, (_, index) => index),
    );
    assert.equal(await page.locator("#next-page").isDisabled(), true);
    for (let offset = 12; offset >= 0; offset -= 2) {
      await page.click("#previous-page");
      await page.waitForFunction(
        (offset) =>
          interactionExample.view.inspect().pagination.offset === offset,
        offset,
      );
    }
    assert.equal(await page.locator("#previous-page").isDisabled(), true);
    await page.locator("#open-snapshot").setInputFiles({
      name: "first-page.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(snapshot)),
    });
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        .textContent.startsWith("Saved diagram reopened"),
    );
    assert.equal(await page.locator("#next-page").isEnabled(), true);
    await page.click("#next-page");
    await page.waitForFunction(
      () => interactionExample.view.inspect().pagination.offset === 2,
    );
    assert.equal(
      await page.evaluate(async (previousPage) => {
        const view = interactionExample.view;
        const generation = view.state.accepted.documentGeneration;
        await view.replace(view.exportSnapshot());
        try {
          await view.replacePage("previous", generation, previousPage);
          return false;
        } catch (error) {
          return (
            error.code === "invalid-input" &&
            view.inspect().pagination.offset === 2
          );
        }
      }, snapshot.document),
      true,
    );
  }));

test("a missing or foreign page preserves the accepted SVG, selection and viewport", async () =>
  withPage(async (page) => {
    await page.route("**/tests/data/real-interface.json", async (route) => {
      const file = JSON.parse(
        readFileSync(
          new URL("../data/real-interface.json", import.meta.url),
          "utf8",
        ),
      );
      const incoming = file.cases.find(
        (entry) => entry.input.page.native.page.offset === 2,
      );
      const page = incoming.input.page;
      page.analysis.generation = "foreign-query";
      page.document.analyses[0].result.generation = "foreign-query";
      file.cases = file.cases.filter(
        (entry) => entry.input.page.native.page.offset !== 4,
      );
      await route.fulfill({ json: file });
    });
    await page.goto(`${server.url}/examples/interaction-gallery.html`);
    for (const [offset, message] of [
      [0, "not adjacent"],
      [2, "did not supply"],
    ]) {
      await page.selectOption(
        "#case",
        `barnase-barstar-interface-page-${offset}`,
      );
      await page.waitForFunction(
        (offset) =>
          interactionExample.view.state.accepted?.document.id.endsWith(
            `page-${offset}`,
          ),
        offset,
      );
      await page.evaluate(() => {
        const view = interactionExample.view;
        const scene = view.state.accepted.scene;
        view.setSelection(scene.incidences[0].id, scene.generation);
        view.zoomBy(1.25);
        window.beforePage = {
          state: view.state,
          svg: document.querySelector("#diagram > svg"),
        };
      });
      await page.click("#next-page");
      assert.match(
        await page.locator("#status").textContent(),
        new RegExp(message),
      );
      assert.equal(
        await page.evaluate(() => {
          const now = interactionExample.view.state;
          return (
            now.accepted === beforePage.state.accepted &&
            now.selection === beforePage.state.selection &&
            JSON.stringify(now.viewport) ===
              JSON.stringify(beforePage.state.viewport) &&
            document.querySelector("#diagram > svg") === beforePage.svg
          );
        }),
        true,
      );
    }
  }));
