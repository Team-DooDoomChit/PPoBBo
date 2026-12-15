import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 부드럽게 이어진 인형 몸 (인어 시리즈).
 *
 * 머리·몸·팔·귀를 따로 만든 도형을 겹쳐 붙이면 이음매가 꺾여 "도형을 붙인" 느낌이 난다.
 * 여기서는 부품을 거리 함수(SDF: 표면 밖 +, 안 -)로 적고 부드러운 합집합(smin)으로 이어
 * 목·어깨·귀 밑동이 봉제 인형처럼 둥글게 이어진 표면 하나를 만든다.
 *
 * - polygonize: 거리 함수를 격자에서 재어 표면 메시(surface nets)를 만들고, 정점을 실제 표면으로 당기고
 *   법선을 거리 함수의 기울기로 잡아 매끈하게 보이게 한다.
 * - splitRegions: 표면 하나를 영역 함수(음수 = 안)로 잘라 색 부분(검은 무늬·꼬리·띠 …)으로 나눈다.
 *   삼각형을 경계선에서 정확히 잘라 경계가 계단처럼 보이지 않는다.
 * - createSurface: 표면에 붙이는 얼굴 부품 (원판·선). 점을 앞(+Z)이나 축에서 바깥으로 쏘아 표면에 맞춘다.
 */

// ---------- 거리 함수 도구 ----------

/** 부드러운 합집합: k = 이어지는 둥근 폭 (m) */
export function smin(a, b, k) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export const smax = (a, b, k) => -smin(-a, -b, k);

/** 여러 부품의 부드러운 합집합 */
export function blend(parts, k) {
  return (x, y, z) => {
    let d = parts[0](x, y, z);
    for (let i = 1; i < parts.length; i++) d = smin(d, parts[i](x, y, z), k);
    return d;
  };
}

/** 회전(오일러 [x, y, z])의 역행렬 원소 (세계 → 부품 지역 좌표) */
function inverseRotation(rot) {
  if (!rot) return null;
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).invert().elements;
  return [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
}

/** 타원체 (근사 거리). center, radii [x, y, z], rot = 오일러 회전 */
export function ellipsoid(center, radii, rot) {
  const [cx, cy, cz] = center;
  const [rx, ry, rz] = radii;
  const R = inverseRotation(rot);
  const rMin = Math.min(rx, ry, rz);
  return (x, y, z) => {
    let px = x - cx;
    let py = y - cy;
    let pz = z - cz;
    if (R) [px, py, pz] = [R[0] * px + R[1] * py + R[2] * pz, R[3] * px + R[4] * py + R[5] * pz, R[6] * px + R[7] * py + R[8] * pz];
    const k0 = Math.hypot(px / rx, py / ry, pz / rz);
    const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
    if (k1 < 1e-9) return -rMin;
    return (k0 * (k0 - 1)) / k1;
  };
}

/** 두 점 사이 타원체: from → to 방향이 긴 축, thick = 위아래 반지름, flat = 앞뒤 반지름 (hulaBase.limb와 같은 모양) */
export function limbShape(from, to, thick, flat = thick) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const dir = b.clone().sub(a);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.clone().normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  return ellipsoid(a.add(b).multiplyScalar(0.5).toArray(), [dir.length() / 2, thick, flat], [e.x, e.y, e.z]);
}

/**
 * 회전체: profile = [반지름, y] 목록 (아래에서 위로, 처음·끝은 축 위 0이어도 된다), 앞뒤 depth배.
 * 좌우 대칭으로 접은 단면 다각형까지의 거리로 잰다.
 */
export function revolve(profile, depth = 1) {
  const side = profile.filter(([r]) => r > 1e-6);
  const bottom = profile[0];
  const top = profile[profile.length - 1];
  const pts = [[0, bottom[1]], ...side, [0, top[1]], ...side.slice().reverse().map(([r, y]) => [-r, y])];
  const vx = pts.map(([r]) => r);
  const vy = pts.map(([, y]) => y);
  const n = pts.length;
  const rMax = Math.max(...vx);
  const yMin = Math.min(...vy);
  const yMax = Math.max(...vy);
  return (x, y, z) => {
    const rho = Math.hypot(x, z / depth);
    // 멀리 있으면 상자까지 거리 (아래 한계)로 끝낸다
    const ox = rho - rMax;
    const oy = Math.max(yMin - y, y - yMax);
    if (ox > 0.02 || oy > 0.02) return Math.hypot(Math.max(ox, 0), Math.max(oy, 0));
    let d = (rho - vx[0]) ** 2 + (y - vy[0]) ** 2;
    let s = 1;
    for (let i = 0, j = n - 1; i < n; j = i, i++) {
      const ex = vx[j] - vx[i];
      const ey = vy[j] - vy[i];
      const wx = rho - vx[i];
      const wy = y - vy[i];
      const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
      const bx = wx - ex * t;
      const by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      const c1 = y >= vy[i];
      const c2 = y < vy[j];
      const c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * Math.sqrt(d);
  };
}

/** 위아래로 둥근 회전체 단면: y0~y1 사이, 높이별 반지름 radiusAt(t: 0 = 아래, 1 = 위) */
export function profileFrom(y0, y1, radiusAt, steps = 32) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return [Math.max(0, radiusAt(t)), y0 + (y1 - y0) * t];
  });
}

