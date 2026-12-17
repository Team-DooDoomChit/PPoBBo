import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 움직이지 않는 메시를 머티리얼마다 하나로 합친다 (#145).
 * 오락실 방·창밖 거리는 작은 부품 천여 개라 그리기 호출이 많지만, 대부분 머티리얼을 같이 쓰므로
 * 머티리얼·그림자 설정이 같은 것끼리 합치면 그리기 호출이 머티리얼 수 정도로 준다.
 *
 * 합치지 않는 것: keep에 든 물체와 그 자식(움직이는 차 등), InstancedMesh, 반투명(그리는 순서가 바뀌면 안 됨),
 * 여러 머티리얼을 쓰는 메시, 모프·스킨 메시.
 *
 * @param {THREE.Object3D} root
 * @param {{ keep?: Iterable<THREE.Object3D> }} [options]
 * @returns {{ before: number, after: number }} 합치기 전후 메시 수 (합친 것만 센다)
 */
export function mergeStatic(root, { keep = [] } = {}) {
  const skip = new Set(keep);
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const buckets = new Map(); // 키 → { material, castShadow, receiveShadow, meshes }
  const visit = (obj) => {
    if (skip.has(obj) || !obj.visible) return;
    if (canMerge(obj)) {
      const key = [obj.material.uuid, obj.castShadow, obj.receiveShadow, signature(obj.geometry)].join('|');
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, (bucket = { material: obj.material, castShadow: obj.castShadow, receiveShadow: obj.receiveShadow, meshes: [] }));
      bucket.meshes.push(obj);
    }
    for (const child of obj.children) visit(child);
  };
  visit(root);

  let before = 0;
  let after = 0;
  for (const { material, castShadow, receiveShadow, meshes } of buckets.values()) {
    if (meshes.length < 2) continue;
    const merged = mergeGeometries(
      meshes.map((mesh) => mesh.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld))),
    );
    if (!merged) continue; // 속성이 맞지 않으면 그대로 둔다
    for (const mesh of meshes) {
      // 자식이 있으면(합치지 않는 부품이 매달려 있으면) 빈 물체로 남겨 둔다
      if (mesh.children.length) {
        const holder = new THREE.Object3D();
        holder.position.copy(mesh.position);
        holder.quaternion.copy(mesh.quaternion);
        holder.scale.copy(mesh.scale);
        holder.add(...mesh.children);
        mesh.parent.add(holder);
      }
      mesh.parent.remove(mesh);
    }
    const out = new THREE.Mesh(merged, material);
    out.name = `merged:${material.name || material.type}`;
    out.castShadow = castShadow;
    out.receiveShadow = receiveShadow;
    root.add(out);
    before += meshes.length;
    after += 1;
  }
  return { before, after };
}

function canMerge(obj) {
  return (
    obj.isMesh &&
    !obj.isInstancedMesh &&
    !obj.isSkinnedMesh &&
    !Array.isArray(obj.material) &&
    !obj.material.transparent &&
    !obj.morphTargetInfluences &&
    !obj.geometry.morphAttributes?.position
  );
}

/** 합칠 수 있는 지오메트리끼리 같은 키 (속성 종류·인덱스 유무가 같아야 mergeGeometries가 된다) */
function signature(geometry) {
  const attrs = Object.keys(geometry.attributes).sort().map((name) => `${name}${geometry.attributes[name].itemSize}`);
  return `${attrs.join(',')}${geometry.index ? ':i' : ''}`;
}
