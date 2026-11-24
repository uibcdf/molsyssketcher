import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildInteractionDiagramScene,
  hitTestInteractionDiagramScene,
  fitViewport,
  zoomViewport,
  panViewport,
  viewportBounds,
  InteractionSvgView,
} from "../dist/index.js";
const cases = JSON.parse(
  readFileSync(new URL("./data/interaction-diagrams.json", import.meta.url)),
).cases;
const measure = (t, s) => ({
  x: 0,
  y: -s,
  width: t.length * s * 0.55,
  height: s,
});

test("native interaction roles and exact source scope survive positive camera transforms in both diagram modes", () => {
  for (const method of ["fit", "zoomBy", "panBy"])
    assert.equal(typeof InteractionSvgView.prototype[method], "function");
  for (const c of cases) {
    const scene = buildInteractionDiagramScene(c.input, measure, {
      instanceId: "camera-model",
      generation: 7,
    });
    const original = JSON.stringify(scene.document);
    const fitted = fitViewport(scene.bounds);
    for (const zoom of [0.5, 1.3, 4]) {
      const camera = panViewport(
        scene.bounds,
        zoomViewport(scene.bounds, fitted, zoom),
        { x: 12, y: -9 },
      );
      const bounds = viewportBounds(scene.bounds, camera);
      assert.ok(bounds.width > 0 && bounds.height > 0);
      assert.ok(Object.isFrozen(camera.center));
      const scale = Math.min(1000 / bounds.width, 760 / bounds.height);
      const matrix = {
        a: scale,
        b: 0,
        c: 0,
        d: scale,
        e: (1000 - scale * bounds.width) / 2 - scale * bounds.x,
        f: (760 - scale * bounds.height) / 2 - scale * bounds.y,
      };
      for (const incidence of scene.incidences) {
        const point = {
          x: (incidence.row.x + 30) * scale + matrix.e,
          y: (incidence.row.y + 12) * scale + matrix.f,
        };
        const pick = hitTestInteractionDiagramScene(scene, point, matrix);
        assert.equal(pick.kind, "participant");
        assert.equal(pick.visualId, incidence.id);
        assert.equal(pick.member.role, incidence.member.role);
        assert.deepEqual(pick.native.analysis, c.input.page.analysis);
        assert.equal(pick.sceneGeneration, scene.generation);
      }
      assert.equal(JSON.stringify(scene.document), original);
    }
  }
});
