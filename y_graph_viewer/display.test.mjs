import test from 'node:test';
import assert from 'node:assert/strict';
import {displayPositions,coordinateLabels} from './visual-clearance.mjs';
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
