// 꾸미기 소품: 나무 상자 위 · 옆에 놓여 있고, 집어서 눈덩이 아무 데나 꽂는다.
// 석탄 · 석탄 미소(입) · 당근(실제 스캔) · 나뭇가지(Poly Haven 스캔) · 나뭇잎(ambientCG 스캔) · 나무 양동이 · 털모자 · 목도리
import * as THREE from 'three';
import { knitTextures, knitMaterial, scaleUV } from './knit.js';

export const KINDS = ['coal', 'carrot', 'mouth', 'branch', 'leaf', 'scarf', 'beanie', 'bucket'];

// 모델을 원점 중심 · 미터 단위로 정리한 새 그룹
function normalize(object, { center = true } = {}) {
  object.updateMatrixWorld(true);
  const wrap = new THREE.Group();
  object.traverse(o => {
    if (!o.isMesh) return;
    const m = new THREE.Mesh(o.geometry.clone().applyMatrix4(o.matrixWorld), o.material);
    m.castShadow = true; m.receiveShadow = true;
    wrap.add(m);
  });
  if (center) {
    const box = new THREE.Box3().setFromObject(wrap), c = box.getCenter(new THREE.Vector3());
    wrap.children.forEach(m => m.geometry.translate(-c.x, -c.y, -c.z));
  }
  return wrap;
}

// 긴 축을 +Y로 세우고, 굵은 쪽(뿌리 · 밑동)이 아래(-Y)로 가게
function alignLong(geo, thickEndDown = true) {
  geo.computeBoundingBox();
  const s = geo.boundingBox.getSize(new THREE.Vector3());
  if (s.x >= s.y && s.x >= s.z) geo.rotateZ(Math.PI / 2);
  else if (s.z >= s.y && s.z >= s.x) geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  const b = geo.boundingBox, p = geo.attributes.position, mid = (b.min.y + b.max.y) / 2;
  let top = 0, bot = 0, nt = 0, nb = 0;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    if (p.getY(i) > mid + (b.max.y - mid) * 0.7) { top += r; nt++; } else if (p.getY(i) < mid - (mid - b.min.y) * 0.7) { bot += r; nb++; }
  }
  if ((top / Math.max(1, nt) > bot / Math.max(1, nb)) === thickEndDown) geo.rotateX(Math.PI);
  geo.computeBoundingBox();
  geo.translate(0, -geo.boundingBox.min.y, 0);   // 밑동이 원점
  geo.computeBoundingBox();
}

