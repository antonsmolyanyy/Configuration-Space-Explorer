import { drawingGeometry, layoutGraph } from './model-layout.mjs';
import { closestPointOnCycle, configurationAt, pointAlong } from './model-motion.mjs';

const particleNames = ['A', 'B'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const modelSize = { width: 440, height: 440, padding: 65 };
const sourceSize = { width: 216, height: 180, padding: 26 };

function svg(parent, tag, attributes, text) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

function line(parent, [x1, y1], [x2, y2], className) {
  return svg(parent, 'line', { x1, y1, x2, y2, class: className });
}

function cellButton(parent, cell, label, activate) {
  const button = svg(parent, 'g', {
    class: 'cell-button',
    'data-cell-id': cell.id,
    tabindex: 0,
    role: 'button',
    'aria-label': label,
    'aria-pressed': false,
  });
  svg(button, 'title', {}, label);
  onActivate(button, activate);
  return button;
}

function onActivate(button, activate) {
  button.addEventListener('click', activate);
  button.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activate();
    }
  });
}

function createSourceDiagram(diagram, sourceEdges, { nodes, segments }, vertexName, edgeName, onPlace) {
  diagram.replaceChildren();
  function target(label, factor) {
    if (!onPlace) return svg(diagram, 'g', {});
    const group = svg(diagram, 'g', { class: 'source-choice', role: 'button', tabindex: 0, 'aria-label': label });
    svg(group, 'title', {}, label);
    onActivate(group, () => onPlace(factor));
    return group;
  }

  const arms = segments.map((edge, index) => {
    const group = target(`Edge ${edgeName(index)}`, ['e', index]);
    return edge.map(([start, end]) => {
      if (onPlace) line(group, start, end, 'source-edge-target');
      return line(group, start, end, 'source-arm');
    });
  });

  const labels = new Map();
  for (const [vertex, { point: [cx, cy], hitRadius }] of nodes) {
    const group = target(`Vertex ${vertexName(vertex)}`, ['v', vertex]);
    if (onPlace) svg(group, 'circle', { cx, cy, r: hitRadius, class: 'source-vertex-target' });
    svg(group, 'circle', { cx, cy, r: Math.min(4, hitRadius * 0.75), class: 'source-vertex' });
    const label = vertex.length > 8 ? vertex.slice(0, 7) + '…' : vertex;
    labels.set(vertex, svg(group, 'text', { x: cx, y: cy + 17, class: 'source-label' }, label));
  }
  const markers = svg(diagram, 'g', { class: 'source-markers', 'aria-hidden': true });

  return placements => {
    markers.replaceChildren();
    for (const [vertex, label] of labels) {
      const visible = nodes.size <= 12 || placements.some(position => position.vertex === vertex);
      label.setAttribute('visibility', visible ? 'visible' : 'hidden');
    }
    arms.forEach((edge, index) => {
      const moving = placements.findIndex(({ edge, t }) => edge === index && t === undefined);
      for (const arm of edge) arm.setAttribute('class', moving < 0 ? 'source-arm' : `source-arm particle-${moving}`);
    });
    placements.forEach(({ vertex, edge, t }, particle) => {
      if (vertex === undefined && t === undefined) return;
      let point = nodes.get(vertex)?.point;
      if (edge !== undefined) {
        const [start, end] = sourceEdges[edge];
        point = pointAlong(nodes.get(start).point, nodes.get(end).point, t);
      }
      const [cx, cy] = point;
      svg(markers, 'circle', { cx, cy, r: 11, class: `particle-dot-svg particle-${particle}` });
      svg(markers, 'text', { x: cx, y: cy, class: 'particle-letter' }, particleNames[particle]);
    });
  };
}

function drawSquare(diagram, square, byId, label, select) {
  diagram.replaceChildren();
  const buttons = new Map();
  if (!square) return buttons;

  const leftBottom = [53, 117];
  const rightBottom = [163, 117];
  const leftTop = [53, 7];
  const rightTop = [163, 7];
  svg(diagram, 'rect', { x: 53, y: 7, width: 110, height: 110, class: 'square-fill' });

  // Each pair of faces fixes one moving particle at its start or end.
  // The first particle varies horizontally and the second varies vertically.
  const sides = [
    [leftBottom, leftTop], [rightBottom, rightTop],
    [leftBottom, rightBottom], [leftTop, rightTop],
  ];
  square.faces.forEach((id, index) => {
    const edge = byId.get(id);
    const button = cellButton(diagram, edge, label(edge), () => select(edge));
    line(button, ...sides[index], 'cell-edge-target');
    line(button, ...sides[index], 'cell-edge');
    buttons.set(id, button);
  });
  for (const [cx, cy] of [leftBottom, rightBottom, leftTop, rightTop]) {
    svg(diagram, 'circle', { cx, cy, r: 3, class: 'cell-vertex' });
  }
  return buttons;
}

