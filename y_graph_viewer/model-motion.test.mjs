import test from 'node:test';
import assert from 'node:assert/strict';
import { closestPointOnCycle, configurationAt } from './model-motion.mjs';

const sourceEdges = [['o', 'a'], ['o', 'b'], ['o', 'c']];
const factors = (a, b) => ({ factors: [['v', a], ['v', b]] });
const first = {
  cell: { factors: [['e', 0], ['v', 'b']] },
  from: factors('a', 'b'),
  to: factors('o', 'b'),
};
const next = {
  cell: { factors: [['e', 2], ['v', 'b']] },
  from: factors('o', 'b'),
  to: factors('c', 'b'),
};

test('the pointer is projected onto the closest segment, including endpoints', () => {
  const segments = [
    { start: [0, 0], end: [10, 0] },
    { start: [10, 0], end: [10, 10] },
  ];
  assert.deepEqual(closestPointOnCycle([7, 1], segments), { index: 0, t: 0.7 });
  assert.deepEqual(closestPointOnCycle([11, 4], segments), { index: 1, t: 0.4 });
  assert.deepEqual(closestPointOnCycle([10, 12], segments), { index: 1, t: 1 });
});

test('interpolation uses the direction of travel and preserves both labels', () => {
  assert.deepEqual(configurationAt(first, sourceEdges, 0.25), [
    { edge: 0, t: 0.75 }, { vertex: 'b' },
  ]);
  const bMoves = {
    cell: { factors: [['v', 'a'], ['e', 1]] },
    from: factors('a', 'o'),
    to: factors('a', 'b'),
  };
  assert.deepEqual(configurationAt(bMoves, sourceEdges, 0.25), [
    { vertex: 'a' }, { edge: 1, t: 0.25 },
  ]);
});

test('adjacent segments agree at their shared endpoint configuration', () => {
  assert.deepEqual(configurationAt(first, sourceEdges, 1), [{ vertex: 'o' }, { vertex: 'b' }]);
  assert.deepEqual(configurationAt(next, sourceEdges, 0), [{ vertex: 'o' }, { vertex: 'b' }]);
});
