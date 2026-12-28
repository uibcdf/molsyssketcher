import { SketcherError } from "./diagnostics.js";
import type { Point, Rect } from "./geometry.js";
import {
  fitViewport,
  panViewport,
  zoomViewport,
  viewportBounds,
} from "./viewport.js";
import type { ViewportState } from "./viewport.js";

export type PointerNavigationMode =
  | "disabled"
  | "primary"
  | "primary-and-secondary";

interface NavigationOptions {
  readonly pointerNavigation?: PointerNavigationMode;
  readonly initialViewport?: ViewportState;
  readonly hover?: (event: PointerEvent | null) => void;
  readonly cursor?: () => string | undefined;
}

/** Private shared SVG input/lifetime adapter over the public pure viewport tools.
 * It owns no chemical/native selections, scientific data or application shortcuts. */
export class SvgNavigation {
  readonly #svg: SVGSVGElement;
  readonly #bounds: Rect;
  readonly #hooks: NavigationOptions;
  readonly #observer: ResizeObserver;
  #observed: { width: number; height: number } | null = null;
  #pointerNavigation: PointerNavigationMode;
  #state: ViewportState;
  #disposed = false;
  #suppressClick = false;
  #gesture: {
    pointerId: number;
    start: Point;
    last: Point;
    dragging: boolean;
  } | null = null;

  constructor(
    svg: SVGSVGElement,
    bounds: Rect,
    options: NavigationOptions = {},
  ) {
    const Observer = svg.ownerDocument.defaultView?.ResizeObserver;
    if (!Observer)
      throw new SketcherError(
        "unsupported-feature",
        "This browser lacks viewport resize observation.",
      );
    this.#svg = svg;
    this.#bounds = bounds;
    this.#hooks = options;
    this.#pointerNavigation = options.pointerNavigation ?? "primary";
    this.#state = options.initialViewport ?? fitViewport(bounds);
    if (options.initialViewport) this.#writeViewBox(this.#state);
    svg.style.userSelect = "none";
    this.#syncPointerStyle();
    this.#observer = new Observer((entries) => {
      const entry = entries.find((entry) => entry.target === svg);
      if (!entry || this.#disposed) return;
      const { width, height } = entry.contentRect,
        previous = this.#observed;
      this.#observed = { width, height };
      if (previous && (width !== previous.width || height !== previous.height))
        this.cancel();
    });
    this.#wire(true);
    this.#observer.observe(svg);
  }
  get state(): ViewportState {
    return this.#state;
  }
  #live(): void {
    if (this.#disposed)
      throw new SketcherError("disposed", "The viewport has been disposed.");
  }
  fit(): void {
    this.#live();
    this.#cancelGesture();
    this.#apply(fitViewport(this.#bounds));
  }
  /** Frame a scene-space target in a visible pane. The return action belongs
   * to this mounted drawing only, even if its replacement has the same IDs. */
  locate(box: Rect): (() => boolean) | null {
    this.#live();
    const { clientWidth: width, clientHeight: height } = this.#svg;
    if (!width || !height || !box.width || !box.height) return null;
    const previous = this.#state;
    const fit = fitViewport(this.#bounds);
    const scale = Math.min(
      width / this.#bounds.width,
      height / this.#bounds.height,
    );
    // Allow context around a card or both ends of a bond. Aim for an 18 px
    // role label without enlarging an already legible, fitted small drawing.
    const desired = Math.min(
      width / (box.width + 48),
      height / (box.height + 48),
      1.5,
    );
    const centered = panViewport(this.#bounds, fit, {
      x: box.x + box.width / 2 - fit.center.x,
      y: box.y + box.height / 2 - fit.center.y,
    });
    this.#cancelGesture();
    // Translating at fit would cut off a perfectly legible small molecule.
    this.#apply(
      scale >= desired
        ? fit
        : zoomViewport(this.#bounds, centered, desired / scale),
    );
    if (this.#disposed) return null;
    let used = false;
    return () => {
      if (used || this.#disposed) return false;
      used = true;
      this.#cancelGesture();
      this.#apply(previous);
      return true;
    };
  }
  zoomBy(factor: number, clientPoint?: Point): void {
    this.#live();
    const anchor = clientPoint
      ? this.#clientPoint(clientPoint)
      : this.#state.center;
    if (!anchor)
      throw new SketcherError(
        "unsupported-feature",
        "A visible viewport is required for anchored zoom.",
      );
    const next = zoomViewport(this.#bounds, this.#state, factor, anchor);
    this.#cancelGesture();
    this.#apply(next);
  }
  panBy(dx: number, dy: number): void {
    this.#live();
    if (![dx, dy].every((n) => Number.isFinite(n) && Math.abs(n) <= 16384))
      throw new SketcherError(
        "invalid-input",
        "Invalid CSS-pixel displacement.",
      );
    this.#cancelGesture();
    this.#pan(dx, dy);
  }
  setPointerNavigation(mode: PointerNavigationMode): void {
    this.#live();
    if (
      mode !== "disabled" &&
      mode !== "primary" &&
      mode !== "primary-and-secondary"
    )
      throw new SketcherError(
        "invalid-input",
        "Invalid pointer navigation mode.",
      );
    if (mode === this.#pointerNavigation) return;
    this.#pointerNavigation = mode;
    this.#cancelGesture();
    this.#syncPointerStyle();
  }
  updateCursor(): void {
    const enabled = this.#pointerNavigation !== "disabled";
    this.#svg.style.cursor =
      enabled && this.#gesture?.dragging
        ? "grabbing"
        : (this.#hooks.cursor?.() ?? (enabled ? "grab" : "default"));
  }
  #syncPointerStyle(): void {
    this.#svg.style.touchAction =
      this.#pointerNavigation === "disabled" ? "auto" : "none";
    this.updateCursor();
  }
  /** Cancel input on explicit/observed resize without changing the camera. */
  cancel(): void {
    if (this.#disposed) return;
    this.#cancelGesture();
    this.#hooks.hover?.(null);
  }
  consumeClick(): boolean {
    const suppressed = this.#suppressClick;
    this.#suppressClick = false;
    return suppressed;
  }
  handleKey(event: KeyboardEvent): boolean {
    if (
      this.#disposed ||
      event.currentTarget !== this.#svg ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      (event.shiftKey && event.key !== "+")
    )
      return false;
    const key = event.key.toLowerCase();
    if (!["+", "=", "-", "home", "0", "w", "a", "s", "d"].includes(key))
      return false;
    event.preventDefault();
    if (["home", "0"].includes(key)) this.fit();
    else if (["+", "=", "-"].includes(key))
      this.zoomBy(key === "-" ? 1 / 1.25 : 1.25);
    else
      this.panBy(
        key === "a" ? -40 : key === "d" ? 40 : 0,
        key === "w" ? -40 : key === "s" ? 40 : 0,
      );
    return true;
  }
  dispose(): void {
    if (this.#disposed) return;
    this.#cancelGesture();
    this.#disposed = true;
    this.#observer.disconnect();
    this.#wire(false);
  }
  #apply(state: ViewportState): void {
    this.#writeViewBox(state);
    this.#state = state;
    this.#hooks.hover?.(null);
  }
  #writeViewBox(state: ViewportState): void {
    const box = viewportBounds(this.#bounds, state);
    this.#svg.setAttribute(
      "viewBox",
      `${box.x} ${box.y} ${box.width} ${box.height}`,
    );
  }
  #clientPoint(point: Point): Point | null {
    if (![point.x, point.y].every(Number.isFinite))
      throw new SketcherError("invalid-input", "Invalid client position.");
    const inverse = this.#svg.getScreenCTM()?.inverse();
    if (
      !inverse ||
      ![inverse.a, inverse.b, inverse.c, inverse.d, inverse.e, inverse.f].every(
        Number.isFinite,
      )
    )
      return null;
    return {
      x: inverse.a * point.x + inverse.c * point.y + inverse.e,
      y: inverse.b * point.x + inverse.d * point.y + inverse.f,
    };
  }
  #pan(dx: number, dy: number): void {
    const inverse = this.#svg.getScreenCTM()?.inverse();
    if (
      !inverse ||
      ![inverse.a, inverse.b, inverse.c, inverse.d].every(Number.isFinite)
    )
      return;
    this.#apply(
      panViewport(this.#bounds, this.#state, {
        x: -(inverse.a * dx + inverse.c * dy),
        y: -(inverse.b * dx + inverse.d * dy),
      }),
    );
  }
  #cancelGesture(): void {
    const gesture = this.#gesture;
    this.#gesture = null;
    if (!gesture) return;
    this.#suppressClick = true;
    if (this.#svg.hasPointerCapture(gesture.pointerId))
      this.#svg.releasePointerCapture(gesture.pointerId);
    this.updateCursor();
  }
  #wire(attach: boolean): void {
    const listeners: Record<string, EventListener> = {
      pointerdown: this.#down as EventListener,
      pointermove: this.#move as EventListener,
      pointerup: this.#up as EventListener,
      pointercancel: this.#cancel as EventListener,
      lostpointercapture: this.#cancel as EventListener,
      pointerleave: this.#leave as EventListener,
      blur: this.#blur as EventListener,
      wheel: this.#wheel as EventListener,
      contextmenu: this.#contextMenu as EventListener,
    };
    for (const [name, listener] of Object.entries(listeners))
      if (attach)
        this.#svg.addEventListener(name, listener, { passive: false });
      else this.#svg.removeEventListener(name, listener);
  }
  readonly #down = (event: PointerEvent): void => {
    if (
      this.#disposed ||
      event.currentTarget !== this.#svg ||
      !event.isPrimary ||
      (event.button !== 0 &&
        (event.button !== 2 ||
          this.#pointerNavigation !== "primary-and-secondary")) ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    this.#suppressClick = false;
    this.#gesture = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      last: { x: event.clientX, y: event.clientY },
      dragging: false,
    };
    if (this.#pointerNavigation !== "disabled")
      this.#svg.setPointerCapture(event.pointerId);
    this.#svg.focus({ preventScroll: true });
  };
  readonly #move = (event: PointerEvent): void => {
    if (this.#disposed || event.currentTarget !== this.#svg || !event.isPrimary)
      return;
    const gesture = this.#gesture;
    if (gesture) {
      if (event.pointerId !== gesture.pointerId) return;
      const enabled = this.#pointerNavigation !== "disabled";
      if (enabled && !this.#svg.hasPointerCapture(gesture.pointerId)) {
        this.cancel();
        return;
      }
      if (
        !gesture.dragging &&
        Math.hypot(
          event.clientX - gesture.start.x,
          event.clientY - gesture.start.y,
        ) < 4
      )
        return;
      const previous = gesture.dragging ? gesture.last : gesture.start;
      gesture.dragging = true;
      if (!enabled) return;
      gesture.last = { x: event.clientX, y: event.clientY };
      this.updateCursor();
      event.preventDefault();
      this.#pan(event.clientX - previous.x, event.clientY - previous.y);
    } else if (event.pointerType !== "touch" && event.buttons === 0)
      this.#hooks.hover?.(event);
  };
  readonly #up = (event: PointerEvent): void => {
    if (
      this.#disposed ||
      event.currentTarget !== this.#svg ||
      event.pointerId !== this.#gesture?.pointerId
    )
      return;
    const dragged = this.#gesture.dragging;
    this.#cancelGesture();
    this.#suppressClick = dragged;
    if (event.pointerType !== "touch") this.#hooks.hover?.(event);
  };
  readonly #cancel = (event: PointerEvent): void => {
    if (
      !this.#disposed &&
      event.currentTarget === this.#svg &&
      event.pointerId === this.#gesture?.pointerId
    )
      this.cancel();
  };
  readonly #leave = (event: PointerEvent): void => {
    if (this.#disposed || event.currentTarget !== this.#svg) return;
    if (this.#pointerNavigation === "disabled") this.#cancelGesture();
    this.#hooks.hover?.(null);
  };
  readonly #blur = (): void => {
    this.cancel();
  };
  readonly #wheel = (event: WheelEvent): void => {
    if (
      this.#disposed ||
      this.#pointerNavigation === "disabled" ||
      event.currentTarget !== this.#svg ||
      !event.deltaY ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    const pixels =
      event.deltaY *
      (event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? this.#svg.getBoundingClientRect().height
          : 1);
    if (!Number.isFinite(pixels)) return;
    event.preventDefault();
    this.zoomBy(Math.exp(-Math.max(-240, Math.min(240, pixels)) * 0.002), {
      x: event.clientX,
      y: event.clientY,
    });
  };
  readonly #contextMenu = (event: MouseEvent): void => {
    if (
      !this.#disposed &&
      this.#pointerNavigation === "primary-and-secondary" &&
      event.button === 2 &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
    )
      event.preventDefault();
  };
}
