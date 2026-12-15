/**
 * 창 너머로 보이는 건물 안. 업종마다 벽·천장 조명·바닥·가구가 달라서
 * 같은 건물이라도 층마다(학원은 형광등 아래 책상 줄, PC방은 어두운 데 파란 모니터, 노래방은 보라 조명…) 다르게 보인다.
 * 그 위에 유리에 비친 하늘을 살짝 덮어 진짜 창처럼 만든다.
 */

const pickOf = (rand, list) => list[Math.floor(rand() * list.length)];

// 위층 간판 이름 → 실내 종류
const UPPER_ROOM = {
  노래방: 'karaoke', 코인노래방: 'karaoke', 노래연습장: 'karaoke',
  PC방: 'pc', 당구장: 'billiards', 보드게임카페: 'boardgame', 만화카페: 'comic', 방탈출: 'escape',
  스터디카페: 'study', 영어학원: 'academy', 수학학원: 'academy',
  태권도: 'taekwondo', 필라테스: 'gym', 치과: 'clinic', 피부과: 'clinic', 미용실: 'salon',
};

// 1층 가게 이름 → 실내 종류
const SHOP_ROOM = {
  카페: 'cafe', 베이커리: 'bakery', 꽈배기: 'bakery', 치킨: 'chicken', 떡볶이: 'snack', 분식: 'snack', 마라탕: 'malatang',
  빙수: 'dessert', 편의점: 'store', 꽃집: 'flower', 약국: 'pharmacy', 안경: 'optical', 서점: 'books', 사진관: 'photo',
  문구: 'stationery', 코인세탁: 'laundry', 헤어살롱: 'salon', 네일: 'nail', 오락실: 'arcade',
};

export const roomForUpper = (name) => UPPER_ROOM[name] ?? null;
export const roomForShop = (name) => SHOP_ROOM[name] ?? 'cafe';

/**
 * 실내 분위기: 벽·천장·바닥 색, 조명 모양·색, 반사 세기(어두운 방일수록 유리에 하늘이 더 비친다)
 * lights: strip(형광등 줄) / panel(사각 조명) / pendant(펜던트 전구) / led(색 띠 조명) / none
 */
