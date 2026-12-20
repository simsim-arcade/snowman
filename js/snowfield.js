// 눈밭: 눈 깊이를 텍스처(한 칸 ≈ 6cm)로 들고 있다가, 굴린 자리 · 발자국 · 손으로 퍼낸 자리를 파낸다.
// 땅 메시는 정점 셰이더에서 깊이만큼 올리고, 픽셀 셰이더에서 깊이 기울기로 홈 · 발자국 테두리를 그린다.
// 굴릴 때마다 눈이 조금씩 깎여서, 같은 자리를 여러 번 굴려야 그 아래 흙이 드러난다.
import * as THREE from 'three';

export const AREA = 44;          // 놀 수 있는 눈밭 한 변 (m), 원점 중심
export const SNOW_H = 0.16;      // 새 눈 두께 (m)

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export class SnowField {
  constructor(scene, { tex, res, segments, sunDir }) {
    this.res = res;
    this.cell = AREA / res;
    this.depth = new Uint8Array(res * res);
    this.acc = new Float32Array(res * res);
    // 처음 눈: 바람에 쌓인 듯 완만한 굴곡 (0.78 ~ 1)
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      const x = i / res * AREA, z = j / res * AREA;
      const n = valueNoise(x * 0.18, z * 0.18) * 0.6 + valueNoise(x * 0.6, z * 0.6) * 0.3 + valueNoise(x * 2.1, z * 2.1) * 0.1;
      this.depth[j * res + i] = Math.round(255 * (0.8 + 0.2 * n));
    }
    this.texture = new THREE.DataTexture(this.depth, res, res, THREE.RedFormat, THREE.UnsignedByteType);
    this.texture.magFilter = THREE.LinearFilter; this.texture.minFilter = THREE.LinearFilter;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
    // 눈덩이가 굴러 다져진 자리 (0~255): 매끈하고 살짝 회청색 · 윤기
    this.press = new Uint8Array(res * res);
    this.pressTex = new THREE.DataTexture(this.press, res, res, THREE.RedFormat, THREE.UnsignedByteType);
    this.pressTex.magFilter = this.pressTex.minFilter = THREE.LinearFilter;
    this.pressTex.needsUpdate = true;
    this.dirty = false;

    const SNOW_TILE = 1.6;   // 눈 텍스처 한 장 = 1.6m (큰 무늬는 0.27배로 한 번 더 겹침)
    const LEAF_TILE = 1.4;   // 흙
    for (const t of [tex.snowDiff, tex.snowNor, tex.snowRough]) t.repeat.set(AREA / SNOW_TILE, AREA / SNOW_TILE);
    const mat = new THREE.MeshStandardMaterial({
      map: tex.snowDiff, normalMap: tex.snowNor, roughnessMap: tex.snowRough,
      normalScale: new THREE.Vector2(0.9, 0.9), color: 0xf4f7fb, envMapIntensity: 1,
    });
    this.uniforms = {
      uDepth: { value: this.texture }, uPress: { value: this.pressTex }, uArea: { value: AREA }, uSnowH: { value: SNOW_H }, uTexel: { value: 1 / res },
      uLeafDiff: { value: tex.leafDiff }, uLeafNor: { value: tex.leafNor }, uLeafRough: { value: tex.leafRough },
      uLeafScale: { value: SNOW_TILE / LEAF_TILE }, uSun: { value: sunDir.clone() },
    };
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uDepth; uniform float uArea, uSnowH, uTexel;
          varying vec2 vDUv; varying vec3 vWorldPos;
          float dBlur(vec2 uv) { float t = uTexel * 0.85; return (texture2D(uDepth, uv).r * 2.0 + texture2D(uDepth, uv + vec2(t, t)).r + texture2D(uDepth, uv + vec2(-t, t)).r + texture2D(uDepth, uv + vec2(t, -t)).r + texture2D(uDepth, uv + vec2(-t, -t)).r) / 6.0; }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
          vDUv = wp0.xz / uArea + 0.5;
          transformed.z += dBlur(vDUv) * uSnowH;   // 평면이 눕혀져 있어 로컬 z가 위
          vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uDepth, uPress, uLeafDiff, uLeafNor, uLeafRough;
          uniform float uArea, uSnowH, uTexel, uLeafScale; uniform vec3 uSun;
          varying vec2 vDUv; varying vec3 vWorldPos;
          float snowMix; vec2 dGrad; float dHere; float rolled;
          float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
          vec3 h33(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }`)
        .replace('#include <map_fragment>', `
          // 격자 계단이 보이지 않게 살짝 흐려서 읽음
          float tq = uTexel * 0.85, tg = uTexel * 1.4;
          float d00 = texture2D(uDepth, vDUv + vec2(tq, tq)).r, d01 = texture2D(uDepth, vDUv + vec2(-tq, tq)).r, d10 = texture2D(uDepth, vDUv + vec2(tq, -tq)).r, d11 = texture2D(uDepth, vDUv + vec2(-tq, -tq)).r;
          dHere = (texture2D(uDepth, vDUv).r * 2.0 + d00 + d01 + d10 + d11) / 6.0;
          float dx1 = texture2D(uDepth, vDUv + vec2(tg, 0.)).r + d00 + d10, dx0 = texture2D(uDepth, vDUv - vec2(tg, 0.)).r + d01 + d11;
          float dz1 = texture2D(uDepth, vDUv + vec2(0., tg)).r + d00 + d01, dz0 = texture2D(uDepth, vDUv - vec2(0., tg)).r + d10 + d11;
          dGrad = vec2(dx1 - dx0, dz1 - dz0) / 3.0 * uSnowH / (2.0 * tg * uArea);  // 높이 기울기 (m/m)
          // 흙이 드러나는 가장자리는 들쭉날쭉하게 (값 노이즈)
          vec2 eq = vWorldPos.xz * 9.0, ei = floor(eq), ef = fract(eq); ef = ef * ef * (3.0 - 2.0 * ef);
          float en = mix(mix(h31(vec3(ei, 1.)), h31(vec3(ei + vec2(1., 0.), 1.)), ef.x), mix(h31(vec3(ei + vec2(0., 1.), 1.)), h31(vec3(ei + 1., 1.)), ef.x), ef.y);
          snowMix = smoothstep(0.03, 0.2, dHere + (en - 0.5) * 0.12);
          vec4 snowC = mix(texture2D(map, vMapUv), texture2D(map, vMapUv * 0.27 + vec2(0.37, 0.11)), 0.5);
          vec4 leafC = texture2D(uLeafDiff, vMapUv * uLeafScale);
          leafC.rgb *= vec3(0.82, 0.8, 0.8);                  // 언 흙: 살짝 어둡게
          leafC.rgb = mix(leafC.rgb, vec3(0.86, 0.9, 0.96), 0.3 * smoothstep(0.0, 0.03, dHere)); // 남은 눈 가루
          vec4 sampledDiffuseColor = mix(leafC, snowC, snowMix);
          diffuseColor *= sampledDiffuseColor;
          // 눌린 눈(홈 바닥 · 발자국)은 살짝 회청색, 홈 벽은 그늘
          float packed = smoothstep(0.75, 0.35, dHere) * snowMix;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.9, 0.97), packed);
          // 굴린 자리: 다져져 매끈 · 회청색, 가장자리 벽은 그늘이 짙게
          rolled = texture2D(uPress, vDUv).r * snowMix;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.79, 0.9), rolled * 0.85);
          diffuseColor.rgb *= 1.0 - 0.32 * clamp(length(dGrad) * 1.4, 0.0, 1.0);`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = roughness;
          float snowR = texture2D(roughnessMap, vMapUv).g;
          float leafR = texture2D(uLeafRough, vMapUv * uLeafScale).g;
          roughnessFactor *= mix(leafR * 0.85, snowR, snowMix) * (1.0 - 0.3 * rolled);`)
        .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
          'vec3 snowN = normalize(texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0 + vec3((texture2D(normalMap, vNormalMapUv * 0.27 + vec2(0.37, 0.11)).xy * 2.0 - 1.0) * 1.3, 0.0)) * 0.5 + 0.5; vec3 mapN = mix(texture2D(uLeafNor, vNormalMapUv * uLeafScale).xyz, snowN, snowMix) * 2.0 - 1.0;') + `
          // 깊이 기울기로 홈 · 발자국 테두리를 세움 (월드 → 뷰)
          vec3 gN = (viewMatrix * vec4(-dGrad.x, 0.0, -dGrad.y, 0.0)).xyz;
          normal = normalize(mix(normal, normalize(vNormal), rolled * 0.65) + gN * 3.0);   // 다진 자리는 눈 결이 눌려 매끈`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          // 눈 반짝이: 아주 작은 칸마다 결정 방향을 하나씩, 해 · 눈 방향이 맞을 때만 반짝
          {
            vec3 cellP = floor(vWorldPos * 90.0);
            vec3 cd = normalize(h33(cellP) * 2.0 - 1.0 + vec3(0.0, 0.6, 0.0));
            vec3 V = normalize(cameraPosition - vWorldPos);
            float s = dot(cd, normalize(uSun + V));
            float lit = step(0.6, h31(cellP + 7.0));
            float dist = length(cameraPosition - vWorldPos);
            totalEmissiveRadiance += vec3(1.0, 0.98, 0.95) * smoothstep(0.992, 1.0, s) * lit * snowMix * 2.2 * smoothstep(14.0, 2.0, dist);
          }`);
    };
    const geo = new THREE.PlaneGeometry(AREA, AREA, segments, segments);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.material = mat;

    // 바깥 눈밭: 놀이 구역 너머로 이어지다가 배경(파노라마 땅)으로 서서히 녹아듦
    const outerMat = new THREE.MeshStandardMaterial({ map: tex.snowDiff, normalMap: tex.snowNor, roughness: 0.9, color: 0xf4f7fb, transparent: true, depthWrite: false });
    const outerUniforms = { uIn: { value: AREA * 0.5 }, uOut: { value: 46.0 } };
    outerMat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, outerUniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uIn, uOut;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          float edge = max(abs(vW.x), abs(vW.z));
          gl_FragColor.a *= 1.0 - smoothstep(uIn + 2.0, uOut, length(vW.xz));
          if (edge < uIn - 0.02) discard;`);
    };
    const og = new THREE.PlaneGeometry(110, 110, 1, 1);
    const ouv = og.attributes.uv; for (let i = 0; i < ouv.count; i++) ouv.setXY(i, ouv.getX(i) * 110 / SNOW_TILE, ouv.getY(i) * 110 / SNOW_TILE);
    this.outer = new THREE.Mesh(og, outerMat);
    this.outer.rotation.x = -Math.PI / 2;
    this.outer.position.y = SNOW_H * 0.9;
    this.outer.receiveShadow = true;
    this.outer.renderOrder = -1;
    scene.add(this.outer);
  }

  inside(x, z, margin = 0) { const h = AREA / 2 - margin; return Math.abs(x) < h && Math.abs(z) < h; }
  idx(x, z) {
    const i = Math.floor((x / AREA + 0.5) * this.res), j = Math.floor((z / AREA + 0.5) * this.res);
    if (i < 0 || j < 0 || i >= this.res || j >= this.res) return -1;
    return j * this.res + i;
  }
  // 0~1 (보간)
  depthAt(x, z) {
    const fx = (x / AREA + 0.5) * this.res - 0.5, fz = (z / AREA + 0.5) * this.res - 0.5;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, r = this.res;
    const g = (a, b) => { a = Math.min(r - 1, Math.max(0, a)); b = Math.min(r - 1, Math.max(0, b)); return this.depth[b * r + a] / 255; };
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  }
  heightAt(x, z) { return this.inside(x, z) ? this.depthAt(x, z) * SNOW_H : SNOW_H * 0.9; }

  // 원 안을 target 깊이(0~1)까지 파냄. 가장자리는 부드럽게. 파낸 눈 부피(m³)를 돌려줌
  carve(x, z, radius, target, soft = 0.35) {
    const r = this.res, c = this.cell;
    const i0 = Math.max(0, Math.floor((x - radius) / AREA * r + r / 2)), i1 = Math.min(r - 1, Math.ceil((x + radius) / AREA * r + r / 2));
    const j0 = Math.max(0, Math.floor((z - radius) / AREA * r + r / 2)), j1 = Math.min(r - 1, Math.ceil((z + radius) / AREA * r + r / 2));
    let removed = 0;
    const t = target * 255;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) / r * AREA - AREA / 2, pz = (j + 0.5) / r * AREA - AREA / 2;
      const d = Math.hypot(px - x, pz - z) / radius;
      if (d >= 1) continue;
      const k = d < 1 - soft ? 1 : (1 - d) / soft;
      const n = j * r + i, cur = this.depth[n];
      const want = cur + (Math.min(cur, t) - cur) * k;
      if (want < cur) { removed += cur - want; this.depth[n] = want; }
    }
    if (removed > 0) this.dirty = true;
    return removed / 255 * SNOW_H * c * c;
  }
  // 굴리기: 원 안의 눈을 amount(0~1, 새 눈 두께 기준)만큼 덜어냄. 가장자리는 덜. 덜어낸 부피(m³)
  scrape(x, z, radius, amount) {
    const r = this.res, c = this.cell;
    const i0 = Math.max(0, Math.floor((x - radius) / AREA * r + r / 2)), i1 = Math.min(r - 1, Math.ceil((x + radius) / AREA * r + r / 2));
    const j0 = Math.max(0, Math.floor((z - radius) / AREA * r + r / 2)), j1 = Math.min(r - 1, Math.ceil((z + radius) / AREA * r + r / 2));
    let removed = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) / r * AREA - AREA / 2, pz = (j + 0.5) / r * AREA - AREA / 2;
      const d = Math.hypot(px - x, pz - z) / radius;
      if (d >= 1) continue;
      const k = (1 - d * d) * (1 - d * d) * 1.25;   // 가장자리는 완만하게
      const n = j * r + i, cur = this.depth[n];
      const take = Math.min(cur, amount * 255 * k);
      this.acc[n] += take;                      // 정수 칸이라 조금씩 쌓아 두었다가 덜어냄
      const whole = Math.floor(this.acc[n]);
      if (whole > 0) { this.depth[n] = cur - Math.min(cur, whole); this.acc[n] -= whole; removed += Math.min(cur, whole); }
      const pr = Math.min(255, 255 * Math.min(1, (1 - d) * 5));
      if (pr > this.press[n]) this.press[n] = pr;
    }
    // 홈 양옆으로 밀려난 눈이 살짝 둔덕 (이미 다진 자리는 다시 메우지 않음)
    const R2 = radius * 1.45;
    const k0 = Math.max(0, Math.floor((x - R2) / AREA * r + r / 2)), k1 = Math.min(r - 1, Math.ceil((x + R2) / AREA * r + r / 2));
    const l0 = Math.max(0, Math.floor((z - R2) / AREA * r + r / 2)), l1 = Math.min(r - 1, Math.ceil((z + R2) / AREA * r + r / 2));
    for (let j = l0; j <= l1; j++) for (let i = k0; i <= k1; i++) {
      const px = (i + 0.5) / r * AREA - AREA / 2, pz = (j + 0.5) / r * AREA - AREA / 2;
      const d = Math.hypot(px - x, pz - z) / radius;
      if (d <= 1.02 || d >= 1.45) continue;
      const n = j * r + i;
      if (this.press[n] > 30) continue;
      const add = amount * 255 * 0.35 * Math.sin((d - 1.02) / 0.43 * Math.PI);
      this.depth[n] = Math.min(255, this.depth[n] + add);
    }
    if (removed > 0) this.dirty = true;
    return removed / 255 * SNOW_H * c * c;
  }
  // 타원 발자국: 길이 방향 각도 yaw
  stampFoot(x, z, yaw, press = 0.5) {
    const r = this.res, L = 0.17, W = 0.075, ca = Math.cos(yaw), sa = Math.sin(yaw);
    const i0 = Math.max(0, Math.floor((x - L) / AREA * r + r / 2)), i1 = Math.min(r - 1, Math.ceil((x + L) / AREA * r + r / 2));
    const j0 = Math.max(0, Math.floor((z - L) / AREA * r + r / 2)), j1 = Math.min(r - 1, Math.ceil((z + L) / AREA * r + r / 2));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) / r * AREA - AREA / 2 - x, pz = (j + 0.5) / r * AREA - AREA / 2 - z;
      const a = px * ca - pz * sa, b = px * sa + pz * ca;   // a: 발 옆, b: 발 앞뒤
      const e = (a / W) ** 2 + (b / L) ** 2;
      if (e >= 1) continue;
      const n = j * r + i, cur = this.depth[n];
      const want = Math.round(cur * (1 - press * (e < 0.45 ? 1 : (1 - e) / 0.55)));
      if (want < cur) this.depth[n] = want;
    }
    this.dirty = true;
  }
  // 눈을 되돌려 쌓음 (던진 눈뭉치가 부서진 자리)
  add(x, z, radius, amount) {
    const r = this.res;
    const i0 = Math.max(0, Math.floor((x - radius) / AREA * r + r / 2)), i1 = Math.min(r - 1, Math.ceil((x + radius) / AREA * r + r / 2));
    const j0 = Math.max(0, Math.floor((z - radius) / AREA * r + r / 2)), j1 = Math.min(r - 1, Math.ceil((z + radius) / AREA * r + r / 2));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) / r * AREA - AREA / 2, pz = (j + 0.5) / r * AREA - AREA / 2;
      const d = Math.hypot(px - x, pz - z) / radius;
      if (d >= 1) continue;
      const n = j * r + i;
      this.depth[n] = Math.min(255, this.depth[n] + amount * 255 * (1 - d * d));
    }
    this.dirty = true;
  }
  flush() { if (this.dirty) { this.texture.needsUpdate = true; this.pressTex.needsUpdate = true; this.dirty = false; } }
}
