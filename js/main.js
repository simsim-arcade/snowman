// 뽀득뽀득 — 첫눈 온 숲가 공터에서 눈사람 만들기. 점수 없음, 끝 없음.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { RGBELoader } from '../vendor/loaders/RGBELoader.js';
import { MeshoptDecoder } from '../vendor/libs/meshopt_decoder.module.js';
import { GroundedSkybox } from '../vendor/objects/GroundedSkybox.js';
import { SnowField, AREA, SNOW_H } from './snowfield.js';
import { SnowballSystem, LIFT_R, MAX_R } from './snowballs.js';
import { Items, KINDS } from './items.js';
import { makeArms } from './mittens.js';
import { AudioEngine } from './audio.js';
import { Snowfall, Puffs } from './fx.js';
import { Input } from './input.js';
import { t, setLang, onLang, applyStatic, getLang } from './i18n.js';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const isTouch = matchMedia('(pointer: coarse)').matches;
const quality = isTouch
  ? { res: 512, segments: 200, shadow: 1024, pixelRatio: 1.5, snow: 1400 }
  : { res: 768, segments: 320, shadow: 2048, pixelRatio: 1.75, snow: 3200 };
const EYE = 1.6, WALK = 1.35, RUN = 2.3, STEP = 0.68, BODY_R = 0.28;
const BODY_OK = 0.3, HEAD_OK = 0.18;   // 몸통 · 머리로 충분한 크기 (반지름 m)
const PITCH_MIN = -1.25, PITCH_MAX = 0.55;
const SUN_DIR = new THREE.Vector3(0.757, 0.47, 0.454).normalize();
const rand = (a, b) => a + Math.random() * (b - a);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// ── 렌더러 · 씬 ──
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc9d3df, 30, 95);
const fovFor = aspect => aspect < 1 ? 68 + (1 - aspect) * 30 : 68;   // 세로 화면은 시야를 넓힘
const camera = new THREE.PerspectiveCamera(fovFor(innerWidth / innerHeight), innerWidth / innerHeight, 0.03, 200);
camera.rotation.order = 'YXZ';
scene.add(camera);
const sun = new THREE.DirectionalLight(0xfff1de, 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(quality.shadow, quality.shadow);
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ── 불러오기 ──
const manager = new THREE.LoadingManager();
const texLoader = new THREE.TextureLoader(manager);
const gltfLoader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
const loadGLTF = path => new Promise((res, rej) => gltfLoader.load(path, res, undefined, rej));
const maxAniso = renderer.capabilities.getMaxAnisotropy();
function tex(path, color = false) {
  const t = texLoader.load(path);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, maxAniso);
  return t;
}
const set = name => ({ diff: tex(`assets/tex/${name}_diff.webp`, true), nor: tex(`assets/tex/${name}_nor.webp`), rough: tex(`assets/tex/${name}_rough.webp`) });

const startBtn = document.getElementById('startBtn');
let btnState = { key: 'loading' };
function setBtn(key, vars) { btnState = { key, vars }; startBtn.textContent = t(key, vars); }
manager.onProgress = (_, loaded, total) => { if (!ready) setBtn('loadingPct', { n: Math.round(loaded / total * 100) }); };

// ── 상태 ──
const player = { x: 0, z: 5, yaw: 0, pitch: -0.32, eye: EYE, phase: 0, nextStep: STEP, foot: 1, lean: 0 };
// mode: idle | making | pushing | carrying | decor
const act = { mode: 'idle', ball: null, timer: 0, near: null, leftBall: null, rollSpeed: 0 };
const prog = { made: false, photo: false, tipDecor: false, tipMore: false };
let field, balls, items, arms, snowfall, puffs, audio = null, input;
let ready = false, started = false, paused = false, shake = 0, breathTimer = 3;
const colliders = [];       // {x, z, r}
const TOOLS = [...KINDS, 'erase'];

async function init() {
  const snow = set('snow_fresh'), ballTex = set('snow_packed'), dirt = set('dirt');
  const [hdr, bg, stumpG, carrotG, branchG, bucketG, leafTex, leafMeta] = await Promise.all([
    new RGBELoader(manager).loadAsync('assets/env/snowy_forest_path_01_1k.hdr'),
    texLoader.loadAsync('assets/env/snowy_forest_bg.webp'),
    loadGLTF('assets/models/stump.glb'),
    loadGLTF('assets/models/carrot.glb'), loadGLTF('assets/models/branches.glb'), loadGLTF('assets/models/bucket.glb'),
    texLoader.loadAsync('assets/leaves/leaves_color.webp'), fetch('assets/leaves/leaves.json').then(r => r.json()),
  ]);
  leafTex.colorSpace = THREE.SRGBColorSpace; leafTex.anisotropy = 4;
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = hdr;
  scene.environmentIntensity = 0.95;
  // 배경: 고해상도 파노라마를 땅에 투영 (발밑으로 이어지는 숲길)
  bg.colorSpace = THREE.SRGBColorSpace; bg.mapping = THREE.EquirectangularReflectionMapping;
  const sky = new GroundedSkybox(bg, 2.2, 90);
  sky.material.toneMapped = false; sky.material.fog = false;
  sky.material.color.setScalar(0.96);
  sky.position.y = 2.2 - 0.02;
  scene.add(sky);

  field = new SnowField(scene, { tex: { snowDiff: snow.diff, snowNor: snow.nor, snowRough: snow.rough, leafDiff: dirt.diff, leafNor: dirt.nor, leafRough: dirt.rough }, res: quality.res, segments: quality.segments, sunDir: SUN_DIR });
  balls = new SnowballSystem(scene, { tex: { ...ballTex, leaf: dirt.diff } });
  items = new Items({ carrot: carrotG.scene, branches: branchG.scene, bucket: bucketG.scene }, { leaf: leafTex, leafMeta });
  buildWorld({ stump: stumpG.scene });
  buildPalette(hdr);
  arms = makeArms(camera);
  snowfall = new Snowfall(scene, quality.snow);
  puffs = new Puffs(scene);
  scene.add(marker);

  input = new Input(canvas, {
    isTouch, joystick: document.getElementById('joystick'),
    onAction: doAction, onAlt: doAlt, onPhoto: takePhoto,
    onDecor: () => (act.mode === 'decor' ? exitDecor() : context().act?.key === 'decorate' && enterDecor()),
    onPick: n => act.mode === 'decor' && TOOLS[n] && selectTool(TOOLS[n]),
    onUndo: () => act.mode === 'decor' && undo(),
    onTap: (x, y, button) => { if (act.mode === 'decor') { if (button === 2) eraseAt(x, y); else tapDecor(x, y); } else if (!isTouch) doAction(); },
    onHover: (x, y) => { decor.pointer = x === null ? null : { x, y }; },
  });
  if (DEBUG) window.__snow = { input, player, act, balls, field, items, arms, camera, scene, doAction, doAlt, enterDecor, exitDecor, selectTool, undo, tapDecor, decor, context, prog, THREE };
  ready = true;
  startBtn.disabled = false;
  setBtn('start');
  if (DEBUG) window.__ready = true;
}

