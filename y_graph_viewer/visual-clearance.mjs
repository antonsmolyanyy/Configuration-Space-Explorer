// Display-only helpers. These never change a particle's mathematical position.
export const PARTICLE_RADIUS = 0.044;
export const MAX_CAMERA_TILT = Math.PI / 9;

// Full-size dot positions are a display mapping, not mathematical coordinates.
// All returned objects are copies. On one arm, expand about the midpoint and
// stay within the endpoints. On different arms, expand outward from the center.
export function displayPositions(a, b, screenArms, minimumPixels) {
  const out = [{...a}, {...b}];
  const v = screenArms[a.edge], w = screenArms[b.edge];
  const distance = Math.hypot(v[0]*a.t-w[0]*b.t, v[1]*a.t-w[1]*b.t);
  if (distance >= minimumPixels) return out;
  if (a.edge === b.edge) {
    const gap = minimumPixels / Math.hypot(...v);
    const midpoint = Math.max(gap/2, Math.min(1-gap/2, (a.t+b.t)/2));
    const sign = Math.sign(a.t-b.t);
    out[0].t = midpoint + sign*gap/2;
    out[1].t = midpoint - sign*gap/2;
  } else {
    // Normalize first to remain stable even at subnormal coordinates.
    const magnitude = Math.max(a.t,b.t);
    const u = a.t/magnitude, z = b.t/magnitude;
    const scale = minimumPixels / Math.hypot(v[0]*u-w[0]*z,v[1]*u-w[1]*z);
    out[0].t = u*scale;
    out[1].t = z*scale;
  }
  return out;
}

export function coordinateLabels(a, b) {
  const label = t => t > 0 && t < 0.000001 ? t.toExponential(6) : t.toFixed(6);
  const labels = [label(a.t), label(b.t)];
  // If rounding would make distinct same-arm coordinates look equal, show their
  // shortest round-trip representations instead. This preserves the distinction.
  if (a.edge === b.edge && a.t !== b.t && labels[0] === labels[1]) {
    return [a.t.toString(), b.t.toString()];
  }
  return labels;
}
