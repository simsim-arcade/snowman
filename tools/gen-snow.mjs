// 눈 텍스처 만들기 (이음매 없이 반복되는 1024² 높이 → 법선 · 색 · 거칠기)
// 새 눈(땅): 바람에 쌓인 완만한 굴곡 + 고운 알갱이 / 뭉친 눈(눈덩이): 꾹꾹 눌린 덩어리 + 굵은 알갱이
// node tools/gen-snow.mjs <scratch dir with node_modules/sharp> <out dir>
import { createRequire } from 'module';
const [mods, out] = process.argv.slice(2);
const sharp = createRequire(mods + '/')('sharp');
const N = 1024;

function makePerm(seed) { const p = new Uint8Array(512); const a = [...Array(256).keys()]; let s = seed; for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) p[i] = a[i & 255]; return p; }
// 주기 있는 그래디언트 노이즈 (period 칸마다 반복)
function pnoise(perm, x, y, period) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const g = (ix, iy, dx, dy) => { const h = perm[(perm[((ix % period) + period) % period] + ((iy % period) + period) % period) & 511] & 7; const gx = [1, -1, 1, -1, 1, -1, 0, 0][h], gy = [1, 1, -1, -1, 0, 0, 1, -1][h]; return gx * dx + gy * dy; };
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = g(xi, yi, xf, yf), b = g(xi + 1, yi, xf - 1, yf), c = g(xi, yi + 1, xf, yf - 1), d = g(xi + 1, yi + 1, xf - 1, yf - 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
function fbm(perm, x, y, period, oct, gain = 0.5) { let s = 0, a = 1, f = 1, n = 0; for (let o = 0; o < oct; o++) { s += a * pnoise(perm, x * f, y * f, period * f); n += a; a *= gain; f *= 2; } return s / n; }
// 주기 있는 워리 (셀 거리)
function worley(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ((xi + i) % period + period) % period, cy = ((yi + j) % period + period) % period;
    const h = Math.sin(cx * 127.1 + cy * 311.7 + seed) * 43758.5453, h2 = Math.sin(cx * 269.5 + cy * 183.3 + seed) * 43758.5453;
    const px = xi + i + (h - Math.floor(h)), py = yi + j + (h2 - Math.floor(h2));
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return [f1, f2];
}
const rnd = (() => { let s = 12345; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();

async function write(name, H, { strength, base, tint, roughBase, roughVar }) {
  const nor = Buffer.alloc(N * N * 3), dif = Buffer.alloc(N * N * 3), rou = Buffer.alloc(N * N * 3);
  let mn = Infinity, mx = -Infinity; for (const v of H) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, h = (H[i] - mn) / (mx - mn);
    const hx = H[y * N + (x + 1) % N] - H[y * N + (x - 1 + N) % N], hy = H[((y + 1) % N) * N + x] - H[((y - 1 + N) % N) * N + x];
    let nx = -hx * strength, ny = hy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    nor[i * 3] = (nx * 0.5 + 0.5) * 255; nor[i * 3 + 1] = (ny * 0.5 + 0.5) * 255; nor[i * 3 + 2] = (nz * 0.5 + 0.5) * 255;
    const c = base + (h - 0.5) * 0.06;
    dif[i * 3] = Math.min(255, (c - tint * (1 - h)) * 255); dif[i * 3 + 1] = Math.min(255, (c - tint * 0.5 * (1 - h)) * 255); dif[i * 3 + 2] = Math.min(255, c * 255);
    const r = roughBase + (rnd() - 0.5) * roughVar;
    rou[i * 3] = rou[i * 3 + 1] = rou[i * 3 + 2] = Math.max(0, Math.min(255, r * 255));
  }
  const o = { raw: { width: N, height: N, channels: 3 } };
  await sharp(nor, o).webp({ quality: 92 }).toFile(`${out}/${name}_nor.webp`);
  await sharp(dif, o).webp({ quality: 88 }).toFile(`${out}/${name}_diff.webp`);
  await sharp(rou, o).webp({ quality: 80 }).toFile(`${out}/${name}_rough.webp`);
}

// 새 눈
{
  const p1 = makePerm(7), p2 = makePerm(99), H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    const soft = fbm(p1, u * 3, v * 3, 3, 5, 0.55);                       // 완만한 굴곡
    const wind = Math.abs(fbm(p2, u * 2 + soft * 0.3, v * 6, 2, 3)) * 0.35; // 바람결
    const grain = pnoise(p2, u * 180, v * 180, 180) * 0.025 + pnoise(p1, u * 400, v * 400, 400) * 0.012;  // 알갱이
    H[y * N + x] = soft * 0.9 + wind * 0.5 + grain;
  }
  await write('snow_fresh', H, { strength: 45, base: 0.95, tint: 0.035, roughBase: 0.82, roughVar: 0.35 });
}
// 뭉친 눈
{
  const p1 = makePerm(31), H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    const [f1, f2] = worley(u * 10, v * 10, 10, 3.1);
    const e = Math.min(1, (f2 - f1) * 2.2), lumps = e * e * (3 - 2 * e);   // 눌린 덩어리 경계가 얕은 홈
    const [g1] = worley(u * 34, v * 34, 34, 8.7);
    const crumbs = 1 - Math.min(1, g1 * 1.4);
    const n = fbm(p1, u * 6, v * 6, 6, 4);
    const grain = pnoise(p1, u * 240, v * 240, 240) * 0.05;
    H[y * N + x] = lumps * 0.16 + crumbs * 0.1 + n * 0.62 + grain * 0.8;
  }
  await write('snow_packed', H, { strength: 42, base: 0.94, tint: 0.04, roughBase: 0.78, roughVar: 0.3 });
}
console.log('done');
