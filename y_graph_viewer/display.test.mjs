import test from 'node:test';
import assert from 'node:assert/strict';
import {displayPositions,coordinateLabels,spreadScreenPoints} from './visual-clearance.mjs';
const arms={e1:[-173,100],e2:[173,100],e3:[0,-200]};
function separation(a,b){const v=arms[a.edge],w=arms[b.edge];return Math.hypot(v[0]*a.t-w[0]*b.t,v[1]*a.t-w[1]*b.t);}
for(const [name,a,b] of [
 ['same arm',{edge:'e1',t:0.373},{edge:'e1',t:0.37300000000001}],
 ['near a leaf',{edge:'e1',t:1},{edge:'e1',t:0.9999999999999}],
 ['near the center',{edge:'e1',t:0},{edge:'e1',t:1e-30}],
 ['different arms',{edge:'e1',t:1e-100},{edge:'e2',t:1e-100}],
 ['subnormal positions',{edge:'e1',t:0},{edge:'e2',t:Number.MIN_VALUE}],
]) test('full-size markers almost touch without changing coordinates: '+name,()=>{
 const before=JSON.stringify([a,b]);const drawn=displayPositions(a,b,arms,20.5);
 assert.ok(Math.abs(separation(...drawn)-20.5)<1e-9);
 assert.equal(JSON.stringify([a,b]),before);
 for(const p of drawn) assert.ok(p.t>=0&&p.t<=1);
 if(a.edge===b.edge) assert.equal(Math.sign(drawn[0].t-drawn[1].t),Math.sign(a.t-b.t));
});
test('well-separated markers retain their true positions',()=>{
 const a={edge:'e1',t:0.8},b={edge:'e2',t:0.8};assert.deepEqual(displayPositions(a,b,arms,20.5),[a,b]);
});
test('distinct same-arm coordinates get distinct numeric labels',()=>{
 const a={edge:'e1',t:0.373},b={edge:'e1',t:0.37300000000000005};
 const labels=coordinateLabels(a,b);assert.notEqual(...labels);assert.equal(Number(labels[0]),a.t);assert.equal(Number(labels[1]),b.t);
});
test('precise labels remain distinct with up to four particles and isolated vertices', () => {
  const points = [
    { edge: 'e1', t: .373 },
    { edge: 'e1', t: .37300000000000005 },
    { edge: 'e1', t: .3730000000000001 },
    { vertex: 'isolated' },
  ];
  const labels = coordinateLabels(...points);
  assert.deepEqual(labels.slice(0, 3).map(Number), points.slice(0, 3).map(p => p.t));
  assert.equal(labels[3], '');
});

test('particles that project to the same pixel keep their order along an edge', () => {
  const points = [.25, .24999999999999997, .24999999999999994, .2499999999999999].map(t =>
    ({ x: 100, y: 100, edge: 'e1', t, axis: { x: 1, y: 0 } }));
  const separated = spreadScreenPoints(points, 30);
  assert.ok(separated.slice(1).every((point, i) => separated[i].x - point.x > 29.99));
  assert.ok(points.every(point => point.x === 100));
});
