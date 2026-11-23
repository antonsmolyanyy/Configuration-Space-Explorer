// Sage owns the graph description; Three.js owns only its presentation.
// Each particle retains an edge ID and a continuous edge coordinate t.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { advanceSegment, assertDistinctPositions, pathTo } from './motion.mjs';
import { PARTICLE_RADIUS, MAX_CAMERA_TILT, displayPositions, coordinateLabels } from './visual-clearance.mjs';

const $ = id => document.getElementById(id);

async function main() {
  const response = await fetch('./graph.json');
  if (!response.ok) throw new Error(`Could not load graph.json (${response.status})`);
  const model = await response.json();
  const vertexMap = new Map(model.vertices.map(v => [v.id, new THREE.Vector3(...v.position)]));
  const edgeMap = new Map(model.edges.map(e => [e.id, e]));
  const particles = structuredClone(model.particles);
  assertDistinctPositions(...particles);
  const initial = structuredClone(model.particles);
  let selected = 0, motion = null, demo = false, paused = false, tasks = [], dragging = false;
  const host = $('scene');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1.5, 1.5, 1.1, -1.1, 0.01, 100);
  camera.position.set(0, -0.15, 5);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, -0.15, 0);
  orbit.enableDamping = true;
  orbit.minZoom = 0.65;
  orbit.maxZoom = 3;
  // Keep the graph nearly face-on for readability. Dot sizing is computed in
  // screen space and has no influence on mathematical motion.
  orbit.minPolarAngle = Math.PI / 2 - MAX_CAMERA_TILT;
  orbit.maxPolarAngle = Math.PI / 2 + MAX_CAMERA_TILT;
  orbit.minAzimuthAngle = -MAX_CAMERA_TILT;
  orbit.maxAzimuthAngle = MAX_CAMERA_TILT;
  orbit.update();
  orbit.saveState();
  scene.add(new THREE.AmbientLight(0xffffff, 2.1));
  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(-2, 3, 6);
  scene.add(light);

  // A faint dotted plane gives a spatial reference when rotating the camera.
  const dots = [];
  for (let x = -2.5; x <= 2.5; x += 0.12) {
    for (let y = -2.5; y <= 2.5; y += 0.12) dots.push(x, y, -0.10);
  }
  const dotGeometry = new THREE.BufferGeometry();
  dotGeometry.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
  scene.add(new THREE.Points(dotGeometry, new THREE.PointsMaterial({ color: 0xa9b8a1, size: 0.006, transparent: true, opacity: 0.4 })));

  const overlays = [];
  function label(text, className, position) {
    const element = document.createElement(className.includes('particle') ? 'button' : 'span');
    element.textContent = text;
    element.className = `graph-label ${className}`;
    host.appendChild(element);
    overlays.push({ element, position });
    return element;
  }
  for (const edge of model.edges) {
    const a = vertexMap.get(edge.source), b = vertexMap.get(edge.target);
    const direction = b.clone().sub(a);
    const cylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, direction.length(), 16),
      new THREE.MeshStandardMaterial({ color: 0x6c826b, roughness: 0.85 }),
    );
    cylinder.position.copy(a).add(b).multiplyScalar(0.5);
    cylinder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    scene.add(cylinder);
  }
  const offsets = { o: [-0.085, 0.06, 0], a: [-0.09, 0.07, 0], b: [0.09, 0.07, 0], c: [0, -0.1, 0] };
  for (const vertex of model.vertices) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(vertex.id === 'o' ? 0.025 : 0.022, 20, 12), new THREE.MeshStandardMaterial({ color: 0x61785f }));
    mesh.position.copy(vertexMap.get(vertex.id));
    scene.add(mesh);
    const p = mesh.position.clone().add(new THREE.Vector3(...offsets[vertex.id]));
    label(vertex.label, vertex.id === 'o' ? 'center' : '', () => p);
  }
  function world(point) {
    const edge = edgeMap.get(point.edge);
    return vertexMap.get(edge.source).clone().lerp(vertexMap.get(edge.target), point.t);
  }
  const particleMeshes = particles.map((particle, index) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(PARTICLE_RADIUS, 32, 24), new THREE.MeshStandardMaterial({ color: particle.color, roughness: 0.43 }));
    mesh.userData.particle = index;
    scene.add(mesh);
    const tag = label(particle.id, `particle-label particle-${particle.id}`, () => mesh.position.clone().add(new THREE.Vector3(0, 0.13, 0.005)));
    tag.setAttribute('aria-label', `Select particle ${particle.id}`);
    tag.addEventListener('click', () => select(index));
    return mesh;
  });
  const particleOverlays = overlays.filter(overlay => overlay.element.classList.contains('particle-label'));

  function status(text, blocked = false) {
    if ($('status-text').textContent !== text) $('status-text').textContent = text;
    $('status').classList.toggle('blocked', blocked);
  }
  function refresh() {
    const labels = coordinateLabels(...particles);
    particles.forEach((p, i) => {
      const arm = edgeMap.get(p.edge).target;
      $(`summary-${p.id}`).textContent = p.t === 0 ? 'At center o' : `Arm ${arm} · ${labels[i]}`;
      $(`summary-${p.id}`).title = `Coordinate t = ${p.t.toString()}`;
      $(`select-${p.id}`).classList.toggle('selected', selected === i);
      $(`select-${p.id}`).setAttribute('aria-pressed', String(selected === i));
      particleOverlays[i].element.classList.toggle('active', selected === i);
    });
    const p = particles[selected];
    $('arm').value = motion?.index === selected ? motion.goal.edge : p.edge;
    if (document.activeElement !== $('position')) $('position').value = p.t;
    $('position-value').textContent = labels[selected];
    if (document.activeElement !== $('exact-position')) $('exact-position').value = p.t.toString();
    // A positive gap may disappear when rounded to three decimal places.
    // Show more coordinate digits and an independent intrinsic graph distance.
    // Scientific notation preserves tiny positive distances instead of "0.000000".
    const distance = assertDistinctPositions(...particles);
    $('separation-value').textContent = distance < 0.000001 ? distance.toExponential(3) : distance.toFixed(6);
    $('pause').disabled = motion === null;
    $('pause').textContent = paused ? 'Resume' : 'Pause';
    $('exchange').innerHTML = demo ? '<span>↻</span> Restart exchange' : '<span>▶</span> Watch an exchange';
  }
  function select(index) { selected = index; refresh(); }
  function startMove(index, goal) {
    motion = { index, goal: { ...goal }, path: pathTo(particles[index], goal) };
    paused = false;
    status(`Moving particle ${particles[index].id}${particles[index].edge !== goal.edge ? ' through the center' : ''}.`);
    refresh();
  }
  function manualMove(goal) {
    demo = false;
    tasks = [];
    startMove(selected, goal);
  }
  function reset() {
    motion = null; demo = false; paused = false; tasks = [];
    particles.splice(0, 2, ...structuredClone(initial));
    selected = 0;
    document.activeElement?.blur();
    status('Ready. Both particles are free to move.');
    refresh();
  }
  $('select-A').addEventListener('click', () => select(0));
  $('select-B').addEventListener('click', () => select(1));
  $('arm').addEventListener('change', event => manualMove({ edge: event.target.value, t: particles[selected].t }));
  $('position').addEventListener('input', event => manualMove({ edge: $('arm').value, t: Number(event.target.value) }));
  $('position').addEventListener('blur', refresh);
  $('precise-form').addEventListener('submit', event => {
    event.preventDefault();
    const t = $('exact-position').valueAsNumber;
    if (!Number.isFinite(t) || t < 0 || t > 1) {
      status('Enter a coordinate between 0 and 1.', true);
      return;
    }
    manualMove({ edge: $('arm').value, t });
  });
  $('reset').addEventListener('click', reset);
  $('camera-reset').addEventListener('click', () => orbit.reset());
  $('pause').addEventListener('click', () => {
    paused = !paused;
    status(paused ? 'Paused. The particles stay where they are.' : 'Motion resumed.');
    refresh();
  });
  $('exchange').addEventListener('click', () => {
    reset();
    demo = true;
    tasks = [
      { index: 0, goal: { edge: 'e3', t: 0.82 } },
      { index: 1, goal: { edge: 'e1', t: 0.82 } },
      { index: 0, goal: { edge: 'e2', t: 0.82 } },
    ];
    const next = tasks.shift();
    startMove(next.index, next.goal);
    status('1 / 3 — A takes the spare arm c.');
  });

  // Mouse picking is mapped back to the graph's edge coordinate. Screen
  // coordinates never become particle identity or graph topology.
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const graphPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  function aim(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
    raycaster.setFromCamera(pointer, camera);
  }
  function nearestPoint() {
    const p = raycaster.ray.intersectPlane(graphPlane, new THREE.Vector3());
    if (!p) return null;
    let best = null;
    for (const edge of model.edges) {
      const a = vertexMap.get(edge.source), b = vertexMap.get(edge.target);
      const v = b.clone().sub(a);
      const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(v) / v.lengthSq(), 0, 1);
      const distance = p.distanceTo(a.clone().lerp(b, t));
      if (!best || distance < best.distance) best = { edge: edge.id, t, distance };
    }
    return best;
  }
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    aim(event);
    const hit = raycaster.intersectObjects(particleMeshes)[0];
    const point = nearestPoint();
    if (hit) {
      select(hit.object.userData.particle);
      // Taking hold of a particle cancels playback without moving either one.
      motion = null; tasks = []; demo = false; paused = false;
      dragging = true;
      orbit.enabled = false;
      canvas.setPointerCapture(event.pointerId);
      status(`Drag particle ${particles[selected].id} along the graph.`);
      refresh();
    } else if (point && point.distance < 0.09) {
      orbit.enabled = false;
      canvas.setPointerCapture(event.pointerId);
      manualMove({ edge: point.edge, t: point.t });
    }
  }, true);
  canvas.addEventListener('pointermove', event => {
    if (!dragging) return;
    aim(event);
    const point = nearestPoint();
    if (point) manualMove({ edge: point.edge, t: point.t });
  });
  function release() { dragging = false; orbit.enabled = true; }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);

  new ResizeObserver(() => {
    const width = host.clientWidth, height = host.clientHeight;
    renderer.setSize(width, height);
    const halfHeight = 1.1;
    camera.left = -halfHeight * width / height;
    camera.right = halfHeight * width / height;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
  }).observe(host);

  $('loading').remove();
  refresh();
  let previous = performance.now();
  renderer.setAnimationLoop(now => {
    const dt = Math.min((now - previous) / 1000, 0.05);
    previous = now;
    if (motion && !paused) {
      const index = motion.index;
      const result = advanceSegment(particles[index], motion.path[0], particles[1 - index], dt * (demo ? 0.58 : 1.6));
      Object.assign(particles[index], result.position);
      if (result.blocked) {
        motion = null; tasks = []; demo = false;
        status('Collision blocked. The points remain distinct at numerical precision.', true);
      } else if (result.arrived) {
        motion.path.shift();
        if (!motion.path.length) {
          motion = null;
          if (demo && tasks.length) {
            const next = tasks.shift();
            startMove(next.index, next.goal);
            status(tasks.length ? '2 / 3 — B moves through the center to arm a.' : '3 / 3 — A moves through the center to arm b.');
          } else {
            status(demo ? 'Exchange complete. A and B swapped places without colliding.' : 'Arrived. Choose a particle and keep exploring.');
            demo = false;
          }
        }
      }
      refresh();
    }
    orbit.update();
    camera.updateMatrixWorld();
    const pixelsPerWorld = host.clientHeight * camera.zoom / (camera.top - camera.bottom);
    const origin = vertexMap.get('o').clone();
    origin.z += 0.025;
    const center = origin.clone().project(camera);
    const screenArms = {};
    for (const edge of model.edges) {
      const endpoint = vertexMap.get(edge.target).clone();
      endpoint.z += 0.025;
      endpoint.project(camera);
      screenArms[edge.id] = [(endpoint.x-center.x)*host.clientWidth/2, (endpoint.y-center.y)*host.clientHeight/2];
    }
    // The points retain their exact coordinates. Only the full-size markers
    // spread enough to become nearly tangent, with a half-pixel visual gap.
    const drawn = displayPositions(...particles, screenArms, 2*PARTICLE_RADIUS*pixelsPerWorld + 0.5);
    particleMeshes.forEach((mesh,index) => {
      mesh.position.copy(world(drawn[index]));
      mesh.position.z += 0.025;
    });
    // Labels follow the exact projected 3D positions even when the camera moves.
    for (const overlay of overlays) {
      const p = overlay.position().clone().project(camera);
      overlay.screenX = (p.x + 1) * host.clientWidth / 2;
      overlay.screenY = (1 - p.y) * host.clientHeight / 2;
      overlay.element.style.left = `${overlay.screenX}px`;
      overlay.element.style.top = `${overlay.screenY}px`;
      overlay.element.style.visibility = Math.abs(p.z) <= 1 ? 'visible' : 'hidden';
    }
    // The A/B badges have a fixed CSS size, so separate them in screen space
    // when zooming out. This changes only label placement, never particle position.
    const [a, b] = particleOverlays;
    const dx = b.screenX - a.screenX, dy = b.screenY - a.screenY;
    const distance = Math.hypot(dx, dy);
    if (distance < 36) {
      const ux = distance ? dx / distance : 1, uy = distance ? dy / distance : 0;
      const shift = (36 - distance) / 2;
      a.element.style.left = `${a.screenX - ux * shift}px`;
      a.element.style.top = `${a.screenY - uy * shift}px`;
      b.element.style.left = `${b.screenX + ux * shift}px`;
      b.element.style.top = `${b.screenY + uy * shift}px`;
    }
    renderer.render(scene, camera);
  });
}

main().catch(error => {
  console.error(error);
  const loading = $('loading');
  if (loading) loading.textContent = `Unable to start the viewer: ${error.message}. Run python3 serve.py and open the printed local URL.`;
});
