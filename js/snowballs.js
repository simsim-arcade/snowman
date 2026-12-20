// 눈덩이: 굴리면 지나간 자리의 눈을 실제로 덜어 담아 그 부피만큼 커진다.
// 겉은 울퉁불퉁하게 (공마다 다른 모양), 무늬는 물체 좌표 삼면 투영이라 이음매가 없다.
import * as THREE from 'three';

const PACK = 1.9;                // 한 번 지날 때 눈을 조금만 덜어내니, 그만큼 잘 붙게
export const LIFT_R = 0.42;      // 이보다 크면 못 들어요
export const MAX_R = 0.62;       // 이보다 크면 꿈쩍도 안 해요

let seedCounter = 1;
// 공 모양: 단위 방향 v → 반지름 배율 (겉면 높이). 장식도 이걸로 겉면에 딱 붙인다
export function lumpAt(v, seed) {
  const s = seed * 17.3;
  const n3 = (x, y, z) => Math.sin(x * 1.7 + s) * Math.sin(y * 2.3 + s * 0.7) * Math.sin(z * 1.9 - s * 1.3);
  let d = 0.035 * n3(v.x * 2.2, v.y * 2.2, v.z * 2.2) + 0.018 * n3(v.x * 5.1 + 3, v.y * 5.3, v.z * 4.7) + 0.007 * n3(v.x * 11, v.y * 12, v.z * 10.5);
  // 굴리면서 생긴 납작한 면 몇 군데
  d -= 0.03 * Math.max(0, n3(v.x * 1.3 + 9, v.y * 1.1, v.z * 1.2) - 0.55) * 4;
  return 1 + d;
}
function lumpyGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 28);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    v.multiplyScalar(lumpAt(v, seed));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // IcosahedronGeometry는 꼭짓점을 공유하지 않아서 그냥 계산하면 각이 진다 → 합쳐서 매끈한 법선
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const merged = mergeVerts(g);
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}
function mergeVerts(g) {
  const p = g.attributes.position, map = new Map(), verts = [], index = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
    let k = map.get(key);
    if (k === undefined) { k = verts.length / 3; map.set(key, k); verts.push(p.getX(i), p.getY(i), p.getZ(i)); }
    index.push(k);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  out.setIndex(index);
  return out;
}

export class Snowball {
  constructor(sys, x, z, r) {
    this.sys = sys;
    this.r = r; this.x = x; this.z = z; this.y = r;
    this.quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, 0));
    this.state = 'free';      // free | pushed | carried | stacked | flying
    this.below = null; this.above = null;
    this.vel = new THREE.Vector3();
    this.dirt = 0;            // 낙엽 땅을 굴러서 묻은 흙 (0~1)
    const seed = this.seed = seedCounter++;
    this.mesh = new THREE.Mesh(lumpyGeometry(seed), sys.makeMaterial(this));
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.userData.ball = this;
    this.decor = new THREE.Group();   // 붙인 장식 (공과 같이 돌고 같이 커짐)
    this.mesh.add(this.decor);
    sys.scene.add(this.mesh);
    this.sync();
  }
  // 공 좌표 방향(단위벡터)의 겉면까지 거리 (반지름 1 기준)
  surfAt(dir) { return lumpAt(dir, this.seed); }
  get top() { return this.y + this.r * 0.9; }
  // 쌓인 맨 아래 공
  get base() { let b = this; while (b.below) b = b.below; return b; }
  sync() {
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.quaternion.copy(this.quat);
    this.mesh.scale.setScalar(this.r);
    this.uniforms.uR.value = this.r;
    this.uniforms.uDirt.value = this.dirt;
    // 장식은 미터 단위 그대로 (공이 커져도 당근은 안 커짐), 겉면에 붙은 자리만 따라감
    this.decor.scale.setScalar(1 / this.r);
    for (const c of this.decor.children) {
      const surf = c.userData.onSurface ? this.surfAt(c.userData.dir) : c.userData.surf;
      c.position.copy(c.userData.dir).multiplyScalar(surf * this.r - c.userData.embed);
      if (c.userData.scaleWithR) c.scale.setScalar(this.r * c.userData.baseScale);
    }
  }
  // 이번에 굴러간 거리만큼 돌림
  roll(dx, dz) {
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return;
    const axis = new THREE.Vector3(dz / d, 0, -dx / d);
    this.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, d / this.r));
  }
  // 퍼 담은 눈 부피만큼 키움
  grow(volume) {
    const v = 4 / 3 * Math.PI * this.r ** 3 + volume * PACK;
    this.r = Math.min(MAX_R + 0.02, Math.cbrt(v * 3 / (4 * Math.PI)));
  }
}

