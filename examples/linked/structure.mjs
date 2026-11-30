import { MolSysViewerController } from "./viewer.js";

let viewer;
let retired = false;
function dispose() {
  if (retired) return;
  retired = true;
  host.receive = null;
  host.ready = null;
  const retiredViewer = viewer;
  viewer = null;
  retiredViewer?.dispose();
}

const host = {
  receive: null,
  ready: null,
  dispose,
};
window.structureHost = host;
window.addEventListener("pagehide", dispose, { once: true });
host.ready = MolSysViewerController.create(
  document.querySelector("#viewer"),
  (event) => host.receive?.(event),
  undefined,
  { hasInitialStructures: true },
).then(
  (created) => {
    if (retired) {
      created.dispose();
      return null;
    }
    viewer = created;
    return viewer;
  },
  (error) => {
    if (!retired) throw error;
    return null;
  },
);
