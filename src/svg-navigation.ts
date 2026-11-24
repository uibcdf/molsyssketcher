import { SketcherError } from "./diagnostics.js";
import type { Point, Rect } from "./geometry.js";
import {
  fitViewport,
  panViewport,
  zoomViewport,
  viewportBounds,
} from "./viewport.js";
import type { ViewportState } from "./viewport.js";

interface NavigationHooks {
  readonly hover?: (event: PointerEvent | null) => void;
  readonly cursor?: () => string;
}

/** Private shared SVG input/lifetime adapter over the public pure viewport tools.
 * It owns no chemical/native selections, scientific data or application shortcuts. */
export class SvgNavigation {
  readonly #svg: SVGSVGElement;
  readonly #bounds: Rect;
  readonly #hooks: NavigationHooks;
  readonly #observer: ResizeObserver;
  #observed: { width: number; height: number } | null = null;
  #state: ViewportState;
  #disposed = false;
  #suppressClick = false;
  #gesture: {
    pointerId: number;
    start: Point;
    last: Point;
    dragging: boolean;
  } | null = null;

  constructor(svg: SVGSVGElement, bounds: Rect, hooks: NavigationHooks = {}) {
    const Observer = svg.ownerDocument.defaultView?.ResizeObserver;
    if (!Observer)
      throw new SketcherError(
        "unsupported-feature",
        "This browser lacks viewport resize observation.",
      );
    this.#svg = svg;
    this.#bounds = bounds;
    this.#hooks = hooks;
    this.#state = fitViewport(bounds);
    svg.style.touchAction = "none";
    svg.style.userSelect = "none";
    svg.style.cursor = "grab";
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
  get dragging(): boolean {
    return this.#gesture?.dragging ?? false;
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
    const box = viewportBounds(this.#bounds, state);
    this.#state = state;
    this.#svg.setAttribute(
      "viewBox",
      `${box.x} ${box.y} ${box.width} ${box.height}`,
    );
    this.#hooks.hover?.(null);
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
    this.#svg.style.cursor = this.#hooks.cursor?.() ?? "grab";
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
      event.button !== 0 ||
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
    this.#svg.setPointerCapture(event.pointerId);
    this.#svg.focus({ preventScroll: true });
  };
  readonly #move = (event: PointerEvent): void => {
    if (this.#disposed || event.currentTarget !== this.#svg || !event.isPrimary)
      return;
    const gesture = this.#gesture;
    if (gesture) {
      if (event.pointerId !== gesture.pointerId) return;
      if (!this.#svg.hasPointerCapture(gesture.pointerId)) {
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
      gesture.last = { x: event.clientX, y: event.clientY };
      this.#svg.style.cursor = "grabbing";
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
    if (!this.#disposed && event.currentTarget === this.#svg)
      this.#hooks.hover?.(null);
  };
  readonly #blur = (): void => {
    this.cancel();
  };
  readonly #wheel = (event: WheelEvent): void => {
    if (
      this.#disposed ||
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
}
