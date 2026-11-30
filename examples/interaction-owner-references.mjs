import {
  createInteractionInspector,
  createInteractionSvgView,
  renderInteractionTemporalSummary,
} from "./assets/share/molsyssketcher/dist/index.js";

export async function mountOwnerReferences(container, references, verifyPage) {
  const find = (id) => container.querySelector(`#${id}`);
  const { summary, frames } = references["temporal-presence"];
  find("temporal-summary").append(
    renderInteractionTemporalSummary(summary, document),
  );
  const selector = find("owner-page");
  const status = find("owner-status");
  const measurements = find("owner-measurements");
  const inspector = find("owner-inspector");
  const boundaryContext = find("owner-boundary-context");
  const boundaries = find("owner-boundaries");
  const pages = new Map([
    ...frames.map((page) => [`temporal-${page.page.structureIndex}`, page]),
    ["1iep-cation-pi", references["1iep-cation-pi"]],
    ["1brs-ionic", references["1brs-ionic"]],
  ]);
  container.hidden = false;
  const view = createInteractionSvgView(
    find("owner-drawing"),
    { instanceId: "molsyssmt-owner-references" },
    verifyPage,
  );
  createInteractionInspector(inspector, view, { search: true });
  async function open(key) {
    const candidate = pages.get(key);
    if (!candidate) return;
    selector.disabled = true;
    try {
      const result = await view.replace(candidate);
      if (result.status !== "accepted") {
        status.textContent = "Native page refused.";
        return;
      }
      const details = view.inspect();
      inspector.hidden = !details.covalentSourceMap;
      const values =
        key === "1brs-ionic" && details.observations.length === 1
          ? details.observations[0].measurements
          : [];
      measurements.hidden = values.length === 0;
      measurements.textContent = values.length
        ? `Ionic contact · ${values
            .map(
              ({ field, value, unit }) =>
                `${field.replaceAll("_", " ")} ${value} ${unit}`,
            )
            .join(" · ")}`
        : "";
      const scope =
        key === "1iep-cation-pi"
          ? " · declared RDKit receptor charge model"
          : "";
      status.textContent = `${candidate.page.native.page.method} · ${details.coverage} · ${details.pagination.total} observations${scope}`;
      boundaries.replaceChildren();
      for (const { parentIndex, covalentContinuations } of details.depictions) {
        if (!covalentContinuations) continue;
        const { label } = candidate.parents.find(
          (parent) => parent.parentIndex === parentIndex,
        );
        for (const cut of covalentContinuations.cuts) {
          const retained = covalentContinuations.retainedAtoms.find(
            (atom) => atom.atomId === cut.atomId,
          );
          const row = document.createElement("li");
          row.textContent = `${label} ${cut.atomId} [deposited ${retained.sourceIndex}] → ${cut.external.label} [deposited ${cut.external.sourceIndex}] · source bond ${cut.sourceBondIndex} · order ${cut.order} · ${cut.evidence}`;
          boundaries.append(row);
        }
      }
      boundaryContext.hidden = boundaries.childElementCount === 0;
    } finally {
      selector.disabled = false;
    }
  }
  selector.onchange = () => open(selector.value);
  await open(selector.value);
  return { view, pages };
}
