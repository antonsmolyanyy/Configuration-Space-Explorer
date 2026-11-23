// Run: node --test motion.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { graphDistance, pathTo, advanceSegment } from './motion.mjs';

test('the center is one point, regardless of the arm naming it', () => {
  assert.equal(graphDistance({edge:'e1',t:0},{edge:'e2',t:0}),0);
  assert.throws(() => advanceSegment({edge:'e1',t:0},{edge:'e1',t:1},{edge:'e2',t:0},1),/distinct/);
});

test('changing arms travels through the center', () => {
  assert.deepEqual(pathTo({edge:'e1',t:0.6},{edge:'e2',t:0.7}),[{edge:'e1',t:0},{edge:'e2',t:0.7}]);
  assert.throws(() => advanceSegment({edge:'e1',t:0.6},{edge:'e2',t:0.7},{edge:'e3',t:1},1));
});

test('a requested tiny positive gap is reached without a minimum-distance cutoff', () => {
  const target={edge:'e1',t:0.373+1e-12};
  const result=advanceSegment({edge:'e1',t:0.8},target,{edge:'e1',t:0.373},1);
  assert.equal(result.blocked,false);
  assert.deepEqual(result.position,target);
  assert.ok(graphDistance(result.position,{edge:'e1',t:0.373})>0);
});

test('a collision from above stops at the immediately adjacent floating-point coordinate', () => {
  const result=advanceSegment({edge:'e1',t:0.9},{edge:'e1',t:0},{edge:'e1',t:0.5},1);
  assert.equal(result.blocked,true);
  assert.equal(result.position.t,0.5000000000000001);
});

test('a collision from below stops at the immediately adjacent floating-point coordinate', () => {
  const result=advanceSegment({edge:'e1',t:0.1},{edge:'e1',t:1},{edge:'e1',t:0.5},1);
  assert.equal(result.blocked,true);
  assert.equal(result.position.t,0.49999999999999994);
});

test('arbitrarily small representable positive coordinates remain usable near the center', () => {
  for(const gap of [1e-10,1e-30,1e-100,Number.MIN_VALUE]) {
    const result=advanceSegment({edge:'e1',t:0.8},{edge:'e1',t:gap},{edge:'e2',t:0},1);
    assert.equal(result.blocked,false);
    assert.equal(result.position.t,gap);
  }
});

test('an occupied center cannot be crossed even by a large frame', () => {
  const result=advanceSegment({edge:'e1',t:0.8},{edge:'e1',t:0},{edge:'e2',t:0},1);
  assert.equal(result.blocked,true);
  assert.equal(result.position.t,Number.MIN_VALUE);
});

test('different arms can approach the junction freely when points stay distinct', () => {
  const result=advanceSegment({edge:'e1',t:0.5},{edge:'e1',t:0},{edge:'e2',t:1e-30},1);
  assert.equal(result.blocked,false);
  assert.equal(result.arrived,true);
});

test('an exactly coincident input configuration is rejected', () => {
  assert.throws(() => advanceSegment({edge:'e1',t:0.373},{edge:'e1',t:0.8},{edge:'e1',t:0.373},1),/distinct/);
});

test('moving away from a neighboring point remains possible', () => {
  const result=advanceSegment({edge:'e1',t:0.5000000000000001},{edge:'e1',t:0.8},{edge:'e1',t:0.5},1);
  assert.equal(result.blocked,false);
  assert.equal(result.position.t,0.8);
});

test('the exchange keeps labels attached and all point positions distinct', () => {
  const particles=[{edge:'e1',t:0.82},{edge:'e2',t:0.82}];
  for(const [index,goal] of [[0,{edge:'e3',t:0.82}],[1,{edge:'e1',t:0.82}],[0,{edge:'e2',t:0.82}]]) {
    for(const target of pathTo(particles[index],goal)) {
      let arrived=false;
      for(let frame=0;!arrived&&frame<1000;frame++) {
        const step=advanceSegment(particles[index],target,particles[1-index],0.007);
        assert.equal(step.blocked,false);
        particles[index]=step.position;
        assert.ok(graphDistance(...particles)>0);
        arrived=step.arrived;
      }
      assert.equal(arrived,true);
    }
  }
  assert.deepEqual(particles,[{edge:'e2',t:0.82},{edge:'e1',t:0.82}]);
});
