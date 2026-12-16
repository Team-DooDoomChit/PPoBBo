import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// 좌우로 돌릴 수 있는 범위: 정면 기준 ±90° (모두 180°). 뒤쪽(입구 쪽)은 보이지 않는다
export const VIEW_HALF_ANGLE = Math.PI / 2;
const MAX_PIXEL_RATIO = 1.5;

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Renderer / Scene / Camera / 렌더 루프를 관리한다.
 * 다른 모듈은 onUpdate(dt)로 매 프레임 갱신 로직을 등록한다.
 */
export class SceneManager {
  #updaters = new Set();
  #cameraTween = null;
  #lastTime = 0;

  constructor(canvas) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    // 고해상도 화면에서도 1.5배까지만 그린다 (2배와 화질 차이는 거의 없고 GPU 부하는 크게 준다, #145)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdfe9f1);
    // 창밖 먼 건물이 뿌옇게 흐려지는 대기 원근 (실내는 25m 안이라 영향 없음)
    this.scene.fog = new THREE.Fog(0xdfe9f1, 30, 170);
    // 은은한 실내 환경 반사 (기계 유리·금속·광택 바닥이 사실적으로 보이게)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.25;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 400);
    this.camera.position.set(0, 2.2, 5.5);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.target.set(0, 1.2, 0);
    this.setControlLimits({ minDistance: 2, maxDistance: 8 });

    // 사용자가 마우스/터치로 카메라를 돌리는 중인지 (헤드룩 등 자동 회전을 잠시 멈추는 데 사용)
    this.isUserControlling = false;
    this.controls.addEventListener('start', () => (this.isUserControlling = true));
    this.controls.addEventListener('end', () => (this.isUserControlling = false));

    window.addEventListener('resize', () => this.#onResize());
  }

  /**
   * 현재 카메라 위치에서 target 기준으로 상대 회전한다 (거리·사용자 시점 유지).
   * OrbitControls의 각도 제한을 그대로 지킨다.
   * @param {number} deltaAzimuth + 이면 카메라가 오른쪽으로 이동
   * @param {number} deltaPolar + 이면 카메라가 아래로 이동
   */
  orbitBy(deltaAzimuth, deltaPolar) {
    const { target, minAzimuthAngle, maxAzimuthAngle, minPolarAngle, maxPolarAngle } = this.controls;
    const offset = this.camera.position.clone().sub(target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta = THREE.MathUtils.clamp(spherical.theta + deltaAzimuth, minAzimuthAngle, maxAzimuthAngle);
    spherical.phi = THREE.MathUtils.clamp(spherical.phi + deltaPolar, minPolarAngle, maxPolarAngle);
    this.camera.position.copy(target).add(offset.setFromSpherical(spherical));
    this.camera.lookAt(target);
  }

  /** 매 프레임 호출될 함수 등록. 반환값을 호출하면 해제된다. */
  onUpdate(fn) {
    this.#updaters.add(fn);
    return () => this.#updaters.delete(fn);
  }

  setControlLimits({
    minDistance = 2,
    maxDistance = 8,
    minPolarAngle = 0.2,
    maxPolarAngle = Math.PI / 2 - 0.05,
    minAzimuthAngle = -VIEW_HALF_ANGLE,
    maxAzimuthAngle = VIEW_HALF_ANGLE,
  } = {}) {
    Object.assign(this.controls, {
      minDistance,
      maxDistance,
      minPolarAngle,
      maxPolarAngle,
      minAzimuthAngle,
      maxAzimuthAngle,
    });
  }

  get isCameraMoving() {
    return this.#cameraTween !== null;
  }

  /** 카메라를 부드럽게 이동시킨다. 이동 중에는 OrbitControls 입력을 막는다. */
  moveCamera(position, target, duration = 1.2) {
    return new Promise((resolve) => {
      // 이동 중에 새 이동이 들어오면 이전 이동은 중단된 것으로 보고 끝낸다 (await가 영원히 대기하지 않도록)
      this.#cameraTween?.resolve();
      this.#cameraTween = {
        fromPos: this.camera.position.clone(),
        fromTarget: this.controls.target.clone(),
        toPos: position.clone(),
        toTarget: target.clone(),
        elapsed: 0,
        duration,
        resolve,
      };
      this.controls.enabled = false;
    });
  }

  start() {
    this.#lastTime = performance.now();
    this.renderer.setAnimationLoop((time) => {
      const dt = Math.min((time - this.#lastTime) / 1000, 0.1);
      this.#lastTime = time;

      this.#updateCameraTween(dt);
      this.#updaters.forEach((fn) => fn(dt, time / 1000));
      if (this.controls.enabled) this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  }

  #updateCameraTween(dt) {
    const tween = this.#cameraTween;
    if (!tween) return;

    tween.elapsed += dt;
    const t = easeInOutCubic(Math.min(tween.elapsed / tween.duration, 1));
    this.camera.position.lerpVectors(tween.fromPos, tween.toPos, t);
    this.controls.target.lerpVectors(tween.fromTarget, tween.toTarget, t);
    this.camera.lookAt(this.controls.target);

    if (t >= 1) {
      this.#cameraTween = null;
      this.controls.enabled = true;
      this.controls.update();
      tween.resolve();
    }
  }

  #onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}
