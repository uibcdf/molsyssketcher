import { SketcherError } from "./diagnostics.js";

export function notifyObserver<Args extends unknown[]>(
  listener: (...args: Args) => void,
  ...args: Args
): void {
  try {
    listener(...args);
  } catch (error) {
    // Report host errors after the view and its other observers have settled.
    queueMicrotask(() => {
      throw error;
    });
  }
}

/** Notify HTML companions after the synchronous view transition has settled. */
export class InspectionUpdates {
  readonly #listeners = new Set<() => void>();
  #pending = false;
  #closed = false;

  subscribe(listener: () => void): () => void {
    if (this.#closed)
      throw new SketcherError("disposed", "The view has been disposed.");
    if (typeof listener !== "function")
      throw new SketcherError(
        "invalid-input",
        "Supply an inspection listener.",
      );
    if (this.#listeners.size >= 32)
      throw new SketcherError(
        "input-limit",
        "The view supports at most 32 inspection subscriptions.",
      );
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  notify(): void {
    if (this.#pending || !this.#listeners.size) return;
    this.#pending = true;
    queueMicrotask(() => {
      this.#pending = false;
      try {
        for (const listener of [...this.#listeners]) {
          if (this.#listeners.has(listener)) notifyObserver(listener);
        }
      } finally {
        if (this.#closed && !this.#pending) this.#listeners.clear();
      }
    });
  }

  close(): void {
    this.#closed = true;
    this.notify();
  }
}
