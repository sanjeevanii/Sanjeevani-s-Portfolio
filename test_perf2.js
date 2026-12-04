const THREE = require('three');
const vShape = new THREE.Shape();
vShape.moveTo(0, 24.2);
vShape.bezierCurveTo(2.2, 24.2, 3.8, 23.5, 5.2, 21.6);
vShape.bezierCurveTo(7.8, 18.0, 8.6, 14.5, 8.0, 11.0);
vShape.bezierCurveTo(7.5, 8.5,  5.6, 6.6,  3.6, 6.2);
vShape.bezierCurveTo(2.8, 4.8,  2.6, 2.4,  3.0, -0.4);
vShape.bezierCurveTo(3.4, -2.8, 3.0, -5.6, 4.4, -7.0);
vShape.bezierCurveTo(6.8, -7.6, 10.2,-10.0,11.2,-15.0);
vShape.bezierCurveTo(12.4,-20.0,10.6,-24.4, 7.6,-26.2);
vShape.bezierCurveTo(5.0, -27.6, 2.4,-28.0, 0.0,-28.0);
vShape.bezierCurveTo(-2.4,-28.0,-5.0,-27.6,-7.6,-26.2);
vShape.bezierCurveTo(-10.6,-24.4,-12.4,-20.0,-11.2,-15.0);
vShape.bezierCurveTo(-10.2,-10.0,-6.8,-7.6,-4.4,-7.0);
vShape.bezierCurveTo(-3.0,-5.6,-3.4,-2.8,-3.0,-0.4);
vShape.bezierCurveTo(-2.6, 2.4,-2.8, 4.8,-3.6, 6.2);
vShape.bezierCurveTo(-5.6, 6.6,-7.5, 8.5,-8.0,11.0);
vShape.bezierCurveTo(-8.6,14.5,-7.8,18.0,-5.2,21.6);
vShape.bezierCurveTo(-3.8,23.5,-2.2,24.2, 0, 24.2);
const outlinePts = vShape.getPoints(220);
const violinPts  = [];
for (let d = -2.4; d <= 2.4; d += 0.4) {
  for (const p of outlinePts) violinPts.push(new THREE.Vector3(p.x, p.y, d));
}
for (let row = -27; row <= 24; row += 0.9) {
  for (let col = -12; col <= 12; col += 1.8) {
    if (Math.abs(col) < 11 && row > -27.5 && row < 24.0) {
      violinPts.push(new THREE.Vector3(col, row, 0));
    }
  }
}
for (const sx of [-1.05, -0.35, 0.35, 1.05]) {
  for (let y = -16.6; y <= 24; y += 0.5) violinPts.push(new THREE.Vector3(sx, y, 2.4));
}
console.log("violinPts length:", violinPts.length);
const N = Math.min(violinPts.length * 2, 36000);
console.log("N:", N);
