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
    position: [-1.8, 0, -1.3],
    modelUrl: null, // 예: '/models/claw-machine-bear.glb'
  },
  {
    id: 'bunny',
    name: '치이카와 겨울 시리즈',
    price: 100,
    color: 0xa9d8ee, // 파스텔 하늘
    accent: 0xf7c1d4, // 파스텔 분홍
    position: [-0.6, 0, -1.3],
    modelUrl: null, // 예: '/models/claw-machine-bunny.glb'
  },
  {
    id: 'armor',
    name: '갑옷씨 시리즈',
    price: 100,
    color: 0xc8c6ef, // 파스텔 라벤더
    accent: 0xfff0a6, // 파스텔 노랑
    position: [0.6, 0, -1.3],
    modelUrl: null,
  },
  {
    id: 'mermaid',
    name: '인어 시리즈',
    price: 100,
    color: 0xf7bcb8, // 파스텔 코랄
    accent: 0xbfe8d8, // 파스텔 민트
    position: [1.8, 0, -1.3],
    poster: { flank: 'mermaid-small' }, // 기계 안 포스터: 아기 인어가 세이렌 양옆에 한 마리씩
    modelUrl: null,
  },
];

export const getMachine = (id) => MACHINES.find((m) => m.id === id);