// ── 공터 꾸미기: 나무 상자(소품) · 그루터기 · 어린 전나무 ──
function prep(scene) {
  scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return scene;
}
// 위를 향한 면에 눈이 쌓인 재질
function snowify(mat, amount = 0.55) {
  const m = mat.clone();
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying vec3 vWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal); vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying vec3 vWP;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float nn = fract(sin(dot(floor(vWP * 22.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float sn = smoothstep(${(1 - amount).toFixed(2)}, ${(1 - amount + 0.25).toFixed(2)}, normalize(vWN).y + nn * 0.25 - 0.1);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), sn);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.9, sn);');
  };
  return m;
}
function buildWorld(models) {
  // 그루터기
  const stumps = [[3.6, -2.2, 0.8, 0.9], [-5.5, -4.5, 2.1, 0.7], [6.5, 6.2, 4, 1.1]];
  for (const [x, z, ry, s] of stumps) {
    const o = models.stump.clone(true);
    o.traverse(m => { if (m.isMesh) m.material = snowify(m.material, 0.5); });
    prep(o); o.scale.setScalar(s); o.position.set(x, -0.05, z); o.rotation.y = ry;
    scene.add(o);
    colliders.push({ x, z, r: 0.55 * s });
  }
}

// ── 가까운 눈덩이 (조준 대신 앞에 있는 것) ──
function fwdXZ() { return new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)); }
function rightXZ() { return new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw)); }
// 쌓인 눈사람은 맨 아래 공으로 대표
function nearBall(exclude, maxGap = 1.1) {
  const f = fwdXZ();
  let best = null, bestScore = 1e9;
  for (const b of balls.balls) {
    if (b === exclude || b.below || b.state === 'carried' || b.state === 'forming') continue;
    const dx = b.x - player.x, dz = b.z - player.z, d = Math.hypot(dx, dz) || 1e-3, gap = d - b.r;
    if (gap > maxGap) continue;
    const cos = (dx * f.x + dz * f.z) / d;
    if (cos < 0.5) continue;
    const score = gap + (1 - cos) * 1.8;
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}
const stackOf = base => { const a = [base]; while (a.at(-1).above) a.push(a.at(-1).above); return a; };
const biggest = () => balls.balls.reduce((m, b) => (!m || b.r > m.r ? b : m), null);

// 지금 할 수 있는 일: { act: {key, ok, run}, alt: {key, run}, sub, target }
function context() {
  const m = act.mode;
  if (!ready || m === 'making' || m === 'decor') return {};
  if (m === 'pushing') {
    const b = act.ball;
    const others = balls.balls.filter(o => o !== b);
    // 아직 머리가 없는 몸통이 있나 (다 만든 눈사람은 빼고)
    const hasBody = others.some(o => !o.above && !o.below && o.r >= BODY_OK);
    let sub = isTouch ? 'subPushTouch' : 'subPush';
    if (b.r >= MAX_R) sub = 'subHeavy';
    else if (hasBody && b.r >= HEAD_OK && b.r <= LIFT_R) sub = 'subPushHead';
    else if (!hasBody && b.r >= BODY_OK) sub = 'subPushBig';
    return { act: b.r <= LIFT_R ? { key: 'lift', run: () => lift(b) } : null, sub, target: null };
  }
  if (m === 'carrying') {
    const b = act.ball, T0 = nearBall(b, 1.3);
    if (T0) {
      const T = stackOf(T0).at(-1);
      if (b.r > T.r * 1.15) return { act: { key: 'tooBig', ok: false }, target: T0 };
      if (T.top + b.r * 1.6 > 2.5) return { act: { key: 'tooHigh', ok: false }, target: T0 };
      return { act: { key: 'stack', run: () => stack(b, T) }, target: T0 };
    }
    return { act: { key: 'putDown', run: putDown }, alt: { key: 'putRoll', run: () => { const b2 = act.ball; putDown(); startPush(b2); } }, sub: 'subCarry' };
  }
  // 빈손 (쌓은 눈사람은 조금 멀리서도 잡힘)
  const T = nearBall(null, 1.1) || (s => s && s.above ? s : null)(nearBall(null, 1.6));
  if (T && T.above) {
    const top = stackOf(T).at(-1);
    return { act: { key: 'decorate', run: enterDecor }, alt: { key: 'liftHead', run: () => lift(top) }, target: T };
  }
  if (T) return { act: T.r <= LIFT_R ? { key: 'lift', run: () => lift(T) } : null, sub: T.r <= LIFT_R ? 'subBall' : 'subBallBig', target: T };
  const p = makePoint();
  const enough = field.inside(p.x, p.z, 0.3) && field.depthAt(p.x, p.z) > 0.3;
  return { act: enough ? { key: 'makeBall', run: makeBall } : { key: 'noSnow', ok: false }, sub: balls.balls.length ? '' : 'subIdle' };
}
function doAction() {
  if (!started || paused || !ready) return;
  audio?.resume();
  const a = context().act;
  if (!a) return;
  if (a.ok === false) { audio?.strain(); shake = 0.12; return; }
  a.run();
}
function doAlt() {
  if (!started || paused || !ready) return;
  context().alt?.run();
}

// ── 할 일들 ──
function say(key, vars, dur = 2.2) {
  const el = document.getElementById('toast');
  el.textContent = t(key, vars); el.classList.add('show');
  clearTimeout(el.timer); el.timer = setTimeout(() => el.classList.remove('show'), dur * 1000);
}
function makePoint() { const f = fwdXZ(); return new THREE.Vector3(player.x + f.x * 0.52, 0, player.z + f.z * 0.52); }
function makeBall() {
  act.mode = 'making'; act.timer = 0; act.makePoint = makePoint(); act.pats = 0; act.ball = null;
}
function finishMake() {
  const b = act.ball;
  b.r = 0.095;
  b.x = act.makePoint.x; b.z = act.makePoint.z;
  b.y = field.heightAt(b.x, b.z) + b.r * 0.97;
  b.state = 'free'; act.ball = null; act.mode = 'idle';
  prog.made = true;
  startPush(b);
}
function startPush(b) {
  act.ball = b; b.state = 'pushed'; act.mode = 'pushing';
  act.heavyTold = false; act.leftBall = null;
  // 공 뒤로 붙어 섬
  const f = fwdXZ(), off = b.r + 0.42;
  act.pushFrom = { x: player.x, z: player.z }; act.pushTo = { x: b.x - f.x * off, z: b.z - f.z * off }; act.pushT = 0;
  audio?.pat(0.6);
}
function release() {
  const b = act.ball;
  b.state = 'free'; act.ball = null; act.mode = 'idle';
  act.leftBall = b;   // 멀어지기 전엔 다시 붙지 않게
}
function lift(b) {
  if (b.below) { b.below.above = null; b.below = null; }
  b.state = 'carried'; act.ball = b; act.mode = 'carrying';
  audio?.pat(0.8);
  puffs.burst(new THREE.Vector3(b.x, b.y - b.r * 0.8, b.z), 14, { speed: 0.6, size: 0.04 });
}
function putDown() {
  const b = act.ball, f = fwdXZ();
  b.x = player.x + f.x * (b.r + 0.42); b.z = player.z + f.z * (b.r + 0.42);
  if (blocked(b.x, b.z, b.r, b)) { b.x = player.x + f.x * (b.r + 0.3); b.z = player.z + f.z * (b.r + 0.3); }
  b.y = b.r * 0.97 + field.heightAt(b.x, b.z);
  b.state = 'free';
  audio?.thud(b.r * 0.5);
  puffs.burst(new THREE.Vector3(b.x, b.y - b.r * 0.9, b.z), 10 + b.r * 40, { speed: 0.8, size: 0.04 });
  act.ball = null; act.mode = 'idle'; act.leftBall = null;   // 내려놓고 바로 밀면 굴러감
}
function stack(b, T) {
  b.below = T; T.above = b;
  b.x = T.x + rand(-0.01, 0.01); b.z = T.z + rand(-0.01, 0.01);
  b.y = T.y + T.r * 0.84 + b.r * 0.84;
  b.state = 'stacked';
  act.ball = null; act.mode = 'idle';
  audio?.thud(b.r);
  shake = 0.25;
  const j = new THREE.Vector3(b.x, T.y + T.r * 0.85, b.z);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; puffs.spawn(j.x + Math.cos(a) * b.r * 0.7, j.y, j.z + Math.sin(a) * b.r * 0.7, Math.cos(a) * 0.6, rand(0, 0.5), Math.sin(a) * 0.6, { size: 0.035, life: 0.7 }); }
  if (!prog.tipDecor) { prog.tipDecor = true; setTimeout(() => say('tipDecor', null, 3), 700); }
}