// 나뭇가지 팔: 굵은 밑동에서 가늘어지며 살짝 휘고, 끝에서 두세 갈래(손가락)로 갈라짐.
// 밑동이 원점, 길이 방향 +Y, 갈래는 대략 XY 평면(±X)으로 벌어짐. 나무껍질은 Poly Haven 가지 스캔 텍스처의 한 줄기를 씀
function branchObject(mat, seed, len = 0.66) {
  const rnd = (i) => { const v = Math.sin(seed * 91.3 + i * 17.7) * 43758.5; return v - Math.floor(v); };
  const group = new THREE.Group();
  const limb = (from, dirV, len, r0, r1, bend, depth, idx) => {
    const pts = [], n = 7;
    const side = new THREE.Vector3(1, 0, 0).addScaledVector(dirV, -dirV.x).normalize();
    const wob = new THREE.Vector3(0, 0, 1).addScaledVector(dirV, -dirV.z).normalize();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push(from.clone().addScaledVector(dirV, t * len)
        .addScaledVector(side, Math.sin(t * Math.PI * 0.9) * bend * len)
        .addScaledVector(wob, Math.sin(t * Math.PI * 2 + seed + idx) * 0.03 * len));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const seg = depth === 0 ? 24 : 10, rs = depth === 0 ? 9 : 6;
    const g = new THREE.TubeGeometry(curve, seg, 1, rs, false);
    const pos = g.attributes.position, uv = g.attributes.uv, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= seg; i++) {
      const t = i / seg; curve.getPointAt(t, c);
      // 마디 부근이 살짝 굵은, 끝으로 가늘어지는 반지름
      const r = THREE.MathUtils.lerp(r0, r1, Math.pow(t, 0.8)) * (1 + 0.12 * Math.max(0, Math.sin(t * 19 + idx * 2)) ** 6);
      for (let j = 0; j <= rs; j++) {
        const k = i * (rs + 1) + j;
        v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
        pos.setXYZ(k, v.x, v.y, v.z);
        uv.setXY(k, 0.13 + (j / rs) * 0.07, 0.05 + t * len * 1.1);
      }
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    // 끝 마개
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r1, rs, 4), mat); cap.position.copy(curve.getPointAt(1)); group.add(cap);
    return curve;
  };
  const thick = 0.8 + rnd(11) * 0.45;
  const main = limb(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), len, 0.014 * thick, 0.004, (rnd(1) - 0.5) * 0.3, 0, 0);
  // 갈래: 가지마다 개수 · 자리 · 길이가 다름 (끝쪽 손가락 갈래 + 중간 잔가지)
  const s0 = rnd(4) > 0.5 ? 1 : -1, n = 2 + Math.floor(rnd(5) * 3);
  const forks = [];
  for (let i = 0; i < n; i++) {
    const t = THREE.MathUtils.clamp(0.5 + (i + rnd(20 + i) * 0.8) / n * 0.45, 0.45, 0.95);
    const sgn = i % 2 ? -s0 : s0;
    forks.push([t, sgn, (0.06 + rnd(30 + i) * 0.17) * (1.15 - t * 0.4) * len / 0.66]);
  }
  forks.forEach(([t, sgn, l], i) => {
    const at = main.getPointAt(t), tan = main.getTangentAt(t);
    const d = tan.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), sgn * (0.35 + rnd(6 + i) * 0.6)).applyAxisAngle(tan, (rnd(9 + i) - 0.5) * 0.6).normalize();
    limb(at, d, l, THREE.MathUtils.lerp(0.009, 0.003, t) * 0.75 * thick, 0.0018, sgn * (rnd(40 + i) - 0.3) * 0.3, 1, i + 1);
  });
  return group;
}

function coalGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position, v = new THREE.Vector3();
  const rnd = i => { const s = Math.sin(i * 91.7 + seed * 13.1) * 43758.5; return s - Math.floor(s); };
  const map = new Map();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    if (!map.has(key)) map.set(key, 0.72 + rnd(map.size) * 0.4);
    v.multiplyScalar(map.get(key));
    p.setXYZ(i, v.x * 1.15, v.y * 0.85, v.z);
  }
  g.computeVertexNormals();   // 각진 면 그대로 (깨진 석탄 느낌)
  g.scale(0.03, 0.03, 0.03);
  return g;
}


// 나뭇잎 한 장: 아틀라스의 한 칸, 꼭지(왼쪽)가 원점, 잎은 +X로 뻗고 XZ 평면에 누움 (+Y가 앞면). 살짝 휨
function leafGeo(m, size) {
  const w = size, h = size / m.aspect;
  const g = new THREE.PlaneGeometry(w, h, 8, 4);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + w / 2, z = p.getZ(i);
    p.setXYZ(i, x, 0.004 + (z / h) ** 2 * h * 0.5 + Math.sin(x / w * Math.PI) * w * 0.05, z);
    uv.setXY(i, m.u0 + uv.getX(i) * (m.u1 - m.u0), m.v0 + uv.getY(i) * (m.v1 - m.v0));
  }
  g.computeVertexNormals();
  return g;
}

// 개어 둔 목도리 (손에 들었을 때)
function foldedGeo() {
  const w = 0.2, h = 0.04, d = 0.11;
  const g = new THREE.BoxGeometry(w, h, d, 12, 4, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 - 0.35 * (Math.abs(x) / (w / 2)) ** 6;
    p.setXYZ(i, x, y * (0.75 + 0.25 * Math.cos(z / d * Math.PI)) * k + Math.sin(x * 40) * 0.002 - Math.abs(x) * 0.25, z);  // 손에서 양끝이 살짝 처짐
  }
  g.computeVertexNormals();
  return scaleUV(g, 2, 3);
}

