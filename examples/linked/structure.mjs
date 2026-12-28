import { MolSysViewerController } from "./viewer.js";

const container = document.querySelector("#viewer");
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
  container,
  (event) => {
    if (retired) return;
    if (event.event === "panel_mode_state")
      container.toggleAttribute("data-panel-open", event.expanded);
    host.receive?.(event);
  },
  undefined,
  { hasInitialStructures: true },
).then(
  (created) => {
    if (retired) {
      created.dispose();
      return null;
    }
    viewer = created;
    container.toggleAttribute("data-panel-open", !!viewer.getActivePanel());
    return viewer;
  },
  (error) => {
    if (!retired) throw error;
    return null;
  },
);
