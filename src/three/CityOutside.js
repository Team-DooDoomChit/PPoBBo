import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CarFactory } from './cars.js';
import { paintRoom, roomForUpper, roomForShop, plainFloorRoom, coverFor } from './interiors.js';
import { Crowd, straightRoute, loopRoute, standRoute } from './people.js';
import { drawSign, SIGN_STYLES, SHOP_NAMES, UPPER_NAMES, VERTICAL_NAMES } from './signs.js';

/**
 * 오락실 창밖의 번화가 (실제 크기 3D).
 * 오락실(가로 12m × 세로 10m)을 인도가 둘러싸고, 그 바깥을 차도가 둘러싸며, 길 건너편에 상가 건물이 늘어선다.
 * 더 멀리는 높은 빌딩이 안개(대기 원근) 속으로 흐려지고, 하늘은 대기 산란 셰이더(Sky)로 그린다.
 * 오락실은 상가 2층에 있다: 거리 전체를 STREET_DROP만큼 내려 창밖으로 길·차·간판을 내려다보게 한다.
 * 단위 m, 원점 = 오락실 바닥 가운데.
 */

const STREET_DROP = 4.6; // 오락실 바닥에서 길바닥까지 (한 층 높이)

const ROOM = { halfW: 6, halfD: 5 };
const SIDEWALK = 3.5; // 오락실 둘레 인도 폭
const ROAD = 16; // 차도 폭 (왕복 4차선)
const FAR_SIDEWALK = 4; // 길 건너 인도 폭

// 오락실 둘레 → 차도 → 건너편 인도 → 건물 줄. 네 방향 모두 같은 거리
const ROAD_IN = { x: ROOM.halfW + SIDEWALK, z: ROOM.halfD + SIDEWALK };
const ROAD_OUT = { x: ROAD_IN.x + ROAD, z: ROAD_IN.z + ROAD };
const WALK_WRAP = 70; // 걷는 사람이 다시 나타나는 거리
const ROAD_WRAP = 110; // 지나가는 차가 다시 나타나는 거리 (창에서 안 보이는 곳)
const BUILD_LINE = { x: ROAD_OUT.x + FAR_SIDEWALK, z: ROAD_OUT.z + FAR_SIDEWALK };

// 실제 건물 외벽 느낌의 색 (콘크리트·벽돌·타일·유리 커튼월)
const FACADES = [
  { wall: '#d9d0c3', frame: '#8a8580', kind: 'punched' }, // 베이지 콘크리트
  { wall: '#b07a63', frame: '#5a4a44', kind: 'brick' }, // 붉은 벽돌
  { wall: '#c9c7c4', frame: '#6c6f74', kind: 'punched' }, // 회색 타일
  { wall: '#7f9db3', frame: '#4b5b68', kind: 'curtain' }, // 유리 커튼월
  { wall: '#e8e1d3', frame: '#9a9488', kind: 'band' }, // 크림 띠창
  { wall: '#d6b9b2', frame: '#7c6964', kind: 'punched' }, // 연한 분홍 석재
  { wall: '#a9b8b0', frame: '#566159', kind: 'band' }, // 회녹색
];

