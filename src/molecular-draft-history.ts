const HISTORY_LIMIT = 8;

/** Keep the caller's immutable draft content. Live revisions belong to the editor. */
export class MolecularDraftHistory<Content extends object> {
  #past: Content[] = [];
  #future: Content[] = [];

  get undoCount(): number {
    return this.#past.length;
  }

  get redoCount(): number {
    return this.#future.length;
  }

  record(current: Content): void {
    this.#past.push(current);
    if (this.#past.length > HISTORY_LIMIT) this.#past.shift();
    this.#future = [];
  }

  undo(current: Content): Content | undefined {
    const previous = this.#past.pop();
    if (previous) this.#future.push(current);
    return previous;
  }

  redo(current: Content): Content | undefined {
    const next = this.#future.pop();
    if (next) this.#past.push(current);
    return next;
  }

  clear(): void {
    this.#past = [];
    this.#future = [];
  }
}