// 다른 것과 부딪히나
function blocked(x, z, r, self) {
  if (!field.inside(x, z, r + 0.2)) return true;
  for (const c of colliders) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (r + c.r) ** 2) return true;
  for (const b of balls.balls) {
    if (b === self || b.below || b.state === 'carried') continue;
    if ((x - b.x) ** 2 + (z - b.z) ** 2 < (r + b.r * 0.95) ** 2) return b;
  }
  return false;
}

// ── 이동: W/S 앞뒤 · A/D 돌기 ──
function updatePlayer(dt) {
  const look = input.takeLook();
  player.yaw -= look.dx;
  player.pitch = THREE.MathUtils.clamp(player.pitch - look.dy, PITCH_MIN, PITCH_MAX);
  const a = input.axes();
  if (act.mode === 'making') return;
  const b = act.mode === 'pushing' ? act.ball : null;
  player.yaw -= a.turn * (b ? 1.25 : act.mode === 'carrying' ? 1.8 : 1.9) * dt;
  // 뒤로 물러나면 손을 뗌
  if (b && act.pushT >= 1 && a.y < -0.3) { release(); return; }
  // 빈손으로 눈덩이 쪽으로 걸어가면 바로 붙어서 굴림
  if (act.leftBall && Math.hypot(act.leftBall.x - player.x, act.leftBall.z - player.z) > act.leftBall.r + 0.8) act.leftBall = null;
  if (act.mode === 'idle' && a.y > 0.3) {
    const o = nearBall(act.leftBall, 0.45);
    if (o && !o.above && o !== act.leftBall) {
      const dx = o.x - player.x, dz = o.z - player.z, f = fwdXZ();
      if ((dx * f.x + dz * f.z) / Math.hypot(dx, dz) > 0.8) { startPush(o); return; }
    }
  }
  let speed = (a.run ? RUN : WALK) * Math.abs(a.y) * Math.sign(a.y);
  if (a.y < 0) speed *= 0.6;
  if (b) speed *= THREE.MathUtils.clamp(1.15 - b.r * 1.25, 0.25, 0.9);
  if (act.mode === 'carrying') speed *= THREE.MathUtils.clamp(1.15 - act.ball.r * 0.6, 0.85, 1.1);   // 들고도 거의 평소 걸음으로
  if (b && b.r >= MAX_R && a.y > 0) { speed *= 0.04; if (!act.heavyTold) { act.heavyTold = true; say('tooHeavyRoll'); audio?.strain(); } }
  const f = fwdXZ();
  const vx = f.x * speed, vz = f.z * speed;
  const ox = player.x, oz = player.z;
  if (b) {
    // 밀기 시작 전 공 뒤로 자리 잡기
    if (act.pushT < 1) {
      act.pushT = Math.min(1, act.pushT + dt * 4);
      const k = act.pushT * act.pushT * (3 - 2 * act.pushT);
      const nx = act.pushFrom.x + (act.pushTo.x - act.pushFrom.x) * k, nz = act.pushFrom.z + (act.pushTo.z - act.pushFrom.z) * k;
      if (!blocked(nx, nz, BODY_R, b)) { player.x = nx; player.z = nz; }
      return;
    }
    const off = b.r + 0.42;
    const px = player.x + vx * dt, pz = player.z + vz * dt;
    const bx = px + f.x * off, bz = pz + f.z * off;
    const hit = blocked(bx, bz, b.r, b);
    if (hit && hit !== true) {
      // 다른 공을 밀어냄
      const o = hit, dx = o.x - bx, dz = o.z - bz, d = Math.hypot(dx, dz) || 1, need = b.r + o.r * 0.95 - d;
      const nx = o.x + dx / d * need, nz = o.z + dz / d * need;
      if (!o.above && !blocked(nx, nz, o.r, o) && o.r < b.r * 1.3) { o.roll(nx - o.x, nz - o.z); o.x = nx; o.z = nz; o.y = o.r * 0.97 + field.heightAt(o.x, o.z); }
    }
    if (!blocked(bx, bz, b.r, b) && !blocked(px, pz, BODY_R, b)) {
      const dx = bx - b.x, dz = bz - b.z, dist = Math.hypot(dx, dz);
      b.roll(dx, dz); b.x = bx; b.z = bz;
      player.x = px; player.z = pz;
      if (dist > 0.0005) rollGather(b, dist, dx, dz);
    }
    b.y = damp(b.y, b.r * 0.97 + field.heightAt(b.x, b.z), 20, dt);
  } else {
    const nx = player.x + vx * dt, nz = player.z + vz * dt;
    if (!blocked(nx, nz, BODY_R)) { player.x = nx; player.z = nz; }
    else if (!blocked(nx, player.z, BODY_R)) player.x = nx;
    else if (!blocked(player.x, nz, BODY_R)) player.z = nz;
  }
  const moved = Math.hypot(player.x - ox, player.z - oz);
  if (moved > 0.0003) {
    player.phase += moved / STEP * Math.PI;
    player.nextStep -= moved;
    if (player.nextStep <= 0) {
      player.nextStep = STEP * rand(0.92, 1.08);
      player.foot *= -1;
      const r = rightXZ(), fx = player.x + r.x * 0.11 * player.foot, fz = player.z + r.z * 0.11 * player.foot;
      const depth = field.depthAt(fx, fz);
      field.stampFoot(fx, fz, player.yaw, 0.62);
      audio?.footstep(player.foot * 0.2, a.run ? 1.1 : 0.85, depth < 0.3 ? 1 : 0);
      if (depth > 0.5 && Math.random() < 0.6) puffs.burst(new THREE.Vector3(fx + f.x * 0.1, field.heightAt(fx, fz) + 0.02, fz + f.z * 0.1), 4, { speed: 0.35, size: 0.02, life: 0.4 });
    }
  }
}
// 굴러간 자리 눈을 퍼 담음
function rollGather(b, dist, dx, dz) {
  const thin = field.depthAt(b.x, b.z) < 0.12;
  // 한 번 지나갈 때 눈을 1/3쯤 덜어냄 → 같은 자리를 세 번쯤 굴려야 흙이 보임
  const rad = THREE.MathUtils.clamp(b.r * 0.72, 0.07, 0.44);
  const vol = field.scrape(b.x, b.z, rad, 0.44 * dist / (rad * 1.35));
  if (b.r < MAX_R) b.grow(vol);
  if (thin) b.dirt = Math.min(1, b.dirt + dist * 0.25);
  act.rollSpeed = dist;
  // 앞에서 눈가루가 부서져 튐
  if (Math.random() < Math.min(1, dist * 25) && !thin) {
    const p = new THREE.Vector3(b.x + dx / dist * b.r * 0.7, field.heightAt(b.x, b.z) + 0.03, b.z + dz / dist * b.r * 0.7);
    puffs.burst(p, 2, { speed: 0.5, size: 0.025, life: 0.5, dir: new THREE.Vector3(dx / dist, 0.3, dz / dist) });
  }
}

