import assert from 'node:assert/strict';
import test from 'node:test';
import { graphFragment, readGraphFragment, viewerInput } from './graph-transfer.mjs';
import { createViewerGraph } from './viewer-graph.mjs';

test('transfers the order, labels, isolated vertices, coordinates, and particle count', () => {
  const source = { name: 'Custom graph', vertices: 'α a#1 loose', edges: 'a#1 α' };
  const positions = new Map([['α', [1, 2, 0]], ['a#1', [-1, 0, 0]], ['loose', [2, -1, 0]]]);
  const graph = createViewerGraph(source, { positions });
  const imported = readGraphFragment(graphFragment(graph, 'custom', 3));
  assert.deepEqual(imported.vertices, ['α', 'a#1', 'loose']);
  assert.deepEqual(imported.edges, [['a#1', 'α']]);
  assert.deepEqual(imported.positions, [[1, 2], [-1, 0], [2, -1]]);
  assert.equal(imported.n, 3);
  const restored = viewerInput(imported);
  assert.deepEqual(restored.source.positions, positions);
  assert.equal(restored.key, 'custom');
});

test('normal page links have no import and malformed graph links report an error', () => {
  assert.equal(readGraphFragment(''), undefined);
  assert.equal(readGraphFragment('#details'), undefined);
  assert.throws(() => readGraphFragment('#graph=%7B%7D'), /could not read/i);
});
