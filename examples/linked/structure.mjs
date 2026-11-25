import { MolSysViewerController } from "./viewer.js";

window.structureHost = {
  receive: null,
  ready: MolSysViewerController.create(
    document.querySelector("#viewer"),
    (event) => window.structureHost.receive?.(event),
    undefined,
    { hasInitialStructures: true },
  ),
};
