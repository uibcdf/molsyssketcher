import { SketcherError } from "./diagnostics.js";
import { inspectDiagramTarget } from "./interaction-scene.js";
import {
  describeInteractionAtomSource,
  describeInteractionTarget,
} from "./interaction-inspection.js";
import {
  describeInteractionWindowCounts,
  getInteractionPageStatus,
} from "./interaction-page.js";
import type { InteractionSvgView } from "./interaction-view.js";
import type { ScenePick } from "./scene.js";
import type { MolecularSvgView } from "./view.js";

export interface ViewInspector {
  dispose(): void;
}

export interface ViewInspectorOptions {
  /** Add a search field that filters the inspector's native list. */
  readonly search?: boolean;
  /**
   * Return true after accepting a changed selection status from the mounted
   * inspector for announcement.
   * A false return or a thrown error leaves announcement to the browser.
   */
  readonly announceSelection?: (message: string) => boolean;
}

interface Target {
  readonly key: string;
  readonly label: string;
  readonly searchText?: string;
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

function selectionStatus({ selection }: Inspection): string {
  return selection ? `Selected ${selection.detail}` : "No selection.";
}

let inspectorSerial = 0;

function mountInspector(
  container: HTMLElement,
  title: string,
  options: ViewInspectorOptions,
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
  const prefix = `mss-inspector-${++inspectorSerial}`;
  const scope = doc.createElement("p");
  scope.id = `${prefix}-scope`;
  const label = doc.createElement("label");
  label.textContent = "Inspect target ";
  const picker = doc.createElement("select");
  picker.size = 6;
  label.append(picker);
  const detail = doc.createElement("p");
  detail.id = `${prefix}-target`;
  picker.setAttribute("aria-describedby", `${scope.id} ${detail.id}`);
  const select = doc.createElement("button");
  select.type = "button";
  select.textContent = "Select target";
  const clear = doc.createElement("button");
  clear.type = "button";
  clear.textContent = "Clear selection";
  const status = doc.createElement("p");
  status.setAttribute("role", "status");
  status.setAttribute("aria-atomic", "true");
  const statusText = doc.createTextNode("");
  status.append(statusText);
  const notify = (
    status as HTMLParagraphElement & {
      ariaNotify?: (message: string) => void;
    }
  ).ariaNotify;
  const policy = (
    doc as Document & {
      featurePolicy?: { allowsFeature(feature: string): boolean };
    }
  ).featurePolicy;
  let directStatus =
    typeof notify === "function" &&
    policy?.allowsFeature("aria-notify") === true;
  fieldset.append(legend, scope);
  const search = options.search === true ? doc.createElement("input") : null;
  const matches = search ? doc.createElement("p") : null;
  if (search && matches) {
    search.type = "search";
    search.maxLength = 128;
    search.autocomplete = "off";
    const searchLabel = doc.createElement("label");
    searchLabel.append("Search targets ", search);
    matches.setAttribute("aria-live", "polite");
    matches.setAttribute("aria-atomic", "true");
    matches.setAttribute("data-inspector-matches", "");
    fieldset.append(searchLabel, matches);
  }
  fieldset.append(label, detail, select, " ", clear, status);

  let generation: number | null | undefined;
  let selectionKey: string | null | undefined;
  let submittingSelection = false;
  let query = "";
  let groups: readonly TargetGroup[] = [];
  const indexedText = new Map<string, string>();
  const visibleTargets = new Map<string, Target>();
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase();
  function showText(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
  }

  function refresh(): void {
    const current = source.read();
    const changed = generation !== current.generation;
    const key = current.selection?.key;
    const nextQuery = (search ? normalize(search.value.slice(0, 128)) : "")
      .trim()
      .replace(/\s+/g, " ");
    if (changed) {
      generation = current.generation;
      groups = source.groups();
      indexedText.clear();
      if (search)
        for (const { label, targets } of groups)
          for (const target of targets)
            indexedText.set(
              target.key,
              normalize(`${label} ${target.label} ${target.searchText ?? ""}`),
            );
    }
    if (changed || query !== nextQuery) {
      const previous = changed ? "" : picker.value;
      query = nextQuery;
      const terms = query ? query.split(" ") : [];
      visibleTargets.clear();
      const rendered = [];
      for (const group of groups) {
        const options = doc.createElement("optgroup");
        options.label = group.label;
        for (const target of group.targets) {
          if (
            !terms.every((term) => indexedText.get(target.key)!.includes(term))
          )
            continue;
          visibleTargets.set(target.key, target);
          const option = doc.createElement("option");
          option.value = target.key;
          option.textContent = target.label;
          options.append(option);
        }
        if (options.childElementCount) rendered.push(options);
      }
      picker.replaceChildren(...rendered);
      if (key && visibleTargets.has(key)) picker.value = key;
      else if (visibleTargets.has(previous)) picker.value = previous;
      else picker.selectedIndex = visibleTargets.size ? 0 : -1;
    }
    if (key && key !== selectionKey && visibleTargets.has(key))
      picker.value = key;
    selectionKey = key;
    picker.disabled = select.disabled = !visibleTargets.size;
    clear.disabled = current.generation === null;
    if (search && matches) {
      search.disabled = !indexedText.size;
      showText(
        matches,
        `${visibleTargets.size} of ${indexedText.size} targets shown.`,
      );
    }
    showText(scope, current.scope);
    showText(
      detail,
      visibleTargets.get(picker.value)?.describe() ??
        (query && indexedText.size
          ? "No targets match this search."
          : "No inspectable targets."),
    );
    const message = selectionStatus(current);
    const previous = statusText.data;
    if (message === previous || submittingSelection) return;
    let acceptedByHost = false;
    if (previous && status.isConnected && options.announceSelection) {
      submittingSelection = true;
      try {
        acceptedByHost = options.announceSelection(message) === true;
      } catch {
        // A failed host submission leaves browser announcements available.
      } finally {
        submittingSelection = false;
      }
      // Re-read after host code that may have changed or retired this status.
      if (unsubscribe === null || selectionStatus(source.read()) !== message)
        return;
    }
    if (directStatus && previous && !acceptedByHost && status.isConnected) {
      try {
        notify!.call(status, message);
      } catch {
        directStatus = false;
      }
    }
    if (acceptedByHost || directStatus) status.setAttribute("aria-live", "off");
    else status.removeAttribute("aria-live");
    statusText.data = message;
  }

  function currentGeneration(): number | null {
    const current = source.read().generation;
    if (current === generation) return current;
    refresh();
    return null;
  }

  let unsubscribe: (() => void) | null = source.subscribe(refresh);
  picker.onchange = refresh;
  if (search) {
    search.oninput = (event) => {
      if (!(event as InputEvent).isComposing) refresh();
    };
    search.addEventListener("compositionend", refresh);
  }
  select.onclick = () => {
    const current = currentGeneration();
    if (current !== null) visibleTargets.get(picker.value)?.select(current);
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
      if (search) {
        search.oninput = null;
        search.removeEventListener("compositionend", refresh);
      }
      groups = [];
      indexedText.clear();
      visibleTargets.clear();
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
  options: ViewInspectorOptions = {},
): ViewInspector {
  const searchable = options.search === true;
  return mountInspector(container, "Molecular inspector", options, {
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
      const continuation = searchable
        ? document.depiction.covalentContinuations
        : undefined;
      function target(
        kind: ScenePick["kind"],
        object: { semanticId: string; displayId: string },
        label: string,
        searchText?: string,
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
          ...(searchText && { searchText }),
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
          targets: scene.atoms.map((atom) => {
            const retained = continuation?.retainedAtoms.find(
              ({ atomId }) => atomId === atom.semanticId,
            );
            const cuts = continuation?.cuts.filter(
              ({ atomId }) => atomId === atom.semanticId,
            );
            return target(
              "atom",
              atom,
              `Atom ${atom.semanticId}, ${elements.get(atom.semanticId)}`,
              searchable
                ? [
                    atom.displayId,
                    retained?.sourceAtomId,
                    retained?.sourceIndex,
                    ...(cuts?.map(({ external }) => external.label) ?? []),
                  ].join(" ")
                : undefined,
            );
          }),
        },
        {
          label: "Bonds",
          targets: scene.bonds.map((bond) =>
            target(
              "bond",
              bond,
              `Bond ${bond.semanticId}, ${bond.style.replace("-", " ")}`,
              searchable
                ? document.bonds
                    .find(({ id }) => id === bond.semanticId)
                    ?.atoms.join(" ")
                : undefined,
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
  options: ViewInspectorOptions = {},
): ViewInspector {
  const searchable = options.search === true;
  return mountInspector(container, "Interaction inspector", options, {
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
      const counts = describeInteractionWindowCounts(
        scene.document.page,
        scene.observations.length,
      );
      const scope = {
        unevaluated: "This frame was not evaluated.",
        "evaluated-empty": "This frame was evaluated without observations.",
        "window-empty": `This evaluated page window retains no observations. ${counts}`,
        observations: counts,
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
      const target = (
        id: string,
        label: string,
        searchText?: string,
      ): Target => ({
        key: id,
        label,
        ...(searchText && { searchText }),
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
              searchable
                ? member.atoms
                    .map(
                      ({ parentIndex, atomId, sourceIndex, index }) =>
                        `${scene.document.parents.find((parent) => parent.parentIndex === parentIndex)!.label} ${atomId} source ${sourceIndex} ${describeInteractionAtomSource(scene, index) ?? ""}`,
                    )
                    .join(" ")
                : undefined,
            ),
          ),
        },
        {
          label: "Groups",
          targets: scene.groups.map(({ id, title }) => target(id, title.text)),
        },
        {
          label: "Parent summaries",
          targets: scene.fragments.flatMap(({ parentIndex, summary, title }) =>
            summary
              ? [
                  target(
                    summary.id,
                    `${title.text}, ${summary.title.text}`,
                    searchable
                      ? scene.document.page.correspondence.atoms
                          .filter((atom) => atom.parentIndex === parentIndex)
                          .map(({ atomId }) => atomId)
                          .join(" ")
                      : undefined,
                  ),
                ]
              : [],
          ),
        },
      ];
    },
    clear: (generation) => view.setSelection(null, generation),
    subscribe: (listener) => view.subscribeInspection(listener),
  });
}