// ── 들고 있는 공 · 쌓인 공 ──
const camFwd = new THREE.Vector3(), camRight = new THREE.Vector3(), camUp = new THREE.Vector3();
function updateBalls(dt) {
  camera.getWorldDirection(camFwd);
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion); camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  for (const b of balls.balls) {
    if (b.state === 'carried') {
      // 손이 화면 안에 보이게. 세로 화면(폰)에선 화면이 좁아 공이 앞을 다 가리니 더 아래 · 조금 멀리 듦
      const pf = THREE.MathUtils.clamp((1 - camera.aspect) / 0.5, 0, 1);
      const want = camera.position.clone().addScaledVector(camFwd, 0.42 + b.r * (1.25 + 0.55 * pf)).addScaledVector(camUp, -0.05 - b.r * (0.42 + 0.75 * pf));
      const k = 1 - Math.exp(-14 * dt);
      b.x += (want.x - b.x) * k; b.y += (want.y - b.y) * k; b.z += (want.z - b.z) * k;
    } else if (b.state === 'stacked' && b.below) {
      b.x = b.below.x; b.z = b.below.z;
      b.y = b.below.y + b.below.r * 0.84 + b.r * 0.84;
    }
    b.sync();
  }
}

// ── 두 손 (벙어리장갑) ──
const UP = new THREE.Vector3(0, 1, 0);
function updateArms(dt) {
  const R = arms.right, Lf = arms.left;
  camera.updateMatrixWorld(true);
  const m = act.mode, f = fwdXZ(), rt = rightXZ();
  if (DEBUG && window.__armPose) { window.__armPose(R, Lf, THREE); R.update(dt, 30); Lf.update(dt, 30); return; }
  if (m === 'making' && act.makePoint) {
    const p = act.makePoint, k = act.timer;
    const r = act.ball ? act.ball.r : 0.035;
    const gy = field.heightAt(p.x, p.z);
    if (k < 0.4) {
      // 손바닥을 아래로 눈을 긁어모음 (바깥에서 안으로)
      const s = 0.22 - k * 0.3;
      for (const [arm, sd] of [[R, 1], [Lf, -1]]) arm.reach(new THREE.Vector3(p.x + rt.x * s * sd - f.x * 0.04, gy + 0.015, p.z + rt.z * s * sd - f.z * 0.04), new THREE.Vector3(0, -1, 0).addScaledVector(rt, -sd * 0.25), f.clone().addScaledVector(rt, -sd * 0.35));
    } else {
      // 양손으로 위에서 감싸 꾹꾹 (손등이 보이고 손끝은 앞으로)
      const pat = Math.max(0, Math.sin((k - 0.4) * 14)) * 0.03;
      const c = new THREE.Vector3(p.x, gy + r * 0.9, p.z);
      for (const [arm, sd] of [[R, 1], [Lf, -1]]) {
        const dir = rt.clone().multiplyScalar(sd * 0.75).addScaledVector(UP, 0.65).addScaledVector(f, -0.15).normalize();
        arm.reach(c.clone().addScaledVector(dir, r + 0.005 + pat), dir.clone().negate(), f.clone().addScaledVector(UP, -0.2).addScaledVector(rt, -sd * 0.3));
      }
    }
    const near = act.ball ? [act.ball] : [];
    keepOut(near);
    R.update(dt, 18); Lf.update(dt, 18);
    keepOut(near, true); R.update(0, 18); Lf.update(0, 18);
  } else if ((m === 'pushing' || m === 'carrying') && act.ball) {
    const b = act.ball, ctr = b.mesh.position;
    const toCam = camera.position.clone().sub(ctr).setY(0).normalize();
    const side = new THREE.Vector3().crossVectors(UP, toCam).normalize();   // 내 기준 오른쪽
    for (const [arm, sd] of [[R, 1], [Lf, -1]]) {
      if (m === 'pushing') {
        // 공 뒤쪽을 어깨너비로 짚고 밈 (작은 공은 위쪽을 덮듯이)
        const small = THREE.MathUtils.clamp((0.3 - b.r) / 0.2, 0, 1);
        const spread = Math.min(0.16, b.r * 0.62) / b.r;
        const dir = toCam.clone().addScaledVector(side, sd * spread * 1.3).addScaledVector(UP, 0.85 + small * 0.6).normalize();
        const bob = Math.sin(player.phase + (sd > 0 ? 0 : Math.PI)) * 0.012;
        // 손끝은 공 윗면을 따라 앞으로 (손등이 보이게 얹어서 밈)
        const fingers = toCam.clone().negate().addScaledVector(UP, 0.35).addScaledVector(side, -sd * 0.15);
        arm.reach(ctr.clone().addScaledVector(dir, b.r).add(new THREE.Vector3(0, bob, 0)), dir.clone().negate(), fingers);
      } else {
        // 양옆에서 손바닥으로 끼워 듦: 손끝은 위 · 앞으로 비스듬히, 손등이 옆으로 보이게 (끝이 카메라를 향해 X자로 보이지 않게)
        const dir = side.clone().multiplyScalar(sd * 0.68).addScaledVector(toCam, 0.7).addScaledVector(UP, -0.08).normalize();
        const fingers = UP.clone().multiplyScalar(0.85).addScaledVector(side, sd * 0.3).addScaledVector(toCam, -0.2);
        arm.reach(ctr.clone().addScaledVector(dir, b.r), dir.clone().negate(), fingers);
      }
    }
    const near = balls.balls.filter(o => o === b || o.mesh.position.distanceTo(ctr) < b.r + o.r + 0.4);
    keepOut(near);
    R.update(dt, 16); Lf.update(dt, 16);
    keepOut(near, true); R.update(0, 16); Lf.update(0, 16);
  } else {
    R.lower(); Lf.lower();
    R.update(dt, 8); Lf.update(dt, 8);
  }
}

