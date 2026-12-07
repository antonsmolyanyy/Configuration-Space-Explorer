import * as THREE from './vendor/three.module.js';

export function createModel3D(canvas, vertices, edges, { nodes, depths, frame }, select) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const model = new THREE.Group();
  scene.add(model);
  const halfWidth = frame.width / 2;
  const halfHeight = frame.height / 2;
  const extent = Math.max(frame.width, frame.height);
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 1, 4 * extent);
  camera.position.z = 2 * extent;
  camera.updateMatrixWorld();

  // Recognized shapes supply their own depth. For other shapes, a small,
  // repeatable offset separates projected crossings when viewed from the side.
  const points = new Map(vertices.map((cell, i) => {
    const [x, y] = nodes.get(cell.id).point;
    const depth = depths.get(cell.id) ?? (THREE.MathUtils.seededRandom(471 + i) - 0.5) * extent * 0.28;
    return [cell.id, new THREE.Vector3(x - halfWidth, halfHeight - y, depth)];
  }));
  const edgeById = new Map(edges.map(cell => [cell.id, cell]));
  const vertexMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8),
    new THREE.MeshBasicMaterial(), vertices.length);
  const edgeMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.25, 1.25, 1, 8),
    new THREE.MeshBasicMaterial(), edges.length);
  const transform = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  vertices.forEach((cell, i) => {
    transform.position.copy(points.get(cell.id));
    transform.scale.setScalar(Math.min(5, nodes.get(cell.id).hitRadius * 0.75));
    transform.updateMatrix();
    vertexMesh.setMatrixAt(i, transform.matrix);
  });
  edges.forEach((cell, i) => {
    const [a, b] = cell.faces.map(id => points.get(id));
    const direction = b.clone().sub(a);
    transform.position.copy(a).lerp(b, 0.5);
    transform.scale.set(1, direction.length(), 1);
    transform.quaternion.setFromUnitVectors(up, direction.normalize());
    transform.updateMatrix();
    edgeMesh.setMatrixAt(i, transform.matrix);
  });
  const faceGeometry = new THREE.BufferGeometry();
  const corners = new THREE.Float32BufferAttribute(new Float32Array(12), 3);
  faceGeometry.setAttribute('position', corners);
  faceGeometry.setIndex([0, 1, 2, 0, 2, 3]);
  const face = new THREE.Mesh(faceGeometry, new THREE.MeshBasicMaterial({
    color: 0x6399df, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide,
  }));
  face.visible = false;
  model.add(vertexMesh, edgeMesh, face);

  const render = () => renderer.render(scene, camera);
  function resize() {
    if (!canvas.clientWidth) return;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    render();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const color = new THREE.Color();
  function highlight(cell, square) {
    const boundary = new Set([...(cell?.faces ?? []), ...(square?.faces ?? [])]);
    function paint(mesh, cells, baseColor) {
      cells.forEach(({ id }, i) => {
        mesh.setColorAt(i, color.setHex(id === cell?.id ? 0xd85435 : boundary.has(id) ? 0x2864db : baseColor));
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    paint(vertexMesh, vertices, 0x345c4b);
    paint(edgeMesh, edges, 0x738577);
    face.visible = Boolean(square);
    if (square) {
      const [left, right] = square.faces.map(id => edgeById.get(id).faces);
      [left[0], right[0], right[1], left[1]].forEach((id, i) => {
        const { x, y, z } = points.get(id);
        corners.setXYZ(i, x, y, z);
      });
      corners.needsUpdate = true;
      faceGeometry.computeBoundingSphere();
    }
    render();
  }
  const ray = new THREE.Raycaster();
  function pick(event) {
    const box = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(2 * (event.clientX - box.left) / box.width - 1,
      1 - 2 * (event.clientY - box.top) / box.height);
    ray.setFromCamera(pointer, camera);
    const [hit] = ray.intersectObjects([vertexMesh, edgeMesh], false);
    if (hit) select((hit.object === vertexMesh ? vertices : edges)[hit.instanceId]);
  }

  // Lift the pointer onto a virtual trackball. Successive drags compose
  // rotations about any axis, including past the poles and around the rim.
  function trackball(event) {
    const box = canvas.getBoundingClientRect();
    const x = 2 * (event.clientX - box.left) / box.width - 1;
    const y = 1 - 2 * (event.clientY - box.top) / box.height;
    return new THREE.Vector3(x, y, Math.sqrt(Math.max(0, 1 - x*x - y*y))).normalize();
  }
  const events = new AbortController();
  const on = (type, fn, options) => canvas.addEventListener(type, fn, { ...options, signal: events.signal });
  let gesture;
  on('pointerdown', event => {
    if (gesture || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, last: trackball(event), moved: false };
  });
  on('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    if (!gesture.moved && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 4) return;
    gesture.moved = true;
    const next = trackball(event);
    model.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(gesture.last, next)).normalize();
    gesture.last = next;
    render();
  });
  on('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    if (!gesture.moved) pick(event);
    gesture = undefined;
  });
  on('lostpointercapture', event => { if (gesture?.id === event.pointerId) gesture = undefined; });
  function zoom(factor) {
    camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, 0.35, 8);
    camera.updateProjectionMatrix();
    render();
  }
  on('wheel', event => {
    event.preventDefault();
    zoom(Math.exp(-Math.sign(event.deltaY) * 0.10));
  }, { passive: false });
  function reset() {
    model.quaternion.identity();
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    render();
  }
  on('keydown', event => {
    const directions = { ArrowUp: [1, 0, 0], ArrowDown: [-1, 0, 0], ArrowLeft: [0, -1, 0], ArrowRight: [0, 1, 0] };
    if (Object.hasOwn(directions, event.key)) {
      model.rotateOnWorldAxis(new THREE.Vector3(...directions[event.key]), Math.PI / 12);
      render();
    } else if (event.key === 'Home') reset();
    else if (['+', '=', '-'].includes(event.key)) zoom(event.key === '-' ? 0.8 : 1.25);
    else return;
    event.preventDefault();
  });
  resize();
  reset();
  return { highlight, zoom, reset, dispose() {
    events.abort();
    observer.disconnect();
    for (const mesh of [vertexMesh, edgeMesh, face]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose?.();
    }
    renderer.dispose();
    renderer.forceContextLoss();
  } };
}
