import { MolSysViewerController } from "./viewer.js";

if (typeof MolSysViewerController.create !== "function")
  throw Error("The exact viewer module did not import.");

const host = document.querySelector("#viewer");
const canvas = document.createElement("canvas");
canvas.style.display = "block";
canvas.style.width = "100%";
canvas.style.height = "100%";
canvas.width = Math.round(host.clientWidth * devicePixelRatio);
canvas.height = Math.round(host.clientHeight * devicePixelRatio);
host.append(canvas);

// Use the context options of the pinned viewer without building its scene.
const gl = canvas.getContext("webgl2", {
  alpha: true,
  depth: true,
  stencil: true,
  antialias: true,
  premultipliedAlpha: true,
  preserveDrawingBuffer: true,
  powerPreference: "high-performance",
  failIfMajorPerformanceCaveat: true,
});
const teardown = gl?.getExtension("WEBGL_lose_context");
if (!teardown) throw Error("The standalone WebGL 2 context cannot be retired.");

gl.clearColor(0, 1, 0, 1);
gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
const pixel = new Uint8Array(4);
gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);

window.webglOnly = {
  async check() {
    await new Promise(requestAnimationFrame);
    return (
      canvas.isConnected &&
      !gl.isContextLost() &&
      gl.getError() === gl.NO_ERROR &&
      pixel.join(",") === "0,255,0,255"
    );
  },
  dispose() {
    teardown.loseContext();
    if (!gl.isContextLost()) throw Error("The WebGL context is still active.");
    canvas.remove();
  },
};
