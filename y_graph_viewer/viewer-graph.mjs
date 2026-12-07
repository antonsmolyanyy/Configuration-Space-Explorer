// Unit edge lengths describe graph distance, independently of the layout.
import { advanceSegment as advanceAlongEdge } from './motion.mjs';

const splitLabels = text => text.trim().split(/[\s,]+/).filter(Boolean);
const pointOn = (edge, t) => ({ edge, t });
const particleColors = ['#d85536', '#346fbd', '#7961a8', '#2a856c'];

export function createViewerGraph({ name, vertices: vertexText, edges: edgeText }, options = {}) {
  const ids = splitLabels(vertexText);
  const vertices = new Set(ids);
  if (vertices.size !== ids.length) throw new Error('List each vertex ID once.');
  const connections = new Map();
  const edges = [];

  for (const [index, line] of edgeText.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const pair = splitLabels(line);
    if (pair.length !== 2) throw new Error(`Edge line ${index + 1} needs exactly two vertex IDs.`);
    const [source, target] = pair;
    if (source === target) throw new Error(`Edge line ${index + 1} connects a vertex to itself.`);
    if (connections.get(source)?.has(target) || connections.get(target)?.has(source)) {
      throw new Error(`Edge line ${index + 1} is a duplicate of an earlier edge.`);
    }
    if (!connections.has(source)) connections.set(source, new Set());
    connections.get(source).add(target);
    vertices.add(source);
    vertices.add(target);
    edges.push({ id: `e${edges.length + 1}`, source, target, label: `${source} → ${target}` });
  }
  if (!vertices.size) throw new Error('Enter at least one vertex or edge.');

  const adjacency = new Map([...vertices].map(id => [id, []]));
  for (const edge of edges) {
    adjacency.get(edge.source).push({ vertex: edge.target, end: pointOn(edge.id, 1) });
    adjacency.get(edge.target).push({ vertex: edge.source, end: pointOn(edge.id, 0) });
  }
  const positions = options.positions ?? graphPositions(adjacency);
  return {
    name,
    vertices: [...vertices].map(id => ({ id, position: positions.get(id) })),
    edges,
    edgeMap: new Map(edges.map(edge => [edge.id, edge])),
    adjacency,
    distances: new Map(),
    preferredStarts: options.preferredStarts ?? [],
  };
}

function graphPositions(adjacency) {
  const components = [];
  const visited = new Set();
  for (const vertex of adjacency.keys()) {
    if (visited.has(vertex)) continue;
    visited.add(vertex);
    const component = [vertex];
    for (const current of component) {
      for (const neighbor of adjacency.get(current)) {
        if (visited.has(neighbor.vertex)) continue;
        visited.add(neighbor.vertex);
        component.push(neighbor.vertex);
      }
    }
    components.push(component);
  }

  const positions = new Map();
  const columns = Math.ceil(Math.sqrt(components.length));
  const rows = Math.ceil(components.length / columns);
  components.forEach((vertices, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const rowSize = Math.min(columns, components.length - row * columns);
    const x = (column - (rowSize - 1) / 2) * 2.7;
    const y = ((rows - 1) / 2 - row) * 2.7;
    const hub = vertices.length > 3 && vertices.find(vertex =>
      adjacency.get(vertex).length === vertices.length - 1 &&
      vertices.every(id => id === vertex || adjacency.get(id).length === 1));
    const outer = hub ? vertices.filter(id => id !== hub) : vertices;
    if (hub) positions.set(hub, [x, y, 0]);
    outer.forEach((id, i) => {
      const radius = outer.length === 1 ? 0 : 1;
      const start = outer.length === 2 ? Math.PI : Math.PI / 2;
      const angle = start - 2 * Math.PI * i / outer.length;
      positions.set(id, [x + radius * Math.cos(angle), y + radius * Math.sin(angle), 0]);
    });
  });
  return positions;
}

function endpoint(graph, point) {
  if (point.vertex !== undefined) return point.vertex;
  const edge = graph.edgeMap.get(point.edge);
  return point.t === 0 ? edge.source : point.t === 1 ? edge.target : null;
}

function attachments(graph, point) {
  const vertex = endpoint(graph, point);
  if (vertex !== null) return [{ vertex, distance: 0 }];
  const edge = graph.edgeMap.get(point.edge);
  return [
    { vertex: edge.source, distance: point.t, end: pointOn(point.edge, 0) },
    { vertex: edge.target, distance: 1 - point.t, end: pointOn(point.edge, 1) },
  ];
}

function vertexDistance(graph, from, to) {
  if (!graph.distances.has(from)) {
    const distances = new Map([[from, 0]]);
    const queue = [from];
    for (const vertex of queue) {
      for (const neighbor of graph.adjacency.get(vertex)) {
        if (distances.has(neighbor.vertex)) continue;
        distances.set(neighbor.vertex, distances.get(vertex) + 1);
        queue.push(neighbor.vertex);
      }
    }
    graph.distances.set(from, distances);
  }
  return graph.distances.get(from).get(to) ?? Infinity;
}

export function graphDistance(graph, a, b) {
  let best = a.edge !== undefined && a.edge === b.edge ? Math.abs(a.t - b.t) : Infinity;
  const ends = attachments(graph, b);
  for (const start of attachments(graph, a)) {
    for (const end of ends) {
      best = Math.min(best, start.distance + vertexDistance(graph, start.vertex, end.vertex) + end.distance);
    }
  }
  return best;
}

