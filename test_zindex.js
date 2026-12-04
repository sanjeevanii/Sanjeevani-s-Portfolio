import puppeteer from 'puppeteer';

(async () => {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  await page.goto('http://localhost:5174/');
  
  // Get element covering the Bloch sphere button
  const rect = await page.evaluate(() => {
    const btn = document.querySelector('.gate-x');
    if (!btn) return 'no btn';
    const r = btn.getBoundingClientRect();
    const el = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
    return el ? el.className : 'none';
  });
  console.log('Element covering gate-x:', rect);
  
  const hudRect = await page.evaluate(() => {
    const el = document.querySelector('.global-mute-hud');
    if (!el) return 'no hud';
    return el.getBoundingClientRect();
  });
  console.log('HUD rect:', hudRect);
  
  await browser.close();
})();
