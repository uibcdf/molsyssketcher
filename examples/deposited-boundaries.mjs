export function mountDepositedBoundaries(section, list, view) {
  const document = section.ownerDocument;
  let boundaryGeneration;

  function refresh() {
    const scene = view.state.accepted?.scene;
    const generation = scene?.generation ?? null;
    if (generation === boundaryGeneration) return;
    boundaryGeneration = generation;
    list.replaceChildren();
    for (const { parentIndex, scene: chemical, summary } of scene?.fragments ??
      []) {
      const declaration = chemical?.covalentContinuations?.declaration;
      if (!declaration) continue;
      const { label } = scene.document.parents.find(
        (parent) => parent.parentIndex === parentIndex,
      );
      for (const cut of declaration.cuts) {
        const retained = declaration.retainedAtoms.find(
          (atom) => atom.atomId === cut.atomId,
        );
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.disabled = summary !== null;
        button.dataset.boundaryBond = String(cut.sourceBondIndex);
        button.textContent = `${label} ${cut.atomId} [deposited ${retained.sourceIndex}]`;
        button.onclick = () => {
          if (view.state.accepted?.scene.generation === generation)
            view.setSelection({ parentIndex, atomId: cut.atomId }, generation);
        };
        row.append(
          button,
          ` → ${cut.external.label} [deposited ${cut.external.sourceIndex}] · source bond ${cut.sourceBondIndex} · order ${cut.order} · ${cut.evidence}`,
        );
        list.append(row);
      }
    }
    section.hidden = list.childElementCount === 0;
  }

  const unsubscribe = view.subscribeInspection(refresh);
  refresh();
  return {
    dispose() {
      unsubscribe();
      list.replaceChildren();
      section.hidden = true;
    },
  };
}
