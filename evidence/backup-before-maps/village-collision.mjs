const width = 1672;
const height = 941;
const footRadius = 7;
const obstacles = [
  [686,180,982,422], // 회관과 계단
  [727,478,853,587], // 우물
  [863,463,937,546], // 광장 종
  [123,544,428,739], // 대장간
  [112,733,586,768], // 작업장 남쪽 울타리
  [552,685,586,768],
  [1075,624,1320,728], // 공동 텃밭
  [1048,724,1320,773],
  [1360,587,1625,767], // 축사
  [1479,550,1608,621],
  [0,269,69,795], // 서쪽 물길
  [1602,489,1672,838], // 동쪽 물길
  [0,810,773,941], [870,810,1672,941], // 남쪽 물길과 다리 양쪽
  [0,0,646,274], [1007,0,1672,274], // 마을 북쪽 절벽
];
for (const x of [86,195,303,407,516,1051,1159,1267,1373,1480]) {
  obstacles.push([x,300,x+103,425]); // 주택
  obstacles.push([x-13,426,x+31,474],[x+47,426,x+108,474]); // 정원과 앞문 통로
}

function isWalkable(x, y) {
  const px = x * width / 100;
  const py = y * height / 100;
  return px >= footRadius && px <= width-footRadius &&
    py >= footRadius && py <= height-footRadius &&
    obstacles.every(([left,top,right,bottom]) =>
      px+footRadius <= left || px-footRadius >= right ||
      py+footRadius <= top || py-footRadius >= bottom);
}

export function moveInVillage(x, y, dx, dy) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx*width/100,dy*height/100)/4));
  for (let i=0; i<steps; i++) {
    const nextX=x+dx/steps;
    const nextY=y+dy/steps;
    if(isWalkable(nextX,y)) x=nextX;
    if(isWalkable(x,nextY)) y=nextY;
  }
  return {x,y};
}

