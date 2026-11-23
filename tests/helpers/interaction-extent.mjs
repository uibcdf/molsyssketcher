// Presentation-only extent; deliberately never label it as native detector evidence.
export function createSyntheticInteractionExtent(source) {
  const input = structuredClone(source),
    page = input.page.native.page;
  page.method = "synthetic.diagram.extent";
  page.parameters = { scope: "contract-only extent; not a detector result" };
  page.software = { "synthetic-control": "1" };
  page.total_count = 8;
  page.occurrence_indices = Array.from({ length: 8 }, (_, i) => i);
  page.structure_indices = Array(8).fill(0);
  page.relation_indices = Array(8).fill(0);
  page.evidence = Array(8).fill("synthetic");
  for (const field of Object.keys(page.measurements))
    page.measurements[field] = Array(8).fill(page.measurements[field][0]);
  if (page.image_vectors !== null) {
    const vectors = page.image_vectors;
    page.image_vectors = Array.from({ length: 8 }, () => vectors).flat();
    page.image_offsets = Array.from(
      { length: 9 },
      (_, i) => i * vectors.length,
    );
  }
  return input;
}
