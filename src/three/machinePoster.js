import * as THREE from 'three';
import { getDollsByMachine } from '../data/dolls.js';
import { getDollThumbnail } from './DollPreview.js';
import { createDollMesh, disposeDollMesh } from './DollFactory.js';

/**
 * 뽑기 기계 안쪽 뒷면에 붙이는 미니 포스터: 기계 이름 아래 이 기계에서 나오는 인형들이 단체 사진처럼 모여 있다.
 * 기계 안에 무엇이 들어 있는지 미리 보여 준다. 인형은 실제 크기 비율대로 그리고, 레어 인형은 가운데에 선다.
 *
 * 썸네일은 인형을 한 번씩 그려 만들어 시간이 걸린다. 첫 로딩 화면이 finishPosterThumbnails()로 다 그려 두고
 * (들어가서 포스터가 하나씩 채워지는 게 보이지 않게), 그 전에는 쉬는 틈에 하나씩 그려 넣는다
 * (만든 썸네일은 DollPreview가 캐시해 수집 화면·선택 화면도 그대로 쓴다).
 */

// 아직 포스터에 못 넣은 인형 썸네일 (모든 포스터 공용): { doll, add(img) }
const queue = [];
let idleScheduled = false;
const later = (fn) => (globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 200)))(fn);

/** 썸네일 하나를 불러와 포스터에 넣는다 (실패해도 넘어간다) */
function loadThumbnail({ doll, add }) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      add(img);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = getDollThumbnail(doll, 384);
  });
}

/** 쉬는 틈에 하나씩 (프레임을 막지 않게) */
function scheduleIdle() {
  if (idleScheduled || !queue.length) return;
  idleScheduled = true;
  later(async () => {
    idleScheduled = false;
    const item = queue.shift();
    if (item) await loadThumbnail(item);
    scheduleIdle();
  });
}

/**
 * 남은 포스터 썸네일을 지금 다 그린다 (첫 로딩 화면에서 부름).
 * @param {(done: number, total: number) => void} [onProgress]
 * @param {() => Promise<void>} [rest] 하나 그릴 때마다 쉬는 방법 (로딩 막대가 움직이게)
 */
export async function finishPosterThumbnails(onProgress, rest = () => Promise.resolve()) {
  const total = queue.length;
  let done = 0;
  while (queue.length) {
    await loadThumbnail(queue.shift());
    onProgress?.(++done, total);
    await rest();
  }
}

export const POSTER = { width: 0.64, height: 0.4, canvas: [1024, 640] };

const mix = (a, b, t) => {
  const ca = new THREE.Color(a);
  return `#${ca.lerp(new THREE.Color(b), t).getHexString()}`;
};

/** 썸네일에서 인형이 그려진 부분(투명하지 않은 곳)만 잘라 낼 범위 */
function cropBox(img) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 12) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  }
  return x1 < 0 ? { sx: 0, sy: 0, sw: width, sh: height } : { sx: x0, sy: y0, sw: x1 - x0 + 1, sh: y1 - y0 + 1 };
}

/** 실제 인형 키 (m): 포스터에서도 실제 크기 비율대로 그린다 (긴 귀 우사기가 작아지거나, 레어라고 더 커지지 않게) */
function modelHeight(doll) {
  const mesh = createDollMesh(doll);
  const box = new THREE.Box3().setFromObject(mesh);
  disposeDollMesh(mesh);
  return box.max.y - box.min.y;
}

const OVERLAP = 0.06; // 이웃 사진과 겹치는 비율 (사진 속 인형 둘레의 빈 곳만 겹친다)

/** 한 줄이 칸(위아래 bottom - top, 폭 width)에 들어가는 가장 큰 배율 (px / m) */
function fitScale(items, { top, bottom, width }) {
  const tallest = Math.max(...items.map((it) => it.real));
  const wide = items.reduce((a, it) => a + it.real * it.aspect * (1 - OVERLAP), 0);
  return Math.min((bottom - top) / tallest, width / wide);
}

/**
 * 한 줄에 인형을 같은 바닥선(bottom)에 실제 크기 비율(scale px/m)로 나란히 세운다. center 인형은 가운데에 선다.
 * @param {{ doll: object, aspect: number, real: number }[]} items aspect = 잘라 낸 사진의 폭/높이, real = 실제 키
 */
function row(items, center, { bottom, W }, scale) {
  const order = items.filter(({ doll }) => doll !== center);
  const mid = items.find(({ doll }) => doll === center);
  if (mid) order.splice(Math.floor(order.length / 2), 0, mid);
  // 짝(pair)끼리는 더 바짝 붙는다
  const widthOf = (it, i) => it.real * scale * it.aspect * (1 - (it.pair && order[i + 1]?.pair ? 0.2 : OVERLAP));
  let x = (W - order.reduce((a, it, i) => a + widthOf(it, i), 0)) / 2;
  return order.map((it, i) => {
    const w = widthOf(it, i);
    const spot = { doll: it.doll, x: x + w / 2, bottom, height: it.real * scale, mirror: Boolean(it.mirror) };
    x += w;
    return spot;
  });
}

/**
 * 포스터 속 인형 자리 (모두 실제 크기 비율): 4종 이하면 한 줄, 더 많으면 두 줄 단체 사진.
 * 레어(없으면 첫 인형)는 가운데에 서고, 두 줄일 때는 뒷줄 가운데에 선다. 앞줄은 뒷줄 사이 틈에 서서 얼굴이 가려지지 않는다.
 * @returns {{ doll: object, x: number, bottom: number, height: number }[]} 그리는 순서 (뒷줄 → 앞줄)
 */
