import {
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
      const scope =
        key === "1iep-cation-pi"
          ? " · declared RDKit receptor charge model"
          : "";
      status.textContent = `${candidate.page.native.page.method} · ${details.coverage} · ${details.pagination.total} observations${scope}`;
      boundaries.replaceChildren();
      if (key === "1brs-ionic") {
        for (const parent of details.depictions) {
          for (const cut of parent.provenance.cut_bonds) {
            const row = document.createElement("li");
            row.textContent =
              cut.source_atoms
                .map(
                  (atom) =>
                    `${atom.group_name} ${atom.chain_id}:${atom.group_id} ${atom.atom_name} [${atom.atom_index}]`,
                )
                .join(" – ") + ` · order ${cut.order} · ${cut.evidence}`;
            boundaries.append(row);
          }
        }
      }
      boundaries.hidden = boundaries.childElementCount === 0;
    } finally {
      selector.disabled = false;
    }
  }
  selector.onchange = () => open(selector.value);
  await open(selector.value);
  return { view, pages };
}