function fitSourceDrawing(vertices, points, { width, height, padding }) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs), right = Math.max(...xs);
  const bottom = Math.min(...ys), top = Math.max(...ys);
  const scale = Math.min((width - 2 * padding) / (right - left || 1), (height - 2 * padding) / (top - bottom || 1));
  return new Map(vertices.map((id, i) => [id, [
    width / 2 + (points[i][0] - (left + right) / 2) * scale,
    height / 2 - (points[i][1] - (bottom + top) / 2) * scale,
  ]]));
}

export function drawModel({ vertices: sourceVertices, edges: sourceEdges }, cells, sourceDrawing) {
  const diagram = document.getElementById('configuration-diagram');
  const source = document.getElementById('source-diagram');
  const description = document.getElementById('selected-cell');
  const sourceControls = document.getElementById('source-controls');
  const sourceStatus = document.getElementById('source-status');
  const sourceButtons = [...sourceControls.querySelectorAll('button')];
  const squarePicker = document.getElementById('square-picker');
  const squareDiagram = document.getElementById('square-diagram');
  const attachedSquares = document.getElementById('attached-squares');
  const squareLinks = document.getElementById('attached-square-links');
  diagram.replaceChildren();
  squareDiagram.replaceChildren();
  squareLinks.replaceChildren();

  const vertices = cells.filter(cell => cell.dimension === 0);
  const edges = cells.filter(cell => cell.dimension === 1);
  const squares = cells.filter(cell => cell.dimension === 2);
  const byId = new Map(cells.map(cell => [cell.id, cell]));
  const byFactors = new Map(cells.map(cell => [JSON.stringify(cell.factors), cell]));
  const endpoints = edges.map(cell => cell.faces);
  const { positions, depths, cycle } = layoutGraph(vertices.map(cell => cell.id), endpoints, modelSize);
  const { nodes, segments: overviewSegments } = drawingGeometry(positions, endpoints);
  const sourcePositions = sourceDrawing ? fitSourceDrawing(sourceVertices, sourceDrawing, sourceSize)
    : layoutGraph(sourceVertices, sourceEdges, sourceSize).positions;
  const sourceGeometry = drawingGeometry(sourcePositions, sourceEdges);
  const canDrag = Boolean(cycle && squares.length === 0);
  const layout = document.getElementById('model-diagrams');
  layout.classList.toggle('cycle-model', canDrag);
  layout.classList.toggle('empty-model', vertices.length === 0);
  document.getElementById('model-empty').hidden = vertices.length > 0;
  document.getElementById('model-modes').hidden = !canDrag;
  document.getElementById('square-inspector').hidden = squares.length === 0;
  squareDiagram.classList.add('no-square-selected');
  attachedSquares.hidden = true;

  const squareCofaces = new Map(edges.map(cell => [cell.id, []]));
  for (const square of squares) {
    for (const face of square.faces) squareCofaces.get(face).push(square);
  }

  const vertexName = id => /[–,()"]/.test(id) ? JSON.stringify(id) : id;
  const edgeName = id => sourceEdges[id].map(vertexName).join('–');
  const tuple = cell => '(' + cell.factors.map(([kind, value]) =>
    kind === 'v' ? vertexName(value) : edgeName(value)
  ).join(', ') + ')';
  const label = cell => `${cell.dimension}-cell ${tuple(cell)}`;
  const drawSource = createSourceDiagram(source, sourceEdges, sourceGeometry, vertexName, edgeName,
    vertices.length > 0 ? placeOnSource : undefined);
  squarePicker.replaceChildren(new Option('Choose a square', '', true, true));
  squarePicker.options[0].disabled = true;
  for (const square of squares) squarePicker.add(new Option(tuple(square), square.id));
  squarePicker.onchange = () => select(byId.get(Number(squarePicker.value)));

  const squareFill = svg(diagram, 'polygon', { class: 'selected-square-fill', 'aria-hidden': true });
  const cellLayer = svg(diagram, 'g', {});
  const overviewButtons = new Map();
  let localButtons = new Map();
  let selected;
  let placements = [];
  let activeParticle = 0;
  let activeSquare;
  let spatial;
  let in3D = false;
  let closed = false;

  sourceControls.hidden = vertices.length === 0;
  sourceStatus.textContent = '';
  sourceButtons.forEach((button, particle) => {
    button.setAttribute('aria-pressed', particle === activeParticle);
    button.onclick = () => {
      activeParticle = particle;
      sourceButtons.forEach((item, index) => item.setAttribute('aria-pressed', index === particle));
    };
  });

  function showSource(nextPlacements) {
    placements = nextPlacements;
    drawSource(placements);
    if (drag?.active) sourceStatus.textContent = '';
    description.textContent = placements.map(({ vertex, edge }, particle) => {
      const placement = vertex === undefined ? `on ${edgeName(edge)}` : `at ${vertexName(vertex)}`;
      return `${particleNames[particle]} ${placement}`;
    }).join(' · ');
  }

  function showInspection() {
    if (!selected) return;
    sourceStatus.textContent = `Selected ${label(selected)}.`;
    showSource(selected.factors.map(([kind, value]) =>
      kind === 'v' ? { vertex: value } : { edge: value }));
  }

  function placeOnSource(factor) {
    const factors = placements.map(({ vertex, edge }) => vertex === undefined ? ['e', edge] : ['v', vertex]);
    factors[activeParticle] = factor;
    if (drag?.active) inspectButton.click();
    const cell = byFactors.get(JSON.stringify(factors));
    select(cell);
    if (!cell) {
      showSource(factors.map(([kind, value]) => kind === 'v' ? { vertex: value } : { edge: value }));
      sourceStatus.textContent = 'No Abrams cell. Choose locations that do not share a vertex, including the endpoints of any selected edge.';
    }
  }

  function highlightFaces(cell, highlighted) {
    for (const id of cell?.faces ?? []) {
      overviewButtons.get(id).classList.toggle('cell-face', highlighted);
    }
  }

  function select(cell) {
    if (drag?.active) return;
    overviewButtons.get(selected?.id)?.setAttribute('aria-pressed', false);
    highlightFaces(selected, false);
    highlightFaces(activeSquare, false);
    selected = cell;
    overviewButtons.get(cell?.id)?.setAttribute('aria-pressed', true);

    // Keep a square open while the user inspects one of its own edges.
    const square = cell?.dimension === 2 ? cell : activeSquare?.faces.includes(cell?.id) ? activeSquare : undefined;
    if (square !== activeSquare) {
      activeSquare = square;
      if (square) {
        // The first two faces form opposite sides with the same orientation.
        const [left, right] = square.faces.slice(0, 2).map(id => byId.get(id).faces);
        const corners = [left[0], right[0], right[1], left[1]];
        squareFill.setAttribute('points', corners.map(id => positions.get(id).join(',')).join(' '));
      } else {
        squareFill.removeAttribute('points');
      }
      squarePicker.value = square?.id ?? '';
      squareDiagram.classList.toggle('no-square-selected', !square);
      localButtons = drawSquare(squareDiagram, square, byId, label, select);
    }
    for (const [id, button] of localButtons) button.setAttribute('aria-pressed', id === cell?.id);
    highlightFaces(selected, true);
    highlightFaces(activeSquare, true);

    const cofaces = squareCofaces.get(cell?.id) ?? [];
    attachedSquares.hidden = cofaces.length === 0;
    squareLinks.replaceChildren();
    for (const coface of cofaces) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary-button';
      button.textContent = tuple(coface);
      button.addEventListener('click', () => {
        select(coface);
        squarePicker.focus();
      });
      squareLinks.append(button);
    }

    spatial?.highlight(selected, activeSquare);
    dragButton.disabled = !cell;
    if (cell) {
      drag?.startFrom(cell);
      showInspection();
    }
  }

  // The endpoints are recorded faces. Drawing coordinates do not add attachments.
  edges.forEach((cell, index) => {
    const button = cellButton(cellLayer, cell, label(cell), () => select(cell));
    for (const [start, end] of overviewSegments[index]) {
      line(button, start, end, 'cell-edge-target');
      line(button, start, end, 'cell-edge');
    }
    overviewButtons.set(cell.id, button);
  });

  for (const cell of vertices) {
    const { point: [cx, cy], hitRadius } = nodes.get(cell.id);
    const outline = Math.min(10, hitRadius);
    const button = cellButton(cellLayer, cell, label(cell), () => select(cell));
    button.classList.add('vertex-button');
    svg(button, 'circle', { cx, cy, r: hitRadius, class: 'cell-vertex-target' });
    svg(button, 'rect', {
      x: cx - outline, y: cy - outline, width: 2 * outline, height: 2 * outline,
      rx: outline / 2, class: 'cell-outline',
    });
    svg(button, 'circle', { cx, cy, r: Math.min(5, hitRadius * 0.75), class: 'cell-vertex' });

    const x = cycle ? 220 + (cx - 220) * 193 / 155 : cx;
    const y = cycle ? 220 + (cy - 220) * 201 / 155 : cy + 17;
    const style = vertices.length > 16 ? 'cell-label selected-only' : 'cell-label';
    // The label sits outside the focusable group, whose bounds cover the dot.
    const text = svg(cellLayer, 'text', { x, y, class: style, 'aria-hidden': true }, tuple(cell));
    text.addEventListener('click', () => select(cell));
    overviewButtons.set(cell.id, button);
  }

  const inspectButton = document.getElementById('inspect-model');
  const dragButton = document.getElementById('drag-model');
  // A previous generated model may have installed diagram-wide drag handlers.
  inspectButton.onclick = dragButton.onclick = null;
  diagram.onpointerdown = diagram.onpointermove = diagram.onpointerup = null;
  diagram.onpointercancel = diagram.onlostpointercapture = null;
  diagram.classList.remove('dragging', 'drag-mode');
  description.setAttribute('aria-live', 'polite');

  const drag = canDrag ? enableCycleDrag() : undefined;
  if (vertices.length > 0) select(vertices[0]);
  else showSource([]);

  const flatButton = document.getElementById('view-flat');
  const spatialButton = document.getElementById('view-spatial');
  const viewport = document.getElementById('spatial-viewport');
  const scene = document.getElementById('spatial-scene');
  const cameraError = document.getElementById('camera-error');
  document.getElementById('model-dimension').hidden = vertices.length === 0;
  cameraError.hidden = true;

  function setView(enabled) {
    if (drag?.active) inspectButton.click();
    in3D = enabled;
    viewport.hidden = !enabled;
    flatButton.setAttribute('aria-pressed', !enabled);
    spatialButton.setAttribute('aria-pressed', enabled);
    layout.classList.toggle('spatial-model', enabled);
    layout.classList.toggle('cycle-model', canDrag && !enabled);
    document.getElementById('model-modes').hidden = !canDrag || enabled;
  }
  setView(false);
  flatButton.onclick = () => setView(false);
  spatialButton.onclick = async () => {
    setView(true);
    cameraError.hidden = true;
    try {
      const { createModel3D } = await import('./model-3d.mjs');
      if (closed || !in3D) return;
      if (!spatial) {
        const canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        canvas.setAttribute('aria-label', '3D model. Arrow keys rotate, plus and minus zoom, Home resets the view.');
        canvas.setAttribute('aria-describedby', 'camera-help');
        scene.replaceChildren(canvas);
        spatial = createModel3D(canvas, vertices, edges, { nodes, depths, frame: modelSize }, select);
      }
      spatial.reset();
      spatial.highlight(selected, activeSquare);
      scene.firstChild.focus({ preventScroll: true });
    } catch (error) {
      if (closed || !in3D) return;
      console.error(error);
      setView(false);
      cameraError.textContent = 'The 3D view could not start. Check that WebGL is enabled in your browser.';
      cameraError.hidden = false;
    }
  };
  document.getElementById('zoom-in').onclick = () => spatial?.zoom(1.25);
  document.getElementById('zoom-out').onclick = () => spatial?.zoom(0.8);
  document.getElementById('reset-camera').onclick = () => spatial?.reset();

  return () => {
    closed = true;
    spatial?.dispose();
    scene.replaceChildren();
  };

  function enableCycleDrag() {
    const byEndpoints = new Map(edges.map(cell => [cell.faces.slice().sort().join(','), cell]));
    const segments = cycle.map((id, index) => {
      const next = cycle[(index + 1) % cycle.length];
      return {
        cell: byEndpoints.get([id, next].sort().join(',')),
        from: byId.get(id),
        to: byId.get(next),
        start: positions.get(id),
        end: positions.get(next),
      };
    });
    return bindCycleDrag({
      diagram, cellLayer, buttons: overviewButtons, segments, sourceEdges,
      description, inspectButton, dragButton, showSource, showInspection,
    });
  }
}

