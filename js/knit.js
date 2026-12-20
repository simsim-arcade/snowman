// 진짜 뜨개 무늬를 코드로 짠다: 메리야스(V자 코)와 고무단(겉뜨기·안뜨기 번갈아).
// 실 한 가닥 = 두 겹 꼬인 굵은 털실. 높이 지도 → 색(골은 어둡게) · 법선 · 거칠기.
// 한 장에 가로 8코 · 세로 10단, 경계 없이 이어짐. 색은 흰색 계열로 만들고 재질 색으로 물들인다.
import * as THREE from 'three';

const SIZE = 512, COLS = 8, ROWS = 10;

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, period) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const w = (a, b) => hash(((a % period) + period) % period, ((b % period) + period) % period);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (w(xi, yi) * (1 - u) + w(xi + 1, yi) * u) * (1 - v) + (w(xi, yi + 1) * (1 - u) + w(xi + 1, yi + 1) * u) * v;
}

// 실 한 토막 (타원): 가운데가 볼록, 끝은 가늘게, 표면엔 꼬임 줄무늬
function yarn(px, py, cx, cy, ang, a, b, seed) {
  const dx = px - cx, dy = py - cy, c = Math.cos(ang), s = Math.sin(ang);
  const u = (dx * c + dy * s) / a, v = (-dx * s + dy * c) / b;
  const r2 = u * u + v * v;
  if (r2 >= 1) return -1;
  const body = Math.sqrt(1 - v * v / Math.max(0.05, 1 - u * u * 0.85)) * Math.pow(1 - u * u, 0.35);
  // 두 겹 꼬임: 실 방향에 비스듬한 홈
  const ply = Math.sin((u * a * 2.2 + v * b * 1.3) * 6 + seed) * 0.5 + 0.5;
  return Math.max(0, body) * (0.9 + 0.1 * ply);
}

// kind: 'knit' 메리야스, 'rib' 고무단(겉 1코 · 안 1코), 'fluff' 방울용 보풀
function heightMap(kind) {
  const H = new Float32Array(SIZE * SIZE);
  const cw = SIZE / COLS, ch = SIZE / ROWS;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let h = 0;
      if (kind === 'fluff') {
        let f = 0, amp = 0.5;
        for (let o = 0; o < 5; o++) { const p = 8 << o; f += vnoise(x / SIZE * p, y / SIZE * p, p) * amp; amp *= 0.5; }
        h = f;
      } else {
        const col = Math.floor(x / cw), row = Math.floor(y / ch);
        for (let j = row - 1; j <= row + 1; j++) {
          for (let i = col - 1; i <= col + 1; i++) {
            const purl = kind === 'rib' && ((i % 2) + 2) % 2 === 1;
            const ox = i * cw, oy = j * ch, sd = hash(i, j) * 6;
            if (purl) {
              // 안뜨기: 가로로 누운 작은 혹, 겉뜨기 줄보다 낮게
              const v = yarn(x, y, ox + cw / 2, oy + ch * 0.5, 0, cw * 0.62, ch * 0.42, sd);
              if (v > 0) h = Math.max(h, v * 0.42);
            } else {
              // 겉뜨기 V: 두 다리가 아래 가운데서 만남, 위아래 단과 살짝 겹침
              const jit = (hash(i * 3.1, j * 7.7) - 0.5) * 0.06;
              for (const sgn of [-1, 1]) {
                const v = yarn(x, y, ox + cw * (0.5 + sgn * 0.24), oy + ch * 0.56, sgn * -(1.02 + jit), ch * 0.78, cw * 0.27, sd + sgn);
                if (v > 0) h = Math.max(h, v);
              }
            }
          }
        }
        // 잔털
        h += (vnoise(x / SIZE * 128, y / SIZE * 128, 128) - 0.5) * 0.06 * (0.3 + h) + (vnoise(x / SIZE * 256, y / SIZE * 256, 256) - 0.5) * 0.05 * h;
        h = Math.max(0, h);
      }
      H[y * SIZE + x] = h;
    }
  }
  return H;
}

function toTextures(H, kind) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = SIZE; const g = c.getContext('2d'); return [c, g, g.createImageData(SIZE, SIZE)]; };
  const [cD, gD, dD] = mk(), [cN, gN, dN] = mk(), [cR, gR, dR] = mk();
  const at = (x, y) => H[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  const strength = kind === 'fluff' ? 3 : 5.5;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4, h = at(x, y);
    // 색: 실 위는 밝고, 코 사이 골은 그늘 (AO)
    const tone = kind === 'fluff' ? 0.78 + h * 0.3 : 0.28 + 0.72 * Math.pow(Math.min(1, h), 0.55);
    const col = Math.min(255, tone * 238);
    dD.data[i] = col; dD.data[i + 1] = col; dD.data[i + 2] = col; dD.data[i + 3] = 255;
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(nx, ny, 1);
    dN.data[i] = (nx / l * 0.5 + 0.5) * 255; dN.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; dN.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; dN.data[i + 3] = 255;
    const r = (0.82 + (1 - Math.min(1, h)) * 0.16) * 255;
    dR.data[i] = r; dR.data[i + 1] = r; dR.data[i + 2] = r; dR.data[i + 3] = 255;
  }
  gD.putImageData(dD, 0, 0); gN.putImageData(dN, 0, 0); gR.putImageData(dR, 0, 0);
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { diff: tex(cD, true), nor: tex(cN), rough: tex(cR) };
}

let cache = null;
export function knitTextures() {
  if (!cache) cache = { knit: toTextures(heightMap('knit'), 'knit'), rib: toTextures(heightMap('rib'), 'rib'), fluff: toTextures(heightMap('fluff'), 'fluff') };
  return cache;
}

// 털실 재질: 무늬 + 보송한 솜털 광택(sheen)
export function knitMaterial(set, color, { normal = 1.2 } = {}) {
  const c = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({
    map: set.diff, normalMap: set.nor, roughnessMap: set.rough, color: c,
    roughness: 1, normalScale: new THREE.Vector2(normal, normal),
    sheen: 1, sheenRoughness: 0.55, sheenColor: c.clone().lerp(new THREE.Color(1, 1, 1), 0.45),
    envMapIntensity: 0.85,
  });
}

// 지오메트리 UV를 늘림 (u: 가로 코 수 방향, v: 세로 단 방향). swap이면 u·v를 바꿔 코 방향을 돌림
export function scaleUV(geo, su, sv, swap = false) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    if (swap) uv.setXY(i, v * su, u * sv); else uv.setXY(i, u * su, v * sv);
  }
  return geo;
}