const ROOMS = {
  office: { wall: '#dfe6ea', ceil: '#f3f6f7', floor: '#98a2a8', light: '#ffffff', lights: 'strip', glare: 0.28 },
  academy: { wall: '#eef1ec', ceil: '#fbfbfa', floor: '#b5a68e', light: '#ffffff', lights: 'strip', glare: 0.22 },
  study: { wall: '#e6d6bc', ceil: '#efe4d2', floor: '#80613f', light: '#ffe3ad', lights: 'pendant', glare: 0.25 },
  pc: { wall: '#141a2b', ceil: '#0e1320', floor: '#181d2b', light: '#58d4ff', lights: 'led', glare: 0.42 },
  karaoke: { wall: '#2a1538', ceil: '#1b0d26', floor: '#22122c', light: '#ff6fd8', lights: 'led', glare: 0.42 },
  escape: { wall: '#2a1414', ceil: '#180b0b', floor: '#231313', light: '#ff4a3a', lights: 'none', glare: 0.5 },
  billiards: { wall: '#2e2925', ceil: '#1f1b18', floor: '#3a322a', light: '#ffe0a0', lights: 'pendant', glare: 0.4 },
  boardgame: { wall: '#f2d3a6', ceil: '#f6e3c6', floor: '#8c6441', light: '#ffdd9a', lights: 'pendant', glare: 0.22 },
  comic: { wall: '#f1e2c2', ceil: '#f7eedd', floor: '#9a7a58', light: '#fff0cc', lights: 'panel', glare: 0.22 },
  clinic: { wall: '#eef6f4', ceil: '#ffffff', floor: '#d3dcda', light: '#ffffff', lights: 'panel', glare: 0.2 },
  gym: { wall: '#f1ebe2', ceil: '#faf6f0', floor: '#b88a5c', light: '#fff2dc', lights: 'strip', glare: 0.22 },
  taekwondo: { wall: '#f4f4ef', ceil: '#ffffff', floor: '#2f5fb0', light: '#ffffff', lights: 'strip', glare: 0.2 },
  salon: { wall: '#f5f1ec', ceil: '#ffffff', floor: '#d5cfc8', light: '#fff6e6', lights: 'panel', glare: 0.22 },
  home: { wall: '#efe3cf', ceil: '#f5ecdf', floor: '#9b7a58', light: '#ffe2b0', lights: 'pendant', glare: 0.35 },
  dark: { wall: '#3d4752', ceil: '#2c343d', floor: '#2a3038', light: null, lights: 'none', glare: 0.75 },
  // 1층 가게
  cafe: { wall: '#d9b88a', ceil: '#6e4d34', floor: '#6a4a30', light: '#ffcf7a', lights: 'pendant', glare: 0.2 },
  bakery: { wall: '#f4e2c4', ceil: '#fbf1e0', floor: '#b48a5e', light: '#ffe2a6', lights: 'pendant', glare: 0.18 },
  chicken: { wall: '#f8e3a8', ceil: '#fff7df', floor: '#a7896a', light: '#fff1c4', lights: 'panel', glare: 0.18 },
  snack: { wall: '#fbe6d4', ceil: '#ffffff', floor: '#c9b8a4', light: '#ffffff', lights: 'panel', glare: 0.18 },
  malatang: { wall: '#b43a2e', ceil: '#6b1c16', floor: '#4a2a22', light: '#ffb35a', lights: 'pendant', glare: 0.25 },
  dessert: { wall: '#e8f6f3', ceil: '#ffffff', floor: '#e2dad2', light: '#ffffff', lights: 'pendant', glare: 0.18 },
  store: { wall: '#f6f8f8', ceil: '#ffffff', floor: '#d9dcdc', light: '#ffffff', lights: 'strip', glare: 0.12 },
  flower: { wall: '#eef0e6', ceil: '#fbfbf6', floor: '#9b8b74', light: '#fff6e2', lights: 'pendant', glare: 0.18 },
  pharmacy: { wall: '#f5f8f6', ceil: '#ffffff', floor: '#d2d8d4', light: '#ffffff', lights: 'strip', glare: 0.14 },
  optical: { wall: '#f6f6f6', ceil: '#ffffff', floor: '#cfcac4', light: '#ffffff', lights: 'panel', glare: 0.15 },
  books: { wall: '#e6dac3', ceil: '#f3ecdf', floor: '#7d5f40', light: '#ffe9be', lights: 'pendant', glare: 0.2 },
  photo: { wall: '#3a3a3e', ceil: '#232326', floor: '#2b2b2e', light: '#fff6e6', lights: 'panel', glare: 0.35 },
  stationery: { wall: '#f7f3e6', ceil: '#ffffff', floor: '#cdbfa6', light: '#ffffff', lights: 'strip', glare: 0.15 },
  laundry: { wall: '#e9f3f8', ceil: '#ffffff', floor: '#c6d2d8', light: '#ffffff', lights: 'strip', glare: 0.15 },
  nail: { wall: '#fbe3ea', ceil: '#fff6f8', floor: '#e3d2d6', light: '#fff4f6', lights: 'panel', glare: 0.16 },
  arcade: { wall: '#1a1033', ceil: '#120a24', floor: '#1d1430', light: '#ffd34d', lights: 'led', glare: 0.35 },
};

const BOOK_COLORS = ['#c7514f', '#3f5b85', '#e9b949', '#6f8a63', '#9b6fb5', '#e8875a', '#2f6f73', '#f2efe6'];
const SHELF_GOODS = ['#e85a4f', '#f4c542', '#4fa3e0', '#6cc070', '#f28cb1', '#ffffff', '#9b7fd1', '#f59a3d'];
const CURTAINS = ['#efe7d8', '#f6f3ee', '#d9cdb8', '#b8c2c9', '#c9b2a0', '#e7d4d0', '#a8b8a4'];