// 털모자: 니트 돔 + 접어 올린 단 + 방울 (반지름 1, 입구가 원점 · 위가 +Y)
function beanieObject(mat, ribMat, pomMat, o = {}) {
  const { tall = 1, brimH = 0.4, pom = 0.3 } = o;
  const g = new THREE.Group();
  const prof = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24, a = t * Math.PI / 2; prof.push(new THREE.Vector2(Math.cos(a) * (1 - 0.05 * t) * (1 - (tall - 1) * 0.25 * t * t), 0.18 + Math.sin(a) * 0.95 * tall)); }
  const dome = new THREE.LatheGeometry(prof, 48);
  scaleUV(dome, 11, 3);          // 한 바퀴 88코, 꼭대기로 갈수록 코가 모임 (실제 모자처럼)
  g.add(new THREE.Mesh(dome, mat));
  // 접어 올린 단 (두툼한 고무단)
  const brimProf = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; brimProf.push(new THREE.Vector2(1.06 + Math.sin(t * Math.PI) * 0.07, -0.02 + t * brimH)); }
  const brim = new THREE.LatheGeometry(brimProf, 160);
  // 고무단 골을 실제로 볼록하게
  const bp = brim.attributes.position;
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), a = Math.atan2(z, x), k = 1 + 0.012 * Math.cos(a * 56); bp.setX(i, x * k); bp.setZ(i, z * k); }
  brim.computeVertexNormals();
  scaleUV(brim, 14, 1.1);        // 고무단 겉코 56줄 = 골 56개
  g.add(new THREE.Mesh(brim, ribMat));
  if (!pom) return g;
  // 방울
  const pg = new THREE.IcosahedronGeometry(pom, 4), pp = pg.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pp.count; i++) { v.fromBufferAttribute(pp, i); const n = Math.sin(v.x * 40) * Math.sin(v.y * 43) * Math.sin(v.z * 37) + 0.5 * Math.sin(v.x * 90 + 1) * Math.sin(v.y * 87) * Math.sin(v.z * 95); v.multiplyScalar(1 + n * 0.06 * 0.3 / pom); pp.setXYZ(i, v.x, v.y, v.z); }
  pg.computeVertexNormals();
  const pm = new THREE.Mesh(pg, pomMat);
  pm.position.y = 0.18 + 0.95 * tall + pom * 0.25;
  g.add(pm);
  return g;
}

// 목도리: 링 + 늘어진 꼬리 두 갈래 (반지름 1 기준, 붙일 때 크기 맞춤)
function scarfObject(tex, mat, o = {}) {
  const { width = 0.13, tails = [[-0.16, 1.25, 0.1], [0.14, 1.05, -0.08]], fringe = 6 } = o;
  const group = new THREE.Group();
  const ringPath = new THREE.Curve();
  ringPath.getPoint = (t, out = new THREE.Vector3()) => { const a = t * Math.PI * 2; return out.set(Math.cos(a), Math.sin(a * 3) * 0.02, Math.sin(a)); };
  const ring = new THREE.TubeGeometry(ringPath, 96, width, 14, true);
  // 납작하게 (천 띠)
  const p = ring.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), y = p.getY(i); const k = 1 + (r - 1) * 0.55; p.setXYZ(i, x / r * (1 + (r - 1) * 0.6) * 1, y * 1.6, z / r * (1 + (r - 1) * 0.6)); void k; }
  ring.computeVertexNormals();
  scaleUV(ring, 2, 14, true);     // 목도리는 길이 방향으로 떠 나감: 단이 길이를 따라 쌓임
  group.add(new THREE.Mesh(ring, mat));
  // 꼬리 두 갈래: 앞(+Z)에서 늘어져 살짝 흔들림
  for (const [off, len, sway] of tails) {
    const pts = [];
    // 목에서 시작해 아래 몸통 앞으로 늘어짐 (몸통이 더 굵으니 바깥으로 휘어 나감)
    for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(off + sway * t * t, 0.05 - t * len, 1.08 + 0.75 * Math.sin(Math.min(1, t * 1.3) * Math.PI / 2))); }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tail = new THREE.TubeGeometry(curve, 30, width * 0.85, 10, false);
    const tp = tail.attributes.position;
    for (let i = 0; i < tp.count; i++) { const cp = curve.getPoint(Math.min(1, Math.max(0, (0.05 - tp.getY(i)) / len))); const dx = tp.getX(i) - cp.x; tp.setX(i, cp.x + dx * 1.7); tp.setZ(i, cp.z + (tp.getZ(i) - cp.z) * 0.4); }
    tail.computeVertexNormals();
    scaleUV(tail, 2, 3, true);
    const m = new THREE.Mesh(tail, mat);
    group.add(m);
    // 술 (fringe)
    for (let f = 0; f < fringe; f++) {
      const fl = 0.1 + Math.random() * 0.08;
      const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, fl, 4), mat);
      const end = curve.getPoint(1), wdt = width * 2.4;
      strand.position.set(end.x - wdt / 2 + (f + 0.5) * wdt / fringe, end.y - fl / 2, end.z);
      group.add(strand);
    }
  }
  group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return group;
}

