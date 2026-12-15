import * as THREE from 'three';

/** 오락실 전체 조명: 창으로 들어오는 듯한 밝은 환경광 + 그림자용 주광 + 파스텔 포인트 라이트 */
export function setupLighting(scene) {
  const hemi = new THREE.HemisphereLight(0xfff8f4, 0xe6dcef, 1.05);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff6ec, 1.6);
  key.position.set(3, 6, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -6;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 20;
  key.shadow.bias = -0.0005;
  scene.add(key);

  const neonPink = new THREE.PointLight(0xffc4d8, 3, 8, 2);
  neonPink.position.set(-3.5, 2.6, -2);
  scene.add(neonPink);

  const neonCyan = new THREE.PointLight(0xbfe3ff, 3, 8, 2);
  neonCyan.position.set(3.5, 2.6, -2);
  scene.add(neonCyan);

  return { hemi, key, neonPink, neonCyan };
}