function arrange(items, [W, H], { flank } = {}) {
  const hero = (items.find(({ doll }) => doll.rarity !== 'common') ?? items[0]).doll;
  const top = 150;
  const bottom = H - 26;
  // flank: 이 인형은 가운데 인형 양옆에 한 마리씩 선다 (오른쪽은 거울처럼 뒤집어 마주 보게)
  const flanker = flank && items.find(({ doll }) => doll.id === flank && doll !== hero);
  if (flanker && items.length <= 4) {
    // 나머지 인형은 떨어지지 않게 한쪽(왼쪽)에 붙어 선다 (한잎이·두잎이는 함께 다닌다)
    const others = items.filter((it) => it !== flanker && it.doll !== hero).map((it) => ({ ...it, pair: true }));
    const heroItem = items.find(({ doll }) => doll === hero);
    const order = [...others, flanker, heroItem, { ...flanker, mirror: true }];
    const box = { top, bottom, width: W - 40, W };
    return row(order, null, box, fitScale(order, box)).sort((a, b) => (a.doll === hero) - (b.doll === hero));
  }
  if (items.length <= 4) {
    const box = { top, bottom, width: W - 50, W };
    return row(items, hero, box, fitScale(items, box)).sort((a, b) => (a.doll === hero) - (b.doll === hero));
  }
  const others = items.filter(({ doll }) => doll !== hero);
  const backCount = Math.ceil(items.length / 2) - 1;
  const backItems = [...others.slice(0, backCount), items.find(({ doll }) => doll === hero)];
  const frontItems = others.slice(backCount);
  const backBox = { top, bottom: bottom - 190, width: W - 60, W };
  const frontBox = { top: top + 230, bottom, width: W - 160, W };
  // 두 줄이 같은 배율 (뒷줄은 멀리 있어 조금 작게)
  const BACK = 0.92;
  const scale = Math.min(fitScale(backItems, backBox) / BACK, fitScale(frontItems, frontBox));
  return [...row(backItems, hero, backBox, scale * BACK), ...row(frontItems, null, frontBox, scale)];
}

/** 반짝이 (네 갈래 별) */
function sparkle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

/**
 * @param {{ id: string, name: string, color: number, accent: number, poster?: { flank?: string } }} config 기계 데이터
 *   (poster.flank: 가운데 인형 양옆에 한 마리씩 세울 인형 id)
 * @returns {THREE.Mesh} 앞(+Z)을 보는 포스터 판 (기계 로컬 좌표에 놓는다)
 */
export function createMachinePoster(config) {
  const dolls = getDollsByMachine(config.id);
  const [W, H] = POSTER.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const images = new Map(); // 인형 id → { img: 불러온 썸네일, crop: 인형 부분, real: 실제 키 }

  // 배경 장식 위치는 기계마다 고정 (다시 그려도 같은 자리)
  let seed = [...config.id].reduce((a, c) => a + c.charCodeAt(0), 0);
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const bubbles = Array.from({ length: 9 }, () => ({ x: rand() * W, y: 120 + rand() * (H - 160), r: 40 + rand() * 90 }));
  const sparkles = Array.from({ length: 14 }, () => ({ x: rand() * W, y: rand() * H, r: 8 + rand() * 14 }));

  const draw = () => {
    ctx.clearRect(0, 0, W, H);
    // 바탕: 기계 색 그라데이션 + 흐린 동그라미 + 반짝이
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, mix(config.color, 0xffffff, 0.15));
    bg.addColorStop(1, mix(config.color, 0xffffff, 0.65));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (const { x, y, r } of bubbles) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const { x, y, r } of sparkles) sparkle(ctx, x, y, r);

    // 인형 단체 사진 (액자 없이 인형만): 바닥에 옅은 그림자, 사진은 인형 부분만 잘라 같은 바닥선에 세운다
    const ready = dolls.filter((d) => images.has(d.id)).map((doll) => {
      const { crop, real } = images.get(doll.id);
      return { doll, aspect: crop.sw / crop.sh, real };
    });
    const spots = ready.length ? arrange(ready, POSTER.canvas, config.poster) : [];
    for (const { doll, x, bottom, height, mirror } of spots) {
      const { img, crop } = images.get(doll.id);
      const w = height * (crop.sw / crop.sh);
      ctx.fillStyle = 'rgba(60, 40, 80, 0.14)';
      ctx.beginPath();
      ctx.ellipse(x, bottom - 4, w * 0.42, height * 0.035, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(x, 0);
      if (mirror) ctx.scale(-1, 1);
      ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, -w / 2, bottom - height, w, height);
      ctx.restore();
    }

    // 제목: 흰 테두리 글자
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '84px Jua, sans-serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(config.name, W / 2, 72);
    ctx.fillStyle = mix(config.color, 0x3a2d4a, 0.78);
    ctx.fillText(config.name, W / 2, 72);
    texture.needsUpdate = true;
  };
  draw();

  // 썸네일은 공용 대기열에 넣어 두고 하나씩 그려 넣는다 (첫 로딩 화면이 한꺼번에 끝낼 수도 있다)
  for (const doll of dolls) {
    queue.push({
      doll,
      add: (img) => {
        images.set(doll.id, { img, crop: cropBox(img), real: modelHeight(doll) });
        draw();
      },
    });
  }
  scheduleIdle();
  // 글꼴(Jua)이 늦게 오면 다시 그린다
  document.fonts?.ready.then(draw);

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(POSTER.width, POSTER.height),
    new THREE.MeshBasicMaterial({ map: texture, color: 0xf2f2f2 }),
  );
  mesh.name = `MachinePoster:${config.id}`;
  return mesh;
}
