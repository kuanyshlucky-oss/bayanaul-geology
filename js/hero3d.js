/* Интерактивный 3D-блок грунта на главном экране: слои породы с рельефной
   поверхностью, скважина с вращающимся буром, бурильная вышка, вытекающая
   вода, 2 машины (УАЗ), фигурки людей, которые уходят со стройплощадки.
   Крутится мышью/пальцем (OrbitControls), в покое медленно вращается сам.
   Если WebGL недоступен — остаётся туманный CSS-фон (.hbg). */
import * as THREE from './vendor/three/three.module.min.js';
import { OrbitControls } from './vendor/three/OrbitControls.js';

(function () {
  const host = document.querySelector('.hframe');
  if (!host) return;

  let gl = null;
  try {
    const test = document.createElement('canvas');
    gl = test.getContext('webgl2') || test.getContext('webgl');
  } catch (e) { gl = null; }
  if (!gl) return; // нет WebGL — остаётся CSS-градиент

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const mount = document.createElement('div');
  mount.className = 'h3d';
  mount.setAttribute('aria-hidden', 'true');
  const hbox = host.querySelector('.hbox');
  host.insertBefore(mount, hbox || null);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch (e) { mount.remove(); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(3.2, 2.6, 4.1);

  scene.add(new THREE.AmbientLight(0xfff2e6, 0.7));
  const sun = new THREE.DirectionalLight(0xffe2c0, 1.15);
  sun.position.set(4, 6, 3);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xe31e24, 0.55);
  rim.position.set(-4, 2, -3);
  scene.add(rim);

  const group = new THREE.Group();
  scene.add(group);

  /* ---------- процедурные текстуры (canvas 2D), в высоком разрешении ---------- */
  function noise2d(w, h, scale, alpha) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = 180 + Math.random() * 60;
      img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = alpha;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function sideTexture() {
    const SZ = 1024;
    const c = document.createElement('canvas'); c.width = SZ; c.height = SZ;
    const ctx = c.getContext('2d');
    const bands = [
      [0, 70, '#3b2a1e'], [70, 220, '#a9824f'], [220, 420, '#c9a06f'],
      [420, 640, '#8a7a6a'], [640, 880, '#4a4440'], [880, 940, '#30424a'], [940, 1024, '#2f6fa0']
    ];
    bands.forEach(([y0, y1, col]) => { ctx.fillStyle = col; ctx.fillRect(0, y0, SZ, y1 - y0); });
    // неровные, «живые» границы слоёв вместо идеально ровных линий
    ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.lineWidth = 5;
    [140, 300, 500, 740, 890].forEach((y, i) => {
      ctx.beginPath();
      for (let x = 0; x <= SZ; x += 14) {
        const jitter = Math.sin(x * 0.035 + i) * 10 + Math.sin(x * 0.11 + i * 3) * 5;
        ctx.lineTo(x, y + jitter);
      }
      ctx.stroke();
    });
    // мелкая зернистость/камушки по всей поверхности
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * SZ, y = Math.random() * SZ;
      const a = Math.random() * 0.22;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.6})`;
      ctx.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.fillRect(SZ / 2 - 28, 0, 56, SZ);
    ctx.fillStyle = 'rgba(210,235,255,.85)';
    for (let i = 0; i < 18; i++) { ctx.beginPath(); ctx.arc(80 + Math.random() * 860, 960 + Math.random() * 48, 3, 0, 7); ctx.fill(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
  }
  function topTexture() {
    const SZ = 1024;
    const c = document.createElement('canvas'); c.width = SZ; c.height = SZ;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8a7a46'; ctx.fillRect(0, 0, SZ, SZ);
    ctx.fillStyle = 'rgba(160,139,87,.5)'; ctx.fillRect(0, 0, SZ, SZ);
    // пятна развороченной земли — неровный, «разрытый» рельеф, не плоский газон
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * SZ, y = Math.random() * SZ, r = 20 + Math.random() * 70;
      const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(90,70,40,.5)'); grd.addColorStop(1, 'rgba(90,70,40,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(110,93,51,.8)'; ctx.lineWidth = 2;
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * SZ, y = Math.random() * SZ;
      ctx.beginPath(); ctx.moveTo(x - 5, y + 14); ctx.lineTo(x, y); ctx.lineTo(x + 5, y + 14); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
  }
  function solidTexture(hex) {
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    c.getContext('2d').fillStyle = hex; c.getContext('2d').fillRect(0, 0, 8, 8);
    return new THREE.CanvasTexture(c);
  }
  function waterTexture() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1c5a86'; ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = 'rgba(220,245,255,.65)'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 8) ctx.lineTo(x, 32 + i * 10 - 18 + Math.sin(x * 0.09 + i) * 6);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    return tex;
  }

  const sideTex = sideTexture(), topTex = topTexture(), botTex = solidTexture('#232320');
  const mats = [
    new THREE.MeshStandardMaterial({ map: sideTex, roughness: .9 }),
    new THREE.MeshStandardMaterial({ map: sideTex, roughness: .9 }),
    new THREE.MeshStandardMaterial({ map: topTex, roughness: .95, bumpMap: topTex, bumpScale: 0.06 }),
    new THREE.MeshStandardMaterial({ map: botTex, roughness: 1 }),
    new THREE.MeshStandardMaterial({ map: sideTex, roughness: .9 }),
    new THREE.MeshStandardMaterial({ map: sideTex, roughness: .9 }),
  ];
  const blockGeo = new THREE.BoxGeometry(2, 2.6, 2, 18, 1, 18);
  // рельеф: приподнимаем верхнюю грань неровными буграми развороченной земли
  {
    const pos = blockGeo.attributes.position;
    const top = 2.6 / 2;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (Math.abs(y - top) < 0.001) {
        const x = pos.getX(i), z = pos.getZ(i);
        const bump = Math.sin(x * 2.3 + z * 1.7) * 0.05 + Math.sin(x * 5.1 - z * 3.4) * 0.025 + (Math.random() - 0.5) * 0.02;
        pos.setY(i, y + bump);
      }
    }
    blockGeo.computeVertexNormals();
  }
  const block = new THREE.Mesh(blockGeo, mats);
  group.add(block);

  // отвалы разрытой земли по краю верхней площадки
  const clodMat = new THREE.MeshStandardMaterial({ color: 0x5a4328, roughness: 1 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + Math.random() * 0.2;
    const r = 0.75 + Math.random() * 0.25;
    const clod = new THREE.Mesh(new THREE.DodecahedronGeometry(0.04 + Math.random() * 0.05, 0), clodMat);
    clod.position.set(Math.cos(a) * r, 1.33 + Math.random() * 0.04, Math.sin(a) * r);
    clod.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    group.add(clod);
  }

  /* ---------- скважина: труба + вращающийся бур с пыльным кольцом входа ---------- */
  const pipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 2.4, 16),
    new THREE.MeshStandardMaterial({ color: 0x20242a, metalness: .3, roughness: .5 })
  );
  pipe.position.y = 0.1; group.add(pipe);
  const bitGroup = new THREE.Group();
  const bit = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 16), new THREE.MeshStandardMaterial({ color: 0x141618, metalness: .4, roughness: .4 }));
  bitGroup.add(bit);
  bitGroup.position.y = -1.2; group.add(bitGroup);
  const dustRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.025, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0x6b5636, transparent: true, opacity: 0.55, roughness: 1 })
  );
  dustRing.rotation.x = Math.PI / 2; dustRing.position.y = 1.3; group.add(dustRing);

  const rig = new THREE.Group();
  rig.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.3), new THREE.MeshStandardMaterial({ color: 0x2b2f33 })));
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.08), new THREE.MeshStandardMaterial({ color: 0xe31e24 }));
  mast.position.set(0, 0.42, 0); rig.add(mast);
  rig.position.set(0.55, 1.37, 0.3); group.add(rig);

  /* ---------- вытекающая вода: тонкая плоскость со скроллящейся текстурой ---------- */
  const waterTex = waterTexture();
  const waterMat = new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 });
  const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.22), waterMat);
  waterPlane.position.set(1.01, -1.12, 0.3);
  waterPlane.rotation.y = Math.PI / 2;
  group.add(waterPlane);
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x1c5a86, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.85 });
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), puddleMat);
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.set(1.18, -1.28, 0.3);
  group.add(puddle);

  /* ---------- машины УАЗ (фургон «буханка»): узнаваемый боксовый силуэт ---------- */
  function uaz(color) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: .6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: .5 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b2a33, roughness: .2, metalness: .3 });

    // основной «буханка»-кузов: невысокий низ + высокий прямоугольный верх
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.2), darkMat);
    base.position.y = 0.045; g.add(base);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.18, 0.19), bodyMat);
    body.position.y = 0.18; g.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.185), bodyMat);
    roof.position.y = 0.3; g.add(roof);
    // слегка скошенный «нос» спереди
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.185), bodyMat);
    nose.position.set(0.27, 0.17, 0); g.add(nose);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.17), glassMat);
    windshield.position.set(0.22, 0.24, 0); windshield.rotation.z = -0.35; g.add(windshield);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07, 0.14), darkMat);
    grille.position.set(0.32, 0.14, 0); g.add(grille);
    // запаска на задней двери
    const spare = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 8, 16), darkMat);
    spare.position.set(-0.23, 0.18, 0); spare.rotation.y = Math.PI / 2; g.add(spare);

    const wheelGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.2, 12);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: .8 });
    [[0.15, 0.052, 0.1], [0.15, 0.052, -0.1], [-0.15, 0.052, 0.1], [-0.15, 0.052, -0.1]].forEach((p) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2; w.position.set(p[0], p[1], p[2]); g.add(w);
    });
    return g;
  }
  const t1 = uaz(0xe8e1cf); t1.position.set(-0.65, 1.33, 0.5); t1.rotation.y = 0.3; group.add(t1);
  const t2 = uaz(0x6f7a5c); t2.position.set(-0.3, 1.33, -0.62); t2.rotation.y = -0.6; group.add(t2);

  /* ---------- люди: уходят со стройплощадки (медленный цикл ходьбы) ---------- */
  function person(color) {
    const g = new THREE.Group();
    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.05, 4, 6), new THREE.MeshStandardMaterial({ color: 0x2b2f33 }));
    const legR = legL.clone();
    legL.position.set(-0.014, 0.03, 0); legR.position.set(0.014, 0.03, 0);
    g.add(legL); g.add(legR);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.09, 4, 8), new THREE.MeshStandardMaterial({ color }));
    body.position.y = 0.1; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), new THREE.MeshStandardMaterial({ color: 0xe9c9a0 }));
    head.position.y = 0.2; g.add(head);
    g.userData.legL = legL; g.userData.legR = legR;
    return g;
  }
  const people = [
    { obj: person(0xe31e24), from: [0.5, 1.33, -0.4], to: [1.5, 1.33, -1.3] },
    { obj: person(0x2b2f33), from: [0.2, 1.33, 0.55], to: [1.3, 1.33, 1.5] },
    { obj: person(0xf2efe9), from: [0.62, 1.33, 0.05], to: [1.55, 1.33, 0.2] },
  ];
  people.forEach((p) => { group.add(p.obj); });

  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0xe8e3d8 }));
  flagPole.position.set(-0.7, 1.45, -0.3); group.add(flagPole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.1), new THREE.MeshStandardMaterial({ color: 0xe31e24, side: THREE.DoubleSide }));
  flag.position.set(-0.62, 1.57, -0.3); group.add(flag);

  group.position.y = -0.3;

  /* ---------- управление: тяни мышью/пальцем, чтобы крутить на 360° ---------- */
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, -0.2, 0);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = Math.PI * 0.18;
  controls.maxPolarAngle = Math.PI * 0.82;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = !reduceMotion;
  controls.autoRotateSpeed = 0.55;
  mount.style.cursor = 'grab';
  let resumeTimer = null;
  controls.addEventListener('start', () => { controls.autoRotate = false; mount.style.cursor = 'grabbing'; clearTimeout(resumeTimer); });
  controls.addEventListener('end', () => {
    mount.style.cursor = 'grab';
    if (!reduceMotion) resumeTimer = setTimeout(() => { controls.autoRotate = true; }, 2600);
  });

  function size() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  size();
  window.addEventListener('resize', size);
  if (window.ResizeObserver) new ResizeObserver(size).observe(host);

  const WALK_CYCLE = 9; // секунд: уходят и снова появляются у буровой
  const t0 = performance.now();
  function animate() {
    requestAnimationFrame(animate);
    const t = (performance.now() - t0) / 1000;
    if (!reduceMotion) {
      group.position.y = -0.3 + Math.sin(t * 0.6) * 0.04;
      // бур крутится и слегка «вгрызается» вверх-вниз
      bitGroup.rotation.y = t * 6;
      bitGroup.position.y = -1.2 + Math.sin(t * 1.3) * 0.015;
      dustRing.rotation.z = t * 0.8;
      dustRing.scale.setScalar(1 + Math.sin(t * 2.2) * 0.08);
      // вода «течёт»
      waterTex.offset.x = (waterTex.offset.x + 0.006) % 1;
      // люди медленно уходят со стройплощадки и возвращаются по кругу
      people.forEach((p, i) => {
        const phase = ((t + i * 2.2) % WALK_CYCLE) / WALK_CYCLE;
        const [fx, fy, fz] = p.from, [tx, ty, tz] = p.to;
        p.obj.position.set(fx + (tx - fx) * phase, fy, fz + (tz - fz) * phase);
        const stride = Math.sin(t * 9 + i) * 0.22;
        if (p.obj.userData.legL) { p.obj.userData.legL.rotation.x = stride; p.obj.userData.legR.rotation.x = -stride; }
        p.obj.visible = phase < 0.92;
      });
    }
    controls.update();
    renderer.render(scene, camera);
  }
  animate();
})();
