import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { stageExample } from "./staged-example.mjs";

const [command, site, output, sabueso] = process.argv.slice(2);
const kind = "editor-draft-experiment";
if (!site || (command !== "stage" && !output))
  throw Error("Supply the stage path or a host, staged site and output path.");

function stage() {
  const fixture = readFileSync("tests/data/editor-experiment.json");
  let html = readFileSync("examples/editor-experiment.html", "utf8");
  const block = html.match(/<script type="module">([\s\S]*?)<\/script>/u);
  const modulePath = "./assets/share/molsyssketcher/dist/index.js";
  const module = block[1]
    .replace('"/dist/index.js"', JSON.stringify(modulePath))
    .replace('"/.experiment/editor_experiment/session.js"', '"./session.mjs"')
    .replace('"/tests/data/editor-experiment.json"', '"./draft-fixture.json"');
  html = html.replace(
    block[0],
    '<script type="module" src="./draft.mjs"></script>',
  );
  const session = readFileSync(
    ".experiment/editor_experiment/session.js",
    "utf8",
  ).replace('"../../dist/index.js"', JSON.stringify(modulePath));
  stageExample(site, {
    kind,
    files: {
      "index.html": html,
      "draft.mjs": module,
      "session.mjs": session,
      "draft-fixture.json": fixture,
    },
  });
}

async function receive({ page, check }, send) {
  async function click(selector) {
    const target = await page.evaluate((selector) => {
      const control = document.querySelector(selector);
      control.scrollIntoView({ block: "center" });
      const { x, y, width, height } = control.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    }, selector);
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", {
        type,
        ...target,
        button: "left",
        buttons: type === "mousePressed" ? 1 : 0,
        clickCount: 1,
      });
  }
  async function open(text) {
    await page.evaluate((text) => {
      const files = new DataTransfer();
      files.items.add(
        new File([text], "ethanol-draft.json", { type: "application/json" }),
      );
      const input = document.querySelector("#open-draft");
      input.files = files.files;
      input.dispatchEvent(new Event("change"));
    }, text);
  }
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      window.draftDownload = { content: blob.text(), type: blob.type };
      return create.call(URL, blob);
    };
    HTMLAnchorElement.prototype.click = function () {
      draftDownload.filename = this.download;
    };
    const { view } = experiment;
    view.setSelection(
      { kind: "bond", semanticId: "bond:1" },
      view.state.accepted.scene.generation,
    );
  });
  await click("#invalid");
  await click("#validate");
  await page.waitForFunction(
    () => experiment.session.state.validation.status === "invalid",
  );
  await click("#save-draft");
  const download = await page.evaluate(async () => ({
    text: await draftDownload.content,
    type: draftDownload.type,
    filename: draftDownload.filename,
  }));
  const saved = JSON.parse(download.text);
  check(
    "save_control_preserves_invalid_graph_selection_and_exact_source",
    await page.evaluate(
      ({ saved, filename, type }) =>
        filename === "ethanol-draft.json" &&
        type === "application/json" &&
        JSON.stringify(saved.graph) ===
          JSON.stringify(experiment.fixture.cases["invalid-oxygen"].graph) &&
        saved.sourceText === JSON.stringify(experiment.session.source) &&
        saved.selection.kind === "bond" &&
        saved.selection.id === "bond:1" &&
        saved.schemaVersion === 1 &&
        Object.keys(saved).length === 5,
      { saved, filename: download.filename, type: download.type },
    ),
  );

  await click("#undo");
  await page.waitForFunction(() => window.renderedGeneration === 3);
  const accepted = await page.evaluate(() => {
    const { session, view } = experiment;
    window.retiredValidation = session.request("validation");
    return {
      generation: session.state.generation,
      draft: session.saveDraft(),
      svg: document.querySelector("#drawing").innerHTML,
      selection: view.state.selection,
    };
  });
  await open(
    JSON.stringify({
      ...saved,
      sourceText: saved.sourceText.replace("CCO", "CCN"),
    }),
  );
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.includes("exact source"),
  );
  check(
    "failed_open_leaves_accepted_graph_drawing_and_selection",
    await page.evaluate((before) => {
      const { session, view } = experiment;
      return (
        session.state.generation === before.generation &&
        session.state.validation.status === "pending" &&
        session.saveDraft() === before.draft &&
        document.querySelector("#drawing").innerHTML === before.svg &&
        JSON.stringify(view.state.selection) ===
          JSON.stringify(before.selection)
      );
    }, accepted),
  );

  await open(download.text);
  await page.waitForFunction(
    (previous) => window.renderedGeneration === previous + 1,
    accepted.generation,
  );
  check(
    "open_control_retires_old_work_and_restores_invalid_draft",
    await page.evaluate((text) => {
      const { session, fixture } = experiment;
      const state = session.state;
      return (
        session.saveDraft() === text &&
        state.validation.status === "unvalidated" &&
        state.layout === null &&
        state.undo === 0 &&
        state.redo === 0 &&
        state.outstanding === 1 &&
        !state.attachedObservation.current &&
        document.querySelector("#drawing").hidden &&
        session.receiveValidation(
          retiredValidation,
          fixture.cases.single.validation,
        ) === "stale"
      );
    }, download.text),
  );
  await click("#validate");
  await page.waitForFunction(
    () => experiment.session.state.validation.status === "invalid",
  );
  check(
    "reopened_draft_receives_new_native_invalid_result",
    await page.evaluate(
      () =>
        experiment.session.state.graph.bonds[1].order === 3 &&
        experiment.session.source.original.data === "CCO\n",
    ),
  );
  writeFileSync(join(output, download.filename), download.text);
}

if (command === "stage") stage();
else if (command === "qt")
  await receiveQtExample({
    site,
    output,
    sabueso,
    scope:
      "Saved ethanol draft experiment in the Sabueso development Qt window",
    receive: (context) =>
      receive(context, context.page.send.bind(context.page)),
  });
else if (command === "chromium")
  await withLoopbackExample(site, (loopbackUrl) =>
    receiveBrowserExample({
      site,
      output,
      kind,
      loopbackUrl,
      receive: async (context) => {
        const session = await context.page
          .context()
          .newCDPSession(context.page);
        try {
          await receive(context, session.send.bind(session));
        } finally {
          await session.detach();
        }
      },
    }),
  );
else throw Error("Select stage, chromium or qt.");
