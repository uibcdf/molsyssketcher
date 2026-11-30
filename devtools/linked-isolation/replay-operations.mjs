export function selectModelReplay(messages, extras) {
  const base = ["load_molsys_payload", "set_trajectory_frame"];
  const requested = new Set([...base, ...extras]);
  const selected = messages.filter(({ op }) => requested.has(op));
  if (
    requested.size !== base.length + extras.length ||
    selected.length !== requested.size ||
    new Set(selected.map(({ op }) => op)).size !== requested.size ||
    selected[0].op !== base[0]
  )
    throw Error(
      "Model replay requires distinct operation names from the staged fixture.",
    );
  return selected;
}
