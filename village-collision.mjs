// 마을 이동 충돌은 maps.mjs 의 배치 데이터를 쓴다.
import { moveInZone } from './maps.mjs';
export const moveInVillage = (x, y, dx, dy) => moveInZone('village', x, y, dx, dy);
