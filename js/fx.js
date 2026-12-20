// 내리는 눈 · 눈가루 튀는 효과 · 입김
import * as THREE from 'three';

const softDot = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
})();

// 내리는 눈: 카메라 둘레 상자 안에서 셰이더로 계속 감아 돌림 (CPU 일 없음)
export class Snowfall {
  constructor(scene, count) {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3), s = new Float32Array(count);
    for (let i = 0; i < count; i++) { p[i * 3] = Math.random(); p[i * 3 + 1] = Math.random(); p[i * 3 + 2] = Math.random(); s[i] = Math.random(); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
    this.uniforms = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(26, 13, 26) }, uMap: { value: softDot }, uScale: { value: innerHeight / 2 }, uWind: { value: new THREE.Vector2(0.3, 0.1) } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `
        uniform float uTime, uScale; uniform vec3 uCam, uBox; uniform vec2 uWind;
        attribute float seed; varying float vA;
        void main() {
          float fall = 0.45 + seed * 0.5;
          vec3 p = position * uBox;
          p.y -= uTime * fall;
          p.x += uTime * uWind.x + sin(uTime * (0.6 + seed) + seed * 40.0) * 0.35;
          p.z += uTime * uWind.y + cos(uTime * (0.5 + seed * 0.7) + seed * 17.0) * 0.35;
          // 카메라 둘레로 감기
          p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float size = 0.012 + seed * 0.02;
          gl_PointSize = size * uScale / -mv.z;
          vA = smoothstep(0.2, 1.2, -mv.z) * (1.0 - smoothstep(10.0, 13.0, -mv.z));
        }`,
      fragmentShader: `
        uniform sampler2D uMap; varying float vA;
        void main() { vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vec3(1.0), t.a * vA * 0.9); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
  }
  update(dt, camPos) { this.uniforms.uTime.value += dt; this.uniforms.uCam.value.copy(camPos); }
  resize() { this.uniforms.uScale.value = innerHeight / 2; }
}

// 튀는 눈가루 · 입김: 작은 입자 묶음 (CPU)
export class Puffs {
  constructor(scene, max = 900) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.age = new Float32Array(max); this.size = new Float32Array(max); this.alpha = new Float32Array(max); this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr); g.setAttribute('size', this.sizeAttr); g.setAttribute('alpha', this.aAttr);
    this.uniforms = { uMap: { value: softDot }, uScale: { value: innerHeight / 2 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `
        uniform float uScale; attribute float size; attribute float alpha; varying float vA;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * uScale / -mv.z; vA = alpha; }`,
      fragmentShader: `
        uniform sampler2D uMap; varying float vA;
        void main() { float a = texture2D(uMap, gl_PointCoord).a * vA; if (a < 0.003) discard; gl_FragColor = vec4(vec3(0.97, 0.98, 1.0), a); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
  }
  spawn(x, y, z, vx, vy, vz, { life = 0.8, size = 0.03, alpha = 0.9, drag = 1.5, grav = 6 } = {}) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3);
    this.life[i] = life; this.age[i] = 0; this.size[i] = size; this.alpha[i] = alpha; this.drag[i] = drag; this.grav[i] = grav;
  }
  // 한 점에서 눈가루가 퍼짐
  burst(pos, count, { speed = 1.2, up = 1, size = 0.035, life = 0.7, spread = 0.05, dir = null } = {}) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      let vx = Math.cos(a) * s, vz = Math.sin(a) * s, vy = up * (0.4 + Math.random()) * speed;
      if (dir) { vx = vx * 0.5 + dir.x * s; vz = vz * 0.5 + dir.z * s; vy += dir.y * s; }
      this.spawn(pos.x + (Math.random() - 0.5) * spread, pos.y + Math.random() * spread * 0.5, pos.z + (Math.random() - 0.5) * spread, vx, vy, vz,
        { life: life * (0.6 + Math.random() * 0.6), size: size * (0.5 + Math.random()), alpha: 0.95 });
    }
  }
  breath(camera) {
    const f = new THREE.Vector3(0, -0.12, -0.25).applyQuaternion(camera.quaternion).add(camera.position);
    const d = new THREE.Vector3(0, 0.02, -1).applyQuaternion(camera.quaternion);
    for (let k = 0; k < 7; k++) {
      this.spawn(f.x, f.y, f.z, d.x * 0.35 + (Math.random() - 0.5) * 0.08, d.y * 0.35 + 0.05 + Math.random() * 0.05, d.z * 0.35 + (Math.random() - 0.5) * 0.08,
        { life: 1.6 + Math.random() * 0.6, size: 0.1 + Math.random() * 0.08, alpha: 0.07, drag: 1.2, grav: -0.05 });
    }
  }
  update(dt, groundY) {
    let w = 0;
    const sz = this.sizeAttr.array, al = this.aAttr.array;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) continue;
      const j = i * 3, dr = Math.exp(-this.drag[i] * dt);
      this.v[j] *= dr; this.v[j + 2] *= dr; this.v[j + 1] = this.v[j + 1] * dr - this.grav[i] * dt;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      const gy = groundY(this.p[j], this.p[j + 2]);
      if (this.p[j + 1] < gy) { this.p[j + 1] = gy; this.v[j] *= 0.3; this.v[j + 1] = 0; this.v[j + 2] *= 0.3; }
      const k = this.age[i] / this.life[i];
      // 살아 있는 것만 앞으로 당겨 담기
      if (w !== i) {
        this.p[w * 3] = this.p[j]; this.p[w * 3 + 1] = this.p[j + 1]; this.p[w * 3 + 2] = this.p[j + 2];
        this.v[w * 3] = this.v[j]; this.v[w * 3 + 1] = this.v[j + 1]; this.v[w * 3 + 2] = this.v[j + 2];
        this.life[w] = this.life[i]; this.age[w] = this.age[i]; this.size[w] = this.size[i]; this.alpha[w] = this.alpha[i]; this.drag[w] = this.drag[i]; this.grav[w] = this.grav[i];
      }
      sz[w] = this.size[w] * (this.grav[w] < 0 ? 1 + k * 2.5 : 1);
      al[w] = this.alpha[w] * (this.grav[w] < 0 ? Math.sin(Math.min(1, k * 4) * Math.PI / 2) * (1 - k) : 1 - k * k);
      w++;
    }
    this.n = w;
    this.points.geometry.setDrawRange(0, w);
    this.posAttr.needsUpdate = true; this.sizeAttr.needsUpdate = true; this.aAttr.needsUpdate = true;
  }
  resize() { this.uniforms.uScale.value = innerHeight / 2; }
}