function rect(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** 사람 실루엣 (상반신) */
function person(ctx, cx, baseY, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, baseY - s * 1.25, s * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, baseY - s * 0.45, s * 0.5, s * 0.6, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(cx - s * 0.5, baseY - s * 0.45, s, s * 0.45);
}

/** 업종별 가구·소품 */
const FURNISH = {
  office(ctx, x, y, w, h, rand) {
    const fy = y + h * 0.72;
    for (let i = 0; i < 3; i++) {
      const dx = x + w * (0.08 + i * 0.32);
      rect(ctx, '#c8ced2', dx, fy - h * 0.12, w * 0.26, h * 0.04); // 책상
      rect(ctx, '#2c3238', dx + w * 0.06, fy - h * 0.26, w * 0.12, h * 0.13); // 모니터
      rect(ctx, '#9fd3f0', dx + w * 0.07, fy - h * 0.25, w * 0.1, h * 0.1);
      if (rand() < 0.5) person(ctx, dx + w * 0.2, fy - h * 0.05, h * 0.13, '#4a5058');
    }
    rect(ctx, '#b4bcc2', x, fy - h * 0.02, w, h * 0.04); // 칸막이
  },
  academy(ctx, x, y, w, h, rand) {
    if (rand() < 0.5) {
      rect(ctx, '#2f6a4f', x + w * 0.15, y + h * 0.3, w * 0.7, h * 0.22); // 칠판
      rect(ctx, '#ffffff', x + w * 0.2, y + h * 0.35, w * 0.3, h * 0.02);
    } else {
      rect(ctx, '#ffffff', x + w * 0.12, y + h * 0.28, w * 0.76, h * 0.24); // 화이트보드
      rect(ctx, '#3a64b0', x + w * 0.18, y + h * 0.34, w * 0.35, h * 0.02);
      rect(ctx, '#c7514f', x + w * 0.18, y + h * 0.4, w * 0.25, h * 0.02);
    }
    for (let i = 0; i < 4; i++) {
      const dx = x + w * (0.05 + i * 0.24);
      rect(ctx, '#c9b48e', dx, y + h * 0.72, w * 0.18, h * 0.04);
      if (rand() < 0.6) person(ctx, dx + w * 0.09, y + h * 0.74, h * 0.12, pickOf(rand, ['#3f5b85', '#2c2c30', '#8a9bb0', '#c7514f']));
    }
  },
  study(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 4; i++) {
      const dx = x + w * (0.04 + i * 0.24);
      rect(ctx, '#e9dcc2', dx, y + h * 0.5, w * 0.03, h * 0.22); // 칸막이
      rect(ctx, '#fff2c6', dx + w * 0.08, y + h * 0.55, w * 0.06, h * 0.04); // 스탠드 불빛
      if (rand() < 0.5) person(ctx, dx + w * 0.13, y + h * 0.74, h * 0.11, '#4b4b52');
    }
    rect(ctx, '#a07a52', x, y + h * 0.72, w, h * 0.04);
  },
  pc(ctx, x, y, w, h, rand) {
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 5; i++) {
        const mx = x + w * (0.04 + i * 0.2);
        const my = y + h * (0.45 + row * 0.18);
        rect(ctx, pickOf(rand, ['#58d4ff', '#7ce8ff', '#a28cff', '#5fffb0']), mx, my, w * 0.13, h * 0.08);
        if (rand() < 0.7) person(ctx, mx + w * 0.065, my + h * 0.2, h * 0.08, '#0b0f18');
      }
    }
    rect(ctx, '#b06cff', x, y + h * 0.18, w, h * 0.02);
  },
  karaoke(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = pickOf(rand, ['#ff6fd8', '#55e6ff', '#ffe15c', '#9b7bff']);
      ctx.beginPath();
      ctx.arc(x + rand() * w, y + rand() * h * 0.6, 1 + rand() * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    rect(ctx, '#3b2a6b', x + w * 0.1, y + h * 0.66, w * 0.8, h * 0.1); // 소파
    rect(ctx, '#6ff0ff', x + w * 0.35, y + h * 0.32, w * 0.3, h * 0.17); // 화면
  },
  escape(ctx, x, y, w, h, rand) {
    rect(ctx, '#4a1d1d', x + w * 0.1, y + h * 0.35, w * 0.25, h * 0.45); // 문
    rect(ctx, '#ff4a3a', x + w * 0.5, y + h * 0.25, w * 0.04, h * 0.04);
    if (rand() < 0.5) rect(ctx, '#5a3a24', x + w * 0.55, y + h * 0.55, w * 0.3, h * 0.2); // 상자
  },
  billiards(ctx, x, y, w, h) {
    for (let i = 0; i < 2; i++) {
      const tx = x + w * (0.08 + i * 0.5);
      rect(ctx, '#ffe0a0', tx + w * 0.12, y + h * 0.22, w * 0.12, h * 0.04); // 갓 조명
      rect(ctx, '#1f7a45', tx, y + h * 0.6, w * 0.38, h * 0.08); // 당구대
      rect(ctx, '#4a2e1c', tx, y + h * 0.68, w * 0.38, h * 0.04);
    }
  },
  boardgame(ctx, x, y, w, h, rand) {
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 6; i++) rect(ctx, pickOf(rand, SHELF_GOODS), x + w * (0.05 + i * 0.075), y + h * (0.3 + r * 0.13), w * 0.06, h * 0.09);
    }
    rect(ctx, '#7a5434', x + w * 0.55, y + h * 0.64, w * 0.4, h * 0.05);
    person(ctx, x + w * 0.65, y + h * 0.66, h * 0.11, '#c7514f');
    person(ctx, x + w * 0.85, y + h * 0.66, h * 0.11, '#3f5b85');
  },
  comic(ctx, x, y, w, h, rand) {
    for (let r = 0; r < 4; r++) {
      for (let bx = x + w * 0.03; bx < x + w * 0.95; bx += w * 0.035) rect(ctx, pickOf(rand, BOOK_COLORS), bx, y + h * (0.24 + r * 0.13), w * 0.03, h * 0.1);
    }
  },
  clinic(ctx, x, y, w, h, rand) {
    rect(ctx, '#ffffff', x + w * 0.1, y + h * 0.6, w * 0.45, h * 0.14); // 접수대
    rect(ctx, '#7cc7b6', x + w * 0.1, y + h * 0.6, w * 0.45, h * 0.025);
    if (rand() < 0.6) person(ctx, x + w * 0.32, y + h * 0.6, h * 0.1, '#e8f4f2');
    for (let i = 0; i < 3; i++) rect(ctx, '#8fb9d8', x + w * (0.62 + i * 0.11), y + h * 0.64, w * 0.08, h * 0.08); // 의자
  },
  gym(ctx, x, y, w, h) {
    rect(ctx, '#dfe9ef', x + w * 0.05, y + h * 0.25, w * 0.9, h * 0.4); // 거울
    rect(ctx, '#ffffff', x + w * 0.05, y + h * 0.25, w * 0.9, h * 0.02);
    for (let i = 0; i < 3; i++) rect(ctx, '#6a5a4c', x + w * (0.08 + i * 0.3), y + h * 0.68, w * 0.22, h * 0.04); // 기구
  },
  taekwondo(ctx, x, y, w, h) {
    for (let i = 0; i < 6; i++) rect(ctx, i % 2 ? '#d7262e' : '#2f5fb0', x + (i * w) / 6, y + h * 0.78, w / 6, h * 0.22); // 매트
    rect(ctx, '#ffffff', x + w * 0.4, y + h * 0.25, w * 0.2, h * 0.14); // 태극기
    ctx.fillStyle = '#d7262e';
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.32, h * 0.035, 0, Math.PI * 2);
    ctx.fill();
    person(ctx, x + w * 0.25, y + h * 0.78, h * 0.13, '#ffffff');
  },
  salon(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 3; i++) {
      const mx = x + w * (0.08 + i * 0.32);
      rect(ctx, '#cfe0ea', mx, y + h * 0.28, w * 0.2, h * 0.3); // 거울
      rect(ctx, '#1d1d1f', mx + w * 0.03, y + h * 0.62, w * 0.14, h * 0.12); // 의자
      if (rand() < 0.5) person(ctx, mx + w * 0.1, y + h * 0.62, h * 0.1, '#3a3a3e');
    }
  },
  home(ctx, x, y, w, h, rand) {
    if (rand() < 0.5) {
      ctx.fillStyle = '#4f7a4a'; // 화분
      ctx.beginPath();
      ctx.arc(x + w * 0.2, y + h * 0.6, h * 0.09, 0, Math.PI * 2);
      ctx.fill();
      rect(ctx, '#b07a52', x + w * 0.16, y + h * 0.64, w * 0.08, h * 0.1);
    }
    if (rand() < 0.5) rect(ctx, '#7a6a5c', x + w * 0.45, y + h * 0.62, w * 0.45, h * 0.12); // 소파·장
  },
  dark() {},
  cafe(ctx, x, y, w, h, rand) {
    rect(ctx, '#4a3324', x + w * 0.55, y + h * 0.56, w * 0.4, h * 0.2); // 카운터
    rect(ctx, '#2a1f18', x + w * 0.58, y + h * 0.3, w * 0.34, h * 0.12); // 메뉴판
    for (let i = 0; i < 5; i++) rect(ctx, '#f3e6cf', x + w * (0.6 + i * 0.065), y + h * 0.33, w * 0.04, h * 0.015);
    for (let i = 0; i < 3; i++) {
      rect(ctx, '#7a5434', x + w * (0.04 + i * 0.16), y + h * 0.66, w * 0.1, h * 0.03);
      if (rand() < 0.6) person(ctx, x + w * (0.09 + i * 0.16), y + h * 0.66, h * 0.1, pickOf(rand, ['#f3f1ec', '#3f5b85', '#2c2c30', '#c7514f']));
    }
  },
  bakery(ctx, x, y, w, h, rand) {
    for (let r = 0; r < 3; r++) {
      rect(ctx, '#c49a6c', x + w * 0.05, y + h * (0.38 + r * 0.13), w * 0.55, h * 0.015);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = pickOf(rand, ['#d99a52', '#c47e3a', '#e8c07a', '#a8652c']);
        ctx.beginPath();
        ctx.ellipse(x + w * (0.09 + i * 0.065), y + h * (0.36 + r * 0.13), w * 0.025, h * 0.03, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    rect(ctx, '#fff6e6', x + w * 0.66, y + h * 0.58, w * 0.3, h * 0.18); // 진열 냉장고
  },
  chicken(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 4; i++) {
      rect(ctx, '#d6402f', x + w * (0.04 + i * 0.24), y + h * 0.66, w * 0.16, h * 0.03);
      if (rand() < 0.7) person(ctx, x + w * (0.12 + i * 0.24), y + h * 0.66, h * 0.1, pickOf(rand, ['#2c2c30', '#f3f1ec', '#3f5b85']));
    }
    rect(ctx, '#ffd33a', x, y + h * 0.2, w, h * 0.04);
  },
  snack(ctx, x, y, w, h, rand) {
    rect(ctx, '#e8604c', x + w * 0.05, y + h * 0.28, w * 0.5, h * 0.12); // 메뉴판
    for (let i = 0; i < 6; i++) rect(ctx, '#ffffff', x + w * (0.08 + i * 0.075), y + h * 0.31, w * 0.05, h * 0.015);
    rect(ctx, '#f28c28', x + w * 0.6, y + h * 0.56, w * 0.35, h * 0.2);
    for (let i = 0; i < 3; i++) rect(ctx, '#c9b48e', x + w * (0.05 + i * 0.17), y + h * 0.66, w * 0.12, h * 0.03);
    if (rand() < 0.7) person(ctx, x + w * 0.25, y + h * 0.66, h * 0.1, '#3f5b85');
  },
  malatang(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = '#e8402f'; // 홍등
      ctx.beginPath();
      ctx.ellipse(x + w * (0.12 + i * 0.25), y + h * 0.26, w * 0.04, h * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    rect(ctx, '#3a2a22', x + w * 0.05, y + h * 0.56, w * 0.5, h * 0.2); // 재료 냉장고
    for (let i = 0; i < 8; i++) rect(ctx, pickOf(rand, ['#6cc070', '#f4c542', '#e85a4f', '#f3e6cf']), x + w * (0.07 + i * 0.06), y + h * 0.58, w * 0.045, h * 0.05);
  },
  dessert(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 4; i++) {
      rect(ctx, '#ffffff', x + w * (0.05 + i * 0.24), y + h * 0.66, w * 0.15, h * 0.03);
      if (rand() < 0.6) person(ctx, x + w * (0.12 + i * 0.24), y + h * 0.66, h * 0.1, pickOf(rand, ['#e8b9c3', '#a9cbe0', '#f3f1ec']));
    }
    rect(ctx, '#bfe6dc', x, y + h * 0.2, w, h * 0.05);
  },
  store(ctx, x, y, w, h, rand) {
    for (let s = 0; s < 4; s++) {
      const sx = x + w * (0.03 + s * 0.25);
      rect(ctx, '#c9cfd2', sx, y + h * 0.3, w * 0.2, h * 0.48);
      for (let r = 0; r < 4; r++) {
        for (let i = 0; i < 5; i++) rect(ctx, pickOf(rand, SHELF_GOODS), sx + w * (0.01 + i * 0.038), y + h * (0.33 + r * 0.11), w * 0.03, h * 0.07);
      }
    }
  },
  flower(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = pickOf(rand, ['#4f7a4a', '#6c9a5e', '#e8668f', '#f7d24a', '#ffffff', '#b06cd1', '#ff9a6a']);
      ctx.beginPath();
      ctx.arc(x + rand() * w, y + h * (0.45 + rand() * 0.3), 2 + rand() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  pharmacy(ctx, x, y, w, h, rand) {
    for (let r = 0; r < 4; r++) {
      for (let i = 0; i < 12; i++) rect(ctx, pickOf(rand, ['#ffffff', '#cfe8d8', '#f4c542', '#4fa3e0', '#e85a4f']), x + w * (0.04 + i * 0.07), y + h * (0.28 + r * 0.1), w * 0.05, h * 0.07);
    }
    rect(ctx, '#12884a', x, y + h * 0.2, w, h * 0.03);
    rect(ctx, '#ffffff', x + w * 0.3, y + h * 0.66, w * 0.4, h * 0.12);
  },
  optical(ctx, x, y, w, h) {
    for (let r = 0; r < 4; r++) {
      for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = '#2c2c30';
        ctx.lineWidth = 1.2;
        const gx = x + w * (0.06 + i * 0.1);
        const gy = y + h * (0.3 + r * 0.1);
        ctx.strokeRect(gx, gy, w * 0.03, h * 0.03);
        ctx.strokeRect(gx + w * 0.04, gy, w * 0.03, h * 0.03);
      }
    }
  },
  books(ctx, x, y, w, h, rand) {
    FURNISH.comic(ctx, x, y, w * 0.6, h, rand);
    rect(ctx, '#6a4a30', x + w * 0.65, y + h * 0.6, w * 0.3, h * 0.12);
  },
  photo(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 6; i++) {
      const fx = x + w * (0.06 + (i % 3) * 0.3);
      const fy = y + h * (0.28 + Math.floor(i / 3) * 0.24);
      rect(ctx, '#d9c9a0', fx, fy, w * 0.22, h * 0.18);
      rect(ctx, pickOf(rand, ['#e8d2c0', '#c9d6e0', '#f3e6cf']), fx + 2, fy + 2, w * 0.22 - 4, h * 0.18 - 4);
    }
  },
  stationery(ctx, x, y, w, h, rand) {
    FURNISH.store(ctx, x, y, w, h, rand);
  },
  laundry(ctx, x, y, w, h) {
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 5; i++) {
        const cx = x + w * (0.1 + i * 0.19);
        const cy = y + h * (0.42 + r * 0.22);
        rect(ctx, '#ffffff', cx - w * 0.08, cy - h * 0.1, w * 0.16, h * 0.2);
        ctx.fillStyle = '#5a6e7a';
        ctx.beginPath();
        ctx.arc(cx, cy, h * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },
  nail(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 3; i++) {
      rect(ctx, '#ffffff', x + w * (0.05 + i * 0.32), y + h * 0.64, w * 0.22, h * 0.04);
      if (rand() < 0.7) person(ctx, x + w * (0.16 + i * 0.32), y + h * 0.64, h * 0.1, '#f3d1dc');
    }
    for (let i = 0; i < 20; i++) rect(ctx, pickOf(rand, ['#f28cb1', '#e85a4f', '#9b7fd1', '#f4c542', '#ffffff']), x + w * (0.05 + i * 0.045), y + h * 0.32, w * 0.025, h * 0.05);
  },
  arcade(ctx, x, y, w, h, rand) {
    for (let i = 0; i < 5; i++) {
      const mx = x + w * (0.04 + i * 0.2);
      rect(ctx, '#2a1d4a', mx, y + h * 0.3, w * 0.15, h * 0.48);
      rect(ctx, pickOf(rand, ['#ff6fd8', '#55e6ff', '#ffe15c', '#7cf7a6']), mx + w * 0.02, y + h * 0.34, w * 0.11, h * 0.14);
    }
  },
};

