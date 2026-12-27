import { MolSysViewerController } from "./viewer.js";

const container = document.querySelector("#viewer");
let viewer;
let retired = false;
function syncPanel() {
  if (viewer)
    container.toggleAttribute("data-panel-open", !!viewer.getActivePanel());
}

// The native handle stops click propagation and can close a panel without
// emitting panel_mode_state. Read the controller after it handles the click.
function afterPanelClick() {
  if (container.hasAttribute("data-panel-open"))
    requestAnimationFrame(syncPanel);
}

function dispose() {
  if (retired) return;
  retired = true;
  container.removeEventListener("click", afterPanelClick, true);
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
    if (event.event === "panel_mode_state") syncPanel();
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
    container.addEventListener("click", afterPanelClick, true);
    syncPanel();
    return viewer;
  },
  (error) => {
    if (!retired) throw error;
    return null;
  },
);
