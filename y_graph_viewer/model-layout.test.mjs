import assert from 'node:assert/strict';
import test from 'node:test';
import { drawingGeometry, layoutGraph } from './model-layout.mjs';

const size = { width: 440, height: 440, padding: 65 };

test('a relabeled single cycle is traversed in attachment order', () => {
  const layout = layoutGraph([5, 2, 8, 1], [[5, 8], [2, 1], [8, 2], [1, 5]], size);
  assert.deepEqual(layout.cycle, [5, 8, 2, 1]);
  assert.deepEqual(layout.positions.get(5), [220, 65]);
});

test('disconnected components are separated and isolated vertices get positions', () => {
  const ids = ['isolated', 'a', 'b', 'c'];
  const edges = [['a', 'b'], ['a', 'c']];
  const first = layoutGraph(ids, edges, size);
  assert.equal(first.cycle, undefined);
  assert.equal(first.positions.size, ids.length);
  assert.ok(first.positions.get('isolated')[0] < 220);
  for (const id of ['a', 'b', 'c']) assert.ok(first.positions.get(id)[0] > 220);
  assert.deepEqual(first, layoutGraph(ids, edges, size));
});

test('a branched graph and an empty graph do not get cycle drag order', () => {
  const layout = layoutGraph(['o', 'a', 'b', 'c'], [['o', 'a'], ['o', 'b'], ['o', 'c']], size);
  assert.equal(layout.cycle, undefined);
  assert.equal(new Set([...layout.positions.values()].map(String)).size, 4);
  assert.deepEqual(layoutGraph([], [], size), { positions: new Map(), cycle: undefined });
});

test('close vertices leave the middle of their common edge available to click', () => {
  const positions = new Map([['a', [10, 10]], ['b', [19, 10]]]);
  const { nodes, segments } = drawingGeometry(positions, [['a', 'b']]);
  assert.ok(nodes.get('a').hitRadius < 4.5);
  assert.ok(nodes.get('b').hitRadius < 4.5);
  assert.deepEqual(segments, [[[[10, 10], [19, 10]]]]);
});

test('an edge leaves a gap around a nearby vertex outside its recorded faces', () => {
  const positions = new Map([['a', [0, 0]], ['b', [100, 0]], ['c', [50, 0]]]);
  const { segments } = drawingGeometry(positions, [['a', 'b'], ['a', 'c']]);
  assert.deepEqual(segments, [
    [[[0, 0], [35, 0]], [[65, 0], [100, 0]]],
    [[[0, 0], [50, 0]]],
  ]);
});
