// Layout only uses adjacency. Its coordinates never define a cell or a face.
export function layoutGraph(vertexIds, edges, { width, height, padding }) {
  const neighbors = new Map(vertexIds.map(id => [id, []]));
  for (const [first, second] of edges) {
    neighbors.get(first).push(second);
    neighbors.get(second).push(first);
  }

  const components = connectedComponents(vertexIds, neighbors);
  const positions = new Map();
  if (components.length === 0) return { positions, cycle: undefined };

  const columns = Math.min(components.length, Math.ceil(Math.sqrt(components.length * width / height)));
  const rows = Math.ceil(components.length / columns);
  const boxWidth = width / columns;
  const boxHeight = height / rows;
  const margin = Math.min(padding, boxWidth / 4, boxHeight / 4);
  let cycle;

  components.forEach((component, index) => {
    const cx = (index % columns + 0.5) * boxWidth;
    const cy = (Math.floor(index / columns) + 0.5) * boxHeight;
    if (component.length >= 3 && component.every(id => neighbors.get(id).length === 2)) {
      const order = orderCycle(component[0], neighbors);
      const radius = Math.min(boxWidth, boxHeight) / 2 - margin;
      order.forEach((id, i) => {
        const [x, y] = pointsOnCircle(i, order.length);
        positions.set(id, [cx + radius * x, cy + radius * y]);
      });
      if (components.length === 1) cycle = order;
      return;
    }

    const points = arrangeComponent(component, neighbors);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const spanX = Math.max(...xs) - minX;
    const spanY = Math.max(...ys) - minY;
    const scale = Math.min(
      (boxWidth - 2 * margin) / (spanX || 1),
      (boxHeight - 2 * margin) / (spanY || 1),
    );
    component.forEach((id, i) => {
      const [x, y] = points[i];
      positions.set(id, [cx + (x - minX - spanX / 2) * scale, cy + (y - minY - spanY / 2) * scale]);
    });
  });

  return { positions, cycle };
}

export function drawingGeometry(positions, edges) {
  const nodes = new Map();
  for (const [id, point] of positions) {
    let nearest = Infinity;
    for (const [other, [x, y]] of positions) {
      if (id !== other) nearest = Math.min(nearest, Math.hypot(x - point[0], y - point[1]));
    }
    // Leave room between the pointer targets even in tightly packed components.
    nodes.set(id, { point, hitRadius: Math.min(12, nearest / 3), gapRadius: Math.min(15, nearest / 2) });
  }
  return { nodes, segments: edges.map(([start, end]) => visibleSegments(start, end, nodes)) };
}

function visibleSegments(start, end, nodes) {
  const first = nodes.get(start).point;
  const last = nodes.get(end).point;
  const [x, y] = first;
  const dx = last[0] - x;
  const dy = last[1] - y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return [[first, last]];

  const gaps = [];
  for (const [id, { point: [vx, vy], gapRadius }] of nodes) {
    if (id === start || id === end) continue;
    // Cut a small gap where an unrelated edge passes near a vertex.
    const offset = ((vx - x) * dy - (vy - y) * dx) / length;
    if (Math.abs(offset) >= gapRadius) continue;
    const center = ((vx - x) * dx + (vy - y) * dy) / length;
    const halfWidth = Math.sqrt(gapRadius ** 2 - offset ** 2);
    const left = Math.max(0, center - halfWidth);
    const right = Math.min(length, center + halfWidth);
    if (left < right) gaps.push([left, right]);
  }
  if (gaps.length === 0) return [[first, last]];

  const pointAt = distance => [x + dx * distance / length, y + dy * distance / length];
  const segments = [];
  let previous = 0;
  for (const [left, right] of gaps.sort(([a], [b]) => a - b)) {
    if (left > previous) segments.push([pointAt(previous), pointAt(left)]);
    previous = Math.max(previous, right);
  }
  if (previous < length) segments.push([pointAt(previous), last]);
  return segments;
}

function connectedComponents(vertexIds, neighbors) {
  const unseen = new Set(vertexIds);
  const components = [];
  for (const first of vertexIds) {
    if (!unseen.delete(first)) continue;
    const component = [first];
    for (let i = 0; i < component.length; i++) {
      for (const next of neighbors.get(component[i])) {
        if (unseen.delete(next)) component.push(next);
      }
    }
    components.push(component);
  }
  return components;
}

function orderCycle(first, neighbors) {
  const order = [first];
  let previous = first;
  let current = neighbors.get(first)[0];
  while (current !== first) {
    order.push(current);
    const next = neighbors.get(current).find(id => id !== previous);
    previous = current;
    current = next;
  }
  return order;
}

function pointsOnCircle(index, count) {
  const angle = 2 * Math.PI * index / count;
  return [Math.sin(angle), -Math.cos(angle)];
}

function arrangeComponent(component, neighbors) {
  const size = component.length;
  if (size === 1) return [[0, 0]];
  if (size === 2) return [[-1, 0], [1, 0]];

  const points = component.map((_, i) => pointsOnCircle(i, size));
  const indexById = new Map(component.map((id, i) => [id, i]));
  const links = component.flatMap((id, i) =>
    neighbors.get(id).map(neighbor => indexById.get(neighbor))
      .filter(j => j > i).map(j => [i, j]));
  const spacing = 2 / Math.sqrt(size);
  const iterations = 60;

  // Start from the same circle every time. Nearby vertices repel one another,
  // and the two ends of each edge pull together.
  for (let step = 0; step < iterations; step++) {
    const forces = points.map(() => [0, 0]);
    for (let i = 0; i < size; i++) {
      for (let j = i + 1; j < size; j++) {
        const dx = points[i][0] - points[j][0];
        const dy = points[i][1] - points[j][1];
        const squaredDistance = Math.max(dx ** 2 + dy ** 2, 0.000001);
        const strength = spacing ** 2 / squaredDistance;
        forces[i][0] += dx * strength;
        forces[i][1] += dy * strength;
        forces[j][0] -= dx * strength;
        forces[j][1] -= dy * strength;
      }
    }
    for (const [i, j] of links) {
      const dx = points[i][0] - points[j][0];
      const dy = points[i][1] - points[j][1];
      const strength = Math.hypot(dx, dy) / spacing;
      forces[i][0] -= dx * strength;
      forces[i][1] -= dy * strength;
      forces[j][0] += dx * strength;
      forces[j][1] += dy * strength;
    }

    const maxStep = 0.2 * (1 - step / iterations);
    for (let i = 0; i < size; i++) {
      const [dx, dy] = forces[i];
      const scale = Math.min(1, maxStep / Math.hypot(dx, dy));
      points[i][0] += dx * scale;
      points[i][1] += dy * scale;
    }
  }
  return points;
}
