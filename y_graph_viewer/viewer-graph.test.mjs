import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceGraphSegment, createViewerGraph, graphDistance, initialParticles, planGraphRoute,
} from './viewer-graph.mjs';

const at = (edge, t) => ({ edge, t });
function build(edges, vertices = '') {
  return createViewerGraph({ name: 'Custom graph', vertices, edges });
}

test('custom edges infer their vertices while preserving explicitly isolated vertices', () => {
  const graph = build('a, b\nb c', 'solo');
  assert.deepEqual(graph.vertices.map(vertex => vertex.id), ['solo', 'a', 'b', 'c']);
  assert.ok(graph.vertices.every(vertex => vertex.position.every(Number.isFinite)));
  assert.throws(() => build('a b\nb a'), /duplicate/i);
  assert.throws(() => build('a a'), /itself/i);
  assert.throws(() => build('a b c'), /line 1/i);
});

test('all four particles fit at distinct interior points of a single interval', () => {
  const graph = build('a b');
  const particles = initialParticles(graph, 4);
  assert.deepEqual(particles.map(particle => particle.id), ['A', 'B', 'C', 'D']);
  assert.ok(particles.every(particle => particle.edge === 'e1' && particle.t > 0 && particle.t < 1));
  assert.equal(new Set(particles.map(particle => particle.t)).size, 4);
});

test('initial particles use movable points whenever the graph has edges', () => {
  const particles = initialParticles(build('a b\nb c\nc a', 'solo'), 4);
  assert.ok(particles.every(particle => particle.edge !== undefined));
});

test('an edgeless graph can place one particle on each isolated vertex', () => {
  const graph = build('', 'x y z');
  assert.deepEqual(initialParticles(graph, 3).map(particle => particle.vertex), ['x', 'y', 'z']);
  assert.throws(() => initialParticles(graph, 4), /fewer than 4 distinct points/i);
});

test('detects a blocker registered through another edge at the same endpoint', () => {
  const graph = build('a b\nb c');
  const result = advanceGraphSegment(graph, at('e1', .25), at('e1', 1), [at('e2', 0)], 2);
  assert.equal(result.blocked, true);
  assert.equal(result.position.t, 1 - Number.EPSILON / 2);
  assert.ok(graphDistance(graph, result.position, at('e2', 0)) > 0);
});

test('a large step stops before the first stationary particle on the way', () => {
  const graph = build('a b');
  const result = advanceGraphSegment(graph, at('e1', .1), at('e1', .9), [at('e1', .8), at('e1', .4), at('e1', .7)], 1);
  assert.equal(result.blocked, true);
  assert.ok(result.position.t >= .3999999999999999 && result.position.t < .4);
});

test('a triangle routes around an interior obstacle even when the destination is on the same edge', () => {
  const graph = build('a b\nb c\nc a');
  const route = planGraphRoute(graph, at('e1', .2), at('e1', .8), [at('e1', .5)]);
  assert.deepEqual(route, [at('e1', 0), at('e3', 0), at('e2', 0), at('e1', .8)]);
  let point = at('e1', .2);
  for (const step of route) {
    const next = advanceGraphSegment(graph, point, step, [at('e1', .5)], 1);
    assert.equal(next.blocked, false);
    assert.equal(next.arrived, true);
    point = next.position;
  }
  assert.deepEqual(point, at('e1', .8));
});

test('a blocked path still approaches the obstruction when no alternative exists', () => {
  const graph = build('a b\nb c');
  assert.deepEqual(planGraphRoute(graph, at('e1', .2), at('e2', .8), [at('e1', .5)]), [at('e1', 1), at('e2', .8)]);
});

test('disconnected components never yield a route and have infinite graph distance', () => {
  const graph = build('a b\nc d', 'solo');
  assert.equal(planGraphRoute(graph, at('e1', .2), at('e2', .8), []), null);
  assert.equal(graphDistance(graph, at('e1', .2), { vertex: 'solo' }), Infinity);
  assert.equal(graphDistance(graph, at('e1', 1), at('e1', 1 - Number.EPSILON / 2)), Number.EPSILON / 2);
});

test('exact tiny coordinates remain available and distinct at junctions', () => {
  const graph = build('o a\no b\no c');
  const start = at('e1', .15);
  const point = at('e1', Number.MIN_VALUE);
  assert.deepEqual(advanceGraphSegment(graph, start, point, [at('e2', 0)], 1).position, point);
  assert.equal(graphDistance(graph, point, at('e2', 0)), Number.MIN_VALUE);
  assert.equal(graphDistance(graph, at('e1', 0), at('e2', 0)), 0);
});