function bindCycleDrag({
  diagram, cellLayer, buttons, segments, sourceEdges,
  description, inspectButton, dragButton, showSource, showInspection,
}) {
  let location;
  let dragMode = false;
  let dragPointer = null;
  const marker = svg(diagram, 'circle', {
    class: 'configuration-marker',
    r: 13,
    role: 'slider',
    'aria-label': 'Configuration marker',
    'aria-orientation': 'horizontal',
    'aria-valuemin': 0,
    'aria-valuemax': segments.length,
    tabindex: 0,
  });

  function moveMarker(next) {
    location = next;
    const { index, t } = location;
    const segment = segments[index];
    const [x, y] = pointAlong(segment.start, segment.end, t);
    marker.setAttribute('cx', x);
    marker.setAttribute('cy', y);
    marker.setAttribute('aria-valuenow', index + t);
    const positions = configurationAt(segment, sourceEdges, t);
    showSource(positions);
    const moving = positions.findIndex(position => position.edge !== undefined);
    const detail = moving === -1 ? '' : `, ${Math.round(positions[moving].t * 100)} percent along the edge`;
    marker.setAttribute('aria-valuetext', description.textContent + detail);
  }

  function stopDragging(event) {
    if (event.pointerId !== dragPointer) return;
    dragPointer = null;
    diagram.classList.remove('dragging');
  }

  function setMode(enabled) {
    dragMode = enabled;
    inspectButton.setAttribute('aria-pressed', !enabled);
    dragButton.setAttribute('aria-pressed', enabled);
    diagram.classList.toggle('drag-mode', enabled);
    // Hidden from assistive technology in Drag mode, but still pointer targets.
    cellLayer.setAttribute('aria-hidden', enabled);
    for (const button of buttons.values()) button.setAttribute('tabindex', enabled ? -1 : 0);
    description.setAttribute('aria-live', enabled ? 'off' : 'polite');

    if (enabled) {
      moveMarker(location);
    } else {
      if (dragPointer !== null && diagram.hasPointerCapture(dragPointer)) {
        diagram.releasePointerCapture(dragPointer);
      }
      dragPointer = null;
      diagram.classList.remove('dragging');
      showInspection();
    }
  }

  function followPointer(event) {
    const screenToDiagram = diagram.getScreenCTM().inverse();
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(screenToDiagram);
    moveMarker(closestPointOnCycle([x, y], segments));
  }

  // These handlers belong to the current model and are replaced on regeneration.
  inspectButton.onclick = () => setMode(false);
  dragButton.onclick = () => setMode(true);
  diagram.onpointerdown = event => {
    if (!dragMode || dragPointer !== null || event.button !== 0) return;
    if (!event.target.closest('.cell-button, .cell-label, .configuration-marker')) return;
    dragPointer = event.pointerId;
    diagram.setPointerCapture(dragPointer);
    diagram.classList.add('dragging');
    marker.focus({ preventScroll: true });
    if (event.target !== marker) followPointer(event);
  };
  diagram.onpointermove = event => {
    if (event.pointerId === dragPointer) followPointer(event);
  };
  diagram.onpointerup = stopDragging;
  diagram.onpointercancel = stopDragging;
  diagram.onlostpointercapture = stopDragging;

  marker.addEventListener('keydown', event => {
    const steps = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1 };
    let position = location.index + location.t;
    if (event.key === 'Home') position = 0;
    else if (event.key === 'End') position = segments.length;
    else if (event.key in steps) position = Math.round(10 * (position + steps[event.key])) / 10;
    else return;
    event.preventDefault();
    position = Math.min(segments.length, Math.max(0, position));
    const index = Math.min(segments.length - 1, Math.floor(position));
    moveMarker({ index, t: position - index });
  });

  inspectButton.setAttribute('aria-pressed', true);
  dragButton.setAttribute('aria-pressed', false);

  return {
    get active() { return dragMode; },
    startFrom(cell) {
      // Start at the inspected vertex, or halfway along the inspected edge.
      location = cell.dimension === 0
        ? { index: segments.findIndex(segment => segment.from.id === cell.id), t: 0 }
        : { index: segments.findIndex(segment => segment.cell.id === cell.id), t: 0.5 };
    },
  };
}
