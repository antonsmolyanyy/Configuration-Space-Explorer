// Layout only uses adjacency. Its coordinates never define a cell or a face.
export function layoutGraph(vertexIds, edges, { width, height, padding }) {
  const neighbors = new Map(vertexIds.map(id => [id, []]));
  for (const [first, second] of edges) {
    neighbors.get(first).push(second);
    neighbors.get(second).push(first);
  }

  const components = connectedComponents(vertexIds, neighbors);
  const positions = new Map();
  const depths = new Map();
  if (components.length === 0) return { positions, depths, cycle: undefined };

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
        depths.set(id, 0);
      });
      if (components.length === 1) cycle = order;
      return;
    }

    const shape = layoutCube(component, neighbors)
      ?? layoutStarOrPath(component, neighbors)
      ?? layoutGrid(component, neighbors);
    const points = shape ? component.map(id => shape.get(id)) : arrangeComponent(component, neighbors);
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
      const [x, y, z] = points[i];
      positions.set(id, [cx + (x - minX - spanX / 2) * scale, cy + (y - minY - spanY / 2) * scale]);
      if (z !== undefined) depths.set(id, z * scale);
    });
  });

  return { positions, depths, cycle };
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

function traceBranch(start, next, neighbors) {
  const path = [start, next];
  while (neighbors.get(path.at(-1)).length === 2) {
    const previous = path.at(-2);
    path.push(neighbors.get(path.at(-1)).find(id => id !== previous));
  }
  return path;
}

function layoutCube(component, neighbors) {
  const degree = id => neighbors.get(id).length;
  const corners = component.filter(id => degree(id) === 3);
  if (corners.length !== 8 || !component.every(id => degree(id) === 2 || degree(id) === 3)) return;

  // Trace past degree-two vertices to read the connections among the eight corners.
  const paths = new Map();
  for (const corner of corners) {
    const fromCorner = new Map();
    for (const next of neighbors.get(corner)) {
      const path = traceBranch(corner, next, neighbors);
      const end = path.at(-1);
      if (end === corner || fromCorner.has(end)) return;
      fromCorner.set(end, path);
    }
    paths.set(corner, fromCorner);
  }

  // Treat a corner as a three-bit coordinate. The root's neighbors change
  // one bit, and each pair has the corresponding two-bit corner in common.
  const root = corners[0];
  const [x, y, z] = paths.get(root).keys();
  const cornerAt = [root, x, y, undefined, z, undefined, undefined];
  for (const [first, second, mask] of [[x, y, 3], [x, z, 5], [y, z, 6]]) {
    const common = [...paths.get(first).keys()].filter(id => id !== root && paths.get(second).has(id));
    if (common.length !== 1) return;
    cornerAt[mask] = common[0];
  }
  cornerAt.push(corners.find(id => !cornerAt.includes(id)));
  const bits = new Map(cornerAt.map((id, mask) => [id, mask]));
  if (bits.size !== 8 || bits.has(undefined)) return;
  for (const [start, ends] of paths) {
    if (![...ends.keys()].every(end => [1, 2, 4].includes(bits.get(start) ^ bits.get(end)))) return;
  }

  const points = new Map(cornerAt.map((id, mask) => [id, rotatedCubePoint(mask)]));
  for (const [start, ends] of paths) {
    for (const [end, path] of ends) {
      if (bits.get(start) > bits.get(end)) continue;
      const first = points.get(start);
      const last = points.get(end);
      path.slice(1, -1).forEach((id, index) => {
        const t = (index + 1) / (path.length - 1);
        points.set(id, first.map((value, axis) => value + (last[axis] - value) * t));
      });
    }
  }
  return points;
}

function rotatedCubePoint(mask) {
  const [x, y, z] = [1, 2, 4].map(bit => mask & bit ? 1 : -1);
  // Turn the cube around a face diagonal so both square ends remain visible.
  const shift = 0.34;
  const cosine = Math.sqrt(1 - 2 * shift ** 2);
  const skew = (cosine - 1) * (x + y) / 2;
  return [x + skew - shift * z, -(y + skew - shift * z), cosine * z + shift * (x + y)];
}

function layoutStarOrPath(component, neighbors) {
  if (component.length === 1) return new Map([[component[0], [0, 0, 0]]]);
  const hubs = component.filter(id => neighbors.get(id).length > 2);
  if (hubs.length > 1) return;
  if (hubs.length === 0) {
    const first = component.find(id => neighbors.get(id).length === 1);
    const path = traceBranch(first, neighbors.get(first)[0], neighbors);
    return new Map(path.map((id, i) => [id, [i, 0, 0]]));
  }

  const [hub] = hubs;
  const arms = neighbors.get(hub).map(id => traceBranch(hub, id, neighbors));
  if (arms.some(path => path.at(-1) === hub)) return;
  const points = new Map([[hub, [0, 0, 0]]]);
  arms.forEach((path, i) => {
    const [x, y] = pointsOnCircle(i, arms.length);
    path.slice(1).forEach((id, j) => points.set(id, [(j + 1) * x, (j + 1) * y, 0]));
  });
  return points;
}

function layoutGrid(component, neighbors) {
  const degree = id => neighbors.get(id).length;
  const corners = component.filter(id => degree(id) === 2);
  if (corners.length !== 4 || !component.every(id => degree(id) >= 2 && degree(id) <= 4)) return;

  const [origin, ...others] = corners;
  const fromOrigin = distancesFrom(origin, neighbors);
  const [, adjacent, opposite] = others.sort((a, b) => fromOrigin.get(a) - fromOrigin.get(b));
  const width = fromOrigin.get(adjacent);
  const height = fromOrigin.get(opposite) - width;
  if (height < 1 || (width + 1) * (height + 1) !== component.length) return;

  const fromAdjacent = distancesFrom(adjacent, neighbors);
  const points = new Map();
  const occupied = new Set();
  for (const id of component) {
    // Distances to opposite ends of a grid row are x + y and width - x + y.
    const x = (fromOrigin.get(id) - fromAdjacent.get(id) + width) / 2;
    const y = fromOrigin.get(id) - x;
    const location = x + ',' + y;
    if (!Number.isInteger(x) || x < 0 || x > width || y < 0 || y > height || occupied.has(location)) return;
    occupied.add(location);
    points.set(id, [x, y, 0]);
  }
  for (const [id, [x, y]] of points) {
    const expected = (x > 0) + (x < width) + (y > 0) + (y < height);
    if (degree(id) !== expected || !neighbors.get(id).every(next => {
      const [nx, ny] = points.get(next);
      return Math.abs(nx - x) + Math.abs(ny - y) === 1;
    })) return;
  }
  return points;
}

function distancesFrom(start, neighbors) {
  const distances = new Map([[start, 0]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const next of neighbors.get(id)) {
      if (distances.has(next)) continue;
      distances.set(next, distances.get(id) + 1);
      queue.push(next);
    }
  }
  return distances;
}

function arrangeComponent(component, neighbors) {
  const size = component.length;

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
