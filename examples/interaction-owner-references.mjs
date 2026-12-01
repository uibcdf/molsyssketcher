import {
  createInteractionInspector,
  createInteractionSvgView,
  renderInteractionTemporalSummary,
} from "./assets/share/molsyssketcher/dist/index.js";
import { mountDepositedBoundaries } from "./deposited-boundaries.mjs";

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
  mountDepositedBoundaries(boundaryContext, boundaries, view);
  let acceptedKey = null;
  async function open(key) {
    const candidate = pages.get(key);
    if (!candidate || selector.disabled) return;
    selector.disabled = true;
    try {
      const result = await view.replace(candidate);
      if (result.status !== "accepted") {
        status.textContent = "Native page refused.";
        if (acceptedKey !== null) {
          selector.value = acceptedKey;
          status.textContent += ` Still showing ${selector.selectedOptions[0].textContent}.`;
        }
        return;
      }
      acceptedKey = selector.value = key;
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
    } finally {
      selector.disabled = false;
    }
  }
  selector.onchange = () => open(selector.value);
  await open(selector.value);
  return { view, pages };
}
