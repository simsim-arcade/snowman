// 1인칭 두 팔: 니트 벙어리장갑 + 패딩 소매.
// 손가락이 따로 없는 벙어리장갑이라 손바닥이 어느 쪽인지 한눈에 보인다 (엄지가 늘 안쪽 위).
// 장갑 좌표: 손목이 원점, 손끝이 +Y, 손바닥이 +Z, 엄지는 몸 안쪽.
import * as THREE from 'three';
import { knitTextures, knitMaterial, scaleUV } from './knit.js';

const PALM_C = 0.082;      // 손목 → 손바닥 가운데
const PALM_T = 0.019;      // 손바닥 가운데 → 손바닥 겉면

// 장갑 겉을 대표하는 점 (오른손 기준, x는 side를 곱함): 손바닥 · 가장자리 · 손끝 · 손등 · 엄지 · 소맷단
const SAMPLE = [
  [0, 0.035, 0.02], [0, 0.075, 0.023], [0.04, 0.07, 0.016], [-0.04, 0.07, 0.016], [0.03, 0.115, 0.02], [-0.03, 0.115, 0.02],
  [0, 0.13, 0.03], [0, 0.145, 0.012], [0.025, 0.14, 0.01], [-0.025, 0.14, 0.01],
  [0, 0.075, -0.03], [0, 0.13, -0.012], [0.046, 0.06, -0.005], [-0.046, 0.06, -0.005],
  [0.052, 0.077, 0.026], [0.042, 0.055, 0.018], [0.035, 0.035, 0.012],
  [0.04, 0, 0], [-0.04, 0, 0], [0, 0, 0.033], [0, 0, -0.033],
];


// 장갑 몸통: 손등은 살짝 볼록, 손바닥은 납작, 옆은 각이 살짝 진 둥근 사각 단면 (달걀처럼 보이지 않게)
// 손목에서 손가락 마디 쪽으로 넓어지고, 끝은 둥글게 오므림
function mittenBody() {
  const g = new THREE.SphereGeometry(1, 48, 32);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const u = y * 0.5 + 0.5;                          // 0 손목쪽 ~ 1 손끝
    // 손목 쪽 반은 원통처럼 곧게 (달걀처럼 오므라들지 않고 소맷단으로 들어감)
    let r = Math.hypot(x, z);
    if (y < 0 && r > 1e-4) { const k = THREE.MathUtils.lerp(1 / r, 1, Math.pow(1 + y, 3) * 0); x *= k; z *= k; r = 1; }
    // 둥근 사각 단면 (superellipse)
    if (r > 1e-6) { const c = Math.abs(x / r), s = Math.abs(z / r), k = Math.pow(Math.pow(c, 2.8) + Math.pow(s, 2.8), -1 / 2.8); x *= k; z *= k; }
    const w = 0.036 + 0.01 * Math.sin(Math.min(1, u * 1.45) * Math.PI / 2);   // 손목 7cm → 마디 9cm 폭
    const th = z > 0 ? 0.019 : 0.027;                 // 손바닥 / 손등
    let py = 0.086 + y * 0.086, pz = z * th * (0.92 + 0.12 * Math.sin(u * Math.PI));
    // 손끝 쪽은 손바닥 쪽으로 조금 말림 (손을 살짝 오므린 모양)
    if (py > 0.09) {
      const a = Math.pow((py - 0.09) / 0.082, 1.5) * 0.2, dy = py - 0.09;
      py = 0.09 + dy * Math.cos(a) - pz * Math.sin(a) * 0.3;
      pz = pz * Math.cos(a) + dy * Math.sin(a);
    }
    p.setXYZ(i, x * w, py, pz);
  }
  g.computeVertexNormals();
  return scaleUV(g, 4, 2.4);      // 한 바퀴 32코 · 길이 24단 (코 하나 약 6~7mm)
}
function thumbGeo() {
  // 밑동이 굵고 끝이 둥근 엄지: 몸통에 묻혀 자연스럽게 이어짐
  const g = new THREE.CapsuleGeometry(0.0165, 0.03, 8, 20);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + 0.25 * THREE.MathUtils.clamp(-y / 0.03, 0, 1); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k * 0.85); }
  g.translate(0, 0.022, 0);
  g.computeVertexNormals();
  return scaleUV(g, 2, 1.3);
}
function cuffGeo() {
  // 골지 소맷단
  const g = new THREE.CylinderGeometry(0.039, 0.041, 0.045, 72, 6, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z) * (1 + 0.022 * Math.cos(a * 24));
    p.setXYZ(i, Math.cos(a) * r, p.getY(i), Math.sin(a) * r * 0.82);
  }
  g.computeVertexNormals();
  g.translate(0, -0.004, 0);
  return scaleUV(g, 6, 0.9);     // 고무단 겉코 24줄 = 지오메트리 골 24개
}
// 패딩 소매: 길이 1 (scale.y로 늘림), 누빈 칸이 볼록볼록
function sleeveGeo(r0 = 0.07, r1 = 0.058) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 32, 40, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const u = y + 0.5, a = Math.atan2(z, x);
    let r = r0 + (r1 - r0) * u;
    r *= 0.9 + 0.12 * Math.pow(Math.abs(Math.sin(u * Math.PI * 4)), 0.6);
    r *= 1 + 0.03 * Math.sin(a * 3 + u * 7);
    p.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r * 0.9);
  }
  g.computeVertexNormals();
  return g;
}

