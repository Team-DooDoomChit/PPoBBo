import * as THREE from 'three';
import { createCheckerTexture, createTextTexture } from './textures.js';
import { CityOutside } from './CityOutside.js';
import { mergeStatic } from './mergeStatic.js';

const ROOM = { width: 12, depth: 10, height: 4 };

// 밝은 파스텔 톤 (원색·형광 대신 채도를 낮춘 색)
const PALETTE = {
  wall: 0xfdf0ea, // 크림빛 살구
  wainscot: 0xcfe6dc, // 세이지 민트 (벽 아랫부분)
  trim: 0xfffdf9, // 몰딩·창틀
  ceiling: 0xfffaf6,
  ledTop: 0xf7c6d8, // 천장 가장자리 은은한 분홍 조명
};

const WAINSCOT_HEIGHT = 1.1;

// 통창: 걸레받이 바로 위에서 천장 바로 아래까지. 벽에 실제로 구멍을 내고 유리를 끼워, 창밖 3D 거리(CityOutside)가 보인다.
const WINDOW = { width: 3.2, bottom: 0.2, top: 3.72 };
WINDOW.height = WINDOW.top - WINDOW.bottom;
WINDOW.y = (WINDOW.top + WINDOW.bottom) / 2;
const FRAME = 0.09; // 창틀 두께

// 벽마다 창 위치 (벽 가운데 기준 가로 위치). 앞벽 가운데는 유리문
const WALLS = {
  back: { length: ROOM.width, windows: [-3.75, 3.75] },
  front: { length: ROOM.width, windows: [-3.75, 3.75], door: true },
  left: { length: ROOM.depth, windows: [-1.0, 2.8] },
  right: { length: ROOM.depth, windows: [-2.8, 1.0] },
};
const DOOR = { width: 1.8, height: 2.6 };

