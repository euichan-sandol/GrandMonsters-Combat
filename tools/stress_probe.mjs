// stress_test.mjs 가 서버에 --import 로 끼워 넣는 계측기. 게임 코드는 건드리지 않고 1초마다 부모에게 알린다.
const TICK = 30;          // 서버 게임 틱과 같은 주기
let last = performance.now(), sum = 0, max = 0, n = 0, cpu = process.cpuUsage(), at = last;
setInterval(() => {
  const now = performance.now(), late = Math.max(0, now - last - TICK);
  last = now; sum += late; n++; if (late > max) max = late;
}, TICK).unref();
setInterval(() => {
  const used = process.cpuUsage(cpu), now = performance.now();
  process.send?.({ avg: n ? sum / n : 0, max, n, rss: process.memoryUsage.rss(), cpu: (used.user + used.system) / 1000 / (now - at) });
  sum = max = n = 0; cpu = process.cpuUsage(); at = now;
}, 1000).unref();