export class Arm {
  constructor(camera, side, mats) {
    this.camera = camera; this.side = side;          // 1 = 오른팔, -1 = 왼팔
    this.hand = new THREE.Group();
    const body = new THREE.Mesh(mittenBody(), mats.mitten);
    const thumb = new THREE.Mesh(thumbGeo(), mats.mitten);
    // 엄지: 손바닥 쪽 안쪽에서 위로 비스듬히
    // 엄지: 손바닥 옆에 붙어 손끝 쪽으로 비스듬히 (토끼 귀처럼 서지 않게)
    thumb.position.set(side * 0.027, 0.034, 0.008);
    thumb.rotation.set(0.35, 0, -side * 0.38);
    const cuff = new THREE.Mesh(cuffGeo(), mats.cuff);
    this.hand.add(body, thumb, cuff);
    this.sleeve = new THREE.Mesh(sleeveGeo(0.05, 0.043), mats.jacket);     // 아래팔
    this.upper = new THREE.Mesh(sleeveGeo(0.06, 0.054), mats.jacket);      // 위팔
    this.elbow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 14), mats.jacket);
    for (const m of [body, thumb, cuff, this.sleeve, this.upper, this.elbow]) { m.frustumCulled = false; m.renderOrder = 2; m.castShadow = true; }
    camera.add(this.hand, this.sleeve, this.upper, this.elbow);
    this.shoulder = new THREE.Vector3(side * 0.2, -0.3, 0.14);
    this.rest = { pos: new THREE.Vector3(side * 0.32, -0.8, -0.05), q: new THREE.Quaternion() };
    this.pos = this.rest.pos.clone(); this.q = new THREE.Quaternion();
    this.goalPos = this.pos.clone(); this.goalQ = new THREE.Quaternion();
    this.shown = false;
    this.setVisible(false);
  }
  setVisible(v) { this.hand.visible = this.sleeve.visible = this.upper.visible = this.elbow.visible = v; }

  // 손바닥 겉면이 닿을 점 · 손바닥이 향할 방향 · 손끝 방향 (모두 월드 좌표)
  reach(contact, palm, fingers) {
    const cam = this.camera;
    const inv = cam.quaternion.clone().invert();
    const n = palm.clone().applyQuaternion(inv).normalize();
    let f = fingers.clone().applyQuaternion(inv);
    f.addScaledVector(n, -f.dot(n)).normalize();
    const x = new THREE.Vector3().crossVectors(f, n);
    this.goalQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, f, n));
    const c = cam.worldToLocal(contact.clone());
    this.goalPos.copy(c).addScaledVector(n, -PALM_T).addScaledVector(f, -PALM_C);
    this.shown = true;
  }
  // 카메라 좌표로 바로
  reachLocal(pos, palm, fingers) {
    const n = palm.clone().normalize(), f = fingers.clone().addScaledVector(n, -fingers.dot(n)).normalize();
    this.goalQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(f, n), f, n));
    this.goalPos.copy(pos);
    this.shown = true;
  }
  // 장갑이 눈덩이 · 바닥을 파고들지 않게 목표 자리를 밖으로 밀어냄.
  // balls: [{ center, quat, r, surfAt(dir) }], groundAt(x, z) → 눈 높이
  resolve(balls, groundAt, now = false) {
    if (!this.shown) return;
    const P = now ? this.pos : this.goalPos, Q = now ? this.q : this.goalQ;
    const mw = this.camera.matrixWorld, camQ = this.camera.quaternion, inv = camQ.clone().invert();
    const sd = this.side, w = new THREE.Vector3(), d = new THREE.Vector3(), push = new THREE.Vector3(), qi = new THREE.Quaternion();
    for (let it = 0; it < 4; it++) {
      let deep = 0.0005; push.set(0, 0, 0);
      for (const [x, y, z] of SAMPLE) {
        w.set(x * sd, y, z).applyQuaternion(Q).add(P).applyMatrix4(mw);
        for (const b of balls) {
          d.copy(w).sub(b.center); const dist = d.length();
          if (dist > b.r * 1.15 + 0.01 || dist < 1e-5) continue;
          d.divideScalar(dist);
          const surf = b.r * b.surfAt(d.clone().applyQuaternion(qi.copy(b.quat).invert())) + 0.01;
          if (surf - dist > deep) { deep = surf - dist; push.copy(d).multiplyScalar(deep); }
        }
        const g = groundAt(w.x, w.z) + 0.008;
        if (g - w.y > deep) { deep = g - w.y; push.set(0, deep, 0); }
      }
      if (deep <= 0.0005) break;
      P.add(push.applyQuaternion(inv));
    }
    if (now) { this.hand.position.copy(this.pos); }
  }
  lower() { this.shown = false; this.goalPos.copy(this.rest.pos); }

  // 손바닥 앞 (소품 쥐는 자리), 월드 좌표
  palmPoint(out = new THREE.Vector3(), lift = 0.035) {
    return out.set(0, PALM_C + 0.01, PALM_T + lift).applyQuaternion(this.q).add(this.pos).applyMatrix4(this.camera.matrixWorld);
  }

  update(dt, speed = 14) {
    const k = 1 - Math.exp(-speed * dt);
    this.pos.lerp(this.goalPos, k);
    this.q.slerp(this.goalQ, k);
    const far = this.pos.distanceTo(this.rest.pos) < 0.08;
    this.setVisible(this.shown || !far);
    this.hand.position.copy(this.pos); this.hand.quaternion.copy(this.q);
    // 팔: 어깨 → 팔꿈치 → 손목. 팔꿈치는 바깥 아래로 굽음
    const wrist = new THREE.Vector3(0, -0.03, 0).applyQuaternion(this.q).add(this.pos);
    const S = this.shoulder, L1 = 0.3, L2 = 0.29;
    const toW = wrist.clone().sub(S); let d = toW.length();
    const dir = toW.normalize();
    d = Math.min(d, L1 + L2 - 0.002);
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const pole = new THREE.Vector3(this.side * 0.8, -1, 0.15);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const E = S.clone().addScaledVector(dir, a).addScaledVector(pole, h);
    const W = S.clone().addScaledVector(dir, d);
    const seg = (mesh, A, B) => { const v = B.clone().sub(A); mesh.position.copy(A).addScaledVector(v, 0.5); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()); mesh.scale.set(1, v.length(), 1); };
    seg(this.upper, S, E); seg(this.sleeve, E, W.lerp(wrist, 1)); this.elbow.position.copy(E);
  }
}

export function makeArms(camera) {
  const kt = knitTextures();
  const mats = {
    mitten: knitMaterial(kt.knit, 0xd8a640),
    cuff: knitMaterial(kt.rib, 0xc99a3a),
    jacket: new THREE.MeshPhysicalMaterial({ color: 0x23324a, roughness: 0.42, sheen: 0.6, sheenColor: new THREE.Color(0x6f86b0), sheenRoughness: 0.5, clearcoat: 0.15, clearcoatRoughness: 0.5, envMapIntensity: 0.8 }),
  };
  return { right: new Arm(camera, 1, mats), left: new Arm(camera, -1, mats) };
}
