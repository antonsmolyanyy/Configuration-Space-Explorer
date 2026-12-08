const WIDTH = 1000;
const HEIGHT = 400;
const SVG = 'http://www.w3.org/2000/svg';

export function draftFromGraph(graph) {
  if (!graph) return { vertices: [], edges: [] };
  const xs = graph.vertices.map(vertex => vertex.position[0]);
  const ys = graph.vertices.map(vertex => vertex.position[1]);
  const left = Math.min(...xs), right = Math.max(...xs);
  const bottom = Math.min(...ys), top = Math.max(...ys);
  const scale = Math.min((WIDTH - 240) / (right - left || 1), (HEIGHT - 110) / (top - bottom || 1));
  return {
    vertices: graph.vertices.map(({ id, position: [x, y] }) => ({
      id, x: WIDTH / 2 + (x - (left + right) / 2) * scale,
      y: HEIGHT / 2 - (y - (bottom + top) / 2) * scale,
    })),
    edges: graph.edges.map(({ source, target }) => [source, target]),
  };
}

export function draftSource(draft) {
  return {
    name: 'Custom graph',
    vertices: draft.vertices.map(vertex => vertex.id).join(' '),
    edges: draft.edges.map(edge => edge.join(' ')).join('\n'),
    positions: new Map(draft.vertices.map(({ id, x, y }) => [id, [(x - WIDTH / 2) / 250, (HEIGHT / 2 - y) / 250, 0]])),
  };
}

export function addVertex(draft, { x, y }) {
  const ids = new Set(draft.vertices.map(vertex => vertex.id));
  let index = 0, id;
  do {
    id = index < 26 ? 'abcdefghijklmnopqrstuvwxyz'[index] : `v${index + 1}`;
    index++;
  } while (ids.has(id));
  draft.vertices.push({ id, x, y });
  return id;
}

export function connectVertices(draft, first, second) {
  if (first === second || draft.edges.some(([a, b]) => (a === first && b === second) || (a === second && b === first))) {
    return false;
  }
  draft.edges.push([first, second]);
  return true;
}

export function removeVertex(draft, id) {
  draft.vertices = draft.vertices.filter(vertex => vertex.id !== id);
  draft.edges = draft.edges.filter(edge => !edge.includes(id));
}

// Find the closest interior point in screen pixels, even on a stretched canvas.
function edgeAt(draft, point, scaleX, scaleY) {
  let closest, distance = 10;
  draft.edges.forEach(([first, second], edge) => {
    const from = draft.vertices.find(vertex => vertex.id === first);
    const to = draft.vertices.find(vertex => vertex.id === second);
    const dx = (to.x - from.x) * scaleX;
    const dy = (to.y - from.y) * scaleY;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) return;
    const t = ((point.x - from.x) * scaleX * dx + (point.y - from.y) * scaleY * dy) / lengthSquared;
    if (t <= 0 || t >= 1) return;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    const gap = Math.hypot((point.x - x) * scaleX, (point.y - y) * scaleY);
    if (gap >= distance) return;
    closest = { edge, x, y };
    distance = gap;
  });
  return closest;
}

function splitEdge(draft, index, point) {
  const [from, to] = draft.edges[index];
  const id = addVertex(draft, point);
  // Keep the other edge indices stable when one drag splits two edges.
  draft.edges[index] = [from, id];
  draft.edges.push([id, to]);
  return id;
}

