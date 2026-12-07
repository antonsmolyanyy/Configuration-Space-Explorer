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
    if (mode === 'move') return 'Drag a vertex to reposition it.';
    if (mode === 'erase') return 'Click a vertex or edge to remove it.';
    if (selected !== undefined) return `Choose a second vertex to connect to ${selected}, or click ${selected} again to cancel.`;
    return 'Click empty space to add a vertex. Drag between vertices, or drop on empty space to add an endpoint.';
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
    for (const { from, to, line } of visibleEdges) lineBetween(line, at(from), at(to));
    for (const { id, element } of visibleVertices) {
      placeVertex(element, at(id));
      element.setAttribute('aria-pressed', String(id === selected));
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
      line.setAttribute('tabindex', mode === 'erase' ? '0' : '-1');
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      line.addEventListener('keydown', event => {
        if (mode === 'erase' && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          commit(() => draft.edges.splice(index, 1));
        }
      });
      edgeLayer.append(line);
      return { from, to, line };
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

  function activateVertex(id) {
    if (mode === 'erase') {
      commit(() => removeVertex(draft, id));
    } else if (mode === 'draw') {
      if (selected === undefined) selected = id;
      else {
        commit(() => connectVertices(draft, selected, id), id);
        selected = undefined;
      }
      paint();
      hint.textContent = instructions();
    }
  }

  function hit(event) {
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const vertex = element?.closest('[data-builder-vertex]');
    const edge = element?.closest('[data-builder-edge]');
    return { vertex: vertex?.dataset.builderVertex, edge: edge?.dataset.builderEdge };
  }

  function point(event) {
    const rect = board.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const inset = 24;
    return {
      x: Math.max(inset, Math.min(rect.width - inset, x)) * WIDTH / rect.width,
      y: Math.max(inset, Math.min(rect.height - inset, y)) * HEIGHT / rect.height,
      inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height,
    };
  }

  function nearbyVertex({ x, y }, excluded) {
    const { clientWidth, clientHeight } = board;
    return draft.vertices.find(vertex => vertex.id !== excluded && Math.hypot(
      (vertex.x - x) * clientWidth / WIDTH, (vertex.y - y) * clientHeight / HEIGHT,
    ) < 24)?.id;
  }

  const preview = document.createElementNS(SVG, 'line');
  preview.classList.add('builder-preview');
  preview.setAttribute('vector-effect', 'non-scaling-stroke');

  board.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    const target = hit(event);
    const start = point(event);
    if (mode === 'draw') target.vertex ??= nearbyVertex(start);
    if (mode === 'move' && target.vertex === undefined) return;
    gesture = { ...target, start, clientX: event.clientX, clientY: event.clientY, pointer: event.pointerId };
    board.setPointerCapture(event.pointerId);
  });

  board.addEventListener('pointermove', event => {
    if (gesture?.pointer !== event.pointerId) return;
    gesture.moved ||= Math.hypot(event.clientX - gesture.clientX, event.clientY - gesture.clientY) >= 6;
    if (!gesture.moved) return;
    gesture.end = point(event);
    if (mode === 'move') {
      paint();
    } else if (mode === 'draw' && gesture.edge === undefined) {
      const destination = getVertex(hit(event).vertex ?? nearbyVertex(gesture.end)) ?? gesture.end;
      lineBetween(preview, getVertex(gesture.vertex) ?? gesture.start, destination);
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
    if (mode === 'move' && moved) {
      if (nearbyVertex(end, vertex) === undefined) commit(() => Object.assign(getVertex(vertex), { x: end.x, y: end.y }));
      else hint.textContent = 'Leave a little space between vertices.';
    } else if (mode === 'erase' && !moved) {
      if (vertex !== undefined) activateVertex(vertex);
      else if (edge !== undefined) commit(() => draft.edges.splice(Number(edge), 1));
    } else if (mode === 'draw' && edge === undefined) {
      if (moved) {
        commit(() => {
          const from = vertex ?? addVertex(draft, start);
          const to = hit(event).vertex ?? nearbyVertex(end) ?? addVertex(draft, end);
          return connectVertices(draft, from, to);
        });
      } else if (vertex !== undefined) {
        activateVertex(vertex);
      } else {
        commit(() => {
          const id = addVertex(draft, end);
          if (selected !== undefined) connectVertices(draft, selected, id);
        });
      }
    }
  });
  board.addEventListener('pointercancel', cancelGesture);
  board.addEventListener('lostpointercapture', cancelGesture);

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