export function initialParticles(graph, count) {
  const positions = graph.preferredStarts.slice(0, count);
  const candidates = graph.edges.length
    ? graph.edges.flatMap(edge => [.15, .38, .62, .85].map(t => pointOn(edge.id, t)))
    : graph.vertices.map(({ id }) => ({ vertex: id }));
  while (positions.length < count) {
    let best, bestGap = 0;
    for (const candidate of candidates) {
      const gap = Math.min(...positions.map(point => graphDistance(graph, candidate, point)));
      if (gap > bestGap) {
        best = candidate;
        bestGap = gap;
      }
    }
    if (!best) throw new Error(`This graph has fewer than ${count} distinct points. Try fewer particles or add an edge.`);
    positions.push(best);
  }
  return positions.map((point, index) => ({
    ...point, id: 'ABCD'[index], color: particleColors[index],
  }));
}

function obstacleCoordinates(graph, obstacles, edgeId) {
  const edge = graph.edgeMap.get(edgeId);
  return obstacles.flatMap(point => {
    if (point.edge === edgeId) return [point.t];
    const vertex = endpoint(graph, point);
    if (vertex === edge.source) return [0];
    if (vertex === edge.target) return [1];
    return [];
  });
}

function shortestRoute(graph, start, goal, obstacles) {
  const blockedByEdge = new Map();
  function clear(edge, from, to) {
    if (!blockedByEdge.has(edge)) blockedByEdge.set(edge, obstacleCoordinates(graph, obstacles, edge));
    const lower = Math.min(from, to);
    const upper = Math.max(from, to);
    return blockedByEdge.get(edge).every(t => t < lower || t > upper);
  }

  const startVertex = endpoint(graph, start);
  const goalVertex = endpoint(graph, goal);
  if (startVertex !== null && startVertex === goalVertex) return goal.edge ? [goal] : [];
  // A direct segment can never be longer than going around the rest of the graph.
  if (start.edge !== undefined && start.edge === goal.edge && clear(goal.edge, start.t, goal.t)) {
    return [goal];
  }
  if (goalVertex !== null && obstacles.some(point => endpoint(graph, point) === goalVertex)) return null;

  const destinations = new Map(attachments(graph, goal).map(point => [point.vertex, point]));
  const pending = new Map();
  for (const exit of attachments(graph, start)) {
    if (!exit.end || clear(start.edge, start.t, exit.end.t)) {
      pending.set(exit.vertex, { distance: exit.distance, steps: exit.end ? [exit.end] : [] });
    }
  }

  const visited = new Set();
  let best = null;
  while (pending.size) {
    let vertex, current;
    for (const [candidate, route] of pending) {
      if (!current || route.distance < current.distance) {
        vertex = candidate;
        current = route;
      }
    }
    if (best && current.distance >= best.distance) break;
    pending.delete(vertex);
    visited.add(vertex);
    const entry = destinations.get(vertex);
    if (entry && (!entry.end || clear(goal.edge, entry.end.t, goal.t))) {
      const distance = current.distance + entry.distance;
      if (!best || distance < best.distance) {
        const last = current.steps.at(-1);
        const needsGoalStep = goal.edge !== undefined && (last?.edge !== goal.edge || last.t !== goal.t);
        best = { distance, steps: needsGoalStep ? [...current.steps, goal] : current.steps };
      }
    }
    for (const next of graph.adjacency.get(vertex)) {
      const { edge, t } = next.end;
      const distance = current.distance + 1;
      if (visited.has(next.vertex) || distance >= (pending.get(next.vertex)?.distance ?? Infinity)) continue;
      if (clear(edge, 1 - t, t)) {
        pending.set(next.vertex, { distance, steps: [...current.steps, next.end] });
      }
    }
  }
  return best?.steps ?? null;
}

export function planGraphRoute(graph, start, goal, obstacles) {
  // With no clear route, still allow travel up to the first obstacle.
  return shortestRoute(graph, start, goal, obstacles) ?? shortestRoute(graph, start, goal, []);
}

export function advanceGraphSegment(graph, start, target, obstacles, maxStep) {
  const edge = graph.edgeMap.get(target.edge);
  let from = start.t;
  if (start.edge !== target.edge) {
    const vertex = endpoint(graph, start);
    if (vertex !== edge.source && vertex !== edge.target) throw new Error('Edges meet only at common vertices.');
    from = vertex === edge.source ? 0 : 1;
  }

  const direction = Math.sign(target.t - from);
  const coordinates = obstacleCoordinates(graph, obstacles, target.edge);
  let closest;
  for (const t of coordinates) {
    if (direction * (t - from) > 0 && (closest === undefined || direction * (t - closest) < 0)) closest = t;
  }
  if (closest !== undefined) {
    // The interval helper stops at the neighboring IEEE-754 coordinate.
    return advanceAlongEdge(pointOn(target.edge, from), target, pointOn(target.edge, closest), maxStep);
  }
  const t = maxStep >= Math.abs(target.t - from) ? target.t : from + direction * maxStep;
  return { position: pointOn(target.edge, t), arrived: t === target.t, blocked: false };
}
