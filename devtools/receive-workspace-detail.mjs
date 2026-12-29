import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

// Compare the actual SVG boxes with the scene. Clip each stroke against
// the box one axis at a time, independently of the placement algorithm.
function checkBoxes() {
  const svg = document.querySelector("[data-workspace-panel=molecular] > svg");
  const { scene } = workspaceExample.workspace.views.molecular.state.accepted;
  const strokes = [];
  for (const bond of scene.bonds)
    for (const { points } of bond.primitives)
      for (let i = 1; i < points.length; i++)
        strokes.push([points[i - 1], points[i]]);
  for (const { from, to, cap } of scene.covalentContinuations?.strokes ?? [])
    strokes.push([from, to], cap);
  const prior = scene.glyphs.map((g) => g.mask);
  const boxes = [
    ...svg.querySelectorAll(
      "[data-annotation-atom] rect, [data-occurrence-mark] rect",
    ),
  ];
  return (
    boxes.length > 0 &&
    boxes.every((node) => {
      const { x, y, width, height } = node.getBBox();
      const clear = prior.every(
        (r) =>
          r.x > x + width ||
          r.x + r.width < x ||
          r.y > y + height ||
          r.y + r.height < y,
      );
      prior.push({ x, y, width, height });
      return (
        clear &&
        strokes.every(([a, b]) => {
          let start = 0,
            end = 1;
          for (const [axis, lo, hi] of [
            ["x", x - 1, x + width + 1],
            ["y", y - 1, y + height + 1],
          ]) {
            const d = b[axis] - a[axis];
            if (!d) {
              if (a[axis] < lo || a[axis] > hi) return true;
              continue;
            }
            const t = (lo - a[axis]) / d,
              u = (hi - a[axis]) / d;
            start = Math.max(start, Math.min(t, u));
            end = Math.min(end, Math.max(t, u));
          }
          return start > end;
        })
      );
    })
  );
}

function chemistry() {
  const view = workspaceExample.workspace.views.molecular;
  const { scene } = view.state.accepted;
  const svg = document.querySelector("[data-workspace-panel=molecular] > svg");
  return {
    atoms: scene.atoms,
    glyphs: scene.glyphs,
    bonds: scene.bonds,
    continuations: scene.covalentContinuations,
    layers: [
      ...svg.querySelectorAll(
        '[data-layer^="chemical-"],[data-layer="external-covalent-continuations"]',
      ),
    ].map((g) => g.innerHTML),
  };
}

function selected({ id, fact }) {
  const { molecular } = workspaceExample.workspace.views;
  const { selection, accepted } = molecular.state;
  const crop = document.querySelector("[data-atom-detail]");
  if (!crop || selection?.semanticId !== id || crop.dataset.atomDetail !== id)
    return false;
  const rect = crop.viewBox.baseVal;
  const anchor = accepted.scene.atoms.find((a) => a.semanticId === id).position;
  const inside = ({ x, y, width = 0, height = 0 }) =>
    x >= rect.x &&
    x + width <= rect.x + rect.width &&
    y >= rect.y &&
    y + height <= rect.y + rect.height;
  const layers = [...crop.querySelectorAll("use")].map((u) =>
    document.getElementById(u.getAttribute("href").slice(1)),
  );
  return (
    inside(anchor) &&
    accepted.scene.glyphs
      .filter((g) => g.semanticId === id)
      .every((g) => inside(g.mask)) &&
    layers.every(
      (g) =>
        g?.parentNode ===
        document.querySelector("[data-workspace-panel=molecular] > svg"),
    ) &&
    layers.some(
      (g) => g.querySelector("[data-atom-outline]")?.dataset.atomOutline === id,
    ) &&
    crop.parentNode.textContent.includes(fact)
  );
}