/** 천장 조명 */
function ceilingLights(ctx, x, y, w, h, P) {
  if (!P.light || P.lights === 'none') return;
  const cy = y + h * 0.1;
  ctx.fillStyle = P.light;
  if (P.lights === 'strip') {
    for (let i = 0; i < 3; i++) ctx.fillRect(x + w * (0.08 + i * 0.32), cy, w * 0.22, h * 0.025);
  } else if (P.lights === 'panel') {
    for (let i = 0; i < 2; i++) ctx.fillRect(x + w * (0.18 + i * 0.42), cy, w * 0.2, h * 0.04);
  } else if (P.lights === 'pendant') {
    for (let i = 0; i < 3; i++) {
      const lx = x + w * (0.18 + i * 0.32);
      ctx.fillStyle = 'rgba(40,30,20,0.5)';
      ctx.fillRect(lx - 0.5, y, 1, h * 0.12);
      ctx.fillStyle = P.light;
      ctx.beginPath();
      ctx.arc(lx, y + h * 0.15, Math.max(2, h * 0.035), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (P.lights === 'led') {
    ctx.fillRect(x, y + h * 0.05, w, h * 0.02);
  }
  // 조명이 바닥·벽에 퍼진 빛
  const glow = ctx.createRadialGradient(x + w / 2, y + h * 0.2, 0, x + w / 2, y + h * 0.2, w * 0.8);
  glow.addColorStop(0, `${P.light}55`);
  glow.addColorStop(1, `${P.light}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
}

/**
 * 창 하나(또는 진열창 한 칸) 안을 그린다.
 * @param kind ROOMS의 이름
 * @param opts.cover 'blinds' | 'curtain' | null (가림막)
 * @param opts.glare 유리 반사 세기 덮어쓰기 (0~1)
 */
export function paintRoom(ctx, x, y, w, h, kind, rand, opts = {}) {
  const P = ROOMS[kind] ?? ROOMS.dark;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // 벽·천장·바닥 (원근감: 천장과 바닥은 사다리꼴)
  rect(ctx, P.wall, x, y, w, h);
  ctx.fillStyle = P.ceil;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w * 0.85, y + h * 0.18);
  ctx.lineTo(x + w * 0.15, y + h * 0.18);
  ctx.fill();
  ctx.fillStyle = P.floor;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w * 0.85, y + h * 0.76);
  ctx.lineTo(x + w * 0.15, y + h * 0.76);
  ctx.fill();
  ceilingLights(ctx, x, y, w, h, P);
  FURNISH[kind]?.(ctx, x, y, w, h, rand);

  // 블라인드·커튼
  if (opts.cover === 'blinds') {
    const down = h * (0.3 + rand() * 0.6);
    for (let by = y; by < y + down; by += 3) rect(ctx, by % 6 < 3 ? '#e9e6df' : '#d4d0c8', x, by, w, 3);
  } else if (opts.cover === 'curtain') {
    const c = pickOf(rand, CURTAINS);
    const open = 0.15 + rand() * 0.5;
    const side = (w * (1 - open)) / 2;
    rect(ctx, c, x, y, side, h);
    rect(ctx, c, x + w - side, y, side, h);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let fx = x + 3; fx < x + side; fx += 5) ctx.fillRect(fx, y, 1.5, h);
    for (let fx = x + w - side + 3; fx < x + w; fx += 5) ctx.fillRect(fx, y, 1.5, h);
  }

  // 유리 반사: 위쪽에 하늘빛, 사선 하이라이트
  const glare = opts.glare ?? P.glare;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, `rgba(205,222,235,${glare})`);
  g.addColorStop(0.6, `rgba(150,172,190,${glare * 0.6})`);
  g.addColorStop(1, `rgba(90,105,120,${glare * 0.5})`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = `rgba(255,255,255,${0.08 + glare * 0.15})`;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.15, y);
  ctx.lineTo(x + w * 0.42, y);
  ctx.lineTo(x + w * 0.08, y + h);
  ctx.lineTo(x - w * 0.19, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** 이름 없는 층(사무실·집·빈 방)을 건물 성격에 맞게 고른다 */
export function plainFloorRoom(kind, rand) {
  const r = rand();
  if (kind === 'curtain' || kind === 'band') return r < 0.7 ? 'office' : r < 0.85 ? 'academy' : 'dark';
  return r < 0.45 ? 'home' : r < 0.75 ? 'office' : 'dark';
}

/** 창마다 가림막을 고른다 (집은 커튼, 사무실·병원은 블라인드) */
export function coverFor(kind, rand) {
  const r = rand();
  if (kind === 'home') return r < 0.65 ? 'curtain' : null;
  if (kind === 'office' || kind === 'clinic' || kind === 'academy') return r < 0.3 ? 'blinds' : null;
  if (kind === 'dark') return r < 0.3 ? 'blinds' : null;
  return null;
}