// 장갑이 눈덩이 · 바닥 속으로 들어가지 않게
// now: 이번 프레임에 실제로 그려질 자리까지 한 번 더 (공이 커지고 도는 걸 손이 늦게 따라가도 안 파묻히게)
function keepOut(list, now = false) {
  const cols = list.map(b => ({ center: b.mesh.position, quat: b.quat, r: b.r, surfAt: d => b.surfAt(d) }));
  const ground = (x, z) => field.heightAt(x, z);
  arms.right.resolve(cols, ground, now); arms.left.resolve(cols, ground, now);
}

// ── 1인칭 카메라 ──
function updateCamera(dt) {
  shake = Math.max(0, shake - dt * 1.5);
  let eye = EYE;
  if (act.mode === 'making') eye = 0.62;
  else if (act.mode === 'pushing' && act.ball) eye = THREE.MathUtils.clamp(0.62 + act.ball.r * 1.5, 0.78, 1.5);
  player.eye = damp(player.eye, eye, act.mode === 'making' ? 8 : 5, dt);
  const bob = Math.sin(player.phase) * 0.018;
  const groundY = field ? field.heightAt(player.x, player.z) * 0.5 : 0;
  const leanTo = act.mode === 'making' ? 0.22 : act.mode === 'pushing' && act.ball ? THREE.MathUtils.clamp(0.3 - act.ball.r * 0.45, 0.05, 0.25) : 0;
  player.lean = damp(player.lean, leanTo, 6, dt);
  const fw = fwdXZ();
  camera.position.set(player.x + fw.x * player.lean + rand(-1, 1) * shake * 0.01, groundY + player.eye + bob + rand(-1, 1) * shake * 0.01, player.z + fw.z * player.lean);
  // 시선은 알아서: 하고 있는 일을 내려다봄 (직접 둘러보면 잠깐 그대로 둠)
  if (ready && started && performance.now() - input.lastLook > 2200) {
    let want = -0.3;
    const lookAt = (x, y, z) => Math.atan2(y - camera.position.y, Math.hypot(x - camera.position.x, z - camera.position.z));
    if (act.mode === 'pushing' && act.ball) want = lookAt(act.ball.x, act.ball.y - act.ball.r * 0.3, act.ball.z) + 0.12;
    else if (act.mode === 'carrying') { const T = act.near; want = T ? lookAt(T.x, stackOf(T).at(-1).top, T.z) - 0.05 : -0.22; }
    else if (act.mode === 'idle' && act.near) { const top = stackOf(act.near).at(-1); want = lookAt(act.near.x, (act.near.y - act.near.r + top.top) / 2, act.near.z); }
    player.pitch = damp(player.pitch, THREE.MathUtils.clamp(want, -1.0, 0.2), 2.5, dt);
  }
  let pitch = player.pitch;
  if (act.mode === 'making') { act.pitchHold = damp(act.pitchHold ?? player.pitch, -0.95, 6, dt); pitch = act.pitchHold; } else act.pitchHold = null;
  camera.rotation.set(pitch, player.yaw, Math.sin(player.phase * 0.5) * 0.004);
}

// 지금 할 일 대상 표시: 발밑에 빛나는 고리
const marker = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
marker.rotation.x = -Math.PI / 2; marker.renderOrder = 3;
function updateMarker(dt, target) {
  const on = !!target && act.mode !== 'decor';
  marker.material.opacity = damp(marker.material.opacity, on ? 0.5 + Math.sin(performance.now() / 260) * 0.15 : 0, 8, dt);
  if (target) { marker.position.set(target.x, field.heightAt(target.x, target.z) + 0.025, target.z); marker.scale.setScalar(target.r * 1.15 + 0.12); }
}

// ── 단계 안내 ──
const stepsEl = document.getElementById('steps');
let stepsSig = '';
function snowmanBase() { return balls.balls.find(b => b.above && !b.below); }
function decorCount() { const base = snowmanBase(); return base ? stackOf(base).reduce((n, b) => n + b.decor.children.filter(c => !c.userData.preview).length, 0) : 0; }
function updateSteps() {
  const bs = balls.balls, base = snowmanBase();
  const done = [];
  done[0] = prog.made || bs.length > 0;
  done[1] = !!base || bs.some(b => b.r >= BODY_OK);
  done[2] = !!base || (done[1] && bs.filter(b => b.r >= HEAD_OK).length >= 2);
  done[3] = !!base;
  done[4] = !!base && decorCount() >= 3;
  done[5] = done[3] && prog.photo;
  const now = done.indexOf(false);
  // 굴리는 동안은 크기 막대
  let meter = -1;
  if (now === 1) meter = (biggest()?.r ?? 0) / BODY_OK;
  else if (now === 2) { const big = biggest(); const cur = act.ball && act.ball !== big ? act.ball : bs.filter(b => b !== big).reduce((m, b) => (!m || b.r > m.r ? b : m), null); meter = (cur?.r ?? 0) / HEAD_OK; }
  // 첫 눈사람을 다 만들고 나면: 몇 개 만들었는지 + 더 만들어도 된다는 안내
  const men = bs.filter(b => b.above && !b.below).length;
  if (now === -1) {
    const sig2 = 'men' + men + document.documentElement.lang;
    if (sig2 === stepsSig) return;
    stepsSig = sig2;
    stepsEl.innerHTML = `<li class="now"><i>✓</i>${t(men > 1 && getLang() === 'en' ? 'menDoneMany' : 'menDone', { n: men })}</li><li class="more">${t('moreSnowmen')}</li>`;
    return;
  }
  const sig = done.join() + now + (meter >= 0 ? Math.round(Math.min(1, meter) * 40) : '') + document.documentElement.lang;
  if (sig === stepsSig) return;
  stepsSig = sig;
  stepsEl.innerHTML = done.map((d, i) => {
    const cls = d ? 'done' : i === now ? 'now' : '';
    const bar = i === now && meter >= 0 ? `<div class="meter${meter >= 1 ? ' full' : ''}"><b style="width:${Math.min(100, meter * 100)}%"></b></div>` : '';
    return `<li class="${cls}"><i>${d ? '✓' : i + 1}</i>${t('step' + (i + 1))}</li>${bar}`;
  }).join('');
}

