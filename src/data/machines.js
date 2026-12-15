/**
 * 오락실에 배치되는 인형뽑기 기계 목록.
 * modelUrl에 public/models 의 .glb 경로를 지정하면 외형(캐비닛)을 해당 모델로 교체한다.
 * (null 이면 절차적 모델 사용)
 */
export const MACHINES = [
  {
    id: 'bear',
    name: '인어섬 시리즈',
    price: 100,
    color: 0xf4b6cf, // 파스텔 분홍
    accent: 0xffe2a6, // 파스텔 노랑
    position: [-0.9, 0, -1.3],
    modelUrl: null, // 예: '/models/claw-machine-bear.glb'
  },
  {
    id: 'bunny',
    name: '치이카와 겨울 시리즈',
    price: 100,
    color: 0xa9d8ee, // 파스텔 하늘
    accent: 0xf7c1d4, // 파스텔 분홍
    position: [0.9, 0, -1.3],
    modelUrl: null, // 예: '/models/claw-machine-bunny.glb'
  },
];

export const getMachine = (id) => MACHINES.find((m) => m.id === id);
