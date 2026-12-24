import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const EDITOR = !!window.WEBBY_EDITOR;
const REDUCED = !EDITOR && matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULTS = {
  src: '', shape: 'knot', material: 'original', color: '#8a8f98', rotX: 0, rotY: 0, rotZ: 0, zoom: 1, offsetY: 0, fov: 35,
  spin: 0.3, float: 0, orbit: true, mouse: 0, scrollSpin: 0, scrollTilt: 0, scrollZoom: 0,
  light: 'studio', brightness: 1, shadow: true, clip: 0, clipSpeed: 1,
};
const SHAPES = {
  cube: () => new THREE.BoxGeometry(1.2, 1.2, 1.2, 1, 1, 1),
  sphere: () => new THREE.SphereGeometry(0.85, 96, 64),
  torus: () => new THREE.TorusGeometry(0.65, 0.27, 64, 128),
  knot: () => new THREE.TorusKnotGeometry(0.56, 0.2, 260, 40),
  cone: () => new THREE.ConeGeometry(0.75, 1.4, 96),
  cylinder: () => new THREE.CylinderGeometry(0.6, 0.6, 1.3, 96),
  capsule: () => new THREE.CapsuleGeometry(0.45, 0.8, 24, 64),
  gem: () => new THREE.OctahedronGeometry(0.95, 0),
  ico: () => new THREE.IcosahedronGeometry(0.9, 0),
};
const LIGHTS = { studio: [1, 1.6, 0.4], soft: [1.5, 0.3, 0.3], dramatic: [0.12, 4.5, 2.4], flat: [2.2, 0, 0] };

