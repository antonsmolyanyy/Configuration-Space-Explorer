import { graphPresets } from './graph-presets.mjs';

export function graphFragment(graph, key, n) {
  const snapshot = {
    key, n,
    vertices: graph.vertices.map(({ id }) => id),
    edges: graph.edges.map(({ source, target }) => [source, target]),
    positions: graph.vertices.map(({ position: [x, y] }) => [x, y]),
  };
  return `#${new URLSearchParams({ graph: JSON.stringify(snapshot) })}`;
}

export function readGraphFragment(fragment) {
  const value = new URLSearchParams(fragment.slice(1)).get('graph');
  if (value === null) return;
  try {
    const snapshot = JSON.parse(value);
    const { vertices, edges, positions, n } = snapshot;
    if (![2, 3, 4].includes(n) || !Array.isArray(vertices) || !vertices.length ||
        !vertices.every(id => typeof id === 'string' && /^[^\s,]+$/.test(id))) {
      throw new Error();
    }
    const vertexSet = new Set(vertices);
    if (vertexSet.size !== vertices.length ||
        !Array.isArray(edges) || !edges.every(edge => Array.isArray(edge) && edge.length === 2 && edge.every(id => vertexSet.has(id))) ||
        !Array.isArray(positions) || positions.length !== vertices.length ||
        !positions.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) {
      throw new Error();
    }
    return snapshot;
  } catch {
    throw new Error('Could not read the linked graph. Open the particle viewer and try the link again.');
  }
}

export function viewerInput({ key, n, vertices, edges, positions }) {
  const preset = typeof key === 'string' && Object.hasOwn(graphPresets, key) ? graphPresets[key] : undefined;
  const vertexText = vertices.join(' ');
  const edgeText = edges.map(edge => edge.join(' ')).join('\n');
  const matchesPreset = preset?.vertices === vertexText && preset.edges === edgeText;
  return {
    key: matchesPreset ? key : 'custom',
    n,
    source: {
      name: matchesPreset ? preset.name : 'Custom graph',
      vertices: vertexText,
      edges: edgeText,
      positions: new Map(vertices.map((id, i) => [id, [...positions[i], 0]])),
    },
  };
}
