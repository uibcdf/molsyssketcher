import { SketcherError } from "./diagnostics.js";
import { inspectDiagramTarget } from "./interaction-scene.js";
import { describeInteractionTarget } from "./interaction-inspection.js";
import { getInteractionPageStatus } from "./interaction-page.js";
import type { InteractionSvgView } from "./interaction-view.js";
import type { ScenePick } from "./scene.js";
import type { MolecularSvgView } from "./view.js";

export interface ViewInspector {
  dispose(): void;
}

interface Target {
  readonly key: string;
  readonly label: string;
  describe(): string;
  select(generation: number): void;
}

interface TargetGroup {
  readonly label: string;
  readonly targets: readonly Target[];
}

interface Inspection {
  readonly generation: number | null;
  readonly scope: string;
  readonly selection: {
    readonly key: string | null;
    readonly detail: string;
  } | null;
}

interface InspectorSource {
  read(): Inspection;
  groups(): readonly TargetGroup[];
  clear(generation: number): void;
  subscribe(listener: () => void): () => void;
}

function mountInspector(
  container: HTMLElement,
  title: string,
  source: InspectorSource,
): ViewInspector {
  if (!container?.isConnected || !container.ownerDocument)
    throw new SketcherError(
      "invalid-input",
      "Supply a connected inspector container.",
    );
  const doc = container.ownerDocument;
  const fieldset = doc.createElement("fieldset");
  const legend = doc.createElement("legend");
  legend.textContent = title;
  const scope = doc.createElement("p");
  const label = doc.createElement("label");
  label.textContent = "Inspect target ";
  const picker = doc.createElement("select");
  picker.size = 6;
  label.append(picker);
  const detail = doc.createElement("p");
  const select = doc.createElement("button");
  select.type = "button";
  select.textContent = "Select target";
  const clear = doc.createElement("button");
  clear.type = "button";
  clear.textContent = "Clear selection";
  const status = doc.createElement("p");
  status.setAttribute("role", "status");
  status.setAttribute("aria-atomic", "true");
  fieldset.append(legend, scope, label, detail, select, " ", clear, status);

  let generation: number | null | undefined;
  let selectionKey: string | null | undefined;
  const targets = new Map<string, Target>();
  function showText(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
  }

  function refresh(): void {
    const current = source.read();
    const changed = generation !== current.generation;
    if (changed) {
      generation = current.generation;
      targets.clear();
      const groups = [];
      for (const group of source.groups()) {
        if (!group.targets.length) continue;
        const options = doc.createElement("optgroup");
        options.label = group.label;
        for (const target of group.targets) {
          targets.set(target.key, target);
          const option = doc.createElement("option");
          option.value = target.key;
          option.textContent = target.label;
          options.append(option);
        }
        groups.push(options);
      }
      picker.replaceChildren(...groups);
      picker.selectedIndex = targets.size ? 0 : -1;
    }
    const key = current.selection?.key;
    if (key && (changed || key !== selectionKey) && targets.has(key))
      picker.value = key;
    selectionKey = key;
    picker.disabled = select.disabled = !targets.size;
    clear.disabled = current.generation === null;
    showText(scope, current.scope);
    showText(
      detail,
      targets.get(picker.value)?.describe() ?? "No inspectable targets.",
    );
    showText(
      status,
      current.selection
        ? `Selected ${current.selection.detail}`
        : "No selection.",
    );
  }

  function currentGeneration(): number | null {
    const current = source.read().generation;
    if (current === generation) return current;
    refresh();
    return null;
  }

  let unsubscribe: (() => void) | null = source.subscribe(refresh);
  picker.onchange = refresh;
  select.onclick = () => {
    const current = currentGeneration();
    if (current !== null) targets.get(picker.value)?.select(current);
  };
  clear.onclick = () => {
    const current = currentGeneration();
    if (current !== null && source.read().selection) source.clear(current);
  };
  refresh();
  container.append(fieldset);
  return {
    dispose() {
      unsubscribe?.();
      unsubscribe = null;
      picker.onchange = select.onclick = clear.onclick = null;
      targets.clear();
      fieldset.remove();
    },
  };
}

const moleculeKey = ({
  kind,
  semanticId,
}: Pick<ScenePick, "kind" | "semanticId">) => `${kind}:${semanticId}`;

