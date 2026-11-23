const SVG_NS = 'http://www.w3.org/2000/svg';
const sourcePositions = {
  o: [108, 80],
  a: [45, 44],
  b: [171, 44],
  c: [108, 153],
};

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

function cellButton(parent, label, activate) {
  const button = svg(parent, 'g', {
    class: 'cell-button',
    tabindex: 0,
    role: 'button',
    'aria-label': label,
    'aria-pressed': false,
  });
  button.addEventListener('click', activate);
  button.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activate();
    }
  });
  return button;
}

function cycleOrder(vertices, edges) {
  const neighbors = new Map(vertices.map(({ id }) => [id, []]));
  for (const { faces: [first, second] } of edges) {
    neighbors.get(first).push(second);
    neighbors.get(second).push(first);
  }

  // Follow the actual attachments around the Y model's single cycle.
  const start = vertices[0].id;
  const order = [];
  let previous;
  let current = start;
  do {
    order.push(current);
    const next = neighbors.get(current).find(neighbor => neighbor !== previous);
    previous = current;
    current = next;
  } while (current !== start);
  return order;
}

function drawSource(diagram, sourceEdges, cell) {
  diagram.replaceChildren();
  const movingParticle = cell.factors.findIndex(([kind]) => kind === 'e');
  const movingEdge = cell.factors[movingParticle]?.[1];

  sourceEdges.forEach(([start, end], index) => {
    const style = index === movingEdge ? `source-arm particle-${movingParticle}` : 'source-arm';
    line(diagram, sourcePositions[start], sourcePositions[end], style);
  });

  for (const [vertex, [cx, cy]] of Object.entries(sourcePositions)) {
    const particle = cell.factors.findIndex(([kind, id]) => kind === 'v' && id === vertex);
    svg(diagram, 'circle', {
      cx, cy, r: particle === -1 ? 4 : 11,
      class: particle === -1 ? 'source-vertex' : `particle-dot-svg particle-${particle}`,
    });
    if (particle !== -1) {
      svg(diagram, 'text', { x: cx, y: cy, class: 'particle-letter' }, ['A', 'B'][particle]);
    }
    const [x, y] = vertex === 'o' ? [cx + 19, cy + 7] : [cx, cy + 22];
    svg(diagram, 'text', { x, y, class: 'source-label' }, vertex);
  }
}

export function drawModel(sourceEdges, cells) {
  const diagram = document.getElementById('configuration-diagram');
  const source = document.getElementById('source-diagram');
  const description = document.getElementById('selected-cell');
  diagram.replaceChildren();

  const vertices = cells.filter(cell => cell.dimension === 0);
  const edges = cells.filter(cell => cell.dimension === 1);
  const order = cycleOrder(vertices, edges);
  const angles = new Map(order.map((id, index) => [id, 2 * Math.PI * index / order.length]));
  const point = (id, radius) => {
    const angle = angles.get(id);
    return [220 + radius * Math.sin(angle), 220 - radius * Math.cos(angle)];
  };

  const buttons = new Map();
  let selected;

  function select(cell) {
    if (selected) {
      buttons.get(selected.id).setAttribute('aria-pressed', 'false');
      for (const id of selected.faces) buttons.get(id).classList.remove('cell-face');
    }
    buttons.get(cell.id).setAttribute('aria-pressed', 'true');
    for (const id of cell.faces) buttons.get(id).classList.add('cell-face');
    selected = cell;

    drawSource(source, sourceEdges, cell);
    description.textContent = cell.factors.map(([kind, value], particle) => {
      const placement = kind === 'v' ? `at ${value}` : `on ${sourceEdges[value].join('–')}`;
      return `${['A', 'B'][particle]} ${placement}`;
    }).join(' · ');
  }

  // Draw each cell once. An edge's face IDs give the two dots it joins.
  const tuple = cell => '(' + cell.factors.map(([kind, value]) =>
    kind === 'v' ? value : sourceEdges[value].join('–')
  ).join(', ') + ')';

  for (const cell of edges) {
    const button = cellButton(diagram, `1-cell ${tuple(cell)}`, () => select(cell));
    const [start, end] = cell.faces.map(id => point(id, 155));
    line(button, start, end, 'cell-edge-target');
    line(button, start, end, 'cell-edge');
    buttons.set(cell.id, button);
  }

  for (const cell of vertices) {
    const button = cellButton(diagram, `0-cell ${tuple(cell)}`, () => select(cell));
    const [cx, cy] = point(cell.id, 155);
    const [x, y] = point(cell.id, 187);
    svg(button, 'circle', { cx, cy, r: 12, class: 'cell-vertex-target' });
    svg(button, 'circle', { cx, cy, r: 5, class: 'cell-vertex' });
    svg(button, 'text', { x, y, class: 'cell-label' }, tuple(cell));
    buttons.set(cell.id, button);
  }

  select(vertices[0]);
}