export class SnowballSystem {
  constructor(scene, { tex }) {
    this.scene = scene;
    this.tex = tex;
    this.balls = [];
  }
  makeMaterial(ball) {
    const t = this.tex;
    const mat = new THREE.MeshStandardMaterial({ color: 0xf2f5fa, roughness: 0.92, envMapIntensity: 1.05 });
    ball.uniforms = { uR: { value: ball.r }, uDiff: { value: t.diff }, uNor: { value: t.nor }, uRough: { value: t.rough }, uLeaf: { value: t.leaf }, uDirt: { value: 0 } };
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, ball.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN; varying vec3 vNX, vNY, vNZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal; vNX = normalMatrix * vec3(1.,0.,0.); vNY = normalMatrix * vec3(0.,1.,0.); vNZ = normalMatrix * vec3(0.,0.,1.);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vObj; varying vec3 vObjN; varying vec3 vNX, vNY, vNZ;
          uniform sampler2D uDiff, uNor, uRough, uLeaf; uniform float uR, uDirt;
          vec3 triW; vec3 triP;
          vec4 tri(sampler2D t) { return texture2D(t, triP.yz) * triW.x + texture2D(t, triP.zx) * triW.y + texture2D(t, triP.xy) * triW.z; }`)
        .replace('#include <map_fragment>', `
          triW = pow(abs(normalize(vObjN)), vec3(4.0)); triW /= dot(triW, vec3(1.0));
          triP = vObj * uR / 0.55;                     // 무늬 한 장 = 55cm
          vec3 snowC = tri(uDiff).rgb;
          // 흙 · 낙엽 부스러기: 띠 모양으로 군데군데
          float dirtMask = smoothstep(0.55, 0.9, tri(uLeaf).g * 1.6) * uDirt;
          diffuseColor.rgb *= mix(snowC, tri(uLeaf).rgb * vec3(0.55, 0.5, 0.45), dirtMask * 0.7);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * mix(0.85, 1.0, tri(uRough).g);')
        .replace('#include <normal_fragment_maps>', `
          {
            // 삼면 투영 법선 (화이트아웃 블렌드 간이판)
            vec3 n = normalize(vObjN);
            vec3 tx = texture2D(uNor, triP.yz).xyz * 2.0 - 1.0;
            vec3 ty = texture2D(uNor, triP.zx).xyz * 2.0 - 1.0;
            vec3 tz = texture2D(uNor, triP.xy).xyz * 2.0 - 1.0;
            vec3 nx = vec3(0.0, tx.yx) * 0.9, ny = vec3(ty.x, 0.0, ty.y) * 0.9, nz = vec3(tz.xy, 0.0) * 0.9;
            vec3 objN = normalize(n + nx * triW.x + ny * triW.y + nz * triW.z);
            normal = normalize(vNX * objN.x + vNY * objN.y + vNZ * objN.z);
          }`);
    };
    return mat;
  }
  create(x, z, r) { const b = new Snowball(this, x, z, r); this.balls.push(b); return b; }
  remove(b) {
    this.scene.remove(b.mesh);
    b.mesh.geometry.dispose(); b.mesh.material.dispose();
    this.balls.splice(this.balls.indexOf(b), 1);
  }
  meshes() { return this.balls.map(b => b.mesh); }
}
