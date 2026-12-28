// The 3D hall. Plan units (see config.js) divided by 100; about 2.3 units to a metre.
function createHall(canvas, seats, { onPick, title, subtitle }) {
  const T = THREE, X = x => (x - 545) / 100, Z = y => (y - 800) / 100;
  const UP = 5.7;                       // balcony floor height
  const tread = i => 0.8 + (i + 1) * 0.49;
  T.ColorManagement.legacyMode = false; // treat hex colours as sRGB
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene();
  scene.background = new T.Color('#ffffff');
  const camera = new T.PerspectiveCamera(30, 1, 0.1, 200);

  /* ---- helpers ---- */
  const mat = (color, rough = 0.8, extra) => new T.MeshStandardMaterial({ color, roughness: rough, ...extra });
  const M = {
    wall: mat('#f7f7f8', 1), slat: mat('#ececee', 0.9), slatBack: mat('#cfcfd3', 1), steel: mat('#2b2b2e', 0.6),
    slab: mat('#f4f4f5', 1), carpet: mat('#ebebed', 1), tread: mat('#f1f1f2', 0.9), string: mat('#dcdcdf', 0.9), sofa: mat('#d3d3d8', 1),
    rug: mat('#dedee2', 1), stage: mat('#111113', 0.7), curtain: mat('#d9d9de', 1), glow: new T.MeshBasicMaterial({ color: '#ffffff' }),
    free: mat('#ffffff', 0.9), taken: mat('#1a1a1c', 0.8), held: mat('#c9c9ce', 1), on: mat('#4a7196', 0.8),
  };
  function add(parent, geo, m, x, y, z, ry = 0) {
    const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry;
    if (m !== M.glow) o.castShadow = o.receiveShadow = true;
    parent.add(o); return o;
  }
  const box = (p, m, x, y, z, w, h, d, ry) => add(p, new T.BoxGeometry(w, h, d), m, x, y, z, ry);
  // Upholstered block: rounded in plan, bevelled on top. y is its underside.
  function pad(p, m, x, y, z, w, h, d, r = 0.16) {
    const b = 0.07, W = w / 2 - b, D = d / 2 - b, s = new T.Shape();
    s.moveTo(-W + r, -D); s.lineTo(W - r, -D); s.quadraticCurveTo(W, -D, W, -D + r); s.lineTo(W, D - r); s.quadraticCurveTo(W, D, W - r, D);
    s.lineTo(-W + r, D); s.quadraticCurveTo(-W, D, -W, D - r); s.lineTo(-W, -D + r); s.quadraticCurveTo(-W, -D, -W + r, -D);
    const g = new T.ExtrudeGeometry(s, { depth: h - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 5 });
    g.rotateX(-Math.PI / 2); g.translate(0, b, 0);
    return add(p, g, m, x, y, z);
  }
  function picture(w, h, paint) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 8; return t;
  }
  const FONT = '"Inter",Arial,sans-serif';
  function sprite(text, size, color, onTop) {
    const w = 64 + text.length * 44;
    const map = picture(w, 96, (g) => { g.font = `600 68px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, w / 2, 52); });
    const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthTest: !onTop, depthWrite: false, toneMapped: false }));
    s.scale.set(size * w / 96, size, 1); s.renderOrder = onTop ? 5 : 2; return s;
  }

  function badge(n, color, ink, onTop) {
    const map = picture(128, 128, g => { g.fillStyle = color; g.beginPath(); g.arc(64, 64, 57, 0, 7); g.fill(); if (!onTop) { g.strokeStyle = '#8d8d94'; g.lineWidth = 6; g.stroke(); } g.fillStyle = ink; g.font = `600 78px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 64, 69); });
    const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthTest: !onTop, toneMapped: false })), k = onTop ? 0.95 : 0.66;
    s.scale.set(k, k, 1); s.renderOrder = onTop ? 6 : 3; return s;
  }

  /* ---- shell: each wall hides itself when the camera is behind it ---- */
  const walls = [];
  function wall(x, y, nx, nz) { const g = new T.Group(); scene.add(g); walls.push({ g, p: new T.Vector3(X(x), 0, Z(y)), n: new T.Vector3(nx, 0, nz) }); return g; }
  const H = 9.4, floorShape = new T.Shape();
  [[0, 0], [775, 0], [1090, 190], [1090, 1580], [0, 1580]].forEach(([x, y], i) => floorShape[i ? 'lineTo' : 'moveTo'](X(x), -Z(y)));
  const planks = picture(1024, 1024, (g, w, h) => {
    for (let i = 0; i < 16; i++) { let y = -((i * 397) % 500); while (y < h) { const l = 380 + ((i * 131 + y) % 200 + 200) % 200; g.fillStyle = `hsl(240 3% ${77 + ((i * 7 + Math.round(y)) % 9 + 9) % 9}%)`; g.fillRect(i * 64, y, 63, l - 2); y += l; } }
  });
  planks.wrapS = planks.wrapT = T.RepeatWrapping; planks.repeat.set(0.14, 0.14);
  const fg = new T.ExtrudeGeometry(floorShape, { depth: 0.35, bevelEnabled: false }); fg.rotateX(-Math.PI / 2);
  add(scene, fg, [new T.MeshStandardMaterial({ map: planks, roughness: 0.9 }), M.string], 0, -0.35, 0);

  const left = wall(0, 875, 1, 0);
  box(left, M.wall, X(-10), H / 2, Z(790), 0.2, H, 15.8);
  const right = wall(1090, 970, -1, 0);
  box(right, M.wall, X(1100), H / 2, Z(885), 0.2, H, 13.9);
  for (let y = 250; y < 1250; y += 26) box(right, M.slat, X(1086), 4.1, Z(y), 0.08, 5.4, 0.13);
  const back = wall(545, 1580, 0, -1);
  box(back, M.wall, 0, H / 2, Z(1590), 10.9, H, 0.2);

  const front = wall(390, 0, 0, 1);
  const fs = new T.Shape(); fs.moveTo(X(0), 0); fs.lineTo(X(775), 0); fs.lineTo(X(775), H); fs.lineTo(X(0), H); fs.closePath();
  const hole = new T.Path(); hole.moveTo(X(330), 0.15); hole.lineTo(X(680), 0.15); hole.lineTo(X(680), 5); hole.lineTo(X(330), 5); hole.closePath(); fs.holes.push(hole);
  add(front, new T.ExtrudeGeometry(fs, { depth: 0.2, bevelEnabled: false }), M.wall, 0, 0, Z(-20));
  const dusk = picture(8, 128, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#dfe3e8'); q.addColorStop(1, '#fafbfc'); g.fillStyle = q; g.fillRect(0, 0, w, h); });
  add(front, new T.PlaneGeometry(3.5, 4.85), new T.MeshBasicMaterial({ map: dusk }), X(505), 2.57, Z(-14)).castShadow = false;
  for (const x of [330, 505, 680]) box(front, M.steel, X(x), 2.57, Z(-6), 0.1, 4.85, 0.12);
  box(front, M.steel, X(505), 5.45, Z(14), 5.1, 0.08, 0.08);
  for (const c of [300, 710]) for (let i = 0; i < 5; i++) add(front, new T.CylinderGeometry(0.12, 0.14, 5.3, 10), M.curtain, X(c - 38 + i * 19), 2.75, Z(14 + (i % 2) * 7));

  const A = -0.543, sw = wall(932, 95, Math.sin(A), Math.cos(A));     // the angled screen wall
  const S = new T.Group(); S.position.set(X(932), 0, Z(95)); S.rotation.y = A; sw.add(S);
  box(S, M.slatBack, 0, H / 2, -0.1, 3.68, H, 0.2);
  for (let i = 0; i < 17; i++) box(S, M.slat, -1.76 + i * 0.22, H / 2, 0.05, 0.12, H, 0.1);
  box(S, M.steel, 0, 3.75, 0.16, 3.3, 1.94, 0.12);
  const screenTex = picture(1280, 720, (g, w, h) => {
    g.fillStyle = '#111113'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.font = `700 172px ${FONT}`; g.textBaseline = 'alphabetic';
    title.split(' ').forEach((t, i) => g.fillText(t, 80, 250 + i * 168)); g.font = `500 52px ${FONT}`; g.fillText(subtitle, 86, 610);
    g.fillStyle = '#4a7196'; g.beginPath(); g.arc(w - 110, 594, 26, 0, 7); g.fill();
  });
  add(S, new T.PlaneGeometry(3.14, 1.77), new T.MeshBasicMaterial({ map: screenTex, toneMapped: false }), 0, 3.75, 0.23).castShadow = false;
  const SCREEN = new T.Vector3(X(925), 3.7, Z(108));

  /* ---- stage ---- */
  const deck = new T.Group(); deck.position.set(X(838), 0, Z(232)); deck.rotation.y = A; scene.add(deck);
  pad(deck, M.stage, 0, 0, 0, 3.5, 0.32, 2.1, 0.3);
  box(deck, M.glow, 0, 0.1, 1.06, 3, 0.035, 0.02);
  pad(deck, M.slat, -1.15, 0.32, 0.1, 0.62, 2.1, 0.46, 0.08); box(deck, M.steel, -1.15, 2.46, 0.1, 0.8, 0.06, 0.6).rotation.x = 0.2;

  /* ---- stairs ---- */
  const stairs = new T.Group(); scene.add(stairs);
  box(stairs, M.tread, X(105), 0.4, Z(215), 2.1, 0.8, 3.1); box(stairs, M.tread, X(250), 0.2, Z(215), 0.8, 0.4, 3.1);
  for (let i = 0; i < 10; i++) {
    box(stairs, M.tread, X(105), tread(i) - 0.08, Z(415 + i * 90), 2.0, 0.16, 0.98);
    box(stairs, M.glow, X(105), tread(i) - 0.13, Z(367 + i * 90), 1.7, 0.03, 0.03);
  }
  const L = Math.hypot(9, 4.9);
  for (const x of [5, 210]) box(stairs, M.string, X(x), 0.8 + 2.45, Z(820), 0.12, 0.5, L + 0.3).rotation.x = -Math.atan2(4.9, 9);

  /* ---- balcony ---- */
  const upper = new T.Group(); scene.add(upper);
  box(upper, M.slab, 0, UP - 0.42, Z(1425), 10.88, 0.8, 3.1);
  box(upper, M.carpet, 0, UP - 0.01, Z(1425), 10.86, 0.03, 3.08);
  box(upper, M.glow, X(655), UP - 0.78, Z(1269), 8.6, 0.035, 0.02);
  box(upper, M.slab, X(655), UP + 0.95, Z(1280), 8.7, 1.95, 0.16);          // solid parapet: nobody sees through it
  box(upper, M.steel, X(655), UP + 1.97, Z(1280), 8.76, 0.09, 0.24);
  // the swing
  for (const [a, b] of [[390, 470], [670, 590]]) {
    const p = new T.Vector3(X(a), UP + 1.9, Z(1268)), q = new T.Vector3(X(b), UP - 1.1, Z(1255)), o = add(upper, new T.CylinderGeometry(0.02, 0.02, p.distanceTo(q), 6), M.steel, 0, 0, 0);
    o.position.copy(p).lerp(q, 0.5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q.clone().sub(p).normalize());
  }
  box(upper, M.slat, X(530), UP - 1.12, Z(1255), 1.4, 0.08, 0.4);

  /* ---- sofa, rug, pendant ---- */
  pad(scene, M.sofa, X(235), 0.12, Z(903), 2.1, 0.62, 6.75); pad(scene, M.sofa, X(310), 0.12, Z(1140), 3.6, 0.62, 2.0);
  pad(scene, M.sofa, X(150), 0.12, Z(903), 0.42, 1.65, 6.75); pad(scene, M.sofa, X(235), 0.12, Z(580), 2.1, 1.2, 0.42); pad(scene, M.sofa, X(235), 0.12, Z(1226), 2.1, 1.65, 0.36);
  pad(scene, M.rug, X(692), 0, Z(692), 3.95, 0.15, 4.25, 0.05);
  box(scene, M.steel, X(545), 9.2, Z(640), 0.03, 3.4, 0.03).castShadow = false;
  const drop = [[0.05, 1], [0.12, 0.85], [0.34, 0.4], [0.4, 0.15], [0.32, -0.12], [0.2, -0.22]].map(p => new T.Vector2(...p));
  add(scene, new T.LatheGeometry(drop, 24), new T.MeshStandardMaterial({ color: '#b9b9c0', transparent: true, opacity: 0.4, roughness: 0.1, side: T.DoubleSide }), X(545), 6.6, Z(640)).castShadow = false;
  add(scene, new T.SphereGeometry(0.13, 16, 12), M.glow, X(545), 6.8, Z(640));

  /* ---- light ---- */
  scene.add(new T.HemisphereLight('#ffffff', '#d4d4da', 0.7));
  const key = new T.DirectionalLight('#ffffff', 0.42); key.position.set(5, 18, 7); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, far: 45 }); scene.add(key);
  const spot = new T.SpotLight('#ffffff', 0.25, 24, 0.42, 0.7, 1); spot.position.set(X(560), 10, Z(700)); spot.target.position.set(X(850), 0.5, Z(200)); scene.add(spot, spot.target);
  const under = new T.PointLight('#ffffff', 0.18, 9, 1.4); under.position.set(X(800), 4.3, Z(1450)); scene.add(under);
  const lights = { key, spot, under };

  /* ---- seats ---- */
  const nodes = new Map();
  for (const s of seats) {
    const g = new T.Group(), parts = []; let base = 0, top;
    const on = (x, y, z, w, h, d, r) => parts.push(pad(g, M.free, x, y, z, w, h, d, r));
    if (s.section === 'Sofa') { on(0, 0.7, 0, 1.36, 0.4, 1.42); if (s.r) on(-0.62, 0.95, 0, 0.36, 1.0, 1.36); else on(0, 0.95, 0.5, 1.36, 1.0, 0.34); top = 1.1; }
    if (s.section === 'Chair' || s.section === 'Balcony') {
      base = s.section === 'Balcony' ? UP : 0;
      on(0, 0.85, 0, 1.18, 0.24, 1.12); on(0, 1.2, 0.56, 1.14, 1.0, 0.2, 0.05);
      for (const a of [-0.48, 0.48]) for (const b of [-0.42, 0.5]) box(g, M.steel, a, 0.44, b, 0.07, 0.88, 0.07);
      top = 1.09;
    }
    if (s.section === 'Stairs') { base = tread(s.step); on(0, 0, 0.02, 1.3, 0.2, 0.72, 0.12); top = 0.2; }
    if (s.section === 'Floor') { on(0, 0.15, 0, 1.25, 0.28, 1.25, 0.5); top = 0.43; }
    g.position.set(X(s.x), base, Z(s.y));
    const pin = badge(s.n, '#ffffff', '#111113'), hot = badge(s.n, '#4a7196', '#ffffff', true);   // number pins float just above each seat
    for (const t of [pin, hot]) { t.position.y = top + (s.section === 'Stairs' || s.section === 'Floor' ? 0.55 : 1.5); g.add(t); }
    g.traverse(o => o.userData.id = s.id);
    ({ Balcony: upper, Stairs: stairs }[s.section] || scene).add(g);
    nodes.set(s.id, { s, g, parts, pin, hot, eye: new T.Vector3(X(s.x), base + top + 1.75, Z(s.y)), mid: new T.Vector3(X(s.x), base + top + 0.2, Z(s.y)) });
  }
  const labels = [['Stairs', 105, 1.9, 215, stairs], ['Sofa', 320, 2.7, 640, scene], ['Chairs', 1170, 0.6, 1250, scene], ['Balcony', 260, UP + 1.6, 1520, upper], ['Floor', 692, 1.5, 480, scene]]
    .map(([t, x, y, z, p]) => { const o = sprite(t, 0.6, '#63636b', true); o.position.set(X(x), y, Z(z)); p.add(o); return o; });

  /* ---- camera ---- */
  const controls = new T.OrbitControls(camera, canvas);
  Object.assign(controls, { enablePan: false, enableDamping: !calm, dampingFactor: 0.09, minPolarAngle: 0.12, maxPolarAngle: 1.45, minDistance: 13, maxDistance: 60, rotateSpeed: 0.7 });
  canvas.style.touchAction = 'pan-y';   // sideways drag turns the hall, up and down still scrolls the page
  canvas.addEventListener('wheel', e => { if (!e.ctrlKey) e.stopImmediatePropagation(); }, true);
  const HOME = { dir: new T.Vector3(0.80, 0.74, 0.70).normalize(), target: new T.Vector3(0, 2.2, 0.4) };
  let mode = 'orbit', raf = 0, fly = null, zoom = 1;
  const homeDist = () => 34 * Math.max(1, 1.08 / camera.aspect);
  const homePos = () => HOME.target.clone().addScaledVector(HOME.dir, homeDist());
  const wake = () => { raf = raf || requestAnimationFrame(frame); };
  const cull = cam => { const d = new T.Vector3(); for (const w of walls) w.g.visible = d.subVectors(cam.position, w.p).dot(w.n) > 0; };
  function frame(t) {
    raf = 0;
    if (fly) {
      fly.t0 = fly.t0 ?? t;
      const k = calm ? 1 : Math.min(1, (t - fly.t0) / 1100), e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.q0, fly.q1, e);
      camera.fov = fly.f0 + (fly.f1 - fly.f0) * e; camera.updateProjectionMatrix(); camera.lookAt(controls.target);
      if (k === 1) { const f = fly; fly = null; controls.enabled = mode === 'orbit'; f.done?.(); }
      wake();
    } else if (mode === 'orbit' && controls.update()) wake();
    cull(camera);
    renderer.render(scene, camera);
  }
  function go(p1, q1, f1, done) { controls.enabled = false; fly = { p0: camera.position.clone(), q0: controls.target.clone(), f0: camera.fov, p1, q1, f1, done }; wake(); }
  controls.addEventListener('change', wake); controls.addEventListener('start', wake);
  let sized = false;
  const ro = new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const before = sized ? homeDist() : 0;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (!sized) { controls.target.copy(HOME.target); camera.position.copy(homePos()); sized = true; }
    else if (mode === 'orbit' && !fly) camera.position.sub(controls.target).multiplyScalar(homeDist() / before).add(controls.target);
    renderer.shadowMap.needsUpdate = true; wake();
  });
  ro.observe(canvas);

  /* ---- picking ---- */
  const ray = new T.Raycaster();
  function hit(e) {
    const b = canvas.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
    ray.setFromCamera({ x: px / b.width * 2 - 1, y: 1 - py / b.height * 2 }, camera);
    const seen = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    const first = ray.intersectObjects(scene.children, true).find(h => seen(h.object) && (!h.object.isSprite || h.object.userData.id));
    if (first?.object.userData.id) return first.object.userData.id;
    let best = null, dist = e.pointerType === 'mouse' ? 0 : 24;      // fingers are allowed to miss a little
    for (const [id, n] of nodes) {
      if (n.st !== 'free' || !seen(n.g)) continue;
      const v = n.mid.clone().project(camera), q = Math.hypot((v.x + 1) / 2 * b.width - px, (1 - v.y) / 2 * b.height - py);
      if (q < dist) { dist = q; best = id; }
    }
    return best;
  }
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!down || mode !== 'orbit' || fly || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const id = hit(e); if (id && nodes.get(id).st === 'free') onPick(id);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons || mode !== 'orbit') return;
    const id = hit(e); canvas.style.cursor = id && nodes.get(id).st === 'free' ? 'pointer' : 'grab';
  });

  const api = {
    update(statusOf, selected) {
      for (const [id, n] of nodes) {
        n.st = statusOf(n.s); const on = id === selected, m = M[on ? 'on' : n.st];
        for (const p of n.parts) { p.material = m; p.castShadow = true; }
        n.pin.visible = !on && n.st === 'free'; n.hot.visible = on;
      }
      renderer.shadowMap.needsUpdate = true; wake();
    },
    // Paints what the seat sees into a small 2D canvas, then puts the main view back before the browser shows a frame.
    peek(id, out) {
      const n = nodes.get(id), cam = new T.PerspectiveCamera(50, 1.6, 0.1, 200), w = canvas.clientWidth, h = Math.min(canvas.clientHeight, w / 1.6), pr = renderer.getPixelRatio();
      cam.position.copy(n.eye); cam.lookAt(SCREEN); cam.updateMatrixWorld();
      const hide = [n.g, ...labels, ...[...nodes.values()].flatMap(v => [v.pin, v.hot])].filter(o => o.visible);
      hide.forEach(o => o.visible = false); cull(cam);
      renderer.setViewport(0, 0, h * 1.6, h); renderer.render(scene, cam);
      const g = out.getContext('2d'); out.width = 640; out.height = 400;
      g.drawImage(canvas, 0, canvas.height - h * pr, h * 1.6 * pr, h * pr, 0, 0, 640, 400);
      hide.forEach(o => o.visible = true); renderer.setViewport(0, 0, w, canvas.clientHeight); cull(camera); renderer.render(scene, camera);
    },
    turn(a) { const o = camera.position.clone().sub(controls.target).applyAxisAngle(new T.Vector3(0, 1, 0), a); orbitTo(o); },
    zoom(k) { const o = camera.position.clone().sub(controls.target); o.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, o.length() * k))); orbitTo(o); },
    home() { mode = 'orbit'; renderer.shadowMap.needsUpdate = true; for (const n of nodes.values()) n.g.visible = true; labels.forEach(l => l.visible = true); go(homePos(), HOME.target.clone(), 30); },
    sitIn(id) {
      const n = nodes.get(id); mode = 'seat'; labels.forEach(l => l.visible = false);
      go(n.eye.clone(), SCREEN.clone().lerp(n.eye, 0.35), 52, () => { n.g.visible = false; renderer.shadowMap.needsUpdate = true; });
    },
    get mode() { return mode; },
    debug: { upper, lights, scene, renderer, camera, controls, labels, nodes, homePos, wake, render: () => renderer.render(scene, camera), set: m => mode = m },
  };
  function orbitTo(o) { if (mode === 'orbit' && !fly) goArc(o); }
  function goArc(o) { // turning in equal steps keeps the distance constant
    const from = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target)), to = new T.Spherical().setFromVector3(o);
    let dt = to.theta - from.theta; dt = Math.atan2(Math.sin(dt), Math.cos(dt)); const t0 = performance.now();
    const step = () => {
      const k = calm ? 1 : Math.min(1, (performance.now() - t0) / 450), e = k * (2 - k);
      camera.position.setFromSphericalCoords(from.radius + (to.radius - from.radius) * e, from.phi, from.theta + dt * e).add(controls.target); wake();
      if (k < 1 && mode === 'orbit') requestAnimationFrame(step);
    };
    step();
  }
  return api;
}
