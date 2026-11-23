// A point is {edge, t}, with 0 <= t <= 1 measured from the shared center.
// This module has no knowledge of dot radii, camera scale, or display clearance.
// All distinct representable coordinates are allowed; there is no fixed gap.

export function graphDistance(a, b) {
  return a.edge === b.edge ? Math.abs(a.t - b.t) : a.t + b.t;
}

export function assertDistinctPositions(a, b) {
  const distance = graphDistance(a, b);
  if (!Number.isFinite(distance) || distance <= 0) {
    throw new Error('Invalid configuration: particles must occupy distinct graph points');
  }
  return distance;
}

// Neighboring IEEE-754 numbers, rather than a fixed epsilon. When a motion
// reaches the forbidden diagonal, stop at the nearest representable point on
// the original side. In particular, the neighbor above zero is Number.MIN_VALUE.
const bits = new DataView(new ArrayBuffer(8));
function neighbor(value, direction) {
  if (value === 0) return direction > 0 ? Number.MIN_VALUE : -Number.MIN_VALUE;
  bits.setFloat64(0, value);
  const step = (value > 0) === (direction > 0) ? 1n : -1n;
  bits.setBigUint64(0, bits.getBigUint64(0) + step);
  return bits.getFloat64(0);
}

export function pathTo(start, goal) {
  if (start.edge === goal.edge || start.t === 0) return [{ ...goal }];
  return [{ edge: start.edge, t: 0 }, { ...goal }];
}

export function advanceSegment(start, target, other, maxStep) {
  if (!Number.isFinite(maxStep) || maxStep < 0) throw new Error('Invalid step size');
  for (const point of [start, target, other]) {
    if (!Number.isFinite(point.t) || point.t < 0 || point.t > 1) throw new Error('Invalid graph coordinate');
  }
  assertDistinctPositions(start, other);
  if (start.edge !== target.edge && start.t !== 0) {
    throw new Error('Particles can change arms only at the center');
  }
  const delta = target.t - start.t;
  const direction = Math.sign(delta);
  // Assign the destination directly when reached, avoiding cancellation of tiny
  // targets such as 1e-100 in the expression start + (target - start).
  let t = maxStep >= Math.abs(delta) ? target.t : start.t + direction * maxStep;
  const obstacle = other.edge === target.edge ? other.t : other.t === 0 ? 0 : null;
  let blocked = false;
  if (obstacle !== null) {
    if (direction > 0 && start.t < obstacle && t >= obstacle) {
      t = neighbor(obstacle, -1);
      blocked = true;
    } else if (direction < 0 && start.t > obstacle && t <= obstacle) {
      t = neighbor(obstacle, 1);
      blocked = true;
    }
  }
  const position = { edge: target.edge, t };
  assertDistinctPositions(position, other);
  return { position, arrived: t === target.t, blocked };
}
