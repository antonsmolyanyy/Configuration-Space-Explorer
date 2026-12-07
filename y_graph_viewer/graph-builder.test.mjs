import assert from 'node:assert/strict';
import test from 'node:test';
import { addVertex, connectVertices, draftFromGraph, draftSource, removeVertex } from './graph-builder.mjs';
import { createViewerGraph } from './viewer-graph.mjs';

test('drawn edges and isolated vertices load with their drawing coordinates', () => {
  const draft = draftFromGraph();
  const a = addVertex(draft, { x: 250, y: 200 });
  const b = addVertex(draft, { x: 750, y: 200 });
  const c = addVertex(draft, { x: 500, y: 100 });
  assert.equal(connectVertices(draft, a, b), true);
  assert.equal(connectVertices(draft, b, a), false);
  assert.equal(connectVertices(draft, a, a), false);

  const source = draftSource(draft);
  const graph = createViewerGraph(source, { positions: source.positions });
  assert.deepEqual(graph.edges.map(({ source, target }) => [source, target]), [[a, b]]);
  assert.deepEqual(graph.vertices.map(vertex => vertex.id), [a, b, c]);
  assert.ok(graph.vertices[0].position[0] < graph.vertices[1].position[0]);
  assert.ok(graph.vertices[2].position[1] > graph.vertices[0].position[1]);
});

test('typed graphs can be drawn and erased without losing unrelated vertices or edges', () => {
  const graph = createViewerGraph({ name: 'Custom graph', vertices: 'spare', edges: 'a b\nb c\nc a' });
  const draft = draftFromGraph(graph);
  assert.ok(draft.vertices.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)));
  assert.equal(addVertex(draft, { x: 250, y: 100 }), 'd');
  removeVertex(draft, 'b');
  const source = draftSource(draft);
  assert.equal(source.vertices, 'spare a c d');
  assert.equal(source.edges, 'c a');
});
