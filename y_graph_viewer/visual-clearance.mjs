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

export function formatCoordinate(t) {
  return t > 0 && t < .000001 ? t.toExponential(6) : t.toFixed(6);
}

export function coordinateLabels(...points) {
  const labels = points.map(point => point.t === undefined ? '' : formatCoordinate(point.t));
  // Use the exact representation when rounding makes distinct coordinates look equal.
  return labels.map((label, index) => {
    const point = points[index];
    const roundedTogether = points.some((other, i) =>
      point.edge === other.edge && point.t !== other.t && label === labels[i]);
    return roundedTogether ? point.t.toString() : label;
  });
}

export function spreadScreenPoints(points, minimumGap) {
  const spaced = points.map(point => ({ ...point }));
  for (let iteration = 0; iteration < 32; iteration++) {
    let moved = false;
    for (let i = 0; i < spaced.length; i++) {
      for (let j = i + 1; j < spaced.length; j++) {
        const a = spaced[i], b = spaced[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        let ux = length ? dx / length : 1;
        let uy = length ? dy / length : 0;
        if (a.axis && a.edge === b.edge) {
          // Preserve the order on an edge even if coordinates project to the same pixel.
          const direction = Math.sign(b.t - a.t);
          ux = a.axis.x * direction;
          uy = a.axis.y * direction;
        }
        const offset = (minimumGap - (dx * ux + dy * uy)) / 2;
        if (offset < .001) continue;
        moved = true;
        a.x -= ux * offset;
        a.y -= uy * offset;
        b.x += ux * offset;
        b.y += uy * offset;
      }
    }
    if (!moved) break;
  }
  return spaced;
}