export function createGraphBuilder(board, onChange) {
  const edgeLayer = board.querySelector('svg');
  const vertexLayer = board.querySelector('.builder-vertices');
  const editor = board.closest('.graph-builder');
  const hint = editor.querySelector('.builder-hint');
  const size = editor.querySelector('.builder-size');
  const undo = editor.querySelector('#undo-graph');
  const tools = editor.querySelectorAll('[data-builder-tool]');
  let draft = draftFromGraph();
  const history = [];
  let mode = 'draw', selected, gesture;
  let visibleEdges = [], visibleVertices = [];

  function instructions() {
    const deleteHint = 'Click a vertex or edge, then press Backspace to delete it.';
    if (mode === 'erase') return 'Click a vertex or edge to remove it.';
    if (selected?.edge !== undefined) return mode === 'draw'
      ? 'Double-click the edge to split it, or press Backspace to delete it.'
      : 'Press Backspace to delete the selected edge.';
    if (selected?.vertex !== undefined) {
      return mode === 'draw'
        ? `Click another vertex to connect it to ${selected.vertex}, or press Backspace to delete ${selected.vertex}.`
        : `Press Backspace to delete ${selected.vertex}, or drag it to reposition it.`;
    }
    if (mode === 'move') return `Drag a vertex to reposition it. ${deleteHint}`;
    return 'Click empty space to add a vertex. Double-click an edge to split it, or drag to or from an edge to draw a branch.';
  }

  function getVertex(id) {
    return draft.vertices.find(vertex => vertex.id === id);
  }

  function lineBetween(line, from, to) {
    for (const [name, value] of [['x1', from.x], ['y1', from.y], ['x2', to.x], ['y2', to.y]]) line.setAttribute(name, value);
  }

  function placeVertex(element, point) {
    element.style.left = `${100 * point.x / WIDTH}%`;
    element.style.top = `${100 * point.y / HEIGHT}%`;
  }

  function paint() {
    const moving = mode === 'move' && gesture?.moved ? gesture : undefined;
    const at = id => moving?.vertex === id ? moving.end : getVertex(id);
    for (const { from, to, line, index } of visibleEdges) {
      lineBetween(line, at(from), at(to));
      line.setAttribute('aria-pressed', String(index === selected?.edge));
    }
    for (const { id, element } of visibleVertices) {
      placeVertex(element, at(id));
      element.setAttribute('aria-pressed', String(id === selected?.vertex));
    }
  }

  function render(focus) {
    edgeLayer.replaceChildren();
    vertexLayer.replaceChildren();
    visibleEdges = draft.edges.map(([from, to], index) => {
      const line = document.createElementNS(SVG, 'line');
      line.dataset.builderEdge = index;
      line.setAttribute('aria-label', `Edge ${from} to ${to}`);
      line.setAttribute('role', 'button');
      line.setAttribute('tabindex', '0');
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      line.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activateEdge(index);
        }
      });
      edgeLayer.append(line);
      return { from, to, line, index };
    });
    visibleVertices = draft.vertices.map(({ id }) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.dataset.builderVertex = id;
      element.textContent = id;
      element.setAttribute('aria-label', `Vertex ${id}`);
      element.addEventListener('click', event => {
        if (event.detail === 0) activateVertex(id);
      });
      vertexLayer.append(element);
      return { id, element };
    });
    paint();
    hint.textContent = instructions();
    size.textContent = `${draft.vertices.length} ${draft.vertices.length === 1 ? 'vertex' : 'vertices'} · ${draft.edges.length} ${draft.edges.length === 1 ? 'edge' : 'edges'}`;
    undo.disabled = history.length === 0;
    visibleVertices.find(vertex => vertex.id === focus)?.element.focus({ preventScroll: true });
  }

  function commit(edit, focus) {
    const before = structuredClone(draft);
    if (edit() === false) {
      draft = before;
      return;
    }
    history.push(before);
    selected = undefined;
    render(focus);
    onChange(draftSource(draft));
  }

  function select(target) {
    selected = target;
    paint();
    hint.textContent = instructions();
  }

  function activateEdge(index) {
    if (mode === 'erase') {
      commit(() => draft.edges.splice(index, 1));
    } else {
      select({ edge: index });
      visibleEdges[index].line.focus({ preventScroll: true });
    }
  }

  function activateVertex(id) {
    if (mode === 'erase') {
      commit(() => removeVertex(draft, id));
    } else if (selected?.vertex === id) {
      select(undefined);
    } else if (mode === 'draw' && selected?.vertex !== undefined) {
      const from = selected.vertex;
      select(undefined);
      commit(() => connectVertices(draft, from, id), id);
    } else {
      select({ vertex: id });
      visibleVertices.find(vertex => vertex.id === id).element.focus({ preventScroll: true });
    }
  }

  function hit(event) {
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const vertex = element?.closest('[data-builder-vertex]');
    const edge = element?.closest('[data-builder-edge]');
    return { vertex: vertex?.dataset.builderVertex, edge: edge ? Number(edge.dataset.builderEdge) : undefined };
  }

  function point(event) {
    const rect = board.getBoundingClientRect();
    const { clientWidth: width, clientHeight: height } = board;
    const x = event.clientX - rect.left - board.clientLeft;
    const y = event.clientY - rect.top - board.clientTop;
    const inset = 24;
    return {
      x: Math.max(inset, Math.min(width - inset, x)) * WIDTH / width,
      y: Math.max(inset, Math.min(height - inset, y)) * HEIGHT / height,
      inside: x >= 0 && y >= 0 && x <= width && y <= height,
    };
  }

  function nearbyVertex({ x, y }, excluded) {
    const { clientWidth, clientHeight } = board;
    return draft.vertices.find(vertex => vertex.id !== excluded && Math.hypot(
      (vertex.x - x) * clientWidth / WIDTH, (vertex.y - y) * clientHeight / HEIGHT,
    ) < 24)?.id;
  }

  function drawingTarget(location, hitTarget) {
    const edge = edgeAt(draft, location, board.clientWidth / WIDTH, board.clientHeight / HEIGHT);
    if (hitTarget.edge !== undefined && edge) return edge;
    const id = hitTarget.vertex ?? nearbyVertex(location);
    if (id !== undefined) return { ...getVertex(id), vertex: id };
    return edge ?? location;
  }

  function drawConnection(start, end) {
    if (start.edge !== undefined && start.edge === end.edge) return;
    const endpoint = target => {
      if (target.vertex !== undefined) return target.vertex;
      if (target.edge !== undefined) return splitEdge(draft, target.edge, target);
      return addVertex(draft, target);
    };
    commit(() => {
      const from = endpoint(start);
      const to = endpoint(end);
      const connected = connectVertices(draft, from, to);
      return connected || start.edge !== undefined || end.edge !== undefined;
    });
  }

  const preview = document.createElementNS(SVG, 'line');
  preview.classList.add('builder-preview');
  preview.setAttribute('vector-effect', 'non-scaling-stroke');

  board.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    const hitTarget = hit(event);
    const location = point(event);
    const start = mode === 'draw' ? drawingTarget(location, hitTarget) : location;
    const target = mode === 'draw' ? start : hitTarget;
    if (mode === 'move' && target.vertex === undefined && target.edge === undefined) return;
    gesture = { ...target, start, clientX: event.clientX, clientY: event.clientY, pointer: event.pointerId };
    board.setPointerCapture(event.pointerId);
  });

  board.addEventListener('pointermove', event => {
    if (gesture?.pointer !== event.pointerId) return;
    gesture.moved ||= Math.hypot(event.clientX - gesture.clientX, event.clientY - gesture.clientY) >= 6;
    if (!gesture.moved) return;
    gesture.end = point(event);
    if (mode === 'move' && gesture.vertex !== undefined) {
      paint();
    } else if (mode === 'draw') {
      const destination = drawingTarget(gesture.end, hit(event));
      lineBetween(preview, gesture.start, destination);
      edgeLayer.append(preview);
    }
  });

  function cancelGesture() {
    gesture = undefined;
    preview.remove();
    paint();
  }

  board.addEventListener('pointerup', event => {
    if (gesture?.pointer !== event.pointerId) return;
    const { vertex, edge, moved, start } = gesture;
    const end = point(event);
    cancelGesture();
    if (!end.inside) return;
    if (mode === 'move' && moved && vertex !== undefined) {
      if (nearbyVertex(end, vertex) === undefined) commit(() => Object.assign(getVertex(vertex), { x: end.x, y: end.y }));
      else hint.textContent = 'Leave a little space between vertices.';
    } else if (!moved && (vertex !== undefined || edge !== undefined)) {
      if (vertex !== undefined) activateVertex(vertex);
      else activateEdge(edge);
    } else if (mode === 'draw') {
      if (moved) {
        drawConnection(start, drawingTarget(end, hit(event)));
      } else {
        commit(() => {
          const id = addVertex(draft, end);
          if (selected?.vertex !== undefined) connectVertices(draft, selected.vertex, id);
        });
      }
    }
  });
  board.addEventListener('dblclick', event => {
    if (mode !== 'draw') return;
    const target = drawingTarget(point(event), hit(event));
    if (target.edge === undefined || target.edge !== selected?.edge) return;
    event.preventDefault();
    commit(() => splitEdge(draft, target.edge, target));
  });
  board.addEventListener('pointercancel', cancelGesture);
  board.addEventListener('lostpointercapture', cancelGesture);
  board.addEventListener('keydown', event => {
    if (event.key !== 'Backspace' || event.isComposing || gesture || !selected) return;
    const { vertex, edge } = selected;
    const selectedElement = vertex !== undefined
      ? visibleVertices.find(item => item.id === vertex)?.element
      : visibleEdges[edge]?.line;
    if (event.target !== selectedElement) return;
    event.preventDefault();
    if (vertex !== undefined) commit(() => removeVertex(draft, vertex));
    else commit(() => draft.edges.splice(edge, 1));
    board.focus({ preventScroll: true });
  });

  tools.forEach(tool => tool.addEventListener('click', () => {
    mode = tool.dataset.builderTool;
    board.dataset.mode = mode;
    selected = undefined;
    tools.forEach(button => button.setAttribute('aria-pressed', String(button === tool)));
    render();
  }));
  editor.querySelector('#empty-graph').addEventListener('click', () => commit(() => { draft = draftFromGraph(); }));
  undo.addEventListener('click', () => {
    draft = history.pop();
    selected = undefined;
    render();
    onChange(draftSource(draft));
  });

  return {
    load(graph) {
      draft = draftFromGraph(graph);
      history.length = 0;
      selected = undefined;
      render();
      return draftSource(draft);
    },
  };
}