// ── 하단 안내 ──
const actionBtn = document.getElementById('actionBtn'), subEl = document.getElementById('sub'), keysEl = document.getElementById('keys');
let hudSig = '';
function updateHud(ctx) {
  const a = ctx.act, alt = ctx.alt;
  let sub = ctx.sub ? t(ctx.sub) : '';
  if (alt && !isTouch) sub = (sub ? sub + ' · ' : '') + `E ${t(alt.key)}`;
  const sig = `${a?.key}|${a?.ok}|${sub}|${alt?.key}|${document.documentElement.lang}`;
  if (sig === hudSig) return;
  hudSig = sig;
  actionBtn.hidden = !a;
  if (a) {
    actionBtn.querySelector('b').textContent = t(a.key);
    actionBtn.classList.toggle('no', a.ok === false);
    actionBtn.style.animation = 'none'; void actionBtn.offsetWidth; actionBtn.style.animation = '';
  }
  subEl.textContent = sub;
  altBtn.hidden = !(alt && isTouch);
  if (alt) altBtn.textContent = t(alt.key);
}
actionBtn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); doAction(); });
const altBtn = document.createElement('button');
altBtn.className = 'chip'; altBtn.hidden = true;
document.getElementById('actionBar').insertBefore(altBtn, actionBtn);
altBtn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); doAlt(); });

// ── 꾸미기: 눈사람 정면으로 시점을 옮기고, 마우스로 눌러 붙임 ──
const decor = { base: null, yaw: 0, pitch: 0.12, dist: 3, center: new THREE.Vector3(), tool: 'coal', variant: 0, seed: Math.random(), preview: null, pointer: null, undo: [], camPos: new THREE.Vector3(), camQ: new THREE.Quaternion() };
const decorUI = document.getElementById('decorUI'), paletteEl = document.getElementById('palette'), decorHint = document.getElementById('decorHint');
const ray = new THREE.Raycaster();
function enterDecor() {
  const base = act.near && act.near.above ? act.near : snowmanBase();
  if (!base) return;
  input.takeZoom();
  const all = stackOf(base), top = all.at(-1);
  const ground = field.heightAt(base.x, base.z);
  const h = top.y + top.r * 1.35 - ground;
  decor.base = base;
  decor.center.set(base.x, ground + h * 0.5, base.z);
  decor.yaw = Math.atan2(player.x - base.x, player.z - base.z);
  decor.pitch = 0.12;
  act.mode = 'decor';
  decor.camPos.copy(camera.position); decor.camQ.copy(camera.quaternion);
  document.body.classList.add('decorating');
  document.getElementById('hud').hidden = true; decorUI.hidden = false;
  canvas.classList.add('decor');
  input.stickEnabled = false; input.releaseStick();
  decorHint.textContent = t(isTouch ? 'decorHintTouch' : 'decorHint');
  // 팔레트 · 위 버튼에 가리지 않는 빈 자리에 눈사람이 꽉 차게
  const frac = decorFrame();
  const vFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * frac);
  const hFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
  decor.dist = Math.max(h * 0.5 * 1.12 / Math.tan(vFov), (base.r + 0.12) / Math.tan(hFov)) + base.r * 0.8;
  decor.minDist = decor.dist * 0.6;   // 아주 작은 눈사람은 더 가까이 볼 수 있게
  selectTool(decor.tool);
  updateUndoBtn();
  audio?.pick();
}
// 꾸미기 화면: 화면 위 버튼과 아래 팔레트 사이 빈 칸의 가운데가 카메라 중심이 되게 시야를 옮김. 빈 칸 높이 비율을 돌려줌
function decorFrame() {
  const H = innerHeight, W = innerWidth;
  const topBar = document.querySelector('.decorTop').getBoundingClientRect(), pal = paletteEl.getBoundingClientRect(), hint = decorHint.getBoundingClientRect();
  let top = topBar.bottom + 6, bottom = pal.top - 6;
  if (hint.height) { if (hint.top > H / 2) bottom = Math.min(bottom, hint.top - 4); else top = Math.max(top, hint.bottom + 4); }
  if (bottom - top < H * 0.35) { top = 0; bottom = H; }
  camera.setViewOffset(W, H, 0, H / 2 - (top + bottom) / 2, W, H);
  return (bottom - top) / H;
}
function exitDecor() {
  clearPreview();
  camera.clearViewOffset();
  const base = decor.base;
  act.mode = 'idle';
  // 눈사람 앞에 서서 바라봄
  const d = base.r + 1.25;
  player.x = base.x + Math.sin(decor.yaw) * d; player.z = base.z + Math.cos(decor.yaw) * d;
  player.yaw = Math.atan2(-(base.x - player.x), -(base.z - player.z));
  player.pitch = -0.1;
  document.body.classList.remove('decorating');
  document.getElementById('hud').hidden = false; decorUI.hidden = true;
  canvas.classList.remove('decor', 'over');
  input.stickEnabled = true;
  if (decorCount() >= 1 && !prog.photo) setTimeout(() => say('tipPhoto', null, 3), 400);
  maybeTipMore();
}
function selectTool(k) {
  if (decor.tool !== k) clearPreview();
  decor.tool = k;
  decor.variant = Math.floor(rand(0, 12)); decor.seed = Math.random();
  paletteEl.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.kind === k));
  decorHint.textContent = t(k === 'erase' ? 'decorHintErase' : isTouch ? 'decorHintTouch' : 'decorHint');
}
function ndc(x, y) { return new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); }
// 눈사람 공에 닿는 곳
function hitSnowman(x, y) {
  if (!decor.base) return null;
  ray.setFromCamera(ndc(x, y), camera);
  const hits = ray.intersectObjects(stackOf(decor.base).map(b => b.mesh), false);
  const h = hits[0];
  if (!h) return null;
  return { ball: h.object.userData.ball, point: h.point, normal: h.face.normal.clone().transformDirection(h.object.matrixWorld) };
}
function hitDecoration(x, y) {
  if (!decor.base) return null;
  ray.setFromCamera(ndc(x, y), camera);
  const objs = [];
  for (const b of stackOf(decor.base)) for (const c of b.decor.children) if (!c.userData.preview) c.traverse(m => { if (m.isMesh && m.visible) objs.push(m); });
  const h = ray.intersectObjects(objs, false)[0];
  return h ? h.object.userData.itemRoot : null;
}
// 소품을 어디에 붙일지: 모자는 맨 위, 목도리는 목, 나머진 누른 곳
function placement(kind, hit) {
  const all = stackOf(decor.base), top = all.at(-1);
  const toCam = camera.position.clone().sub(decor.center).setY(0).normalize();
  if (kind === 'beanie' || kind === 'bucket') {
    const dir = hit && hit.ball === top ? hit.point.clone().sub(top.mesh.position).normalize().lerp(UP, 0.75).normalize() : UP.clone().addScaledVector(toCam, 0.15).normalize();
    return { ball: top, point: top.mesh.position.clone().addScaledVector(dir, top.r), normal: dir };
  }
  if (kind === 'scarf') {
    const head = all.length > 1 ? all.at(-1) : top;
    const sideBit = hit ? hit.point.clone().sub(head.mesh.position).setY(0).normalize() : toCam;
    const dir = sideBit.multiplyScalar(0.55).addScaledVector(UP, -0.83).normalize();
    return { ball: head, point: head.mesh.position.clone().addScaledVector(dir, head.r), normal: dir };
  }
  return hit;
}
function ghost(item, on) {
  item.traverse(m => {
    if (!m.isMesh) return;
    if (on) { m.userData.mat = m.material; m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.55; m.castShadow = false; }
    else if (m.userData.mat) { m.material.dispose(); m.material = m.userData.mat; delete m.userData.mat; m.castShadow = true; }
  });
  item.userData.preview = on;
}
function clearPreview() {
  if (!decor.preview) return;
  const p = decor.preview;
  p.removeFromParent();
  ghost(p, false);
  if (p.userData.kind === 'leaf') p.children[0].geometry.dispose();
  decor.preview = null;
}
function showPreview(hit) {
  const kind = decor.tool;
  const pl = placement(kind, hit);
  if (!pl) { decor.preview?.removeFromParent(); return; }
  if (!decor.preview) {
    decor.preview = items.make(kind, decor.variant);
    decor.preview.userData.seed = decor.seed;
    ghost(decor.preview, true);
  }
  items.attach(pl.ball, decor.preview, pl.point, pl.normal);
}
const SINGLE = { scarf: ['scarf'], beanie: ['beanie', 'bucket'], bucket: ['beanie', 'bucket'], mouth: ['mouth'] };
function tapDecor(x, y) {
  if (decor.tool === 'erase') { eraseAt(x, y); return; }
  const hit = hitSnowman(x, y);
  if (!hit) return;
  showPreview(hit);
  const it = decor.preview;
  if (!it || !it.parent) return;
  ghost(it, false);
  decor.preview = null;
  // 하나만 있어야 하는 것(목도리 · 모자 · 입)은 바꿔 끼움
  const removed = [];
  if (SINGLE[it.userData.kind]) {
    for (const b of stackOf(decor.base)) for (const c of [...b.decor.children]) {
      if (c !== it && SINGLE[it.userData.kind].includes(c.userData.kind)) { removed.push({ item: c, ball: b }); c.removeFromParent(); }
    }
  }
  decor.undo.push({ added: it, removed });
  updateUndoBtn();
  audio?.poke(it.userData.kind);
  const p = new THREE.Vector3(); it.getWorldPosition(p);
  puffs.burst(hit ? hit.point : p, 6, { speed: 0.4, size: 0.018, life: 0.4 });
  decor.variant = Math.floor(rand(0, 12)); decor.seed = Math.random();
  if (decor.pointer) showPreview(hitSnowman(decor.pointer.x, decor.pointer.y));
}
function eraseAt(x, y) {
  const root = hitDecoration(x, y);
  if (!root) return;
  const ball = root.userData.ball;
  root.removeFromParent();
  decor.undo.push({ added: null, removed: [{ item: root, ball }] });
  updateUndoBtn();
  audio?.pick();
}
function undo() {
  const u = decor.undo.pop();
  if (!u) return;
  u.added?.removeFromParent();
  for (const r of u.removed) { r.ball.decor.add(r.item); r.ball.sync(); }
  updateUndoBtn();
  audio?.pick();
}
const undoBtn = document.getElementById('undoBtn');
function updateUndoBtn() { undoBtn.disabled = !decor.undo.length; }
undoBtn.addEventListener('click', undo);
document.getElementById('doneBtn').addEventListener('click', exitDecor);
document.getElementById('decorPhotoBtn').addEventListener('click', takePhoto);
function updateDecor(dt) {
  const look = input.takeLook();
  const a = input.axes();
  decor.yaw -= look.dx * 1.3 + a.turn * 1.6 * dt;
  decor.pitch = THREE.MathUtils.clamp(decor.pitch + look.dy * 0.8 - a.y * 0.8 * dt, -0.05, 0.75);
  decor.dist = THREE.MathUtils.clamp(decor.dist * Math.exp(input.takeZoom() * 0.001), Math.min(1.2, decor.minDist ?? 1.2), 6);
  const c = decor.center;
  const want = new THREE.Vector3(c.x + Math.sin(decor.yaw) * Math.cos(decor.pitch) * decor.dist, c.y + Math.sin(decor.pitch) * decor.dist, c.z + Math.cos(decor.yaw) * Math.cos(decor.pitch) * decor.dist);
  want.y = Math.max(want.y, field.heightAt(want.x, want.z) + 0.3);
  const k = 1 - Math.exp(-7 * dt);
  decor.camPos.lerp(want, k);
  const m = new THREE.Matrix4().lookAt(decor.camPos, c, UP);
  decor.camQ.slerp(new THREE.Quaternion().setFromRotationMatrix(m), k);
  camera.position.copy(decor.camPos); camera.quaternion.copy(decor.camQ);
  camera.updateMatrixWorld(true);
  // 마우스 아래 미리보기
  const p = decor.pointer;
  if (p && decor.tool !== 'erase') {
    const hit = hitSnowman(p.x, p.y);
    canvas.classList.toggle('over', !!hit);
    if (hit) showPreview(hit); else decor.preview?.removeFromParent();
  } else {
    if (decor.preview?.parent) decor.preview.removeFromParent();
    canvas.classList.toggle('over', !!(p && decor.tool === 'erase' && hitDecoration(p.x, p.y)));
  }
}

