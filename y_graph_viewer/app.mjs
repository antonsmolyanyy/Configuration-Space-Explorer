import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { createGraphBuilder } from './graph-builder.mjs?v=4';
import { graphPresets } from './graph-presets.mjs';
import { graphFragment, readGraphFragment, viewerInput } from './graph-transfer.mjs';
import { advanceGraphSegment, createViewerGraph, graphDistance, initialParticles, planGraphRoute } from './viewer-graph.mjs';
import {
  PARTICLE_RADIUS, MAX_CAMERA_TILT, coordinateLabels, displayPositions, formatCoordinate, spreadScreenPoints,
} from './visual-clearance.mjs';

const $ = id => document.getElementById(id);
const MIN_PARTICLES = 2;
const MAX_PARTICLES = 4;
const presetPositions = {
  interval: [[-1.03, 0, 0], [1.03, 0, 0]],
  circle: [[0, .84, 0], [-.88, -.62, 0], [.88, -.62, 0]],
  lollipop: [[-.48, .84, 0], [-1.03, -.55, 0], [.28, -.37, 0], [1.22, -.37, 0]],
  star4: [[0, 0, 0], [-.68, .68, 0], [.68, .68, 0], [.68, -.68, 0], [-.68, -.68, 0]],
  star5: [[0, 0, 0], [0, .94, 0], [.90, .29, 0], [.55, -.76, 0], [-.55, -.76, 0], [-.90, .29, 0]],
  double: [[-.40, 0, 0], [.40, 0, 0], [-.89, .78, 0], [-1.30, 0, 0], [-.89, -.78, 0], [.89, .78, 0], [1.30, 0, 0], [.89, -.78, 0]],
};

