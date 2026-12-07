import assert from 'node:assert/strict';
import test from 'node:test';
import { drawingGeometry, layoutGraph } from './model-layout.mjs';

const size = { width: 440, height: 440, padding: 65 };
const distance = (first, second) => Math.hypot(...first.map((value, i) => value - second[i]));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8,
  `Expected ${actual} to be close to ${expected}`);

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
  assert.deepEqual(layoutGraph([], [], size), { positions: new Map(), depths: new Map(), cycle: undefined });
});

test('the ordered four-arm model projects a cube through its actual edge midpoints', () => {
  const leaves = ['lime', 'rose', 'spruce', 'ash'];
  const corners = leaves.flatMap(leaf => [`A:${leaf}`, `B:${leaf}`]);
  const subdivisions = leaves.flatMap(first => leaves.filter(second => first !== second).map(second =>
    [`A:${first}`, `B:${second}`, `${first}/${second}`]));
  const edges = subdivisions.flatMap(([first, second, middle]) => [[middle, first], [second, middle]]);
  const ids = [...subdivisions.map(([, , middle]) => middle).reverse(), ...corners.reverse()];
  const { positions, depths, cycle } = layoutGraph(ids, edges.reverse(), size);
  assert.equal(cycle, undefined);
  assert.equal(positions.size, 20);
  assert.equal(depths.size, 20);
  const spatialPoint = id => [...positions.get(id), depths.get(id)];
  const edgeLength = distance(spatialPoint(subdivisions[0][0]), spatialPoint(subdivisions[0][1]));
  for (const [first, second, middle] of subdivisions) {
    const start = spatialPoint(first);
    const end = spatialPoint(second);
    near(distance(start, end), edgeLength);
    spatialPoint(middle).forEach((value, axis) => near(value, (start[axis] + end[axis]) / 2));
  }
  // Each cube corner has three neighbors, three face diagonals and one body diagonal.
  const [first, ...others] = corners.map(spatialPoint);
  const lengths = others.map(point => distance(first, point) / edgeLength).sort((a, b) => a - b);
  lengths.forEach((length, i) => near(length, [1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.sqrt(3)][i]));
  const points = [...positions.values()];
  assert.ok(points.every((point, i) => points.slice(i + 1).every(other => distance(point, other) > 15)));
  assert.ok(drawingGeometry(positions, edges).segments.every(segment => segment.length === 1));
});

test('a subdivided Möbius ladder falls back even with the cube degree counts', () => {
  const corners = Array.from({ length: 8 }, (_, i) => i);
  const links = [...corners.map(i => [i, (i + 1) % 8]), ...corners.slice(0, 4).map(i => [i, i + 4])];
  const midpoints = links.map((_, i) => i + 8);
  const edges = links.flatMap(([first, second], i) => [[first, midpoints[i]], [midpoints[i], second]]);
  const { positions, depths } = layoutGraph([...corners, ...midpoints], edges, size);
  assert.equal(depths.size, 0);
  assert.equal(positions.size, 20);
  assert.ok([...positions.values()].every(point => point.every(Number.isFinite)));
});

test('a path follows its incidence in evenly spaced positions', () => {
  const { positions, depths } = layoutGraph(['b', 'a', 'd', 'c'], [['c', 'b'], ['d', 'c'], ['b', 'a']], size);
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(id => positions.get(id));
  near(a[1], d[1]);
  near(b[0] - a[0], c[0] - b[0]);
  near(c[0] - b[0], d[0] - c[0]);
  assert.deepEqual([...depths.values()], [0, 0, 0, 0]);
});

test('subdivided stars have straight, equally spaced rays from the hub', () => {
  const edges = [['q', 'b'], ['a', 'hub'], ['c', 'd'], ['hub', 'c'], ['hub', 'q']];
  const { positions } = layoutGraph(['d', 'b', 'a', 'c', 'q', 'hub'], edges, size);
  const hub = positions.get('hub');
  const vector = id => positions.get(id).map((value, i) => value - hub[i]);
  const [a, c, q] = ['a', 'c', 'q'].map(vector);
  for (const [first, second] of [[a, c], [c, q], [q, a]]) {
    near(first.reduce((sum, value, i) => sum + value * second[i], 0)
      / (Math.hypot(...first) * Math.hypot(...second)), -0.5);
  }
  vector('b').forEach((value, i) => near(value, 2 * q[i]));
  vector('d').forEach((value, i) => near(value, 2 * c[i]));
});

test('a rectangular ladder has a planar orthogonal layout', () => {
  const edges = [['a', 'b'], ['b', 'c'], ['a', 'd'], ['b', 'e'], ['c', 'f'], ['d', 'e'], ['e', 'f']];
  const { positions, depths } = layoutGraph(['e', 'd', 'b', 'f', 'a', 'c'], edges, size);
  const lengths = edges.map(([first, second]) => distance(positions.get(first), positions.get(second)));
  lengths.forEach(length => near(length, lengths[0]));
  assert.ok(edges.every(([first, second]) => positions.get(first)
    .some((value, i) => value === positions.get(second)[i])));
  assert.deepEqual([...depths.values()], [0, 0, 0, 0, 0, 0]);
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