const makeMaterial = (kind, color) => {
  const p = { color, roughness: 0.45, metalness: 0 };
  switch (kind) {
    case 'matte': return new THREE.MeshPhysicalMaterial({ ...p, roughness: 1 });
    case 'glossy': return new THREE.MeshPhysicalMaterial({ ...p, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 });
    case 'metal': return new THREE.MeshPhysicalMaterial({ ...p, roughness: 0.32, metalness: 1 });
    case 'chrome': return new THREE.MeshPhysicalMaterial({ ...p, roughness: 0.03, metalness: 1 });
    case 'glass': return new THREE.MeshPhysicalMaterial({ ...p, roughness: 0.05, transparent: true, opacity: 0.38, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    case 'holo': return new THREE.MeshPhysicalMaterial({ ...p, roughness: 0.15, metalness: 0.6, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [200, 800], clearcoat: 1 });
    case 'wire': return new THREE.MeshBasicMaterial({ color, wireframe: true });
    default: return new THREE.MeshPhysicalMaterial(p);
  }
};

function manager() {
  const m = new THREE.LoadingManager();
  // models can contain absolute texture paths
  m.setURLModifier((url) => {
    const u = url.replace(/\\/g, '/');
    const abs = u.match(/^(.*\/)?[A-Za-z]:\/.*?([^/]+)$/);
    return abs ? (abs[1] || '') + abs[2] : u;
  });
  m.addHandler(/\.tga$/i, new TGALoader(m));
  return m;
}

async function loadModel(src) {
  const ext = src.split('?')[0].split('.').pop().toLowerCase();
  const m = manager();
  if (ext === 'fbx') { const o = await new FBXLoader(m).loadAsync(src); return { object: o, clips: o.animations }; }
  if (ext === 'stl') {
    const g = await new STLLoader(m).loadAsync(src); g.computeVertexNormals();
    const o = new THREE.Mesh(g, makeMaterial('original', '#b9bec7')); o.rotation.x = -Math.PI / 2;
    return { object: new THREE.Group().add(o), clips: [] };
  }
  if (ext === 'obj') {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`${res.status} loading ${src}`);
    const text = await res.text();
    const loader = new OBJLoader(m), base = src.slice(0, src.lastIndexOf('/') + 1);
    const lib = text.match(/^mtllib\s+(.+?)\s*$/m);
    if (lib) {
      try { const mats = await new MTLLoader(m).setPath(base).setResourcePath(base).loadAsync(lib[1]); mats.preload(); loader.setMaterials(mats); }
      catch { console.warn(`Material file ${lib[1]} is missing, using plain materials.`); }
    }
    return { object: loader.parse(text), clips: [] };
  }
  const g = await new GLTFLoader(m).loadAsync(src);
  return { object: g.scene, clips: g.animations };
}

const css = (el, c) => { const m = /^var\((--[\w-]+)\)$/.exec(c || ''); return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() || '#888' : c; };

function mount(el, given) {
  const o = { ...DEFAULTS, ...(given || JSON.parse(el.getAttribute('data-w3d') || '{}')) };
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch { el.classList.add('is-error'); return { dispose() {} }; }
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y';
  el.append(canvas);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.brightness;
  renderer.shadowMap.enabled = !!o.shadow;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(o.fov, 1, 0.01, 100);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const [ambient, key, rim] = LIGHTS[o.light] || LIGHTS.studio;
  scene.environment = env;
  scene.environmentIntensity = ambient;
  const sun = new THREE.DirectionalLight('#ffffff', key); sun.position.set(2.5, 4, 3);
  sun.castShadow = !!o.shadow; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 6; sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.1, far: 12 });
  const back = new THREE.DirectionalLight('#9db8ff', rim); back.position.set(-3, 1.5, -3);
  scene.add(sun, back);

  const stage = new THREE.Group(), spinner = new THREE.Group(), pose = new THREE.Group();
  scene.add(stage); stage.add(spinner); spinner.add(pose);
  const rad = THREE.MathUtils.degToRad;
  pose.rotation.set(rad(o.rotX), rad(o.rotY), rad(o.rotZ));
  let mixer = null, floor = null, dead = false;

  const place = (object, clips) => {
    if (dead) return;
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object, true);
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = 1.8 / (Math.max(size.x, size.y, size.z) || 1);
    const holder = new THREE.Group();
    object.position.sub(mid);
    holder.add(object); holder.scale.setScalar(k);
    const mat = o.material !== 'original' ? makeMaterial(o.material, css(el, o.color)) : null;
    object.traverse((n) => {
      if (n.isLight || n.isCamera) n.visible = false;
      if (!n.isMesh) return;
      n.castShadow = n.receiveShadow = !!o.shadow;
      if (mat) n.material = mat;
    });
    pose.add(holder);
    if (o.shadow) {
      floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.22 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
      floor.position.y = -Math.min(0.95, (size.y * k) / 2 + 0.04);
      scene.add(floor);
    }
    if (clips && clips.length && o.clip >= 0) {
      mixer = new THREE.AnimationMixer(object);
      const action = mixer.clipAction(clips[Math.min(o.clip, clips.length - 1)]);
      action.timeScale = o.clipSpeed; action.play();
    }
    el.classList.add('is-loaded');
    el.dispatchEvent(new CustomEvent('model-ready', { detail: { clips: (clips || []).map((c) => c.name) }, bubbles: true }));
    render(0);
  };
  const dist = 4.4 / o.zoom;
  camera.position.set(0, 0.35, dist);
  let controls = null;
  if (o.orbit && !EDITOR) {
    controls = new OrbitControls(camera, canvas);
    Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: true });
    controls.target.set(0, -o.offsetY, 0);
    canvas.style.touchAction = 'pan-y'; canvas.style.cursor = 'grab';
  } else camera.lookAt(0, -o.offsetY, 0);

  let mx = 0, my = 0, sp = null, time = 0, last = 0, raf = 0, visible = false, W = 0, H = 0;
  const move = (e) => { const r = el.getBoundingClientRect(); mx = (e.clientX - r.left - r.width / 2) / innerWidth; my = (e.clientY - r.top - r.height / 2) / innerHeight; };
  if (o.mouse) addEventListener('pointermove', move);

  function render(dt) {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    if (w !== W || h !== H) {
      W = w; H = h;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = camera.aspect < 1 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(rad(o.fov) / 2) / camera.aspect)) : o.fov;
      camera.updateProjectionMatrix();
    }
    const still = REDUCED;
    if (!still) {
      time += dt;
      spinner.rotation.y += dt * o.spin;
      stage.position.y = Math.sin(time * 1.4) * 0.09 * o.float;
      if (mixer) mixer.update(dt);
    }
    const target = window.Webby && (o.scrollSpin || o.scrollTilt || o.scrollZoom) ? window.Webby.progressOf(el) : 0.5;
    sp = sp === null ? target : sp + (target - sp) * Math.min(1, dt * 7);
    const s = sp - 0.5;
    stage.rotation.y += (s * o.scrollSpin * Math.PI * 2 + mx * o.mouse * 1.6 - stage.rotation.y) * (dt ? Math.min(1, dt * 9) : 1);
    stage.rotation.x += (s * rad(o.scrollTilt) * 2 + my * o.mouse * 1.1 - stage.rotation.x) * (dt ? Math.min(1, dt * 9) : 1);
    stage.scale.setScalar(Math.max(0.05, 1 + s * o.scrollZoom));
    if (controls) controls.update();
    renderer.render(scene, camera);
  }
  const loop = (now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; render(dt); if (visible) raf = requestAnimationFrame(loop); };
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !visible) { visible = true; last = performance.now(); raf = requestAnimationFrame(loop); }
    else if (!e.isIntersecting) { visible = false; cancelAnimationFrame(raf); }
  }, { rootMargin: '100px' });
  io.observe(el);

  if (o.src) {
    el.classList.add('is-loading');
    loadModel(o.src).then((m) => place(m.object, m.clips), (err) => {
      console.error(`3D model failed to load: ${o.src}`, err);
      el.classList.add('is-error');
      el.dispatchEvent(new CustomEvent('model-error', { detail: String(err.message || err), bubbles: true }));
    }).finally(() => el.classList.remove('is-loading'));
  } else {
    place(new THREE.Mesh((SHAPES[o.shape] || SHAPES.knot)(), makeMaterial(o.material, css(el, o.color))), []);
  }

  return {
    scene, camera, renderer, model: pose,
    dispose() {
      dead = true; visible = false; cancelAnimationFrame(raf); io.disconnect();
      removeEventListener('pointermove', move);
      if (controls) controls.dispose();
      scene.traverse((n) => { if (n.geometry) n.geometry.dispose(); [].concat(n.material || []).forEach((m) => { Object.values(m).forEach((v) => v && v.isTexture && v.dispose()); m.dispose(); }); });
      env.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
      el.classList.remove('is-loaded', 'is-error', 'is-loading');
    },
  };
}

window.THREE = THREE;
window.Webby3D = { mount, instances: new Map() };
if (!EDITOR) {
  const init = () => document.querySelectorAll('[data-w3d]').forEach((el) => window.Webby3D.instances.set(el, mount(el)));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}
