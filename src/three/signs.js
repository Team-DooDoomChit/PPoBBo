/**
 * 창밖 거리의 가게 간판. 업종마다 색·글씨체·그림을 달리해 한눈에 무슨 가게인지 보이게 한다.
 * (특정 상호·브랜드를 흉내 내지 않은 일반 간판)
 *
 * 글씨체: jua = 둥근 손글씨(Jua 웹폰트), gothic = 굵은 고딕, serif = 명조, mono = 픽셀 느낌 고정폭
 * 꾸밈:   board = 판 간판, neon = 어두운 바탕에 빛나는 글씨, wood = 나뭇결, stripe = 위아래 줄무늬
 */

const FONTS = {
  jua: '"Jua", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif',
  gothic: '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
  serif: '"Batang", "AppleMyungjo", "Noto Serif KR", serif',
  mono: '"Consolas", "D2Coding", "Courier New", monospace',
};

// 업종별 간판 모양
export const SIGN_STYLES = {
  // 먹을거리
  카페: { bg: '#6b4a36', fg: '#f4e6cc', font: 'serif', icon: 'cup', look: 'wood' },
  베이커리: { bg: '#f6e7cf', fg: '#7a4b2a', font: 'jua', icon: 'bread', edge: '#c99a62' },
  치킨: { bg: '#ffcf33', fg: '#d62a1e', font: 'gothic', icon: 'drumstick', weight: 900 },
  떡볶이: { bg: '#d9312b', fg: '#ffffff', font: 'jua', icon: 'flame' },
  분식: { bg: '#f28c28', fg: '#ffffff', font: 'jua', icon: 'kimbap' },
  마라탕: { bg: '#7e1717', fg: '#f3c55a', font: 'serif', icon: 'bowl', edge: '#f3c55a' },
  꽈배기: { bg: '#e9b872', fg: '#6a3d1c', font: 'jua', icon: 'twist' },
  빙수: { bg: '#cfeefa', fg: '#2a6f9e', font: 'jua', icon: 'ice' },
  편의점: { bg: '#ffffff', fg: '#23466b', font: 'gothic', icon: 'bag', look: 'stripe', stripes: ['#2bb3a3', '#f39a3a'] },
  // 가게
  꽃집: { bg: '#f8cdda', fg: '#3f6b4a', font: 'serif', icon: 'flower' },
  약국: { bg: '#ffffff', fg: '#12884a', font: 'gothic', icon: 'pill', weight: 900, edge: '#12884a' },
  안경: { bg: '#1f3a5f', fg: '#ffffff', font: 'gothic', icon: 'glasses' },
  서점: { bg: '#2d4a3a', fg: '#f1e6cc', font: 'serif', icon: 'book' },
  사진관: { bg: '#1d1d1f', fg: '#ffffff', font: 'serif', icon: 'camera' },
  문구: { bg: '#8fcf4f', fg: '#ffffff', font: 'jua', icon: 'pencil' },
  코인세탁: { bg: '#3aa6dd', fg: '#ffffff', font: 'gothic', icon: 'washer' },
  헤어살롱: { bg: '#ffffff', fg: '#222222', font: 'serif', icon: 'scissors', look: 'pole' },
  미용실: { bg: '#ffffff', fg: '#222222', font: 'gothic', icon: 'scissors', look: 'pole' },
  네일: { bg: '#f9c6d9', fg: '#ffffff', font: 'jua', icon: 'polish' },
  // 놀거리 (밤 분위기 네온)
  노래방: { bg: '#1b0f2e', fg: '#ff6fd8', font: 'jua', icon: 'mic', look: 'neon', glow: '#ff6fd8', edge: '#55e6ff' },
  코인노래방: { bg: '#1b0f2e', fg: '#ffe15c', font: 'jua', icon: 'mic', look: 'neon', glow: '#ffb800', edge: '#ff6fd8' },
  노래연습장: { bg: '#21112f', fg: '#6ff0ff', font: 'jua', icon: 'note', look: 'neon', glow: '#3fdcff', edge: '#ff7ad9' },
  PC방: { bg: '#0d1b2a', fg: '#4fe3ff', font: 'mono', icon: 'monitor', look: 'neon', glow: '#2ad1ff', weight: 900 },
  오락실: { bg: '#1a1033', fg: '#ffe066', font: 'jua', icon: 'joystick', look: 'neon', glow: '#ff9d00', edge: '#7cf7a6' },
  당구장: { bg: '#1e6b3a', fg: '#ffffff', font: 'gothic', icon: 'ball' },
  보드게임카페: { bg: '#f29e4c', fg: '#ffffff', font: 'jua', icon: 'dice' },
  만화카페: { bg: '#ffd84a', fg: '#1d1d1d', font: 'jua', icon: 'bubble' },
  방탈출: { bg: '#0e0e10', fg: '#e3342f', font: 'serif', icon: 'key', look: 'neon', glow: '#ff2a2a' },
  // 배움·건강
  스터디카페: { bg: '#f7f7f5', fg: '#3b3b3b', font: 'gothic', icon: 'lamp' },
  영어학원: { bg: '#24397a', fg: '#ffffff', font: 'gothic', icon: 'abc' },
  수학학원: { bg: '#24397a', fg: '#ffffff', font: 'gothic', icon: 'math' },
  태권도: { bg: '#ffffff', fg: '#1f3f8f', font: 'gothic', icon: 'taeguk', weight: 900, edge: '#d7262e' },
  필라테스: { bg: '#efe4d6', fg: '#7a6858', font: 'serif', icon: 'figure' },
  치과: { bg: '#ffffff', fg: '#2b8fd6', font: 'gothic', icon: 'tooth' },
  피부과: { bg: '#e0f4ec', fg: '#1f8a72', font: 'gothic', icon: 'drop' },
};