async function main() {
  const response = await fetch('./graph.json');
  if (!response.ok) throw new Error(`Could not load graph.json (${response.status}).`);
  const yModel = await response.json();
  const yOptions = {
    positions: new Map(yModel.vertices.map(vertex => [vertex.id, vertex.position])),
    preferredStarts: yModel.particles,
  };
  const host = $('scene');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  host.appendChild(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1.5, 1.5, 1.1, -1.1, .01, 100);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.minZoom = .65;
  orbit.maxZoom = 3;
  orbit.minPolarAngle = Math.PI / 2 - MAX_CAMERA_TILT;
  orbit.maxPolarAngle = Math.PI / 2 + MAX_CAMERA_TILT;
  orbit.minAzimuthAngle = -MAX_CAMERA_TILT;
  orbit.maxAzimuthAngle = MAX_CAMERA_TILT;
  scene.add(new THREE.AmbientLight(0xffffff, 2.1));
  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(-2, 3, 6);
  scene.add(light);

  let graphKey, graph, graphSource, initial, particles, vertexMap, bounds;
  let graphGroup, particleMeshes = [], overlays = [], particleOverlays = [], tabs = [];
  let selected = 0, motion = null, demoStep = 0, paused = false, dragPointer = null;
  let preciseDirty = false, customDraftEdited = false;

  const presets = $('graph-preset');
  presets.replaceChildren(...Object.entries(graphPresets).map(([key, preset]) => new Option(preset.name, key)),
    new Option('Custom graph…', 'custom'));
  const customEditor = $('custom-editor');
  let draftPositions, textNeedsDrawing = false, draftPending = false;
  const builder = createGraphBuilder($('graph-board'), source => {
    writeDraft(source);
    customDraftEdited = true;
    draftPending = true;
  });
  const countsLink = $('viewer-counts-link');

  function status(message, blocked = false) {
    if ($('status-text').textContent !== message) $('status-text').textContent = message;
    $('status').classList.toggle('blocked', blocked);
  }

  function editorError(message = '') {
    $('custom-status').textContent = message;
    $('custom-status').hidden = !message;
  }

  function writeDraft(source) {
    $('custom-vertices').value = source.vertices;
    $('custom-edges').value = source.edges;
    draftPositions = source.positions;
    textNeedsDrawing = false;
    editorError();
  }

  function readDraft() {
    return {
      name: 'Custom graph', vertices: $('custom-vertices').value, edges: $('custom-edges').value,
      positions: textNeedsDrawing ? undefined : draftPositions,
    };
  }

  function copyGraph() {
    const drawing = builder.load(graph);
    writeDraft({ ...graphSource, positions: drawing.positions });
    customDraftEdited = false;
    draftPending = false;
  }

  function showEditorMode(draw) {
    if (draw && textNeedsDrawing) {
      const source = readDraft();
      try {
        const hasGraph = source.vertices.trim() || source.edges.trim();
        draftPositions = builder.load(hasGraph ? createViewerGraph(source) : undefined).positions;
        textNeedsDrawing = false;
      } catch (error) {
        editorError(error.message);
        return;
      }
    }
    $('graph-builder').hidden = !draw;
    $('graph-text-fields').hidden = draw;
    $('draw-graph').setAttribute('aria-pressed', String(draw));
    $('type-graph').setAttribute('aria-pressed', String(!draw));
    editorError();
  }

  function fitCamera() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    const aspect = width / height;
    const halfHeight = Math.max(.65, bounds.height / 2 + .28, (bounds.width / 2 + .25) / aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
  }

  function resetCamera() {
    const damping = orbit.enableDamping;
    orbit.enableDamping = false;
    // Clear movement still queued from the previous pointer gesture.
    orbit.update();
    camera.position.set(bounds.center.x, bounds.center.y, 5);
    orbit.target.copy(bounds.center);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    orbit.update();
    orbit.enableDamping = damping;
  }

  function label(text, position, particle) {
    const element = document.createElement(particle ? 'button' : 'span');
    element.textContent = text;
    element.className = 'graph-label';
    if (particle) {
      element.type = 'button';
      element.classList.add('particle-label');
      element.style.setProperty('--particle-color', particle.color);
      element.setAttribute('aria-label', `Select particle ${text}`);
    } else {
      element.setAttribute('aria-hidden', 'true');
    }
    host.appendChild(element);
    const overlay = { element, position };
    overlays.push(overlay);
    return overlay;
  }

  function world(point) {
    if (point.vertex !== undefined) return vertexMap.get(point.vertex).clone();
    const edge = graph.edgeMap.get(point.edge);
    return vertexMap.get(edge.source).clone().lerp(vertexMap.get(edge.target), point.t);
  }

  function buildScene() {
    if (graphGroup) {
      scene.remove(graphGroup);
      graphGroup.traverse(object => {
        object.geometry?.dispose();
        object.material?.dispose();
      });
      overlays.forEach(({ element }) => element.remove());
    }
    overlays = [];
    particleOverlays = [];
    graphGroup = new THREE.Group();
    scene.add(graphGroup);
    vertexMap = new Map(graph.vertices.map(vertex => [vertex.id, new THREE.Vector3(...vertex.position)]));
    const box = new THREE.Box3().setFromPoints([...vertexMap.values()]);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    bounds = { width: size.x, height: size.y, center };
    const halfGrid = Math.max(2.5, size.x / 2 + 1, size.y / 2 + 1);
    const step = Math.max(.12, halfGrid / 23);
    const dots = [];
    for (let x = -halfGrid; x <= halfGrid; x += step) {
      for (let y = -halfGrid; y <= halfGrid; y += step) dots.push(x + center.x, y + center.y, -.10);
    }
    const dotGeometry = new THREE.BufferGeometry();
    dotGeometry.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
    graphGroup.add(new THREE.Points(dotGeometry, new THREE.PointsMaterial({ color: 0xa9b8a1, size: .006, transparent: true, opacity: .4 })));

    for (const edge of graph.edges) {
      const a = vertexMap.get(edge.source);
      const b = vertexMap.get(edge.target);
      const direction = b.clone().sub(a);
      const cylinder = new THREE.Mesh(
        new THREE.CylinderGeometry(.012, .012, direction.length(), 12),
        new THREE.MeshStandardMaterial({ color: 0x6c826b, roughness: .85 }),
      );
      cylinder.position.copy(a).addScaledVector(direction, .5);
      cylinder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      graphGroup.add(cylinder);
    }

    for (const vertex of graph.vertices) {
      const position = vertexMap.get(vertex.id);
      const neighbors = graph.adjacency.get(vertex.id);
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(neighbors.length > 1 ? .025 : .022, 16, 10),
        new THREE.MeshStandardMaterial({ color: 0x61785f }));
      mesh.position.copy(position);
      graphGroup.add(mesh);
      const offset = new THREE.Vector3(-.8, .6, 0);
      if (neighbors.length === 1) offset.copy(position).sub(vertexMap.get(neighbors[0].vertex)).normalize();
      else if (neighbors.length === 2) {
        const [a, b] = neighbors.map(neighbor => position.clone().sub(vertexMap.get(neighbor.vertex)).normalize());
        if (a.add(b).lengthSq() > .01) offset.copy(a.normalize());
      }
      const anchor = position.clone().addScaledVector(offset, .12);
      label(vertex.id, () => anchor);
    }

    particleMeshes = particles.map((particle, index) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(PARTICLE_RADIUS, 28, 18),
        new THREE.MeshStandardMaterial({ color: particle.color, roughness: .43 }));
      mesh.userData.particle = index;
      graphGroup.add(mesh);
      const overlay = label(particle.id, () => mesh.position, particle);
      overlay.element.addEventListener('click', () => select(index));
      particleOverlays.push(overlay);
      return mesh;
    });
    fitCamera();
    resetCamera();
  }

  function buildControls() {
    const entries = graph.edges.map(edge => new Option(edge.label, edge.id));
    $('arm').replaceChildren(...entries);
    $('graph-title').textContent = graph.name;
    $('graph-size').textContent = `${graph.vertices.length} vertices · ${graph.edges.length} ${graph.edges.length === 1 ? 'edge' : 'edges'}`;
    $('particle-count').value = String(particles.length);
    $('remove-particle').disabled = particles.length === MIN_PARTICLES;
    $('add-particle').disabled = particles.length === MAX_PARTICLES;
    $('particle-count-label').textContent = `LABELED · ${particles.length}`;
    $('exchange-demo').hidden = graphKey !== 'y' || particles.length !== 2;
    $('view-hint').textContent = graph.edges.length
      ? 'Drag a particle or click an edge to move the selected particle.'
      : 'This graph contains only isolated vertices.';
    tabs = particles.map((particle, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `select-${particle.id}`;
      button.className = 'particle-tab';
      button.style.setProperty('--particle-color', particle.color);
      const dot = document.createElement('span');
      dot.className = 'particle-dot';
      dot.textContent = particle.id;
      dot.setAttribute('aria-hidden', 'true');
      const title = document.createElement('span');
      const summary = document.createElement('small');
      title.append(`Particle ${particle.id}`, summary);
      button.append(dot, title);
      button.addEventListener('click', () => select(index));
      return { button, summary };
    });
    $('particle-tabs').replaceChildren(...tabs.map(tab => tab.button));
  }

  function showGraph(source, key, count) {
    const positions = presetPositions[key];
    const options = key === 'y' ? yOptions : {
      positions: positions ? new Map(source.vertices.split(' ').map((vertex, i) => [vertex, positions[i]])) : source.positions,
    };
    const nextGraph = createViewerGraph(source, options);
    const startingPositions = initialParticles(nextGraph, count);
    graphKey = key;
    graph = nextGraph;
    graphSource = source;
    initial = startingPositions;
    particles = structuredClone(initial);
    presets.value = key;
    $('custom-summary').textContent = key === 'custom' ? 'Edit custom graph' : 'Build a custom graph';
    cancelMotion();
    selected = 0;
    preciseDirty = false;
    buildControls();
    buildScene();
    selectionStatus();
    refresh();
    const fragment = graphFragment(graph, key, count);
    countsLink.href = `counts.html${fragment}`;
    $('graph-counts-link').href = countsLink.href;
    $('graph-model-link').href = `counts.html?view=model${fragment}`;
    $('graph-model-note').hidden = count === MIN_PARTICLES;
    if (key !== 'y' || count !== MIN_PARTICLES || location.hash.startsWith('#graph=')) {
      history.replaceState(history.state, '', fragment);
    }
  }

  function selectionStatus() {
    const particle = particles[selected];
    status(particle.vertex !== undefined ? `Particle ${particle.id} is on isolated vertex ${particle.vertex}.` :
      `Choose a destination for particle ${particle.id}.`);
  }

  function select(index) {
    if (selected !== index) preciseDirty = false;
    selected = index;
    if (!motion) selectionStatus();
    refresh();
  }

  function refresh() {
    const labels = coordinateLabels(...particles);
    let minimumDistance = Infinity;
    particles.forEach((point, i) => {
      const tab = tabs[i];
      const edge = graph.edgeMap.get(point.edge);
      const vertex = point.vertex ?? (point.t === 0 ? edge.source : point.t === 1 ? edge.target : null);
      const summary = vertex !== null ? `At ${vertex}` : `${edge.label} · ${labels[i]}`;
      if (tab.summary.textContent !== summary) tab.summary.textContent = summary;
      tab.summary.title = point.t === undefined ? summary : `Coordinate t = ${point.t.toString()}`;
      tab.button.classList.toggle('selected', selected === i);
      tab.button.setAttribute('aria-pressed', String(selected === i));
      particleOverlays[i].element.classList.toggle('active', selected === i);
      particleOverlays[i].element.setAttribute('aria-pressed', String(selected === i));
      for (let j = 0; j < i; j++) minimumDistance = Math.min(minimumDistance, graphDistance(graph, particles[j], point));
    });
    const point = particles[selected];
    const edge = graph.edgeMap.get(motion?.index === selected ? motion.goal.edge : point.edge);
    $('position-control').hidden = !edge;
    $('precise-entry').hidden = !edge;
    if (edge) {
      $('arm').value = edge.id;
      $('edge-start').textContent = `0 · ${edge.source}`;
      $('edge-end').textContent = `1 · ${edge.target}`;
      if (document.activeElement !== $('position')) $('position').value = point.t;
      $('position-value').textContent = labels[selected];
      if (!preciseDirty && document.activeElement !== $('exact-position')) $('exact-position').value = point.t.toString();
    }
    $('distance-label').textContent = particles.length === 2 ? 'Graph distance dΓ(A, B)' : 'Closest pair distance';
    $('separation-value').textContent = minimumDistance === Infinity ? '∞' : formatCoordinate(minimumDistance);
    $('pause').disabled = motion === null;
    $('pause').textContent = paused ? 'Resume' : 'Pause';
    $('exchange').lastChild.textContent = demoStep ? ' Restart exchange' : ' Watch an exchange';
  }

  function cancelMotion() {
    motion = null;
    demoStep = 0;
    paused = false;
  }

  function resetPositions() {
    cancelMotion();
    particles = structuredClone(initial);
    selected = 0;
    preciseDirty = false;
    if (particles[selected].vertex !== undefined) selectionStatus();
    else status('Positions reset. Choose a particle and a destination.');
    refresh();
  }

  function startMove(index, goal) {
    const point = particles[index];
    const obstacles = particles.filter((_, i) => i !== index);
    const path = planGraphRoute(graph, point, goal, obstacles);
    paused = false;
    if (path?.length) {
      motion = { index, goal, path, obstacles };
      status(`Moving particle ${point.id}.`);
    } else {
      motion = null;
      status(path ? `Particle ${point.id} is already there.` : `No path connects particle ${point.id} to that destination.`, !path);
    }
    refresh();
  }

  function manualMove(goal) {
    cancelMotion();
    preciseDirty = false;
    startMove(selected, goal);
  }

  const demoMoves = [
    { index: 0, goal: { edge: 'e3', t: .82 }, message: 'A takes the spare arm c.' },
    { index: 1, goal: { edge: 'e1', t: .82 }, message: 'B moves through the center to arm a.' },
    { index: 0, goal: { edge: 'e2', t: .82 }, message: 'A moves through the center to arm b.' },
  ];

  function playDemoStep() {
    const { index, goal, message } = demoMoves[demoStep - 1];
    startMove(index, goal);
    status(`${demoStep} / ${demoMoves.length} · ${message}`);
  }

  presets.addEventListener('change', () => {
    const key = presets.value;
    if (key === 'custom') {
      presets.value = graphKey;
      customEditor.open = true;
      ($('graph-builder').hidden ? $('type-graph') : $('draw-graph')).focus();
      return;
    }
    showGraph(graphPresets[key], key, particles.length);
    customEditor.open = false;
    if (!customDraftEdited) copyGraph();
  });
  function stepParticleCount(amount) {
    try {
      showGraph(graphSource, graphKey, particles.length + amount);
    } catch (error) {
      status(error.message, true);
    }
  }
  $('remove-particle').addEventListener('click', () => stepParticleCount(-1));
  $('add-particle').addEventListener('click', () => stepParticleCount(1));
  $('copy-graph').addEventListener('click', copyGraph);
  $('draw-graph').addEventListener('click', () => showEditorMode(true));
  $('type-graph').addEventListener('click', () => showEditorMode(false));
  $('graph-text-fields').addEventListener('input', () => {
    customDraftEdited = true;
    textNeedsDrawing = true;
    draftPending = true;
    editorError();
  });
  function countDraft() {
    try {
      const source = readDraft();
      const draft = createViewerGraph(source, { positions: source.positions });
      const fragment = graphFragment(draft, 'custom', particles.length);
      history.replaceState(history.state, '', fragment);
      location.assign(`counts.html${fragment}`);
    } catch (error) {
      editorError(error.message);
    }
  }
  $('count-draft').addEventListener('click', countDraft);
  countsLink.addEventListener('click', event => {
    if (!customEditor.open || !draftPending || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    countDraft();
  });
  $('custom-form').addEventListener('submit', event => {
    event.preventDefault();
    const source = readDraft();
    try {
      showGraph(source, 'custom', particles.length);
      draftPending = false;
      editorError();
      customEditor.open = false;
      $('custom-summary').focus();
    } catch (error) {
      editorError(error.message);
    }
  });
  $('arm').addEventListener('change', event => manualMove({ edge: event.target.value, t: particles[selected].t }));
  $('position').addEventListener('input', event => manualMove({ edge: $('arm').value, t: event.target.valueAsNumber }));
  $('position').addEventListener('blur', refresh);
  $('exact-position').addEventListener('input', () => { preciseDirty = true; });
  $('precise-form').addEventListener('submit', event => {
    event.preventDefault();
    const t = $('exact-position').valueAsNumber;
    if (!Number.isFinite(t) || t < 0 || t > 1) {
      status('Enter a coordinate between 0 and 1.', true);
      return;
    }
    manualMove({ edge: $('arm').value, t });
  });
  $('reset').addEventListener('click', resetPositions);
  $('graph-reset').addEventListener('click', () => {
    resetCamera();
    resetPositions();
  });
  $('pause').addEventListener('click', () => {
    paused = !paused;
    status(paused ? 'Paused. The particles stay where they are.' : 'Motion resumed.');
    refresh();
  });
  $('exchange').addEventListener('click', () => {
    resetPositions();
    demoStep = 1;
    playDemoStep();
  });

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const graphPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const pixelsPerWorld = () => host.clientHeight * camera.zoom / (camera.top - camera.bottom);

  function aim(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
    raycaster.setFromCamera(pointer, camera);
  }

  function nearestPoint() {
    const point = raycaster.ray.intersectPlane(graphPlane, new THREE.Vector3());
    if (!point) return null;
    let best = null;
    for (const { id, source, target } of graph.edges) {
      const a = vertexMap.get(source);
      const b = vertexMap.get(target);
      const direction = b.clone().sub(a);
      const t = THREE.MathUtils.clamp(point.clone().sub(a).dot(direction) / direction.lengthSq(), 0, 1);
      const distance = point.distanceTo(a.clone().lerp(b, t));
      const continuousPick = best && Math.abs(distance - best.distance) < .00001 && particles[selected].edge === id;
      if (!best || distance < best.distance || continuousPick) best = { goal: { edge: id, t }, distance };
    }
    return best;
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    aim(event);
    const hit = raycaster.intersectObjects(particleMeshes)[0];
    const point = nearestPoint();
    if (hit) {
      cancelMotion();
      select(hit.object.userData.particle);
      orbit.enabled = false;
      if (particles[selected].edge !== undefined) dragPointer = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      status(particles[selected].edge === undefined ? `Particle ${particles[selected].id} is on an isolated vertex.` :
        `Drag particle ${particles[selected].id} along the graph.`);
    } else if (point && point.distance * pixelsPerWorld() < 14) {
      orbit.enabled = false;
      canvas.setPointerCapture(event.pointerId);
      manualMove(point.goal);
    }
  }, true);
  canvas.addEventListener('pointermove', event => {
    if (dragPointer !== event.pointerId) return;
    aim(event);
    const point = nearestPoint();
    if (point) manualMove(point.goal);
  });
  function release(event) {
    if (!event.isPrimary) return;
    dragPointer = null;
    orbit.enabled = true;
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);

  function project(position) {
    const p = position.clone().project(camera);
    return { x: (p.x + 1) * host.clientWidth / 2, y: (1 - p.y) * host.clientHeight / 2 };
  }

  function drawParticles() {
    const scale = pixelsPerWorld();
    if (!scale) return;
    const minimumGap = 2 * PARTICLE_RADIUS * scale + .5;
    const raised = point => world(point).add(new THREE.Vector3(0, 0, .025));
    if (graphKey === 'y' && particles.length === 2) {
      const origin = project(raised({ edge: 'e1', t: 0 }));
      const arms = Object.fromEntries(graph.edges.map(({ id }) => {
        const end = project(raised({ edge: id, t: 1 }));
        return [id, [end.x - origin.x, end.y - origin.y]];
      }));
      const displayed = displayPositions(...particles, arms, minimumGap);
      particleMeshes.forEach((mesh, index) => mesh.position.copy(raised(displayed[index])));
    } else {
      const positions = particles.map(raised);
      const exact = positions.map((position, i) => {
        const pixel = project(position);
        const { edge, t } = particles[i];
        if (!edge || !particles.some((other, j) => j !== i && other.edge === edge)) return pixel;
        const start = project(raised({ edge, t: 0 }));
        const end = project(raised({ edge, t: 1 }));
        const length = Math.hypot(end.x - start.x, end.y - start.y);
        return { ...pixel, edge, t, axis: { x: (end.x - start.x) / length, y: (end.y - start.y) / length } };
      });
      const spaced = spreadScreenPoints(exact, minimumGap);
      particleMeshes.forEach((mesh, i) => {
        const offset = new THREE.Vector3((spaced[i].x - exact[i].x) / scale, (exact[i].y - spaced[i].y) / scale, 0);
        mesh.position.copy(positions[i]).add(offset.applyQuaternion(camera.quaternion));
      });
    }
  }

  function placeLabels() {
    const badges = new Set(particleOverlays);
    function place(overlay, point) {
      overlay.element.style.left = `${point.x}px`;
      overlay.element.style.top = `${point.y}px`;
      overlay.element.style.visibility = point.x < 0 || point.y < 0 || point.x > host.clientWidth || point.y > host.clientHeight
        ? 'hidden' : 'visible';
    }
    for (const overlay of overlays) {
      if (!badges.has(overlay)) place(overlay, project(overlay.position()));
    }
    const positions = particleOverlays.map(overlay => {
      const point = project(overlay.position());
      const offset = Math.max(21, PARTICLE_RADIUS * pixelsPerWorld() + 17);
      point.y += point.y < offset + 5 ? offset : -offset;
      return point;
    });
    const separated = spreadScreenPoints(positions, 31);
    particleOverlays.forEach((overlay, i) => place(overlay, separated[i]));
  }

  function advance(dt) {
    const { index, path, obstacles } = motion;
    const result = advanceGraphSegment(graph, particles[index], path[0], obstacles, dt * (demoStep ? .58 : 1.6));
    Object.assign(particles[index], result.position);
    if (result.blocked) {
      cancelMotion();
      status('Collision blocked. The particles are still at distinct positions.', true);
    } else if (result.arrived) {
      path.shift();
      if (!path.length) {
        motion = null;
        if (demoStep && demoStep < demoMoves.length) {
          demoStep++;
          playDemoStep();
        } else {
          status(demoStep ? 'Exchange complete. A and B swapped places without colliding.' : `Particle ${particles[index].id} arrived.`);
          demoStep = 0;
        }
      }
    }
    refresh();
  }

  try {
    const snapshot = readGraphFragment(location.hash);
    const { source, key, n } = snapshot ? viewerInput(snapshot) : { source: graphPresets.y, key: 'y', n: MIN_PARTICLES };
    showGraph(source, key, n);
  } catch (error) {
    showGraph(graphPresets.y, 'y', MIN_PARTICLES);
    status(error.message, true);
  }
  copyGraph();
  new ResizeObserver(fitCamera).observe(host);
  $('loading').remove();
  let previous = performance.now();
  renderer.setAnimationLoop(now => {
    const dt = Math.min((now - previous) / 1000, .05);
    previous = now;
    if (motion && !paused) advance(dt);
    orbit.update();
    camera.updateMatrixWorld();
    drawParticles();
    placeLabels();
    renderer.render(scene, camera);
  });
}

main().catch(error => {
  console.error(error);
  const loading = $('loading');
  if (loading) loading.textContent = `Unable to start the viewer. ${error.message} Run python3 serve.py and open the printed local URL.`;
});