// 털실 색: 모자 · 목도리를 만들 때마다 여기서 고름
const YARN = [0xc22a2e, 0x2f5d9e, 0x2f7a52, 0xe0a63a, 0x7a3e8e, 0xe7e0d2, 0x3b3f4a, 0xd9667a, 0x5fa4b8, 0xb5562c, 0x8a9a3c, 0x1f3550];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rr = (a, b) => a + Math.random() * (b - a);

export class Items {
  constructor(models, tex) {
    this.tex = tex;
    this.proto = {};
    // 당근: 뾰족한 끝이 +Y
    const carrot = normalize(models.carrot);
    carrot.children.forEach(m => { alignLong(m.geometry, true); });
    carrot.children.forEach(m => { m.material = m.material.clone(); m.material.color = new THREE.Color(1.15, 0.95, 0.85); m.material.roughness = 0.55; });
    this.proto.carrot = carrot;
    // 나뭇가지: 조각 셋 중 긴 둘
    const br = normalize(models.branches);
    const barkSrc = br.children[0].material;
    this.barkMat = new THREE.MeshStandardMaterial({ map: barkSrc.map, normalMap: barkSrc.normalMap, roughness: 0.9, color: new THREE.Color(1.45, 1.18, 0.95) });   // 마른 갈색 껍질
    this.branchVariants = [0, 1, 2, 3, 4, 5].map(i => branchObject(this.barkMat, i + 1));
    // 양동이: 입구가 +Y → 모자로 쓸 땐 뒤집음
    const bucket = normalize(models.bucket);
    bucket.children.forEach(m => { m.geometry.computeBoundingBox(); m.geometry.translate(0, -m.geometry.boundingBox.min.y, 0); });
    this.proto.bucket = bucket;
    const bb = new THREE.Box3().setFromObject(bucket).getSize(new THREE.Vector3());
    this.bucketH = bb.y; this.bucketR = Math.max(bb.x, bb.z) / 2;
    const kt = knitTextures();
    this.beanieMat = knitMaterial(kt.knit, 0xc4302b);
    this.beanieRibMat = knitMaterial(kt.rib, 0xb82a26);
    this.pomMat = knitMaterial(kt.fluff, 0xf3ead8, { normal: 1.6 });
    this.pomMat.sheenRoughness = 0.35;
    this.beanieR = 1.1;
    this.kt = kt;
    this.scarfMat = knitMaterial(kt.knit, 0xc22a2e);
    // 나뭇잎: 단풍 · 참나무 · 은행 (작은 두 장짜리는 뺌)
    this.leafMeta = (tex.leafMeta || []).filter(m => m.aspect < 2.6);
    this.leafMat = new THREE.MeshStandardMaterial({ map: tex.leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
    this.coalGeos = [0, 1, 2, 3, 4, 5].map(coalGeometry);
    this.coalMat = new THREE.MeshStandardMaterial({ color: 0x111113, roughness: 0.42, metalness: 0.15, flatShading: true });
  }

  // 새 소품 하나 (손에 들 크기, 미터 단위). random이면 크기 · 모양 · 색이 매번 조금씩 다름
  make(kind, variant = 0, random = true) {
    let o, scarfMat = this.scarfMat;
    const R = (a, b) => random ? rr(a, b) : (a + b) / 2;
    const ud = { kind, embed: 0, scaleWithR: false, jit: 1 };
    if (kind === 'coal') {
      o = new THREE.Mesh(this.coalGeos[variant % this.coalGeos.length], this.coalMat);
      o.castShadow = true;
      const s = R(0.78, 1.3);
      o.scale.set(s * R(0.85, 1.15), s * R(0.75, 1.05), s * R(0.85, 1.15));
      ud.embed = 0.008;
    } else if (kind === 'carrot') {
      o = this.proto.carrot.clone();
      const s = 1.45 * R(0.78, 1.22);   // 눈사람 코는 좀 커야 잘 보여요
      o.scale.set(s * R(0.85, 1.2), s * R(0.75, 1.35), s * R(0.85, 1.2));
      ud.embed = 0.05;
    } else if (kind === 'branch') {
      // 가지는 매번 새로 자람: 길이 · 굵기 · 휨 · 갈래 수가 다 다름
      o = random ? branchObject(this.barkMat, Math.random() * 1000, rr(0.48, 0.82)) : this.branchVariants[variant % this.branchVariants.length].clone();
      ud.embed = 0.08;
    } else if (kind === 'bucket') {
      o = this.proto.bucket.clone();
      o.scale.setScalar(0.45);
      ud.embed = 0; ud.scaleWithR = true; ud.jit = R(0.88, 1.12);
    } else if (kind === 'beanie') {
      let mat = this.beanieMat, rib = this.beanieRibMat, pomMat = this.pomMat;
      const shape = { tall: R(0.85, 1.4), brimH: R(0.28, 0.5), pom: random ? (Math.random() < 0.18 ? 0 : rr(0.2, 0.38)) : 0.3 };
      if (random) {
        const c = new THREE.Color(pick(YARN));
        mat = knitMaterial(this.kt.knit, c);
        rib = knitMaterial(this.kt.rib, Math.random() < 0.3 ? new THREE.Color(pick(YARN)) : c.clone().multiplyScalar(0.93));
        const pc = Math.random() < 0.5 ? new THREE.Color(0xf3ead8) : new THREE.Color(pick(YARN));
        pomMat = knitMaterial(this.kt.fluff, pc, { normal: 1.6 }); pomMat.sheenRoughness = 0.35;
      }
      o = beanieObject(mat, rib, pomMat, shape);
      o.scale.setScalar(0.12);
      ud.scaleWithR = true; ud.jit = R(0.9, 1.1);
    } else if (kind === 'leaf') {
      const m = this.leafMeta[variant % this.leafMeta.length];
      o = new THREE.Mesh(leafGeo(m, 0.17 * R(0.72, 1.3)), this.leafMat);
      ud.embed = -0.002;
    } else if (kind === 'mouth') {
      // 손에 들 땐 작은 활 모양 석탄 다섯 개 (알마다 모양 · 크기가 다름)
      o = new THREE.Group();
      for (let i = -2; i <= 2; i++) {
        const c = new THREE.Mesh(this.coalGeos[random ? Math.floor(Math.random() * 6) : (i + 2) % 6], this.coalMat);
        c.userData.j = R(0.75, 1.25);
        c.scale.setScalar(0.8 * c.userData.j);
        c.position.set(i * 0.035, -0.022 * (1 - (i / 2) ** 2), 0);
        o.add(c);
      }
    } else if (kind === 'scarf') {
      if (random) scarfMat = knitMaterial(this.kt.knit, pick(YARN));
      const w = R(0.1, 0.16);
      const tails = random
        ? (Math.random() < 0.2 ? [[rr(-0.1, 0.1), rr(1.05, 1.4), rr(-0.1, 0.1)]] : [[-0.16, rr(0.9, 1.4), rr(0, 0.14)], [0.14, rr(0.75, 1.25), rr(-0.14, 0)]])
        : undefined;
      o = scarfObject(this.tex, scarfMat, { width: w, tails, fringe: random ? 3 + Math.floor(Math.random() * 5) : 6 });
      o.scale.setScalar(0.16);
      o.visible = false;              // 손에 들 땐 개어 둔 모양, 목에 둘러야 펼침
      ud.scaleWithR = true;
    }
    const wrap = new THREE.Group();
    wrap.add(o);
    if (kind === 'scarf') {
      const folded = new THREE.Mesh(foldedGeo(), scarfMat);
      folded.castShadow = true;
      wrap.add(folded);
    }
    Object.assign(wrap.userData, ud, { variant, seed: Math.random() });
    wrap.traverse(m => { if (m.isMesh) { m.castShadow = true; m.userData.itemRoot = wrap; } });
    return wrap;
  }

  // 눈덩이에 붙임. hit: 월드 좌표 점 · 법선
  attach(ball, item, point, normal, worldUp = new THREE.Vector3(0, 1, 0)) {
    const kind = item.userData.kind;
    ball.mesh.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(ball.mesh.matrixWorld).invert();
    const local = point.clone().applyMatrix4(inv);                 // 공 좌표 (반지름 1 기준)
    const invQ = ball.quat.clone().invert();
    const upL = worldUp.clone().applyQuaternion(invQ);              // 공 좌표에서 본 '위'
    let dir = local.clone().normalize();
    const surf = local.length();
    const inner = item.children[0];
    inner.position.set(0, 0, 0); inner.quaternion.identity();
    // 작은 눈사람엔 작은 석탄 · 당근 · 가지 (큰 눈사람은 조금 크게)
    const k = THREE.MathUtils.clamp(ball.r / (kind === 'branch' ? 0.4 : 0.27), 0.38, kind === 'leaf' ? 1 : 1.35);
    item.userData.size = k;
    const q = new THREE.Quaternion();
    item.userData.dir = dir; item.userData.surf = surf;
    // 석탄 · 당근 · 가지 · 잎은 공의 실제 겉면(울퉁불퉁)에 맞춰 붙임
    item.userData.onSurface = kind === 'coal' || kind === 'carrot' || kind === 'branch' || kind === 'leaf';
    if (kind === 'coal') {
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.userData.seed * 6));
    } else if (kind === 'carrot') {
      // 코: 바깥을 향하되 살짝 아래로
      const out = dir.clone().addScaledVector(upL, -0.12).normalize();
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
    } else if (kind === 'branch') {
      // 팔: 옆으로 뻗고 위로 비스듬히
      const side = dir.clone().addScaledVector(upL, -dir.dot(upL)).normalize();
      const out = side.clone().multiplyScalar(0.88).addScaledVector(upL, 0.42 + (item.userData.seed - 0.5) * 0.3).normalize();
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
      // 갈래(로컬 ±X)가 위아래로 벌어지게 돌림 → 앞에서 보면 손가락을 편 손처럼
      const xNow = new THREE.Vector3(1, 0, 0).applyQuaternion(q), want = upL.clone().addScaledVector(out, -upL.dot(out)).normalize();
      const roll = Math.atan2(new THREE.Vector3().crossVectors(xNow, want).dot(out), xNow.dot(want)) + (item.userData.seed - 0.5) * 0.7;
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(out, roll));
    } else if (kind === 'bucket' || kind === 'beanie') {
      // 모자: 맞은 자리 쪽으로 기울어진 채 씌움 (꼭대기 근처면 거의 똑바로)
      dir = dir.clone().lerp(upL, 0.6).normalize();
      item.userData.dir = dir;
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      inner.scale.setScalar(1);
      if (kind === 'bucket') {
        // 뒤집어 씌움: 입구가 아래, 테두리가 원점
        inner.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
        inner.position.y = this.bucketH;
        item.userData.baseScale = 0.66 / this.bucketR * item.userData.jit;    // 양동이 입구 = 공 반지름의 0.66
        item.userData.surf = 0.76;
      } else {
        item.userData.baseScale = 0.78 / this.beanieR * item.userData.jit;    // 머리에 쏙 들어가는 크기
        item.userData.surf = 0.58;
      }
      item.userData.embed = 0;
    } else if (kind === 'leaf') {
      // 겉면에 납작하게, 방향은 아무렇게나
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.userData.seed * Math.PI * 2));
      item.userData.embed = 0;
      // 잎을 공 겉면 곡률에 맞춰 구부림 (가장자리가 뜨거나 가운데가 파묻히지 않게)
      const r = ball.r, P = dir.clone().multiplyScalar(ball.surfAt(dir) * r), qInv = q.clone().invert();
      inner.userData.flatGeo ??= inner.geometry;
      if (inner.geometry !== inner.userData.flatGeo) inner.geometry.dispose();
      const geo = inner.userData.flatGeo.clone(), pos = geo.attributes.position, v = new THREE.Vector3(), w = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const lift = v.y * k;                              // 원래 잎의 휨 (잎 크기 k배)
        w.set(v.x * k, 0, v.z * k).applyQuaternion(q).add(P);
        const d = w.normalize();
        w.copy(d).multiplyScalar(ball.surfAt(d) * r + 0.003 + lift * 0.6).sub(P).applyQuaternion(qInv).divideScalar(k);
        pos.setXYZ(i, w.x, w.y, w.z);
      }
      geo.computeVertexNormals();
      inner.geometry = geo;
    } else if (kind === 'mouth') {
      // 맞은 자리를 가운데로 석탄 다섯 개를 웃는 입 모양으로 (가운데가 가장 아래)
      const side = new THREE.Vector3().crossVectors(upL, dir).normalize();
      const r = ball.r;
      inner.position.set(0, 0, 0); inner.scale.setScalar(1);
      const spread = 0.11 * k / r, drop = 0.045 * k / r;   // 미터 기준 간격을 각도로
      inner.children.forEach((c, n) => {
        const i = n - 2;
        const d = dir.clone().addScaledVector(side, i * spread * 0.5).addScaledVector(upL, -drop * (1 - (i / 2) ** 2)).normalize();
        c.position.copy(d).multiplyScalar(ball.surfAt(d) * r - 0.007 * k);
        c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
        c.scale.setScalar(0.8 * k * (c.userData.j || 1));
      });
      item.userData.dir = dir; item.userData.surf = 0; item.userData.embed = 0;
      item.quaternion.identity(); item.scale.setScalar(1);
      ball.decor.add(item); item.userData.ball = ball; ball.sync();
      return;
    } else if (kind === 'scarf') {
      inner.visible = true;
      if (item.children[1]) item.remove(item.children[1]);
      // 목도리: 위 · 아래 공과 붙은 목 둘레, 아니면 맞은 높이 둘레
      let h = upL.dot(local);
      const nb = h > 0 ? ball.above : ball.below;
      if (nb) {
        const d = Math.abs(nb.y - ball.y) / ball.r, rr = nb.r / ball.r;
        h = Math.sign(h) * (d * d + 1 - rr * rr) / (2 * d);
      }
      h = THREE.MathUtils.clamp(h, -0.8, 0.8);
      item.userData.dir = upL.clone(); item.userData.surf = h; item.userData.embed = 0;
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), upL);
      // 꼬리는 맞은 자리 방위로
      const hitSide = local.clone().addScaledVector(upL, -upL.dot(local)).normalize();
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      const ang = Math.atan2(new THREE.Vector3().crossVectors(fwd, hitSide).dot(upL), fwd.dot(hitSide));
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang));
      inner.scale.setScalar(1);
      item.userData.baseScale = Math.sqrt(1 - h * h) * 1.05;
    }
    item.quaternion.copy(q);
    const small = kind === 'coal' || kind === 'carrot' || kind === 'branch' || kind === 'leaf';
    item.scale.setScalar(small ? k : 1);
    if (small) item.userData.embed = (item.userData.baseEmbed ??= item.userData.embed) * k;
    ball.decor.add(item);
    item.userData.ball = ball;
    ball.sync();
  }
}
