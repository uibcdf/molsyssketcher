/** Receive actual painted DOM shapes in CSS pixels for the native chemical oracle.
 * Scene atom identity is supplied explicitly; chemical bonds come from the DOM.
 * Runs in a real document, including the optional Qt observer. */
export function captureMolecularDrawing(
  scene,
  root,
  document,
  referenceSmiles,
  id,
) {
  const project = (x, y, element = root) => {
    const point = new DOMPoint(x, y).matrixTransform(element.getScreenCTM());
    return { x: point.x, y: point.y };
  };
  return {
    id,
    document,
    referenceSmiles,
    drawingCoordinates: "client-css-pixels",
    sceneAtoms: scene.atoms.map((atom) => ({
      ...atom,
      position: project(atom.position.x, atom.position.y),
    })),
    bonds: [...root.querySelectorAll("[data-bond-id]")].map((group) => ({
      semanticId: group.getAttribute("data-bond-id"),
      shapes: [...group.children].map((shape) => ({
        tag: shape.localName,
        points:
          shape.localName === "line"
            ? [
                project(
                  +shape.getAttribute("x1"),
                  +shape.getAttribute("y1"),
                  shape,
                ),
                project(
                  +shape.getAttribute("x2"),
                  +shape.getAttribute("y2"),
                  shape,
                ),
              ]
            : [...shape.points].map((p) => project(p.x, p.y, shape)),
      })),
    })),
  };
}
