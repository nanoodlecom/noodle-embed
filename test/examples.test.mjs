import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeShareUrl, layoutPreview, openUrl, TYPE_META } from "../noodle-embed.mjs";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const sources = name => [...read(name).matchAll(/<noodle-embed [^>]*?src="([^"]+)"/g)].map(m => m[1]);

test("the README and demo carry the same complete, editable greeting", async () => {
  const [greeting, shots, shortcut] = sources("demo.html");
  assert.deepEqual(sources("README.md"), [greeting]);
  const { graph } = await decodeShareUrl(greeting);
  const [first, second, join] = graph.nodes;
  assert.deepEqual(graph.nodes.map(n => n.type), ["text", "text", "join"]);
  assert.equal([first.fields.text, second.fields.text].join(join.fields.sep), "Hello, world!");
  assert.equal(join.name, "Greeting");
  assert.deepEqual(graph.links.map(w => [w.from.node, w.to.node, w.to.port]),
    [[first.id, join.id, "a"], [second.id, join.id, "b"]]);
  const { graph: edit } = await decodeShareUrl(shots);
  assert.deepEqual(edit.nodes.map(n => n.type), ["comment", "vupload", "vupload", "combine"]);
  assert.deepEqual(edit.links.map(w => [w.from.node, w.to.node, w.to.port]),
    [["take", "combine", "vid1"], ["cam-c", "combine", "vid2"]]);
  assert.equal(openUrl(shortcut), "https://nanoodle.com/#library=inspect-four-frames");
  await assert.rejects(decodeShareUrl(shortcut), /share link/);
});

test("a phone preview distinguishes repeated inputs and shows which step uses them", async () => {
  const { graph } = await decodeShareUrl(sources("README.md")[0]);
  const { nodes, wires } = layoutPreview(graph, 278, 232);
  assert.deepEqual(nodes.map(n => n.label), ["Text 1", "Text 2", "Greeting"]);
  assert.deepEqual(nodes[2].sources, [1, 2]);
  assert.equal(wires.length, 2);
  assert(wires.every(w => w.x1 < w.x2 && w.x2 < nodes[2].x));
  assert(!JSON.stringify(nodes).includes("world!"));
});

test("a dense preview gives every card room when the screen or label height changes", () => {
  const nodes = Array.from({ length:30 }, (_, i) => ({
    id:i, type:"text", x:Math.floor(i / 3) * 300, y:i % 3 * 90, name:"A very long step name " + i,
  }));
  const links = nodes.slice(3).map(n => ({ from:{node:n.id - 3}, to:{node:n.id} }));
  for (const width of [240, 280, 320, 480, 640, 930, 1800]) {
    for (const cardHeight of [54, 96, 156]) {
      const view = layoutPreview({ nodes, links }, width, 160, cardHeight);
      assert.equal(view.wires.length, links.length);
      assert.equal(view.nodes.length, nodes.length);
      assert.ok(view.fullHeight > 160);
      for (const [i, node] of view.nodes.entries()) {
        assert(node.x >= view.cardWidth / 2 && node.x <= width - view.cardWidth / 2);
        assert(node.y >= cardHeight / 2 && node.y <= view.fullHeight - cardHeight / 2);
        for (const other of view.nodes.slice(i + 1)) {
          assert(Math.abs(node.x - other.x) >= view.cardWidth || Math.abs(node.y - other.y) >= cardHeight);
        }
      }
    }
  }
});

test("3D, branching, endpoint and audio examples have readable type names", () => {
  const kinds = ["slice-3d","sprite-stack-render","mupload","render3d","model3d","decide","endpoint","cleanvoice"];
  assert.deepEqual(kinds.map(k => TYPE_META[k][1]), [
    "Slice 3D","Sprite stack render","3D input","Render 3D","3D model","Decide","Custom endpoint","Clean voice",
  ]);
});