export async function receiveDetail({
  page,
  check,
  output,
  click,
  save,
  load,
  previous,
}) {
  const addNotes = async (name) => {
    const count = await page.evaluate(() => {
      const { molecular } = workspaceExample.workspace.views;
      const { document, scene } = molecular.state.accepted;
      const marks = document.atoms.map(({ id }, i) => ({
        kind: "label",
        id: "label-" + i,
        atomId: id,
        text: "A" + i,
      }));
      molecular.setAnnotations(
        {
          schemaVersion: 1,
          kind: "molecular-annotations",
          id: "dense",
          target: {
            documentId: document.id,
            context: document.context,
            depictionGeneration: document.depiction.generation,
          },
          marks,
        },
        scene.generation,
      );
      const nodes = [
        ...window.document.querySelectorAll("[data-annotation-atom]"),
      ];
      return {
        placed: nodes.filter((g) => g.querySelector("rect")).length,
        keyed: window.document.querySelectorAll(".molecular-key button").length,
        total: marks.length,
        anchored: marks.every(
          (m, i) => nodes[i]?.dataset.annotationAtom === m.atomId,
        ),
      };
    });
    check(
      name + "_anchored_notes",
      count.anchored &&
        count.placed + count.keyed === count.total &&
        (!count.placed || (await page.evaluate(checkBoxes))),
    );
  };
  const channel = page.send ? page : await page.context().newCDPSession(page);
  const file = (name) => readFileSync(join(output, name), "utf8");
  const reset = () =>
    page.evaluate(() => (document.querySelector("#status").textContent = ""));
  const wait = (text) =>
    page.waitForFunction(
      (t) => document.querySelector("#status").textContent === t,
      text,
    );
  const open = async (id) => {
    await reset();
    await page.evaluate(
      (id) => (document.querySelector("#sample").value = id),
      id,
    );
    await click("#open-example");
    await wait("Workspace opened.");
  };
  const pick = async (label, id, fact) => {
    const point = await page.evaluate((id) => {
      const { scene } =
        workspaceExample.workspace.views.molecular.state.accepted;
      const p = scene.atoms.find((a) => a.semanticId === id).position;
      const svg = document.querySelector(
        "[data-workspace-panel=molecular] > svg",
      );
      svg.scrollIntoView({ block: "center" });
      const { x, y } = new DOMPoint(p.x, p.y).matrixTransform(
        svg.getScreenCTM(),
      );
      return { x, y };
    }, id);
    for (const type of ["mousePressed", "mouseReleased"])
      await channel.send("Input.dispatchMouseEvent", {
        ...point,
        type,
        button: "left",
        buttons: type === "mousePressed" ? 1 : 0,
        clickCount: 1,
      });
    check(label, await page.evaluate(selected, { id, fact }));
  };
  await page.waitForFunction(() => !!window.workspaceExample);
  await open("1iep-bts");
  const original = await page.evaluate(chemistry);
  check(
    "bts_note_clear",
    (await page.evaluate(checkBoxes)) &&
      (await page.evaluate(
        () =>
          document.querySelector('[data-annotation-id="label-a"]').dataset
            .annotationAtom === "atom:0" &&
          document.querySelectorAll("[data-annotation-id]").length === 3 &&
          !document.querySelector("[data-occurrence-mark]"),
      )),
  );
  await pick("bts_mass", "atom:0", "12.011");
  if (page.screenshot) await page.screenshot({ path: join(output, "bts.png") });
  const camera = () =>
    page.evaluate(
      () => workspaceExample.workspace.views.molecular.state.viewport,
    );
  const before = await camera();
  await click(".atom-detail button");
  check("local_zoom", !isDeepStrictEqual(before, await camera()));
  await click("[data-workspace-panel=molecular] .selection-location button");
  check("original_camera", isDeepStrictEqual(before, await camera()));
  await save("#molecular-svg", "bts.svg");
  check(
    "figure_keeps_note",
    file("bts.svg").includes("Reading anchor") &&
      !file("bts.svg").includes("data-atom-detail"),
  );
  await page.evaluate(() => {
    const { molecular } = workspaceExample.workspace.views;
    const { accepted, annotations } = molecular.state;
    const label = annotations.marks.find((m) => m.kind === "label");
    molecular.setAnnotations(
      {
        ...annotations,
        marks: Array.from({ length: 10 }, (_, i) => ({
          ...label,
          id: "note-" + i,
          text: "Note " + i,
        })),
      },
      accepted.scene.generation,
    );
  });
  check(
    "key_for_crowded_notes",
    (await page.evaluate(checkBoxes)) &&
      (await page.evaluate(() => {
        const missing = [...document.querySelectorAll("[data-annotation-key]")];
        const buttons = [...document.querySelectorAll(".molecular-key button")];
        return (
          missing.length > 0 &&
          missing.length === buttons.length &&
          missing.every((g, i) =>
            buttons[i].textContent.includes(g.textContent),
          )
        );
      })),
  );
  await click(".molecular-key button:first-child");
  check(
    "key_locates_anchor",
    (await page.evaluate(selected, { id: "atom:0", fact: "dalton" })) &&
      !isDeepStrictEqual(before, await camera()),
  );
  await save("#molecular-svg", "key.svg");
  check(
    "key_in_figure",
    file("key.svg").includes("Annotation · atom:0") &&
      isDeepStrictEqual(original, await page.evaluate(chemistry)),
  );
  await open("missing-mass");
  await pick("missing_mass", "atom:0", "Unavailable.");
  check(
    "remove_mass",
    await page.evaluate(() => {
      const { molecular } = workspaceExample.workspace.views;
      molecular.setAtomLayer(null, molecular.state.accepted.scene.generation);
      return (
        !document
          .querySelector(".atom-detail")
          .textContent.includes("Unavailable.") &&
        !document.querySelector(
          '[data-atom-detail] use[href$="scientific-atoms"]',
        )
      );
    }),
  );
  await open("1iep-sti");
  const sti = await page.evaluate(chemistry);
  check(
    "sti_mark_geometry",
    sti.atoms.length === 69 && (await page.evaluate(checkBoxes)),
  );
  await save("#save", "before.json");
  const expand = "[data-workspace-panel=interaction] [data-expand]";
  await click(expand);
  check(
    "selection_while_collapsed",
    await page.evaluate(() => {
      const { molecular } = workspaceExample.workspace.views;
      molecular.setSelection(
        { kind: "atom", semanticId: "atom:35" },
        molecular.state.accepted.scene.generation,
      );
      return !document
        .querySelector("[data-workspace-panel=molecular] > svg")
        .getClientRects().length;
    }),
  );
  await click(expand);
  check(
    "crop_after_expand",
    await page.evaluate(selected, { id: "atom:35", fact: "O · atom:35" }),
  );
  await pick("explicit_h", "atom:37", "H · atom:37");
  await pick("charged_sti_n", "atom:31", "Formal charge 1");
  for (const [n, id] of [
    [3, "atom:4"],
    [4, "atom:35"],
  ]) {
    await click('[data-occurrence-atom="' + id + '"]');
    check(
      "occurrence_" + n,
      (await page.evaluate(selected, { id, fact: id })) &&
        (await page.evaluate(
          (n) =>
            workspaceExample.workspace.views.interaction.state.selection?.member
              .occurrenceIndex === n &&
            document.querySelector("[data-occurrence-mark][data-selected]")
              ?.dataset.occurrenceMark === String(n),
          n,
        )),
    );
  }
  await save("#save", "after.json");
  await save("#molecular-svg", "sti.svg");
  check(
    "sti_unchanged",
    file("after.json") === file("before.json") &&
      !file("sti.svg").includes("data-occurrence-mark") &&
      isDeepStrictEqual(sti, await page.evaluate(chemistry)),
  );
  check(
    "filter_retires_keys",
    await page.evaluate(async () => {
      const { interaction } = workspaceExample.workspace.views;
      const old = document.querySelector('[data-occurrence-atom="atom:4"]');
      interaction.setFilter(
        { occurrenceIndices: [4] },
        interaction.state.accepted.scene.generation,
      );
      await Promise.resolve();
      old.click();
      return (
        !old.isConnected &&
        !document.querySelector('[data-occurrence-mark="3"]') &&
        !!document.querySelector('[data-occurrence-mark="4"]') &&
        interaction.state.selection?.member.occurrenceIndex !== 3
      );
    }),
  );
  for (const [sample, id] of [
    ["1brs-arg", "NH2"],
    ["1brs-asp", "OD1"],
  ]) {
    await open(sample);
    const initial = await page.evaluate(chemistry);
    await addNotes(sample);
    await pick(sample + "_pick", id, id);
    check(
      sample + "_group_scope",
      initial.continuations.strokes.length === 2 &&
        isDeepStrictEqual(initial, await page.evaluate(chemistry)) &&
        (await page.evaluate(
          () =>
            !document.querySelector(
              "[data-occurrence-mark], [data-occurrence-atom]",
            ) &&
            !!document.querySelector(
              '[data-atom-detail] use[href$="external-covalent-continuations"]',
            ),
        )),
    );
  }
  const { cases } = JSON.parse(
    readFileSync(join(previous, "reading.json"), "utf8"),
  );
  for (const [name, id, fact] of [
    ["charged-branches", "atom:3", "Formal charge 1"],
    ["hydroxy-ring", "atom:0", "atom:0"],
    ["polyphosphate", "atom:2", "atom:2"],
    ["salt", "atom:1", "Formal charge -1"],
    ["isotope", "atom:0", "Isotope 13"],
    ["wedge", "atom:1", "CIP S"],
  ]) {
    const { document } = cases.find((row) => row.id === name);
    const path = join(output, name + ".json");
    writeFileSync(
      path,
      JSON.stringify({
        kind: "molecular-view-snapshot",
        schemaVersion: 1,
        coordinateSystem: "nonphysical-drawing-units",
        document,
        atomLayer: null,
        annotations: null,
      }),
    );
    await reset();
    await load("#open-file", path);
    await wait("Molecule opened.");
    const initial = await page.evaluate(chemistry);
    await addNotes(name);
    await pick(name, id, fact);
    check(
      name + "_geometry",
      isDeepStrictEqual(initial, await page.evaluate(chemistry)),
    );
  }
  await page.evaluate(() => {
    document.querySelector("#import-tools").open = true;
    document.querySelector("#source-text").value =
      "[OH:1234][C:999](=[O:7])[CH2:7]N";
  });
  await click("#import-submit");
  await wait("Molecule prepared.");
  await pick("mapped_o", "atom:0", "Atom map 1234");
  await pick("other_o", "atom:2", "Atom map 7");
  await pick("repeated_map", "atom:3", "Atom map 7");
}
