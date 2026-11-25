/** Read Chromium's computed accessibility properties for a rendered SVG. */
export async function readSvgAccessibility(page, selector) {
  const session = await page.context().newCDPSession(page);
  try {
    const { root } = await session.send("DOM.getDocument");
    const { nodeId } = await session.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector,
    });
    const { nodes } = await session.send("Accessibility.getPartialAXTree", {
      nodeId,
      fetchRelatives: false,
    });
    const [svg] = nodes;
    return { name: svg.name.value, description: svg.description.value };
  } finally {
    await session.detach();
  }
}
