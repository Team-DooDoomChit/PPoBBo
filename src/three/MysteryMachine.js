import * as THREE from 'three';
import { MACHINE_SPEC, PLAY_FLOOR_Y, GLASS_TOP_Y } from './machineSpec.js';
import { createTextTexture } from './textures.js';

const { width, depth, glassHeight, roofHeight } = MACHINE_SPEC;

/**
 * 아직 준비 중인 기계 (장식용, 플레이할 수 없다).
 * 진짜 기계와 같은 크기의 캐비닛에 뿌연 유리를 씌우고, 안에 둥실 떠 있는 "?"와 "COMING SOON" 테이프를 붙인다.
 * 기계 목록(MACHINES)에 없으니 선택·응시·도감에는 나오지 않는다.
 */
export class MysteryMachine {
  /** @param {{ id: string, color: number, accent: number, position: number[], rotationY?: number }} config */
  constructor(config) {
    this.config = config;
    this.group = new THREE.Group();
    this.group.name = `MysteryMachine:${config.id}`;
    this.group.position.fromArray(config.position);
    this.group.rotation.y = config.rotationY ?? 0;
    this.phase = Math.random() * Math.PI * 2;

    const body = new THREE.MeshStandardMaterial({ color: config.color, roughness: 0.45, metalness: 0.05 });
    const accent = new THREE.MeshStandardMaterial({ color: config.accent, roughness: 0.4 });
    const pearl = new THREE.MeshStandardMaterial({ color: 0xfdfaff, roughness: 0.35, metalness: 0.15 });

    // 몸통 + 장식 띠 + 막힌 배출구
    const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(width, PLAY_FLOOR_Y, depth), body));
    base.position.y = PLAY_FLOOR_Y / 2;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(width + 0.01, 0.05, depth + 0.01), accent);
    stripe.position.y = 0.12;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.02), accent);
    door.position.set(0.32, 0.32, depth / 2 + 0.005);
    const panel = shadowed(new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, 0.2), accent));
    panel.position.set(0, PLAY_FLOOR_Y - 0.04, depth / 2 + 0.1);
    this.group.add(base, stripe, door, panel);

    // 뿌연 유리 상자: 안이 보이지 않게 우윳빛으로
    const glassY = PLAY_FLOOR_Y + glassHeight / 2;
    const frost = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.04, glassHeight, depth - 0.04),
      new THREE.MeshStandardMaterial({ color: 0xfbf8ff, emissive: config.color, emissiveIntensity: 0.18, roughness: 1, transparent: true, opacity: 0.95 }),
    );
    frost.position.y = glassY;
    this.group.add(frost);
    const postGeo = new THREE.BoxGeometry(0.05, glassHeight, 0.05);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = shadowed(new THREE.Mesh(postGeo, pearl));
        post.position.set(sx * (width / 2 - 0.025), glassY, sz * (depth / 2 - 0.025));
        this.group.add(post);
      }
    }

    // 둥실 떠 있는 물음표 (앞뒤 양면)
    const hex = `#${config.accent.toString(16).padStart(6, '0')}`;
    this.question = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.62),
      new THREE.MeshBasicMaterial({
        map: createTextTexture('?', { color: '#ffffff', glow: hex, width: 256, height: 256 }),
        transparent: true,
        side: THREE.DoubleSide,
        toneMapped: false,
        depthWrite: false,
      }),
    );
    this.question.position.set(0, glassY, depth / 2 - 0.015);
    this.group.add(this.question);

    // 유리 앞을 비스듬히 가로지르는 "COMING SOON" 테이프
    const tape = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 0.15),
      new THREE.MeshBasicMaterial({
        map: createTapeTexture(hex),
        toneMapped: false,
      }),
    );
    tape.position.set(0, glassY - 0.18, depth / 2 - 0.005);
    tape.rotation.z = 0.28;
    this.group.add(tape);

    // 지붕 + 간판
    const roof = shadowed(new THREE.Mesh(new THREE.BoxGeometry(width, roofHeight, depth), body));
    roof.position.y = GLASS_TOP_Y + roofHeight / 2;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.22),
      new THREE.MeshBasicMaterial({
        map: createTextTexture('준비 중 · ???', { color: '#5e4a6b', glow: '#ffffff' }),
        transparent: true,
        toneMapped: false,
      }),
    );
    sign.position.set(0, GLASS_TOP_Y + roofHeight / 2, depth / 2 + 0.006);
    this.group.add(roof, sign);
  }

  /** 물음표가 천천히 오르내리며 살짝 흔들린다 */
  update(time) {
    const t = time + this.phase;
    this.question.position.y = PLAY_FLOOR_Y + glassHeight / 2 + 0.05 + Math.sin(t * 1.6) * 0.04;
    this.question.rotation.z = Math.sin(t * 1.1) * 0.12;
  }
}

function shadowed(mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** 흰 바탕에 기계 색 사선 줄무늬 + "COMING SOON" 글씨 */
function createTapeTexture(color) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const draw = () => {
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(0, 0, 512, 64);
    ctx.fillStyle = color;
    for (let x = -64; x < 512; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.lineTo(x + 18, 64);
      ctx.lineTo(x + 50, 0);
      ctx.lineTo(x + 32, 0);
      ctx.fill();
    }
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(110, 8, 292, 48);
    ctx.fillStyle = '#5e4a6b';
    ctx.font = '34px Jua, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('COMING SOON', 256, 34);
  };
  draw();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  document.fonts
    ?.load('34px Jua', 'COMING SOON')
    .then(() => {
      draw();
      texture.needsUpdate = true;
    })
    .catch(() => {});
  return texture;
}