export const SHOP_NAMES = ['카페', '베이커리', '치킨', '떡볶이', '분식', '마라탕', '꽈배기', '빙수', '편의점', '꽃집', '약국', '안경', '서점', '사진관', '문구', '코인세탁', '헤어살롱', '네일', '오락실'];
export const UPPER_NAMES = ['노래방', '코인노래방', '노래연습장', 'PC방', '당구장', '보드게임카페', '만화카페', '방탈출', '스터디카페', '영어학원', '수학학원', '태권도', '필라테스', '치과', '피부과', '미용실'];
// 세로 돌출 간판에 어울리는 짧은 이름
export const VERTICAL_NAMES = ['노래방', 'PC방', '당구장', '치과', '약국', '안경', '카페', '치킨', '태권도', '방탈출', '피부과', '마라탕', '미용실', '사진관'];

const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
};

/** 그림 하나를 (cx, cy) 가운데, 크기 s 안에 그린다 */
function drawIcon(ctx, icon, cx, cy, s, color, accent) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s / 100, s / 100);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const circle = (x, y, r, fill = true) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    fill ? ctx.fill() : ctx.stroke();
  };
  const line = (...pts) => {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.stroke();
  };
  switch (icon) {
    case 'cup':
      roundRect(ctx, -26, -10, 44, 40, 8);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(22, 8, 11, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      for (const x of [-14, 0]) {
        ctx.beginPath();
        ctx.moveTo(x, -18);
        ctx.bezierCurveTo(x - 8, -28, x + 8, -34, x, -44);
        ctx.stroke();
      }
      break;
    case 'bread':
      ctx.beginPath();
      ctx.ellipse(0, 4, 40, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      for (const x of [-18, 0, 18]) line(x - 6, -8, x + 6, 14);
      break;
    case 'drumstick':
      ctx.beginPath();
      ctx.ellipse(-8, -8, 28, 22, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 10;
      line(10, 10, 30, 30);
      circle(33, 27, 8);
      circle(27, 35, 8);
      break;
    case 'flame':
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.bezierCurveTo(30, -10, 30, 30, 0, 36);
      ctx.bezierCurveTo(-30, 30, -30, -6, -8, -16);
      ctx.bezierCurveTo(-8, 0, 2, 4, 0, -40);
      ctx.fill();
      break;
    case 'kimbap':
      circle(0, 0, 34);
      ctx.fillStyle = accent;
      circle(0, 0, 24);
      ctx.fillStyle = color;
      for (const [x, y, c] of [[-8, -6, '#f2c14e'], [8, -4, '#e86a3a'], [0, 10, '#5fae4a']]) {
        ctx.fillStyle = c;
        circle(x, y, 7);
      }
      break;
    case 'bowl':
      ctx.beginPath();
      ctx.arc(0, -4, 38, 0, Math.PI);
      ctx.fill();
      ctx.fillRect(-14, 32, 28, 6);
      line(-20, -14, -26, -38);
      line(-6, -14, -2, -40);
      break;
    case 'twist':
      ctx.lineWidth = 12;
      for (const d of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-34, d * 8);
        ctx.bezierCurveTo(-12, -d * 30, 12, d * 30, 34, -d * 8);
        ctx.stroke();
      }
      break;
    case 'ice':
      ctx.beginPath();
      ctx.moveTo(-36, 0);
      ctx.lineTo(36, 0);
      ctx.lineTo(22, 30);
      ctx.lineTo(-22, 30);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 32, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#e8506b';
      circle(0, -30, 8);
      break;
    case 'bag':
      roundRect(ctx, -28, -14, 56, 48, 6);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -14, 14, Math.PI, 0);
      ctx.stroke();
      break;
    case 'flower':
      ctx.fillStyle = '#e8668f';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        circle(Math.cos(a) * 18, Math.sin(a) * 18 - 8, 14);
      }
      ctx.fillStyle = '#f7d154';
      circle(0, -8, 10);
      ctx.strokeStyle = color;
      line(0, 12, 0, 42);
      break;
    case 'pill':
      ctx.lineWidth = 9;
      circle(0, 0, 38, false);
      ctx.font = `900 46px ${FONTS.gothic}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('약', 0, 3);
      break;
    case 'glasses':
      ctx.lineWidth = 8;
      circle(-20, 0, 15, false);
      circle(20, 0, 15, false);
      line(-5, -2, 5, -2);
      line(-35, -4, -44, -10);
      line(35, -4, 44, -10);
      break;
    case 'book':
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.quadraticCurveTo(-20, -32, -40, -24);
      ctx.lineTo(-40, 26);
      ctx.quadraticCurveTo(-20, 18, 0, 28);
      ctx.quadraticCurveTo(20, 18, 40, 26);
      ctx.lineTo(40, -24);
      ctx.quadraticCurveTo(20, -32, 0, -22);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      line(0, -20, 0, 26);
      break;
    case 'camera':
      roundRect(ctx, -38, -20, 76, 48, 8);
      ctx.fill();
      ctx.fillRect(-14, -30, 28, 12);
      ctx.fillStyle = accent;
      circle(0, 4, 16);
      ctx.fillStyle = color;
      circle(0, 4, 9);
      break;
    case 'pencil':
      ctx.rotate(-0.7);
      ctx.fillRect(-36, -9, 56, 18);
      ctx.beginPath();
      ctx.moveTo(20, -9);
      ctx.lineTo(38, 0);
      ctx.lineTo(20, 9);
      ctx.fill();
      ctx.fillStyle = '#f48fb4';
      ctx.fillRect(-46, -9, 10, 18);
      break;
    case 'washer':
      roundRect(ctx, -32, -36, 64, 72, 8);
      ctx.fill();
      ctx.fillStyle = accent;
      circle(0, 6, 20);
      ctx.fillStyle = '#ffffff';
      circle(-8, 2, 5);
      circle(6, 12, 4);
      break;
    case 'scissors':
      ctx.lineWidth = 7;
      circle(-14, 22, 10, false);
      circle(14, 22, 10, false);
      line(-8, 14, 22, -34);
      line(8, 14, -22, -34);
      break;
    case 'polish':
      roundRect(ctx, -20, -4, 40, 40, 8);
      ctx.fill();
      ctx.fillStyle = '#4a3a44';
      ctx.fillRect(-8, -36, 16, 32);
      break;
    case 'mic':
      roundRect(ctx, -14, -40, 28, 44, 14);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -2, 24, 0, Math.PI);
      ctx.stroke();
      line(0, 22, 0, 38);
      line(-14, 38, 14, 38);
      break;
    case 'note':
      ctx.lineWidth = 7;
      line(-10, 24, -10, -30, 26, -38, 26, 16);
      circle(-18, 24, 11);
      circle(18, 16, 11);
      break;
    case 'monitor':
      ctx.lineWidth = 7;
      roundRect(ctx, -40, -32, 80, 52, 6);
      ctx.stroke();
      line(0, 20, 0, 32);
      line(-18, 34, 18, 34);
      ctx.font = `900 22px ${FONTS.mono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('>_', 0, -6);
      break;
    case 'joystick':
      roundRect(ctx, -36, 14, 72, 22, 8);
      ctx.fill();
      ctx.lineWidth = 8;
      line(0, 14, 0, -16);
      ctx.fillStyle = '#ff5f7e';
      circle(0, -24, 14);
      break;
    case 'ball':
      ctx.fillStyle = '#111111';
      circle(0, 0, 36);
      ctx.fillStyle = '#ffffff';
      circle(0, -4, 16);
      ctx.fillStyle = '#111111';
      ctx.font = `900 22px ${FONTS.gothic}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('8', 0, -3);
      break;
    case 'dice':
      roundRect(ctx, -32, -32, 64, 64, 12);
      ctx.fill();
      ctx.fillStyle = accent;
      for (const [x, y] of [[-16, -16], [16, -16], [0, 0], [-16, 16], [16, 16]]) circle(x, y, 7);
      break;
    case 'bubble':
      ctx.beginPath();
      ctx.ellipse(0, -6, 42, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-12, 20);
      ctx.lineTo(-24, 40);
      ctx.lineTo(4, 22);
      ctx.fill();
      ctx.fillStyle = accent;
      for (const x of [-16, 0, 16]) circle(x, -6, 5);
      break;
    case 'key':
      ctx.lineWidth = 8;
      circle(-20, 0, 16, false);
      line(-4, 0, 38, 0);
      line(26, 0, 26, 14);
      line(36, 0, 36, 12);
      break;
    case 'lamp':
      ctx.beginPath();
      ctx.moveTo(-26, -10);
      ctx.lineTo(10, -36);
      ctx.lineTo(24, -16);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 6;
      line(4, -18, -14, 22, 10, 36);
      line(-30, 38, 30, 38);
      break;
    case 'abc':
    case 'math':
      ctx.font = `900 ${icon === 'abc' ? 34 : 40}px ${FONTS.gothic}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(icon === 'abc' ? 'ABC' : '+×', 0, 2);
      break;
    case 'taeguk':
      ctx.fillStyle = '#d7262e';
      ctx.beginPath();
      ctx.arc(0, 0, 34, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#1f3f8f';
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = '#d7262e';
      circle(17, 0, 17);
      ctx.fillStyle = '#1f3f8f';
      circle(-17, 0, 17);
      break;
    case 'figure':
      ctx.lineWidth = 6;
      circle(0, -30, 8);
      line(0, -20, 0, 8);
      line(-28, -12, 28, -12);
      line(0, 8, -22, 36);
      line(0, 8, 22, 36);
      break;
    case 'tooth':
      ctx.beginPath();
      ctx.moveTo(-28, -26);
      ctx.bezierCurveTo(-14, -40, 14, -40, 28, -26);
      ctx.bezierCurveTo(36, -6, 24, 10, 18, 36);
      ctx.bezierCurveTo(12, 40, 8, 16, 0, 14);
      ctx.bezierCurveTo(-8, 16, -12, 40, -18, 36);
      ctx.bezierCurveTo(-24, 10, -36, -6, -28, -26);
      ctx.fill();
      break;
    case 'drop':
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.bezierCurveTo(26, -8, 30, 10, 0, 34);
      ctx.bezierCurveTo(-30, 10, -26, -8, 0, -40);
      ctx.fill();
      break;
    default:
      break;
  }
  ctx.restore();
}

/**
 * 간판 한 장을 그린 캔버스. 가로 간판은 왼쪽에 그림, 세로 간판은 위에 그림이 들어간다.
 * @param {string} name 가게 이름 (SIGN_STYLES에 없으면 기본 판 간판)
 */
export function drawSign(name, vertical = false) {
  const st = SIGN_STYLES[name] ?? { bg: '#e46f97', fg: '#ffffff', font: 'jua', icon: null };
  const chars = [...name];
  const [w, h] = vertical ? [120, 140 + chars.length * 92] : [Math.max(360, 150 + chars.length * 104), 120];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const neon = st.look === 'neon';

  // 바탕
  ctx.fillStyle = st.bg;
  ctx.fillRect(0, 0, w, h);
  if (st.look === 'wood') {
    for (let y = 0; y < h; y += 7) {
      ctx.fillStyle = `rgba(0,0,0,${0.05 + ((y * 37) % 11) / 120})`;
      ctx.fillRect(0, y, w, 3);
    }
  } else if (st.look === 'stripe') {
    ctx.fillStyle = st.stripes[0];
    vertical ? ctx.fillRect(0, 0, 14, h) : ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = st.stripes[1];
    vertical ? ctx.fillRect(w - 14, 0, 14, h) : ctx.fillRect(0, h - 14, w, 14);
  } else if (st.look === 'pole') {
    // 이발소 기둥 무늬 띠
    const band = vertical ? { x: 0, y: h - 40, w, h: 40 } : { x: w - 44, y: 0, w: 44, h };
    ctx.save();
    ctx.beginPath();
    ctx.rect(band.x, band.y, band.w, band.h);
    ctx.clip();
    for (let i = -h; i < w + h; i += 30) {
      ctx.fillStyle = (i / 30) % 2 ? '#d7262e' : '#1f3f8f';
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 12, 0);
      ctx.lineTo(i + 12 + h, h);
      ctx.lineTo(i + h, h);
      ctx.fill();
    }
    ctx.restore();
  } else if (!neon) {
    // 판 간판: 위는 살짝 밝게, 아래는 살짝 어둡게 (안에서 불을 켠 라이트박스)
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(0,0,0,0.1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // 테두리
  if (neon) {
    ctx.save();
    ctx.shadowColor = st.edge ?? st.glow;
    ctx.shadowBlur = 14;
    ctx.strokeStyle = st.edge ?? st.glow;
    ctx.lineWidth = 5;
    roundRect(ctx, 9, 9, w - 18, h - 18, 14);
    ctx.stroke();
    ctx.restore();
  } else if (st.edge) {
    ctx.strokeStyle = st.edge;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);
  }

  // 그림
  const accent = st.bg; // 그림 속 구멍·무늬는 바탕색으로
  if (st.icon) {
    ctx.save();
    if (neon) {
      ctx.shadowColor = st.glow;
      ctx.shadowBlur = 16;
    }
    if (vertical) drawIcon(ctx, st.icon, w / 2, 66, 76, st.fg, accent);
    else drawIcon(ctx, st.icon, 70, h / 2, 80, st.fg, accent);
    ctx.restore();
  }

  // 글씨
  ctx.save();
  ctx.fillStyle = st.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (neon) {
    ctx.shadowColor = st.glow;
    ctx.shadowBlur = 18;
  }
  const weight = st.weight ?? (st.font === 'jua' ? 400 : 800);
  if (vertical) {
    ctx.font = `${weight} 76px ${FONTS[st.font]}`;
    chars.forEach((ch, i) => ctx.fillText(ch, w / 2, 150 + i * 92));
  } else {
    const left = st.icon ? 124 : 20;
    let size = 78;
    ctx.font = `${weight} ${size}px ${FONTS[st.font]}`;
    const room = w - left - 24;
    const measured = ctx.measureText(name).width;
    if (measured > room) {
      size = Math.floor((size * room) / measured);
      ctx.font = `${weight} ${size}px ${FONTS[st.font]}`;
    }
    ctx.fillText(name, left + room / 2, h / 2 + 3);
  }
  if (neon) {
    // 네온은 한 번 더 덧그려 가운데를 밝게
    ctx.shadowBlur = 4;
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#ffffff';
    if (vertical) chars.forEach((ch, i) => ctx.fillText(ch, w / 2, 150 + i * 92));
    else ctx.fillText(name, (st.icon ? 124 : 20) + (w - (st.icon ? 124 : 20) - 24) / 2, h / 2 + 3);
  }
  ctx.restore();
  return canvas;
}