// 팔레트 그림: 소품 모양 그대로 작은 그림을 찍어 둠
function buildPalette(env) {
  const S = 160, r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(S, S); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  const sc = new THREE.Scene(); sc.environment = env; sc.environmentIntensity = 1.1;
  const l = new THREE.DirectionalLight(0xffffff, 1.6); l.position.set(1, 2, 2); sc.add(l);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  const views = { coal: [0.5, 0.7, 0], carrot: [0.15, 0.3, 0.9], mouth: [0, 0.1, 0], branch: [0.1, 0.4, 0.8], leaf: [1.25, 0, -0.6], scarf: [0.6, 0, 0], beanie: [0.25, 0.4, 0], bucket: [0.35, 0.3, 0] };
  const urls = {};
  for (const k of KINDS) {
    const o = items.make(k, k === 'leaf' ? 2 : k === 'branch' ? 1 : 2, false);
    if (k === 'scarf') { o.children[0].visible = true; if (o.children[1]) o.children[1].visible = false; }
    o.rotation.set(...views[k]);
    sc.add(o);
    const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()).length();
    const fit = k === 'branch' || k === 'carrot' ? 1.2 : k === 'leaf' ? 1.15 : 1.35;
    cam.position.set(c.x, c.y + sz * 0.15, c.z + sz * fit); cam.lookAt(c);
    r.render(sc, cam);
    urls[k] = r.domElement.toDataURL('image/png');
    sc.remove(o);
  }
  r.dispose();
  const eraseIco = '<span class="ico"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20H8l-4-4a2 2 0 0 1 0-2.8l9.2-9.2a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8L13 18"/><path d="m8 11 6 6"/></svg></span>';
  paletteEl.innerHTML = TOOLS.map((k, i) => `<button data-kind="${k}">${k === 'erase' ? eraseIco : `<img src="${urls[k]}" alt="">`}<span data-i18n="pal_${k}">${t('pal_' + k)}</span><kbd>${i + 1}</kbd></button>`).join('');
  paletteEl.querySelectorAll('button').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); selectTool(b.dataset.kind); }));
}

