export function pointAlong(start, end, t) {
  return start.map((coordinate, axis) => (1 - t) * coordinate + t * end[axis]);
}

export function closestPointOnCycle([x, y], segments) {
  let closest;
  let shortestDistance = Infinity;
  segments.forEach(({ start, end }, index) => {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    // Project onto the line, then clamp to the finite edge.
    const fraction = ((x - start[0]) * dx + (y - start[1]) * dy) / (dx * dx + dy * dy);
    const t = Math.min(1, Math.max(0, fraction));
    const [px, py] = pointAlong(start, end, t);
    const distance = (px - x) ** 2 + (py - y) ** 2;
    if (distance < shortestDistance) {
      shortestDistance = distance;
      closest = { index, t };
    }
  });
  return closest;
}

export function configurationAt({ cell, from, to }, sourceEdges, t) {
  // The endpoints of this configuration edge give the two ordered placements.
  // Equal entries stay fixed. The changing entry traverses its original arm.
  return from.factors.map(([, start], particle) => {
    const [, end] = to.factors[particle];
    if (start === end || t === 0) return { vertex: start };
    if (t === 1) return { vertex: end };

    const [, edge] = cell.factors[particle];
    const [source] = sourceEdges[edge];
    // The cycle can run opposite to the orientation of the input edge.
    return { edge, t: source === start ? t : 1 - t };
  });
}