function random(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const between = (rand, a, b) => a + rand() * (b - a);
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** 먼 빌딩 창: 사무실·빈 방을 섞는다 (가까운 건물은 buildingFacade에서 층마다 업종을 맞춘다) */
function paintGlass(ctx, x, y, w, h, rand) {
  const kind = rand() < 0.45 ? 'office' : 'dark';
  paintRoom(ctx, x, y, w, h, kind, rand, { cover: coverFor(kind, rand) });
}

/**
 * 건물 하나만의 위층 외벽. 칸(3m)·층(3.2m) 수에 딱 맞게 그리고,
 * 층마다 정해진 실내(학원·PC방·집…)가 창 너머로 보인다.
 * @param plan 아래층(2층)부터 [{ left, right }] — 왼쪽 반·오른쪽 반 실내 종류
 */
function buildingFacade(style, bays, plan, rand) {
  const bw = 56;
  const fh = 60;
  const floors = plan.length;
  return canvasTexture(bays * bw, floors * fh, (ctx, w, h) => {
    ctx.fillStyle = style.wall;
    ctx.fillRect(0, 0, w, h);
    if (style.kind === 'brick') {
      ctx.fillStyle = 'rgba(70,40,30,0.18)';
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1);
        for (let x = (y / 4) % 2 ? 0 : 5; x < w; x += 10) ctx.fillRect(x, y, 1, 4);
      }
    } else {
      for (let i = 0; i < 40 * floors; i++) {
        ctx.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + rand() * 0.04})`;
        ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 12, 1 + rand() * 4);
      }
    }
    plan.forEach(({ left, right }, f) => {
      const y0 = (floors - 1 - f) * fh; // 캔버스 위쪽이 꼭대기 층
      const kindAt = (b) => {
        const k = b < bays / 2 ? left : right;
        // 집·사무실 층은 창마다 불 켜짐이 다르다
        return (k === 'home' || k === 'office') && rand() < 0.25 ? 'dark' : k;
      };
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, y0 + fh - 3, w, 3);
      if (style.kind === 'curtain') {
        for (let b = 0; b < bays; b++) {
          const k = kindAt(b);
          paintRoom(ctx, b * bw + 2, y0 + 2, bw - 4, fh - 7, k, rand, { cover: coverFor(k, rand), glare: k === 'dark' ? 0.8 : 0.4 });
        }
        ctx.fillStyle = style.frame;
        for (let b = 0; b <= bays; b++) ctx.fillRect(b * bw - 2, y0, 4, fh);
        ctx.fillRect(0, y0 + fh - 6, w, 5);
      } else if (style.kind === 'band') {
        for (let b = 0; b < bays; b++) {
          const k = kindAt(b);
          paintRoom(ctx, b * bw, y0 + 14, bw, 32, k, rand, { cover: coverFor(k, rand) });
        }
        ctx.fillStyle = style.frame;
        for (let x = 0; x <= w; x += bw / 2) ctx.fillRect(x - 1, y0 + 14, 2, 32);
        ctx.fillRect(0, y0 + 12, w, 2);
        ctx.fillRect(0, y0 + 46, w, 2);
      } else {
        for (let b = 0; b < bays; b++) {
          const k = kindAt(b);
          const x = b * bw + 9;
          const y = y0 + 11;
          const ww = bw - 18;
          const wh = 36;
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(x - 2, y - 2, ww + 4, wh + 5);
          paintRoom(ctx, x, y, ww, wh, k, rand, { cover: coverFor(k, rand) });
          ctx.fillStyle = style.frame;
          ctx.fillRect(x - 2, y - 2, ww + 4, 2);
          ctx.fillRect(x - 2, y + wh, ww + 4, 3);
          ctx.fillRect(x + ww / 2 - 1, y, 2, wh);
          if (k === 'home' || rand() < 0.15) {
            // 에어컨 실외기
            ctx.fillStyle = '#d8d8d6';
            ctx.fillRect(x + ww - 12, y + wh + 3, 13, 9);
            ctx.fillStyle = '#9a9a98';
            ctx.beginPath();
            ctx.arc(x + ww - 5.5, y + wh + 7.5, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    });
  });
}

/** 1층 가게 앞면: 업종에 맞는 가게 안 + 유리 진열창·문틀·출입문 */
function storefrontTexture(shopName, width, rand) {
  const kind = roomForShop(shopName);
  const w = Math.round(Math.min(576, Math.max(256, width * 36)));
  const frame = { cafe: '#4a3324', books: '#3d2c1e', bakery: '#6a4a30', store: '#e6e8e8', pharmacy: '#e6e8e8', laundry: '#d9dfe2', dessert: '#e9ecea', nail: '#e8d3d9' }[kind] ?? '#2b2828';
  return canvasTexture(w, 150, (ctx, W, H) => {
    ctx.fillStyle = frame;
    ctx.fillRect(0, 0, W, H);
    const top = 16;
    const bottom = H - 10;
    paintRoom(ctx, 6, top, W - 12, bottom - top, kind, rand);
    // 유리에 붙은 홍보물
    if (rand() < 0.6) {
      ctx.fillStyle = `rgba(255,255,255,0.85)`;
      ctx.fillRect(W * 0.08, bottom - 46, 22, 30);
      ctx.fillStyle = ['#e85a4f', '#3f5b85', '#f4c542', '#12884a'][Math.floor(rand() * 4)];
      ctx.fillRect(W * 0.08 + 3, bottom - 43, 16, 10);
    }
    // 창틀: 약 2.4m마다 세로 틀, 오른쪽 쯤에 출입문
    ctx.fillStyle = frame;
    const panes = Math.max(2, Math.round(width / 2.4));
    for (let i = 1; i < panes; i++) ctx.fillRect((W * i) / panes - 2, top, 4, bottom - top);
    const door = Math.floor(panes * 0.6);
    const dx = (W * door) / panes;
    const dw = W / panes;
    ctx.fillRect(dx, top + 20, dw, 4); // 문 위 가로틀
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(dx + 4, top + 24, dw - 8, bottom - top - 24);
    ctx.fillStyle = '#c9cdd3';
    ctx.fillRect(dx + dw / 2 - 5, top + 60, 3, 26); // 손잡이
    ctx.fillRect(dx + dw / 2 + 2, top + 60, 3, 26);
    // 위 간판 띠 그림자·아래 걸레받이
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, top - 2, W, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, bottom, W, H - bottom);
  });
}

/**
 * 한 층·한 칸(3m × 3.2m) 단위로 반복되는 외벽 텍스처. 4칸 × 4층을 한 장에 그려 반복 무늬가 덜 티 나게 한다.
 */
function facadeTexture(style, seed) {
  const rand = random(seed);
  const bays = 4;
  const floors = 4;
  const bw = 96;
  const fh = 102;
  return canvasTexture(bays * bw, floors * fh, (ctx, w, h) => {
    ctx.fillStyle = style.wall;
    ctx.fillRect(0, 0, w, h);
    if (style.kind === 'brick') {
      ctx.fillStyle = 'rgba(70,40,30,0.18)';
      for (let y = 0; y < h; y += 6) {
        ctx.fillRect(0, y, w, 1);
        for (let x = (y / 6) % 2 ? 0 : 7; x < w; x += 14) ctx.fillRect(x, y, 1, 6);
      }
    } else {
      // 외벽 얼룩·결
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + rand() * 0.04})`;
        ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 18, 1 + rand() * 6);
      }
    }
    for (let f = 0; f < floors; f++) {
      const y0 = f * fh;
      // 층 사이 슬래브 선
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, y0 + fh - 4, w, 4);
      if (style.kind === 'curtain') {
        for (let b = 0; b < bays; b++) paintGlass(ctx, b * bw + 2, y0 + 2, bw - 4, fh - 8, rand);
        ctx.fillStyle = style.frame;
        for (let b = 0; b <= bays; b++) ctx.fillRect(b * bw - 2, y0, 4, fh);
        ctx.fillRect(0, y0 + fh - 8, w, 6);
      } else if (style.kind === 'band') {
        paintGlass(ctx, 0, y0 + 26, w, 50, rand);
        ctx.fillStyle = style.frame;
        for (let x = 0; x <= w; x += bw / 2) ctx.fillRect(x - 1.5, y0 + 26, 3, 50);
        ctx.fillRect(0, y0 + 24, w, 3);
        ctx.fillRect(0, y0 + 75, w, 3);
      } else {
        for (let b = 0; b < bays; b++) {
          const x = b * bw + 18;
          const y = y0 + 20;
          const ww = bw - 36;
          const wh = 58;
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(x - 3, y - 3, ww + 6, wh + 8); // 창 그림자(깊이감)
          paintGlass(ctx, x, y, ww, wh, rand);
          ctx.fillStyle = style.frame;
          ctx.fillRect(x - 3, y - 3, ww + 6, 3);
          ctx.fillRect(x - 3, y + wh, ww + 6, 5); // 창턱
          ctx.fillRect(x + ww / 2 - 1.5, y, 3, wh);
          if (rand() < 0.3) {
            // 에어컨 실외기
            ctx.fillStyle = '#d8d8d6';
            ctx.fillRect(x + ww - 18, y + wh + 6, 20, 14);
            ctx.fillStyle = '#9a9a98';
            ctx.beginPath();
            ctx.arc(x + ww - 8, y + wh + 13, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  });
}

function pavingTexture() {
  const t = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d3ccc4';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      for (let x = 0; x < w; x += 64) {
        const off = (y / 32) % 2 ? 32 : 0;
        ctx.fillStyle = `hsl(25, 10%, ${76 + Math.random() * 8}%)`;
        ctx.fillRect(x + off + 1, y + 1, 62, 30);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function asphaltTexture() {
  const t = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#6d6b70';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) {
      const v = 80 + Math.random() * 60;
      ctx.fillStyle = `rgba(${v},${v},${v + 4},0.5)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class CityOutside {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'CityOutside';
    this.group.position.y = -STREET_DROP;
    this.rand = random(20261215);
    this.facades = FACADES.map((style, i) => ({ style, texture: facadeTexture(style, 100 + i) }));
    this.signCache = new Map();

    this.#buildSky();
    this.#buildGround();
    this.#buildBlocks();
    this.#buildStreetLife();

    // 간판 글씨(Jua)가 늦게 오면 간판만 다시 그린다
    document.fonts?.load('62px Jua', '카페').then(() => this.signCache.forEach((t, key) => this.#redrawSign(t, key))).catch(() => {});
  }

  #buildSky() {
    const sky = new Sky();
    sky.scale.setScalar(380);
    const u = sky.material.uniforms;
    u.turbidity.value = 3;
    u.rayleigh.value = 1.2;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.8;
    u.showSunDisc && (u.showSunDisc.value = false);
    // 오후 햇빛 방향 (Lighting의 주광과 같은 쪽)
    u.sunPosition.value.setFromSphericalCoords(1, THREE.MathUtils.degToRad(58), THREE.MathUtils.degToRad(35));
    this.group.add(sky);
  }

  #buildGround() {
    const asphalt = asphaltTexture();
    asphalt.repeat.set(40, 40);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    this.group.add(ground);

    // 인도: 오락실 둘레 띠 + 길 건너 띠 (연석만큼 살짝 높다)
    const paving = pavingTexture();
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xbdb7b0, roughness: 0.8 });
    const walk = (x0, x1, z0, z1) => {
      const t = paving.clone();
      t.needsUpdate = true;
      t.repeat.set((x1 - x0) / 2, (z1 - z0) / 2);
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.15, z1 - z0), [
        curbMat, curbMat, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }), curbMat, curbMat, curbMat,
      ]);
      m.position.set((x0 + x1) / 2, 0.055, (z0 + z1) / 2);
      m.receiveShadow = true;
      this.group.add(m);
    };
    const ring = (inX, inZ, outX, outZ) => {
      walk(-outX, outX, -outZ, -inZ);
      walk(-outX, outX, inZ, outZ);
      walk(-outX, -inX, -inZ, inZ);
      walk(inX, outX, -inZ, inZ);
    };
    ring(ROOM.halfW, ROOM.halfD, ROAD_IN.x, ROAD_IN.z);
    const far = 120;
    walk(-far, far, -BUILD_LINE.z, -ROAD_OUT.z);
    walk(-far, far, ROAD_OUT.z, BUILD_LINE.z);
    // 옆길은 앞뒤 큰길과 만나는 데까지(삼거리)
    walk(-BUILD_LINE.x, -ROAD_OUT.x, -ROAD_IN.z, ROAD_IN.z);
    walk(ROAD_OUT.x, BUILD_LINE.x, -ROAD_IN.z, ROAD_IN.z);

    // 차선(가운데 노란 실선, 바깥 흰 점선)과 횡단보도
    const yellow = new THREE.MeshBasicMaterial({ color: 0xe8c14a });
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.7 });
    const stripe = (w, d, x, z, mat) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.005, z);
      this.group.add(m);
    };
    const midZ = (ROAD_IN.z + ROAD_OUT.z) / 2;
    const midX = (ROAD_IN.x + ROAD_OUT.x) / 2;
    for (const s of [-1, 1]) {
      stripe(2 * far, 0.15, 0, s * midZ, yellow);
      stripe(0.15, 2 * ROAD_IN.z, s * midX, 0, yellow);
      for (let x = -far; x < far; x += 6) if (Math.abs(x) > ROAD_OUT.x + 1) for (const q of [-ROAD / 4, ROAD / 4]) stripe(3, 0.12, x, s * (midZ + q), white);
      stripe(2 * far, 0.15, 0, s * (midZ + 0.3), yellow); // 가운데 겹 노란선
      // 오락실 앞 횡단보도 (길 건너로)
      for (let i = 0; i < 8; i++) stripe(0.5, ROAD, -2.6 + i * 0.75, s * midZ, white);
      for (let i = 0; i < 8; i++) stripe(ROAD, 0.5, s * midX, -2.6 + i * 0.75, white);
    }
  }

  /** 업종 간판 텍스처 (이름·방향마다 한 장만 만들어 나눠 쓴다) */
  #sign(name, vertical = false) {
    const key = `${name}|${vertical ? 'v' : 'h'}`;
    if (!this.signCache.has(key)) {
      const texture = new THREE.CanvasTexture(drawSign(name, vertical));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      this.signCache.set(key, texture);
    }
    return this.signCache.get(key);
  }

  #redrawSign(texture, key) {
    const [name, dir] = key.split('|');
    texture.image = drawSign(name, dir === 'v');
    texture.needsUpdate = true;
  }

  /** 간판 그림의 가로:세로 비율 */
  #signAspect(name, vertical = false) {
    const { width, height } = this.#sign(name, vertical).image;
    return width / height;
  }

  /**
   * 건물 하나. 길 쪽(+Z)을 보는 상자로 만들고, 그룹을 돌려 놓는다.
   * 1층은 가게(진열창·차양·간판), 위층은 외벽 텍스처를 층·칸 수만큼 반복한다.
   */
  #building(width, floors, depth, rand) {
    const g = new THREE.Group();
    const floorH = 3.2;
    const shopH = 4.2;
    const height = shopH + (floors - 1) * floorH;
    const style = pick(rand, FACADES);

    // 층마다 들어선 가게를 먼저 정한다 (간판과 창 너머 실내가 같은 업종이 되게)
    // 폭이 넓으면 한 층에 가게 두 곳 (좌우 반씩)
    const plan = [];
    for (let f = 1; f < floors; f++) {
      const signs = [];
      if (f < 6 && rand() >= 0.1) {
        const slots = width > 10 && rand() < 0.6 ? [-1, 1] : [0];
        for (const slot of slots) signs.push({ slot, name: pick(rand, UPPER_NAMES) });
      }
      const plain = plainFloorRoom(style.kind, rand);
      const kindOf = (sign) => (sign ? roomForUpper(sign.name) ?? plain : plain);
      plan.push({ signs, left: kindOf(signs[0]), right: kindOf(signs[1] ?? signs[0]) });
    }
    const bays = Math.max(2, Math.round(width / 3));
    const wallTex = buildingFacade(style, bays, plan, rand);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: style.kind === 'curtain' ? 0.35 : 0.9, metalness: style.kind === 'curtain' ? 0.3 : 0 });
    const plain = new THREE.MeshStandardMaterial({ color: style.wall, roughness: 0.9 });
    const upper = new THREE.Mesh(new THREE.BoxGeometry(width, height - shopH, depth), [plain, plain, plain, plain, wallMat, plain]);
    upper.position.y = shopH + (height - shopH) / 2;
    g.add(upper);

    // 옥상 난간·물탱크
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(width + 0.2, 0.6, depth + 0.2), new THREE.MeshStandardMaterial({ color: style.frame, roughness: 0.8 }));
    parapet.position.y = height + 0.3;
    g.add(parapet);
    if (rand() < 0.5) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 16), new THREE.MeshStandardMaterial({ color: 0xd9d4cc, roughness: 0.7 }));
      tank.position.set((rand() - 0.5) * width * 0.5, height + 1.4, -depth * 0.2);
      g.add(tank);
    }

    // 1층 가게: 간판 업종에 맞는 가게 안이 진열창으로 보인다
    const name = pick(rand, SHOP_NAMES);
    const shopMat = new THREE.MeshStandardMaterial({ map: storefrontTexture(name, width, rand), roughness: 0.25, metalness: 0.1 });
    const shop = new THREE.Mesh(new THREE.BoxGeometry(width, shopH, depth), [plain, plain, plain, plain, shopMat, plain]);
    shop.position.y = shopH / 2;
    g.add(shop);

    // 가로 간판 (1층 위)
    const signStyle = SIGN_STYLES[name];
    const signW = Math.min(width - 0.6, 0.95 * this.#signAspect(name));
    const signEdge = new THREE.MeshStandardMaterial({ color: signStyle.bg, roughness: 0.6 });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(signW, 0.95, 0.25), [
      signEdge, signEdge, signEdge, signEdge, new THREE.MeshBasicMaterial({ map: this.#sign(name), toneMapped: false }), signEdge,
    ]);
    sign.position.set(0, shopH - 0.55, depth / 2 + 0.13);
    g.add(sign);

    // 줄무늬 차양
    if (rand() < 0.65) {
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(width - 0.4, 5), 0.08, 1.3),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(signStyle.bg).lerp(new THREE.Color(0xffffff), 0.3), roughness: 0.8 }),
      );
      awning.position.set((rand() - 0.5) * (width - 5.4) * 0.5, shopH - 1.25, depth / 2 + 0.6);
      awning.rotation.x = 0.28;
      awning.castShadow = true;
      g.add(awning);
    }

    // 세로 돌출 간판
    if (floors > 2 && rand() < 0.85) {
      const vname = pick(rand, VERTICAL_NAMES);
      const vh = 0.85 / this.#signAspect(vname, true) + 0.1;
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.2, vh, 0.95), new THREE.MeshBasicMaterial({ color: SIGN_STYLES[vname].bg, toneMapped: false }));
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.85, vh - 0.1), new THREE.MeshBasicMaterial({ map: this.#sign(vname, true), toneMapped: false }));
      const side = rand() < 0.5 ? -1 : 1;
      v.position.set(side * (width / 2 - 0.4), shopH + 0.4 + vh / 2, depth / 2 + 0.6);
      face.rotation.y = side * (Math.PI / 2);
      face.position.copy(v.position).add(new THREE.Vector3(side * 0.11, 0, 0));
      const face2 = face.clone();
      face2.rotation.y = -face.rotation.y;
      face2.position.x = v.position.x - side * 0.11;
      g.add(v, face, face2);
    }

    // 층마다 붙은 가로 간판 (2층부터 위로 몇 층)
    // 폭이 넓으면 한 층에 간판 두 개 (좌우 반씩)
    plan.forEach(({ signs }, i) => {
      const f = i + 1;
      for (const { slot, name: fname } of signs) {
        const room = slot ? width / 2 - 0.6 : width - 0.8;
        const fw = Math.min(room, 0.85 * this.#signAspect(fname));
        const fs = new THREE.Mesh(
          new THREE.PlaneGeometry(fw, 0.85),
          new THREE.MeshBasicMaterial({ map: this.#sign(fname), toneMapped: false }),
        );
        const cx = slot ? (slot * width) / 4 : (rand() - 0.5) * (width - fw) * 0.8;
        fs.position.set(cx, shopH + (f - 1) * floorH + 0.55, depth / 2 + 0.03);
        g.add(fs);
      }
    });
    return g;
  }

  /** 한 줄로 늘어선 건물들. along: 줄 방향 길이, 위치·회전은 place로 정한다 */
  #row(from, to, place, rand, { minFloors = 3, maxFloors = 7, maxWidth = Infinity } = {}) {
    let s = from;
    while (s < to - 3) {
      const width = Math.min(7 + rand() * 9, to - s, maxWidth);
      const floors = minFloors + Math.floor(rand() * (maxFloors - minFloors + 1));
      const depth = 12 + rand() * 6;
      const b = this.#building(width, floors, depth, rand);
      place(b, s + width / 2, depth);
      this.group.add(b);
      s += width + 0.1;
    }
  }

  #buildBlocks() {
    const rand = this.rand;
    const L = 110;
    // 길 건너 상가: 뒤(-Z) · 앞(+Z) · 왼쪽(-X) · 오른쪽(+X), 모두 길(오락실) 쪽을 본다
    this.#row(-L, L, (b, s, d) => b.position.set(s, 0, -BUILD_LINE.z - d / 2), rand);
    this.#row(-L, L, (b, s, d) => { b.position.set(s, 0, BUILD_LINE.z + d / 2); b.rotation.y = Math.PI; }, rand);
    // 옆 건물은 앞뒤 큰길 사이 블록에만 (큰길 위에 서지 않게)
    const side = { from: -ROAD_IN.z + 0.3, to: ROAD_IN.z - 0.3 };
    this.#row(side.from, side.to, (b, s, d) => { b.position.set(-BUILD_LINE.x - d / 2, 0, -s); b.rotation.y = Math.PI / 2; }, rand, { maxWidth: side.to - side.from });
    this.#row(side.from, side.to, (b, s, d) => { b.position.set(BUILD_LINE.x + d / 2, 0, s); b.rotation.y = -Math.PI / 2; }, rand, { maxWidth: side.to - side.from });

    // 뒷줄의 높은 빌딩 (안개 속으로 흐려진다)
    const towers = [];
    for (let i = 0; i < 46; i++) {
      const angle = (i / 46) * Math.PI * 2 + rand() * 0.08;
      const r = 62 + rand() * 40;
      const w = 12 + rand() * 14;
      const h = 30 + rand() * 60;
      towers.push({ x: Math.cos(angle) * r, z: Math.sin(angle) * r, w, h, d: 12 + rand() * 12, rot: angle });
    }
    towers.forEach(({ x, z, w, h, d, rot }) => {
      const { texture, style } = this.facades[Math.floor(rand() * this.facades.length)];
      const t = texture.clone();
      t.needsUpdate = true;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(w / 12, h / 12.8);
      const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, metalness: style.kind === 'curtain' ? 0.3 : 0 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, h / 2, z);
      m.rotation.y = -rot + Math.PI / 2;
      this.group.add(m);
    });
  }

  /** 가로수, 가로등, 주차된·지나가는 차, 버스 정류장 */
  #buildStreetLife() {
    const rand = this.rand;
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6f5847, roughness: 0.9 });
    const leafMats = [0x7fae6e, 0x8fbb78, 0xf0b8c8].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4b4f55, roughness: 0.5, metalness: 0.6 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6 });
    const tree = (x, z) => {
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.6, 8), trunkMat);
      trunk.position.y = 1.3;
      t.add(trunk);
      const leaf = pick(rand, leafMats);
      for (let i = 0; i < 4; i++) {
        const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + rand() * 0.5, 1), leaf);
        blob.position.set((rand() - 0.5) * 1.2, 3 + rand() * 0.9, (rand() - 0.5) * 1.2);
        blob.castShadow = true;
        t.add(blob);
      }
      t.position.set(x, 0.13, z);
      this.group.add(t);
    };
    const lamp = (x, z, facing) => {
      const l = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 6, 8), poleMat);
      pole.position.y = 3;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.08), poleMat);
      arm.position.set(0.75, 5.9, 0);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.3), lampMat);
      head.position.set(1.4, 5.85, 0);
      l.add(pole, arm, head);
      l.position.set(x, 0.13, z);
      l.rotation.y = facing;
      this.group.add(l);
    };

    const treeZ = ROAD_IN.z - 0.8;
    const treeX = ROAD_IN.x - 0.8;
    for (const s of [-1, 1]) {
      // 오락실 둘레 인도
      for (let x = -ROAD_IN.x + 1.5; x < ROAD_IN.x; x += 4.2) (Math.round(x) % 2 ? tree : (a, b) => lamp(a, b, s > 0 ? Math.PI / 2 : -Math.PI / 2))(x, s * treeZ);
      for (let z = -3; z <= 3; z += 6) tree(s * treeX, z);
      // 길 건너 인도
      for (let x = -80; x < 80; x += 9 + rand() * 4) (rand() < 0.6 ? tree : (a, b) => lamp(a, b, s > 0 ? -Math.PI / 2 : Math.PI / 2))(x, s * (ROAD_OUT.z + 1.3));
      for (let z = -ROAD_IN.z + 1.5; z < ROAD_IN.z; z += 7 + rand() * 3) tree(s * (ROAD_OUT.x + 1.3), z);
    }

    this.#buildCrowd(rand);
    this.#buildTraffic(rand);
  }

  /**
   * 사람들. 모두 생김새가 다르고(people.js), 인도를 따라 걷는다.
   * - 길 건너 인도: 두 줄로 나눠 서로 반대로 걷는다. ±WALK_WRAP에서 반대쪽 끝으로 (창에서 안 보이는 곳)
   * - 오락실 둘레 인도: 건물을 빙 돈다 (안쪽 줄·바깥 줄이 반대 방향)
   * - 가게 앞·옆길에는 서 있는 사람 몇 명
   */
  #buildCrowd(rand) {
    const crowd = new Crowd(rand);
    const near = ROAD_OUT.z + 1.9; // 가로수 줄 안쪽
    const far = BUILD_LINE.z - 0.45; // 가게 앞
    const mid = (near + far) / 2;
    for (const s of [-1, 1]) {
      [[near, mid - 0.1, 1], [mid + 0.1, far, -1]].forEach(([z0, z1, d], li) => {
        const dir = d * s;
        const count = 22;
        for (let i = 0; i < count; i++) {
          crowd.add(straightRoute(s * between(rand, z0, z1), dir, WALK_WRAP), {
            speed: between(rand, 1.05, 1.5),
            s: ((i + rand() * 0.6) / count) * 2 * WALK_WRAP,
            lane: `far${s}${li}`,
          });
        }
      });
      // 가게 앞에 서 있는 사람
      for (let i = 0; i < 5; i++) {
        const x = between(rand, -35, 35);
        crowd.add(standRoute(x, s * (far - 0.1), s > 0 ? Math.PI + between(rand, -0.6, 0.6) : between(rand, -0.6, 0.6)), { idle: true });
      }
      // 옆길 인도에 서 있는 사람
      for (let i = 0; i < 2; i++) crowd.add(standRoute(s * (ROAD_OUT.x + between(rand, 1.8, 3.2)), between(rand, -6, 6), rand() * Math.PI * 2), { idle: true });
    }
    // 오락실 둘레
    [[0.6, 1.3, 1], [1.7, 2.5, -1]].forEach(([o0, o1, dir], li) => {
      const count = 9;
      for (let i = 0; i < count; i++) {
        const off = between(rand, o0, o1);
        const route = loopRoute(ROOM.halfW + off, ROOM.halfD + off, dir);
        crowd.add(route, { speed: between(rand, 1.0, 1.4), s: ((i + rand() * 0.5) / count) * route.length, lane: `ring${li}` });
      }
    });
    crowd.build();
    crowd.group.position.y = 0.13; // 인도 높이
    this.crowd = crowd;
    this.group.add(crowd.group);
  }

  /**
   * 차. 우측통행이고 차는 쉬지 않고 달린다.
   * - 앞뒤 큰길 바깥쪽 3개 차로: 쭉 지나가는 차. 멀리(±ROAD_WRAP) 가면 반대쪽 끝에서 다시 나온다
   *   (창에서 보이는 범위는 ±40m 남짓이라 바뀌는 순간은 보이지 않는다)
   * - 오락실과 붙은 안쪽 차로: 오락실 블록을 우회전으로 빙 도는 차 몇 대 (옆 창으로도 차가 보이게)
   * - 그 밖의 안쪽 차로·옆길 바깥 차로: 세워 둔 차
   * 같은 차로의 차는 속도가 같아서 서로 겹치지 않는다.
   */
  #buildTraffic(rand) {
    const cars = new CarFactory();
    this.traffic = [];
    const add = (car) => {
      this.group.add(car);
      return car;
    };
    const lane = (i) => ROAD_IN.z + ROAD * (i + 0.5) / 4; // 큰길 차로 가운데 (0 = 오락실 쪽)

    for (const s of [-1, 1]) {
      // 안쪽에서 두 번째 차로는 오락실 쪽 차로와 같은 방향, 바깥 두 차로는 반대 방향
      [[1, -s, 7], [2, s, 8.5], [3, s, 10]].forEach(([i, dir, speed]) => {
        let x = -ROAD_WRAP + rand() * 12;
        while (x < ROAD_WRAP - 14) {
          const car = add(cars.create(cars.pickType(rand), rand));
          const len = car.userData.length;
          car.position.set(x + len / 2, 0, s * lane(i)); // x = 이 차의 뒤끝, 다음 차는 앞끝에서 간격을 두고
          car.rotation.y = dir > 0 ? 0 : Math.PI;
          this.traffic.push({ car, dir, speed });
          x += len + 6 + rand() * 24;
        }
      });
      // 오락실 쪽 차로: 블록 모퉁이 너머는 길가에 세운 차
      for (let x = 18 + rand() * 6; x < 90; x += 7 + rand() * 14) {
        for (const side of [-1, 1]) {
          if (rand() < 0.35) continue;
          const car = add(cars.create(cars.pickType(rand, { allowBig: false }), rand));
          car.position.set(side * x, 0, s * (lane(0) - 0.7));
          car.rotation.y = s > 0 ? Math.PI : 0; // 그 차로 진행 방향으로
        }
      }
      // 옆길 바깥 차로에 세운 차
      for (let z = -5; z <= 5; z += 5.5) {
        if (rand() < 0.3) continue;
        const car = add(cars.create(cars.pickType(rand, { allowBig: false }), rand));
        car.position.set(s * (ROAD_OUT.x - 2.6), 0, z + rand());
        car.rotation.y = (s * Math.PI) / 2;
      }
    }

    // 블록을 도는 길 (우측통행 → 모퉁이마다 우회전)
    const a = ROAD_IN.x + 2;
    const b = ROAD_IN.z + 2;
    const R = 4;
    const v = (x, z) => new THREE.Vector3(x, 0, z);
    const loop = new THREE.CurvePath();
    const corner = (from, mid, to) => loop.add(new THREE.QuadraticBezierCurve3(from, mid, to));
    loop.add(new THREE.LineCurve3(v(a - R, b), v(-a + R, b)));
    corner(v(-a + R, b), v(-a, b), v(-a, b - R));
    loop.add(new THREE.LineCurve3(v(-a, b - R), v(-a, -b + R)));
    corner(v(-a, -b + R), v(-a, -b), v(-a + R, -b));
    loop.add(new THREE.LineCurve3(v(-a + R, -b), v(a - R, -b)));
    corner(v(a - R, -b), v(a, -b), v(a, -b + R));
    loop.add(new THREE.LineCurve3(v(a, -b + R), v(a, b - R)));
    corner(v(a, b - R), v(a, b), v(a - R, b));
    this.loop = { path: loop, length: loop.getLength(), cars: [] };
    const count = 5;
    for (let i = 0; i < count; i++) {
      const car = add(cars.create(cars.pickType(rand, { allowBig: false }), rand));
      this.loop.cars.push({ car, u: (i + rand() * 0.3) / count, speed: 5 });
    }
    this.#moveLoopCars(0);
  }

  #moveLoopCars(dt) {
    const { path, length, cars } = this.loop;
    for (const c of cars) {
      c.u = (c.u + (c.speed * dt) / length) % 1;
      const p = path.getPointAt(c.u);
      const t = path.getTangentAt(c.u);
      c.car.position.set(p.x, 0, p.z);
      c.car.rotation.y = Math.atan2(-t.z, t.x);
    }
  }

  /** 매 프레임: 차를 움직인다 */
  update(dt) {
    const step = Math.min(dt, 0.1); // 탭을 오래 비웠다 돌아와도 차가 순간이동하지 않게
    for (const t of this.traffic) {
      const x = t.car.position.x + t.dir * t.speed * step;
      t.car.position.x = x > ROAD_WRAP ? x - 2 * ROAD_WRAP : x < -ROAD_WRAP ? x + 2 * ROAD_WRAP : x;
    }
    this.#moveLoopCars(step);
    this.crowd.update(step);
  }
}