/** 초타원 (위아래 둥근 정도 p): t(0~1)에서 반지름 비율 */
export const superRound = (t, p = 2) => Math.max(0, 1 - Math.abs(2 * t - 1) ** p) ** (1 / p);

// ---------- 표면 메시 (surface nets) ----------

/** 거리 함수의 기울기 (사면체 네 점 — 정규화하지 않은 값) */
function rawGradient(sdf, x, y, z, e) {
  const a = sdf(x + e, y - e, z - e);
  const b = sdf(x - e, y - e, z + e);
  const c = sdf(x - e, y + e, z - e);
  const d = sdf(x + e, y + e, z + e);
  const k = 1 / (4 * e);
  return [(a - b - c + d) * k, (-a - b + c + d) * k, (-a + b - c + d) * k];
}

function gradient(sdf, x, y, z, e) {
  const [gx, gy, gz] = rawGradient(sdf, x, y, z, e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}

/** 점을 표면 위로 당긴다 (뉴턴: p -= f·∇f/|∇f|², 한 번에 limit보다 멀리 가지 않는다) */
function snap(sdf, p, e, limit) {
  let [x, y, z] = p;
  for (let it = 0; it < 3; it++) {
    const d = sdf(x, y, z);
    if (Math.abs(d) < 1e-7) break;
    const [gx, gy, gz] = rawGradient(sdf, x, y, z, e);
    const g2 = gx * gx + gy * gy + gz * gz;
    if (g2 < 1e-8) break;
    let sx = (gx * d) / g2;
    let sy = (gy * d) / g2;
    let sz = (gz * d) / g2;
    const len = Math.hypot(sx, sy, sz);
    if (len > limit) {
      sx *= limit / len;
      sy *= limit / len;
      sz *= limit / len;
    }
    x -= sx;
    y -= sy;
    z -= sz;
  }
  return [x, y, z];
}

/** 정점·법선·삼각형 목록 → BufferGeometry (uv는 다른 부품과 합칠 수 있게 0으로 채운다) */
function toGeometry(P, N, tris) {
  const remap = new Map();
  const pos = [];
  const nor = [];
  const index = [];
  for (const v of tris) {
    let i = remap.get(v);
    if (i === undefined) {
      i = remap.size;
      remap.set(v, i);
      pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      nor.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
    }
    index.push(i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(index);
  return g;
}

/**
 * 거리 함수 → 표면 메시 재료 (정점 P, 법선 N, 삼각형 tris). splitRegions에 넘기거나 toGeometry로 만든다.
 * @param {(x: number, y: number, z: number) => number} sdf
 * @param {{ min: number[], max: number[], cell: number }} box 재는 범위(표면이 닿지 않게 여유를 둔다)와 격자 간격
 */
export function polygonize(sdf, { min, max, cell }) {
  const [x0, y0, z0] = min;
  const nx = Math.ceil((max[0] - x0) / cell) + 1;
  const ny = Math.ceil((max[1] - y0) / cell) + 1;
  const nz = Math.ceil((max[2] - z0) / cell) + 1;
  const f = new Float32Array(nx * ny * nz);
  const id = (i, j, k) => i + nx * (j + ny * k);
  // 먼저 두 배 간격으로 재고, 표면 가까운 곳만 촘촘히 잰다 (먼 곳은 부호만 맞으면 된다)
  const mx = Math.ceil(nx / 2) + 1;
  const my = Math.ceil(ny / 2) + 1;
  const mz = Math.ceil(nz / 2) + 1;
  const coarse = new Float32Array(mx * my * mz);
  const cid = (i, j, k) => i + mx * (j + my * k);
  for (let k = 0; k < mz; k++) for (let j = 0; j < my; j++) for (let i = 0; i < mx; i++) coarse[cid(i, j, k)] = sdf(x0 + i * 2 * cell, y0 + j * 2 * cell, z0 + k * 2 * cell);
  const near = cell * 2 * 1.8;
  for (let k = 0; k < nz; k++) {
    const k0 = k >> 1;
    const k1 = Math.min(mz - 1, k0 + (k & 1));
    for (let j = 0; j < ny; j++) {
      const j0 = j >> 1;
      const j1 = Math.min(my - 1, j0 + (j & 1));
      for (let i = 0; i < nx; i++) {
        const i0 = i >> 1;
        const i1 = Math.min(mx - 1, i0 + (i & 1));
        let lo = Infinity;
        let sum = 0;
        for (const kk of [k0, k1]) for (const jj of [j0, j1]) for (const ii of [i0, i1]) {
          const val = coarse[cid(ii, jj, kk)];
          lo = Math.min(lo, Math.abs(val));
          sum += val;
        }
        f[id(i, j, k)] = lo > near ? sum / 8 : sdf(x0 + i * cell, y0 + j * cell, z0 + k * cell);
      }
    }
  }

  const cx = nx - 1;
  const cy = ny - 1;
  const cellId = (i, j, k) => i + cx * (j + cy * k);
  const vert = new Int32Array(cx * cy * (nz - 1)).fill(-1);
  const P = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const [a, b, d] = corners[c];
          v[c] = f[id(i + a, j + b, k + d)];
          if (v[c] < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let count = 0;
        for (const [a, b] of edges) {
          if (v[a] < 0 === v[b] < 0) continue;
          const t = v[a] / (v[a] - v[b]);
          const A = corners[a];
          const B = corners[b];
          sx += A[0] + (B[0] - A[0]) * t;
          sy += A[1] + (B[1] - A[1]) * t;
          sz += A[2] + (B[2] - A[2]) * t;
          count++;
        }
        vert[cellId(i, j, k)] = P.length / 3;
        P.push(x0 + (i + sx / count) * cell, y0 + (j + sy / count) * cell, z0 + (k + sz / count) * cell);
      }
    }
  }

  // 정점을 표면으로 당기고 법선을 잡는다 (법선은 조금 넓게 재어 잔물결 없이 매끈하게)
  const e = cell * 0.35;
  const N = new Array(P.length);
  for (let n = 0; n < P.length; n += 3) {
    const [x, y, z] = snap(sdf, [P[n], P[n + 1], P[n + 2]], e, cell * 0.6);
    P[n] = x;
    P[n + 1] = y;
    P[n + 2] = z;
    [N[n], N[n + 1], N[n + 2]] = gradient(sdf, x, y, z, e);
  }

  // 부호가 바뀌는 격자 변마다 둘레 네 칸의 정점으로 사각형 하나
  const tris = [];
  const quad = (a, b, c, d) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // 짧은 대각선으로 나누고, 표면 바깥(법선) 쪽을 보게 감는다
    const dist = (p, q) => (P[p * 3] - P[q * 3]) ** 2 + (P[p * 3 + 1] - P[q * 3 + 1]) ** 2 + (P[p * 3 + 2] - P[q * 3 + 2]) ** 2;
    const [t1, t2] = dist(a, c) < dist(b, d) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
    for (const t of [t1, t2]) {
      const [p, q, r] = t;
      const ux = P[q * 3] - P[p * 3];
      const uy = P[q * 3 + 1] - P[p * 3 + 1];
      const uz = P[q * 3 + 2] - P[p * 3 + 2];
      const wx = P[r * 3] - P[p * 3];
      const wy = P[r * 3 + 1] - P[p * 3 + 1];
      const wz = P[r * 3 + 2] - P[p * 3 + 2];
      const nx_ = uy * wz - uz * wy;
      const ny_ = uz * wx - ux * wz;
      const nz_ = ux * wy - uy * wx;
      const dot = nx_ * (N[p * 3] + N[q * 3] + N[r * 3]) + ny_ * (N[p * 3 + 1] + N[q * 3 + 1] + N[r * 3 + 1]) + nz_ * (N[p * 3 + 2] + N[q * 3 + 2] + N[r * 3 + 2]);
      if (dot >= 0) tris.push(p, q, r);
      else tris.push(p, r, q);
    }
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        if (f[id(i, j, k)] < 0 !== f[id(i + 1, j, k)] < 0) quad(vert[cellId(i, j - 1, k - 1)], vert[cellId(i, j, k - 1)], vert[cellId(i, j, k)], vert[cellId(i, j - 1, k)]);
      }
    }
  }
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        if (f[id(i, j, k)] < 0 !== f[id(i, j + 1, k)] < 0) quad(vert[cellId(i - 1, j, k - 1)], vert[cellId(i, j, k - 1)], vert[cellId(i, j, k)], vert[cellId(i - 1, j, k)]);
      }
    }
  }
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        if (f[id(i, j, k)] < 0 !== f[id(i, j, k + 1)] < 0) quad(vert[cellId(i - 1, j - 1, k)], vert[cellId(i, j - 1, k)], vert[cellId(i, j, k)], vert[cellId(i - 1, j, k)]);
      }
    }
  }
  return { P, N, tris, sdf, cell };
}