/** 오락실 내부 공간(바닥, 벽, 창문, 조명 띠, 간판)과 창밖 거리 */
export class ArcadeRoom {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'ArcadeRoom';
    this.materials = {
      wall: new THREE.MeshStandardMaterial({ color: PALETTE.wall, roughness: 0.95 }),
      wainscot: new THREE.MeshStandardMaterial({ color: PALETTE.wainscot, roughness: 0.8 }),
      trim: new THREE.MeshStandardMaterial({ color: PALETTE.trim, roughness: 0.45 }),
      glass: new THREE.MeshStandardMaterial({
        color: 0xeaf6ff,
        roughness: 0.03,
        metalness: 0,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      }),
    };
    this.#buildFloor();
    this.#buildWalls();
    this.#buildCeiling();
    this.#buildLedStrips();
    this.#buildSign();
    this.city = new CityOutside();
    this.group.add(this.city.group);
    // 움직이지 않는 부품 천여 개를 머티리얼마다 하나로 합친다 (그리기 호출 줄이기, #145). 달리는 차는 그대로
    const cars = [...this.city.traffic, ...this.city.loop.cars].map(({ car }) => car);
    mergeStatic(this.group, { keep: cars });
  }

  /** 매 프레임: 창밖 차가 달린다 */
  update(dt) {
    this.city.update(dt);
  }

  #buildFloor() {
    // 살짝 윤이 나는 타일 바닥 (환경 반사가 은은하게 비친다)
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOM.width, ROOM.depth),
      new THREE.MeshStandardMaterial({ map: createCheckerTexture(), roughness: 0.32, metalness: 0.02 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.001;
    floor.receiveShadow = true;
    this.group.add(floor);
  }

  /**
   * 벽 하나 = 크림색 벽면(창·문 자리를 뚫음) + 창 사이사이의 민트 판벽·몰딩 + 창(틀·유리).
   * 벽 안쪽 면이 +Z를 보도록 만들어 돌려 놓는다.
   */
  #wall({ length, windows, door }) {
    const wall = new THREE.Group();
    const half = length / 2;

    const shape = new THREE.Shape();
    shape.moveTo(-half, 0);
    shape.lineTo(half, 0);
    shape.lineTo(half, ROOM.height);
    shape.lineTo(-half, ROOM.height);
    shape.closePath();
    const rectHole = (x0, y0, x1, y1) => {
      const hole = new THREE.Path();
      hole.moveTo(x0, y0);
      hole.lineTo(x0, y1);
      hole.lineTo(x1, y1);
      hole.lineTo(x1, y0);
      hole.closePath();
      return hole;
    };
    // 뚫린 자리(창틀 바깥 끝까지)는 판벽·몰딩이 지나가지 않는다
    const openings = windows.map((x) => {
      shape.holes.push(rectHole(x - WINDOW.width / 2, WINDOW.bottom, x + WINDOW.width / 2, WINDOW.top));
      return [x - WINDOW.width / 2 - FRAME, x + WINDOW.width / 2 + FRAME];
    });
    if (door) {
      shape.holes.push(rectHole(-DOOR.width / 2, 0.001, DOOR.width / 2, DOOR.height));
      openings.push([-DOOR.width / 2 - FRAME, DOOR.width / 2 + FRAME]);
    }
    const face = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.materials.wall);
    face.receiveShadow = true;
    wall.add(face);

    // 창 사이 벽 조각마다 민트 판벽 + 몰딩 + 걸레받이
    openings.sort((p, q) => p[0] - q[0]);
    let from = -half;
    for (const [x0, x1] of [...openings, [half, half]]) {
      if (x0 - from > 0.05) {
        const w = x0 - from;
        const cx = (from + x0) / 2;
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, WAINSCOT_HEIGHT), this.materials.wainscot);
        panel.position.set(cx, WAINSCOT_HEIGHT / 2, 0.002);
        panel.receiveShadow = true;
        const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.04), this.materials.trim);
        rail.position.set(cx, WAINSCOT_HEIGHT, 0.02);
        const skirting = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.03), this.materials.trim);
        skirting.position.set(cx, 0.06, 0.015);
        wall.add(panel, rail, skirting);
      }
      from = Math.max(from, x1);
    }

    if (door) wall.add(this.#door());
    windows.forEach((x) => {
      const win = this.#window();
      win.position.set(x, WINDOW.y, 0);
      wall.add(win);
    });
    return wall;
  }

  /** 통창: 구멍 둘레를 덮는 흰 창틀 + 가운데 세로 창살 + 위쪽 채광창 가로살 + 얇게 비치는 유리 */
  #window() {
    const { width: w, height: h } = WINDOW;
    const win = new THREE.Group();
    const bar = (bw, bh, x, y, d = 0.14) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, d), this.materials.trim);
      m.position.set(x, y, 0);
      m.castShadow = true;
      win.add(m);
    };
    bar(w + FRAME * 2, FRAME, 0, h / 2 + FRAME / 2);
    bar(w + FRAME * 2, FRAME, 0, -h / 2 - FRAME / 2 + 0.02); // 아래 틀 (바닥 쪽 문턱)
    bar(FRAME, h, -w / 2 - FRAME / 2, 0);
    bar(FRAME, h, w / 2 + FRAME / 2, 0);
    bar(0.05, h, 0, 0, 0.07); // 가운데 세로 창살
    bar(w, 0.05, 0, h / 2 - 0.55, 0.07); // 채광창 가로살 (천장 쪽)

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.materials.glass);
    glass.renderOrder = 2;
    win.add(glass);
    return win;
  }

  /** 앞벽 가운데 유리 출입문 (양쪽 문짝 + 손잡이) */
  #door() {
    const door = new THREE.Group();
    const { width: w, height: h } = DOOR;
    const bar = (bw, bh, x, y) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.12), this.materials.trim);
      m.position.set(x, y, 0);
      door.add(m);
    };
    bar(w + FRAME * 2, FRAME, 0, h + FRAME / 2);
    bar(FRAME, h, -w / 2 - FRAME / 2, h / 2);
    bar(FRAME, h, w / 2 + FRAME / 2, h / 2);
    bar(0.06, h, 0, h / 2);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.materials.glass);
    glass.position.y = h / 2;
    glass.renderOrder = 2;
    door.add(glass);
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.3, metalness: 0.7 });
    for (const sx of [-1, 1]) {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 10), handleMat);
      handle.position.set(sx * 0.12, 1.1, 0.07);
      door.add(handle);
    }
    return door;
  }

  #buildWalls() {
    const back = this.#wall(WALLS.back);
    back.position.z = -ROOM.depth / 2;

    const front = this.#wall(WALLS.front);
    front.rotation.y = Math.PI;
    front.position.z = ROOM.depth / 2;

    const left = this.#wall(WALLS.left);
    left.rotation.y = Math.PI / 2;
    left.position.x = -ROOM.width / 2;

    const right = this.#wall(WALLS.right);
    right.rotation.y = -Math.PI / 2;
    right.position.x = ROOM.width / 2;

    this.group.add(back, front, left, right);
  }

  #buildCeiling() {
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOM.width, ROOM.depth),
      new THREE.MeshStandardMaterial({ color: PALETTE.ceiling, roughness: 1 }),
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = ROOM.height;
    this.group.add(ceiling);

    // 천장 매립 조명 (둥근 판)
    const panelMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
    const panelGeo = new THREE.CircleGeometry(0.22, 24);
    for (const x of [-3.6, -1.2, 1.2, 3.6]) {
      for (const z of [-2.8, 0, 2.8]) {
        const p = new THREE.Mesh(panelGeo, panelMat);
        p.rotation.x = Math.PI / 2;
        p.position.set(x, ROOM.height - 0.005, z);
        this.group.add(p);
      }
    }
  }

  /** 천장 가장자리에 은은하게 빛나는 파스텔 조명 띠 */
  #buildLedStrips() {
    // 통창이 바닥 가까이까지 내려와서 걸레받이 조명 띠는 없앴다
    const strips = [{ color: PALETTE.ledTop, y: ROOM.height - 0.06 }];
    strips.forEach(({ color, y }) => {
      const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 });
      const back = new THREE.Mesh(new THREE.BoxGeometry(ROOM.width, 0.035, 0.035), material);
      back.position.set(0, y, -ROOM.depth / 2 + 0.05);
      const left = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, ROOM.depth), material);
      left.position.set(-ROOM.width / 2 + 0.05, y, 0);
      const right = left.clone();
      right.position.x = ROOM.width / 2 - 0.05;
      this.group.add(back, left, right);
    });
  }

  /** 뒷벽 가운데 간판: 흰 테두리를 두른 연분홍 판에 흰 글씨 */
  #buildSign() {
    const z = -ROOM.depth / 2;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.95, 0.06),
      new THREE.MeshStandardMaterial({ color: PALETTE.trim, roughness: 0.5 }),
    );
    board.position.set(0, 3.0, z + 0.03);
    board.castShadow = true;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.8),
      new THREE.MeshBasicMaterial({
        map: createTextTexture('PPoBBo ARCADE', { color: '#ffffff', glow: '#e48fb3', bg: '#f5bfd3' }),
        toneMapped: false,
      }),
    );
    sign.position.set(0, 3.0, z + 0.065);
    this.group.add(board, sign);
  }
}
