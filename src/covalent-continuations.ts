import type { CovalentContinuation } from "./types.js";

export function describeCovalentContinuation(
  cut: CovalentContinuation,
): string {
  return `Open covalent link from atom ${cut.atomId} to ${cut.external.label} · single · ${cut.evidence} · source bond ${cut.sourceBondIndex}`;
}