/**
 * 표면을 색 영역으로 나눈다. regions 순서대로 아직 남은 표면에서 fn < 0인 부분을 떼어 간다.
 * @param {ReturnType<typeof polygonize>} mesh
 * @param {Record<string, (x: number, y: number, z: number) => number>} regions
 * @returns {Record<string, THREE.BufferGeometry>} 영역 이름별 지오메트리 + 나머지(rest)
 */
export function splitRegions(mesh, regions) {
  const { P, N, sdf, cell } = mesh;
  const e = cell * 0.35;
  let remaining = mesh.tris;
  const out = {};
  for (const [name, fn] of Object.entries(regions)) {
    const value = new Map();
    const valueOf = (i) => {
      let val = value.get(i);
      if (val === undefined) {
        val = fn(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
        if (val === 0) val = 1e-9;
        value.set(i, val);
      }
      return val;
    };
    const cuts = new Map();
    const cut = (a, b) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      let c = cuts.get(key);
      if (c !== undefined) return c;
      // 경계(fn = 0)를 변 위에서 몇 번 좁혀 찾는다
      const va = valueOf(a);
      let lo = 0;
      let hi = 1;
      let t = va / (va - valueOf(b));
      const at = (s) => [0, 1, 2].map((k) => P[a * 3 + k] + (P[b * 3 + k] - P[a * 3 + k]) * s);
      for (let it = 0; it < 6; it++) {
        const fv = fn(...at(t));
        if (fv < 0 === va < 0) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
      const p = snap(sdf, at(t), e, cell * 0.3);
      c = P.length / 3;
      P.push(...p);
      N.push(...gradient(sdf, ...p, e));
      cuts.set(key, c);
      return c;
    };
    const inside = [];
    const outside = [];
    for (let t = 0; t < remaining.length; t += 3) {
      const tri = [remaining[t], remaining[t + 1], remaining[t + 2]];
      const ins = tri.map((i) => valueOf(i) < 0);
      if (ins[0] && ins[1] && ins[2]) {
        inside.push(...tri);
        continue;
      }
      if (!ins[0] && !ins[1] && !ins[2]) {
        outside.push(...tri);
        continue;
      }
      const inPoly = [];
      const outPoly = [];
      for (let k = 0; k < 3; k++) {
        const u = tri[k];
        const w = tri[(k + 1) % 3];
        (ins[k] ? inPoly : outPoly).push(u);
        if (ins[k] !== ins[(k + 1) % 3]) {
          const c = cut(u, w);
          inPoly.push(c);
          outPoly.push(c);
        }
      }
      for (let k = 1; k < inPoly.length - 1; k++) inside.push(inPoly[0], inPoly[k], inPoly[k + 1]);
      for (let k = 1; k < outPoly.length - 1; k++) outside.push(outPoly[0], outPoly[k], outPoly[k + 1]);
    }
    out[name] = toGeometry(P, N, inside);
    remaining = outside;
  }
  out.rest = toGeometry(P, N, remaining);
  return out;
}

// ---------- 표면에 붙이는 얼굴 부품 ----------

/**
 * @param {(x: number, y: number, z: number) => number} sdf
 * @param {{ cell?: number, far?: number }} [options] far: 앞에서 쏠 때 출발 z
 */
export function createSurface(sdf, { far = 0.25 } = {}) {
  const e = 0.0004;

  /** 반직선이 표면과 만나는 점 (출발점이 밖이면 다가가며, 안이면 바깥으로 나가며 찾는다) */
  function hit(origin, dir) {
    const [ox, oy, oz] = origin;
    const [dx, dy, dz] = dir;
    const at = (t) => [ox + dx * t, oy + dy * t, oz + dz * t];
    const startInside = sdf(ox, oy, oz) < 0;
    let t = 0;
    let prev = 0;
    for (let it = 0; it < 600; it++) {
      const d = sdf(...at(t));
      if (d < 0 !== startInside) break;
      prev = t;
      t += startInside ? 0.0008 : Math.max(Math.abs(d) * 0.8, 0.0002);
      if (t > 1) return null;
    }
    let lo = prev;
    let hi = t;
    for (let it = 0; it < 30; it++) {
      const mid = (lo + hi) / 2;
      if (sdf(...at(mid)) < 0 === startInside) lo = mid;
      else hi = mid;
    }
    return at(hi);
  }

  /** 앞(+Z)에서 본 (x, y)의 표면 점 + 바깥 법선 */
  function front(x, y, lift = 0) {
    const p = hit([x, y, far], [0, 0, -1]);
    const n = gradient(sdf, ...p, e);
    return { point: new THREE.Vector3(...p).addScaledVector(new THREE.Vector3(...n), lift), normal: new THREE.Vector3(...n) };
  }

  /** 세로축(중심 cx, cz)에서 바깥으로 본 높이 y, 각도 a(0 = 정면)의 표면 점 */
  function radial(y, a, lift = 0, center = [0, 0]) {
    const p = hit([center[0], y, center[1]], [Math.sin(a), 0, Math.cos(a)]);
    const n = gradient(sdf, ...p, e);
    return { point: new THREE.Vector3(...p).addScaledVector(new THREE.Vector3(...n), lift), normal: new THREE.Vector3(...n) };
  }

  /** 표면을 따라 덮는 납작한 타원 원판 (눈·볼) — 격자 점마다 표면에 맞추고 lift만큼 띄운다 */
  function disc(x, y, rx, ry, lift, { rings = 5, segments = 28, place = front } = {}) {
    const pos = [];
    const nor = [];
    const index = [];
    const push = (px, py) => {
      const { point, normal } = place(px, py, lift);
      pos.push(point.x, point.y, point.z);
      nor.push(normal.x, normal.y, normal.z);
    };
    push(x, y);
    for (let r = 1; r <= rings; r++) {
      const k = r / rings;
      for (let s = 0; s < segments; s++) {
        const a = (s / segments) * Math.PI * 2;
        push(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k);
      }
    }
    for (let s = 0; s < segments; s++) index.push(0, 1 + s, 1 + ((s + 1) % segments));
    for (let r = 1; r < rings; r++) {
      const a0 = 1 + (r - 1) * segments;
      const a1 = 1 + r * segments;
      for (let s = 0; s < segments; s++) {
        const s1 = (s + 1) % segments;
        index.push(a0 + s, a1 + s, a1 + s1, a0 + s, a1 + s1, a0 + s1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(index);
    return g;
  }

  /** 표면을 따라가는 가는 선. points: 앞에서 본 (x, y) 목록 (place로 다른 투영을 줄 수 있다) */
  function line(points, radius, lift = radius + 0.0003, { place = front } = {}) {
    const curve2 = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)));
    const length = curve2.getLength();
    const n = Math.max(6, Math.ceil(length / 0.0008));
    const pts = curve2.getSpacedPoints(n).map((p) => place(p.x, p.y, lift).point);
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, radius, 5, false);
  }

  /**
   * hulaBase.createHead와 같은 모양의 얼굴 도구 (faceDisc·faceLine). 먼작귀 친구들 얼굴 좌표 함수를 그대로 쓸 수 있다.
   * map: 그 좌표 → 이 표면 앞모습 좌표 (예: 머리를 키운 배율)
   */
  function face(map = (x, y) => [x, y], scale = 1) {
    return {
      faceDisc: (x, y, rx, ry, lift) => disc(...map(x, y), rx * scale, ry * scale, lift * scale),
      faceLine: (points, radius = 0.0008, lift = 0.0016) => line(points.map(([x, y]) => map(x, y)), radius * scale, Math.max(lift * scale, radius * scale + 0.0003)),
    };
  }

  return { sdf, hit, front, radial, disc, line, face };
}

/**
 * 따로 만든 표면 여러 개(예: 머리와 몸)를 같은 색 영역으로 나눠 영역별로 합친다.
 * 머리와 몸을 한 표면으로 이으면 목 이음매가 뭉개지므로, 각각 만들어 겹쳐 두면 또렷한 이음매가 생긴다.
 * @param {{ sdf: Function, box: { min: number[], max: number[], cell: number } }[]} parts
 * @param {Record<string, Function>} regions splitRegions와 같다
 */
export function surfaceParts(parts, regions) {
  const split = parts.map(({ sdf, box }) => splitRegions(polygonize(sdf, box), regions));
  const out = {};
  for (const name of [...Object.keys(regions), 'rest']) {
    const list = split.map((s) => s[name]).filter((g) => g.index.count > 0);
    out[name] = list.length > 1 ? mergeGeometries(list, false) : list[0] ?? split[0][name];
  }
  return out;
}

export { toGeometry };