/** Mount an independent HTML companion for the current molecular depiction. */
export function createMolecularInspector(
  container: HTMLElement,
  view: MolecularSvgView,
): ViewInspector {
  return mountInspector(container, "Molecular inspector", {
    read() {
      const { lifecycle, accepted, selection } = view.state;
      return {
        generation: accepted?.scene.generation ?? null,
        scope: accepted
          ? `${accepted.scene.atoms.length} depicted atoms and ${accepted.scene.bonds.length} depicted bonds.`
          : lifecycle === "disposed"
            ? "Molecular View closed."
            : "No accepted molecular depiction.",
        selection: selection && {
          key: moleculeKey(selection),
          detail: view.describeSelection(selection),
        },
      };
    },
    groups() {
      const accepted = view.state.accepted;
      if (!accepted) return [];
      const { scene, document } = accepted;
      const elements = new Map(
        document.atoms.map(({ id, element }) => [id, element]),
      );
      function target(
        kind: ScenePick["kind"],
        object: { semanticId: string; displayId: string },
        label: string,
      ): Target {
        const pick: ScenePick = {
          kind,
          semanticId: object.semanticId,
          displayId: object.displayId,
          instanceId: scene.instanceId,
          documentId: scene.documentId,
          sceneGeneration: scene.generation,
          depictionGeneration: scene.depictionGeneration,
          context: scene.context,
        };
        return {
          key: moleculeKey(pick),
          label,
          describe: () => view.describeSelection(pick),
          select: (generation) =>
            view.setSelection(
              { kind, semanticId: pick.semanticId },
              generation,
            ),
        };
      }
      return [
        {
          label: "Atoms",
          targets: scene.atoms.map((atom) =>
            target(
              "atom",
              atom,
              `Atom ${atom.semanticId}, ${elements.get(atom.semanticId)}`,
            ),
          ),
        },
        {
          label: "Bonds",
          targets: scene.bonds.map((bond) =>
            target(
              "bond",
              bond,
              `Bond ${bond.semanticId}, ${bond.style.replace("-", " ")}`,
            ),
          ),
        },
      ];
    },
    clear: (generation) => view.setSelection(null, generation),
    subscribe: (listener) => view.subscribeInspection(listener),
  });
}

/** Mount an independent HTML companion for visible diagram targets and native roles. */
export function createInteractionInspector(
  container: HTMLElement,
  view: InteractionSvgView,
): ViewInspector {
  return mountInspector(container, "Interaction inspector", {
    read() {
      const { lifecycle, accepted, selection, atomLayers, historical } =
        view.state;
      if (!accepted)
        return {
          generation: null,
          scope:
            lifecycle === "disposed"
              ? "Interaction View closed."
              : historical
                ? "The interaction frame has been retired."
                : "No accepted interaction diagram.",
          selection: null,
        };
      const { scene } = accepted;
      const scope = {
        unevaluated: "This frame was not evaluated.",
        "evaluated-empty": "This frame was evaluated without observations.",
        "window-empty": "This evaluated page window retains no observations.",
        observations: `${scene.observations.length} visible of ${scene.topology.observations.length} retained observations.`,
      }[getInteractionPageStatus(scene.document.page)];
      return {
        generation: scene.generation,
        scope,
        selection: selection && {
          key: selection.kind === "molecular" ? null : selection.visualId,
          detail: describeInteractionTarget(scene, selection, atomLayers),
        },
      };
    },
    groups() {
      const { accepted } = view.state;
      if (!accepted) return [];
      const { scene } = accepted;
      const target = (id: string, label: string): Target => ({
        key: id,
        label,
        describe: () =>
          describeInteractionTarget(
            scene,
            inspectDiagramTarget(scene, id)!,
            view.state.atomLayers,
          ),
        select: (generation) => view.setSelection(id, generation),
      });
      return [
        {
          label: "Observations",
          targets: scene.observations.map(({ id, title }) =>
            target(id, title.text),
          ),
        },
        {
          label: "Participant roles",
          targets: scene.incidences.map(({ id, member }) =>
            target(
              id,
              `${member.role.replaceAll("_", " ")}, occurrence ${member.occurrenceIndex}, participant ${member.participantIndex}`,
            ),
          ),
        },
        {
          label: "Groups",
          targets: scene.groups.map(({ id, title }) => target(id, title.text)),
        },
        {
          label: "Parent summaries",
          targets: scene.fragments.flatMap(({ summary, title }) =>
            summary
              ? [target(summary.id, `${title.text}, ${summary.title.text}`)]
              : [],
          ),
        },
      ];
    },
    clear: (generation) => view.setSelection(null, generation),
    subscribe: (listener) => view.subscribeInspection(listener),
  });
}