// ── 사진 ──
function takePhoto() {
  if (!started || !ready) return;
  audio?.shutter();
  document.body.classList.add('shooting');
  const vis = [arms.right.hand.visible, arms.left.hand.visible, arms.right.sleeve.visible, arms.left.sleeve.visible, marker.visible];
  arms.right.setVisible(false); arms.left.setVisible(false); marker.visible = false;
  const pv = decor.preview, pvParent = pv?.parent;
  pv?.removeFromParent();
  renderer.render(scene, camera);
  canvas.toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `snowman-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
  if (pvParent) pvParent.add(pv);
  arms.right.hand.visible = vis[0]; arms.left.hand.visible = vis[1]; arms.right.sleeve.visible = vis[2]; arms.left.sleeve.visible = vis[3]; marker.visible = vis[4];
  document.body.classList.remove('shooting');
  const fl = document.getElementById('flash');
  fl.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => fl.classList.remove('on')));
  if (snowmanBase()) prog.photo = true;
  setTimeout(() => say('saved'), 400);
  maybeTipMore();
}
// 첫 눈사람을 사진까지 찍으면 한 번: 하나 더 만들어 보라고
function maybeTipMore() {
  if (!prog.photo || prog.tipMore || act.mode === 'decor') return;
  prog.tipMore = true;
  setTimeout(() => say('tipMore', null, 3.6), 2600);
}
document.getElementById('photoBtn').addEventListener('click', e => { e.stopPropagation(); takePhoto(); });

// ── 시작 · 멈춤 ──
const intro = document.getElementById('intro');
function setPaused(value) {
  paused = value;
  input.enabled = !paused;
  intro.classList.toggle('hide', !paused);
  document.body.classList.toggle('playing', !paused);
  if (paused) { setBtn('resume'); input.keys.clear(); }
}
startBtn.addEventListener('click', () => {
  if (!audio) audio = new AudioEngine();
  audio.resume();
  started = true; input.enabled = true;
  setPaused(false);
  if (act.mode !== 'decor') document.getElementById('hud').hidden = false;
  if (isTouch) { document.body.classList.add('touch'); document.getElementById('joystick').hidden = false; }
  keysEl.textContent = isTouch ? '' : t('keysDesktop');
});
addEventListener('keydown', e => {
  if (e.code !== 'Escape' || !started) return;
  if (act.mode === 'decor' && !paused) exitDecor(); else setPaused(!paused);
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.fov = fovFor(camera.aspect); camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
  snowfall?.resize(); puffs?.resize();
  if (act.mode === 'decor') decorFrame();
});

// ── 루프 ──
const clock = new THREE.Clock();
// 느린 기기면 해상도를 조금씩 낮춤 (2초 평균이 40fps 아래일 때)
const perf = { t: 0, n: 0, ratio: renderer.getPixelRatio() };
function adaptQuality(raw) {
  if (!started || paused || document.hidden || raw > 0.25) return;
  perf.t += raw; perf.n++;
  if (perf.t < 2) return;
  const avg = perf.t / perf.n; perf.t = 0; perf.n = 0;
  if (avg > 1 / 40 && perf.ratio > 0.85) {
    perf.ratio = Math.max(0.85, perf.ratio - 0.25);
    renderer.setPixelRatio(perf.ratio); renderer.setSize(innerWidth, innerHeight);
  }
}

function frame() {
  requestAnimationFrame(frame);
  const raw = clock.getDelta();
  const dt = Math.min(raw, 0.05);
  adaptQuality(raw);
  if (ready) {
    act.rollSpeed = 0;
    const playing = started && !paused;
    if (act.mode === 'decor') {
      if (playing) updateDecor(dt);
    } else {
      if (playing) updatePlayer(dt);
      if (act.mode === 'making') {
        act.timer += dt;
        const patN = act.timer > 0.4 ? Math.floor((act.timer - 0.4) * 14 / (Math.PI * 2) + 0.25) : 0;
        if (patN > act.pats) { act.pats = patN; audio?.pat(0.8); puffs.burst(act.makePoint.clone().setY(field.heightAt(act.makePoint.x, act.makePoint.z) + 0.08), 5, { speed: 0.4, size: 0.02, life: 0.35 }); }
        const mp = act.makePoint;
        if (act.timer < 1.2) field.carve(mp.x, mp.z, 0.08 + act.timer * 0.14, Math.max(0.45, 1 - act.timer * 0.6), 0.6);
        if (act.timer > 0.4) {
          if (!act.ball) { act.ball = balls.create(mp.x, mp.z, 0.03); act.ball.state = 'forming'; }
          const b = act.ball;
          b.r = 0.03 + Math.min(1, (act.timer - 0.4) / 1.0) * 0.065;
          b.x = mp.x; b.z = mp.z;
          b.y = field.heightAt(b.x, b.z) + b.r * 0.9;
          b.roll(0, 0.004);
        }
        if (act.timer > 1.45) finishMake();
      }
      updateCamera(dt);
    }
    updateBalls(dt);
    if (act.mode !== 'decor') {
      const ctx = context();
      act.near = ctx.target ?? null;
      if (playing) updateHud(ctx);
      updateMarker(dt, ctx.target);
    } else updateMarker(dt, null);
    if (playing) updateSteps();
    updateArms(dt);
    field.flush();
    snowfall.update(dt, camera.position);
    puffs.update(dt, (x, z) => field.heightAt(x, z));
    if (audio) {
      audio.ambience(dt);
      const b = act.mode === 'pushing' ? act.ball : null;
      audio.roll(dt, b ? act.rollSpeed / dt : 0, b ? b.r : 0, b && field.depthAt(b.x, b.z) < 0.12);
    }
    breathTimer -= dt;
    if (breathTimer <= 0 && playing && act.mode !== 'decor') { breathTimer = rand(3.2, 5); puffs.breath(camera); }
  } else updateCamera(dt);
  renderer.render(scene, camera);
}
init().catch(error => { console.error(error); setBtn('loadFail'); });

// ── 언어 ──
document.querySelectorAll('.lang button').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
onLang(() => { startBtn.textContent = t(btnState.key, btnState.vars); hudSig = ''; stepsSig = ''; if (started) keysEl.textContent = isTouch ? '' : t('keysDesktop'); });
applyStatic();
setBtn(btnState.key);
frame();
