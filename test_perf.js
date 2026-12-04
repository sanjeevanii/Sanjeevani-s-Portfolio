// basic benchmark
const start = Date.now();
let N = 36000;
let chladniPts = [];
function chladni(x, y) {
  return Math.sin(5 * Math.PI * x) * Math.sin(4 * Math.PI * y)
       - Math.sin(4 * Math.PI * x) * Math.sin(5 * Math.PI * y);
}
for (let i = 0; i < N; i++) {
  let cx, cy, tries = 0;
  do {
    cx = (Math.random() - 0.5) * 2;
    cy = (Math.random() - 0.5) * 2;
    tries++;
  } while (Math.abs(chladni(cx, cy)) > 0.05 && tries < 50);
  chladniPts.push({x: cx * 44, y: cy * 56, z: (Math.random() - 0.5) * 22});
}
console.log("chladniPts built in", Date.now() - start, "ms");
