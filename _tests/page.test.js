'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const EMAIL = 'support@sigilscience.com';
const DESKTOP = { viewport: { width: 1280, height: 720 } };
const PHONE = { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const LONG = 15000;   // a busy machine draws very few frames
const DRAWN = 20;   // colors on a canvas with its dials; a blank one has 1, and the bare background of the day scene has 6
const AT = {
  hero: '0',
  day: "top('scheduling') + h * 0.9",
  turn: "top('workflow') + h * 0.35",
  year: "top('compliance') + h * 0.4",
  decade: "top('record') + h * 0.4",
  yours: "top('contact')"
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

// Playwright is installed globally, so that the repo stays free of packages.
function findWebKit() {
  try {
    const root = execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const { webkit } = require(path.join(root, 'playwright'));
    if (!fs.existsSync(webkit.executablePath())) return { skip: 'Playwright has no WebKit: run "playwright install webkit"' };
    return { webkit, skip: false };
  } catch {
    return { skip: 'Playwright is not installed: run "npm install -g playwright"' };
  }
}
const { webkit, skip } = findWebKit();
if (skip) test('the page tests need WebKit', () => assert.fail(skip));      // a skipped suite alone still counts as a pass

function serve() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    fs.readFile(file.startsWith(ROOT + path.sep) ? file : '', (error, body) => {
      res.writeHead(error ? 404 : 200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(error ? '' : body);
    });
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

/* Waits until the page has stopped moving: several frames with the same scroll position and inline styles. */
const settle = (page) => page.evaluate(() => new Promise((done) => {
  let last = '', same = 0, frames = 0;
  (function frame() {
    const now = scrollY + [...document.querySelectorAll('[style]')].map((n) => n.getAttribute('style')).join();
    same = now === last && !document.getAnimations().some((a) => a.playState === 'running') ? same + 1 : 0;
    last = now;
    if (same >= 8 || ++frames > 600) done(); else requestAnimationFrame(frame);
  })();
}));

async function go(page, where) {
  await page.evaluate((expression) => {
    const h = innerHeight, top = (id) => document.getElementById(id).offsetTop;
    scrollTo({ top: eval(expression), behavior: 'instant' });
  }, where);
  await settle(page);
}

const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: LONG });
const text = (page, selector) => page.locator(selector).first().evaluate((n) => n.textContent.trim());
const readouts = (page) => page.evaluate(() => ['r-last', 'r-over', 'r-late'].map((id) => document.getElementById(id).textContent).join(' / '));
const patients = (page) => page.evaluate(() => [...document.querySelectorAll('.piece')].map((n) => n.getAttribute('aria-label')).sort());
const focused = (page) => page.evaluate(() => document.activeElement.getAttribute('aria-label'));
const tipShown = (page) => page.evaluate(() => document.querySelector('.tip').classList.contains('show'));
const counts = (page) => page.evaluate(() => [document.getElementById('v-rooms').textContent, document.getElementById('v-cases').textContent]);
const center = async (page, selector) => {
  const box = await page.locator(selector).first().boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/* How many different colors the dials' canvas shows with everything else hidden. A screenshot, because a WebGL canvas reads back empty between frames. */
async function colors(page) {
  const hide = await page.addStyleTag({ content: 'body > :not(#stage) { opacity: 0 !important; }' });
  const shot = (await page.screenshot()).toString('base64');
  await hide.evaluate((n) => n.remove());
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const g = canvas.getContext('2d');
    g.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = g.getImageData(0, 0, canvas.width, canvas.height).data, seen = new Set();
    for (let i = 0; i < pixels.length; i += 4) seen.add((pixels[i] >> 4) << 8 | (pixels[i + 1] >> 4) << 4 | pixels[i + 2] >> 4);
    return seen.size;
  }, shot);
}

/* The contrast of every line of page text with what is behind it, and what it needs: [ratio, 4.5 or 3, words]. */
async function contrasts(page) {
  const lines = await page.evaluate(() => {
    const found = [], walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT), range = document.createRange();
    while (walk.nextNode()) {
      const node = walk.currentNode, parent = node.parentElement;
      if (!node.data.trim() || parent.closest('.unseen, .tip, svg')) continue;
      range.selectNodeContents(node);
      const style = getComputedStyle(parent);
      let opacity = 1;
      for (let m = parent; m; m = m.parentElement) opacity *= Number(getComputedStyle(m).opacity);
      if (opacity < 0.9 || style.visibility === 'hidden') continue;
      for (const q of range.getClientRects()) {
        if (q.width < 4 || q.top < 0 || q.left < 0 || q.bottom > innerHeight || q.right > innerWidth) continue;
        const size = parseFloat(style.fontSize), large = size >= 24 || size >= 18.66 && Number(style.fontWeight) >= 700;
        found.push({ words: node.data.trim().slice(0, 40), color: style.color.match(/[\d.]+/g).slice(0, 3).map(Number), need: large ? 3 : 4.5, box: [q.left, q.top, q.width, q.height] });
      }
    }
    return found;
  });
  const hide = await page.addStyleTag({ content: 'body * { color: transparent !important; text-decoration-color: transparent !important; transition: none !important; }' });
  const shot = (await page.screenshot()).toString('base64');
  await hide.evaluate((n) => n.remove());
  return page.evaluate(async ([data, lines]) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    const g = canvas.getContext('2d');
    g.drawImage(image, 0, 0, canvas.width, canvas.height);
    const light = (c) => c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    return lines.map(({ words, color, need, box: [x, y, w, h] }) => {
      const ratios = [];
      for (let i = 0; i < 12; i++) {
        for (let j = 0; j < 4; j++) {
          const pixel = g.getImageData(x + w * (i + 0.5) / 12, y + h * (0.28 + 0.15 * j), 1, 1).data;
          const [a, b] = [light(color), light([...pixel].slice(0, 3))];
          ratios.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
        }
      }
      return [ratios.sort((a, b) => a - b)[4], need, words];      // the worst tenth, so one stray pixel does not decide
    });
  }, [shot, lines]);
}

const painterOf = (page) => page.evaluate(() => (document.getElementById('stage').getContext('2d') ? 'flat' : 'WebGL'));

test.describe('the page in WebKit', { skip, concurrency: 3, timeout: 900000 }, () => {      // generous, for a busy machine
  let server, browser;
  test.before(async () => {
    server = await serve();
    browser = await webkit.launch({ headless: true });
  });
  test.after(async () => {
    if (browser) await browser.close();
    if (server) {
      server.closeAllConnections();
      server.close();
    }
  });

  /* A fresh page at a fixed moment. Fails the test afterwards if the page logged an error. */
  async function onPage({ startAt, ...options }, work, init) {
    const context = await browser.newContext(options);
    try {
      const origin = `http://127.0.0.1:${server.address().port}`, errors = [];
      await context.route('**/*', (route) => {
        const url = route.request().url();
        if (new URL(url).origin === origin) return route.continue();
        errors.push('Off-site request: ' + url);
        return route.abort();
      });
      const page = await context.newPage();
      if (startAt) await page.clock.install({ time: new Date(startAt) });
      page.setDefaultTimeout(LONG);
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      if (init) await page.addInitScript(init);
      const moment = startAt ? '' : '?at=2027-01-07T10:42';
      await page.goto(`${origin}/index.html${moment}`, { timeout: 40000 });
      if (options.javaScriptEnabled !== false) {
        await page.evaluate(() => document.fonts.ready.then(() => null));
        await settle(page);
      }
      await work(page);
      assert.deepStrictEqual(errors, [], 'errors on the page');
    } finally {
      await context.close();
    }
  }

  test.it('the board works from the keyboard, and Start over restores the day', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.day);
    const before = await patients(page), numbers = await readouts(page);
    await page.focus('.piece[tabindex="0"]');
    const first = await focused(page);
    await page.keyboard.press('ArrowRight');
    assert.notStrictEqual(await focused(page), first, 'arrow keys walk to the next patient');
    await page.keyboard.press('ArrowDown');
    const chosen = await focused(page);

    await page.keyboard.press('Enter');
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    assert.strictEqual(await focused(page), chosen, 'Escape keeps the focus');
    assert.deepStrictEqual(await patients(page), before, 'Escape puts a carried patient back');

    await page.keyboard.press('Enter');
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    const moved = await focused(page);
    assert.ok(moved, 'the focus stays on the patient that was put down');
    assert.notStrictEqual(moved, chosen, 'Enter puts a patient down somewhere new');
    assert.ok((await text(page, '#said')).length > 10, 'the board says what happened');

    await page.click('#reset');
    assert.deepStrictEqual(await patients(page), before);
    assert.strictEqual(await readouts(page), numbers);
  }));

  test.it('a screen reader can pick a patient up, and a plain click does not', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.day);
    const patient = '.piece[tabindex="0"]', held = () => page.locator('.piece.held').count();
    const at = await center(page, patient);
    await page.mouse.click(at.x, at.y);
    assert.strictEqual(await held(), 0, 'a mouse has to drag');
    for (const detail of [0, 1]) {   // most browsers send 0, and a screen reader in Firefox sends 1
      await page.$eval(patient, (node, detail) => {
        node.focus();
        node.dispatchEvent(new PointerEvent('click', { bubbles: true, detail, pointerType: '' }));
      }, detail);
      assert.strictEqual(await held(), 1, `a press with detail ${detail} picks the patient up`);
      assert.match(await text(page, '#said'), /^Picked up\./);
      await page.keyboard.press('Escape');
      assert.strictEqual(await held(), 0);
    }
  }));

  test.it('upsets make the day worse, re-planning helps, and Start over restores it', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.day);
    const before = await patients(page), numbers = await readouts(page);
    const pressed = () => page.$$eval('#upsets .chip', (chips) => chips.map((c) => c.getAttribute('aria-pressed') === 'true'));
    const overtime = async () => parseInt(await text(page, '#r-over'), 10);
    const planned = await overtime();
    for (const i of [1, 2, 3]) await page.click(`#upsets .chip:nth-child(${i})`);
    const upset = await readouts(page), late = await overtime();
    assert.ok(late > planned, `three upsets add overtime: ${planned} to ${late} minutes`);
    assert.deepStrictEqual(await pressed(), [true, true, true], 'used upsets show as pressed');

    await page.click('#replan');
    await until(page, (was) => ['r-last', 'r-over', 'r-late'].map((id) => document.getElementById(id).textContent).join(' / ') !== was, upset);
    await settle(page);
    assert.ok(await overtime() < late, `re-planning takes overtime off: ${late} to ${await overtime()} minutes`);

    await page.click('#reset');
    assert.deepStrictEqual(await patients(page), before);
    assert.strictEqual(await readouts(page), numbers);
    assert.deepStrictEqual(await pressed(), [false, false, false], 'the upsets can be used again');
  }));

  test.it('Start over in the middle of a re-plan puts every patient back where they were', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.day);
    const spots = () => page.$$eval('.piece', (nodes) => nodes.map((n) => n.dataset.id + ' ' + n.style.transform).sort());
    const before = await spots();
    for (const i of [1, 2, 3]) await page.click(`#upsets .chip:nth-child(${i})`);
    await settle(page);
    await page.evaluate(() => { document.getElementById('replan').click(); document.getElementById('reset').click(); });
    await settle(page);
    assert.deepStrictEqual(await spots(), before);
  }));

  test.it('the board says who is late, and why a patient cannot go sooner', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.day);
    const booked = await page.$$eval('.piece', (nodes) => nodes.map((n) => n.dataset.id));
    for (const label of await patients(page)) assert.match(label, /, (general anesthesia|nerve block|sedation)$/);
    await page.click('#upsets .chip:nth-child(1)');
    assert.ok((await patients(page)).some((label) => /, \d+ minutes late$/.test(label)), 'a late patient is called late');

    const surgeon = (await text(page, '#upsets .chip:nth-child(1)')).match(/^Dr\. \S+/)[0];
    await page.focus(`.piece[aria-label*="${surgeon}"]`);
    await page.keyboard.press('Enter');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
    assert.match(await text(page, '#said'), new RegExp(`^${surgeon} is not here before \\d`));
    await page.keyboard.press('Escape');
    assert.strictEqual(await text(page, '#said'), 'Put back.');

    // The added patient takes the tab stop with it when Start over removes it.
    await page.click('#upsets .chip:nth-child(3)');
    const added = await page.$$eval('.piece', (nodes, booked) => nodes.map((n) => n.dataset.id).find((id) => !booked.includes(id)), booked);
    const here = () => page.evaluate(() => document.activeElement.dataset.id);
    await page.focus('.piece[tabindex="0"]');
    for (let i = 0; i < 80 && await here() !== added; i++) {
      const was = await here();
      await page.keyboard.press('ArrowRight');
      if (await here() !== was) continue;      // the end of a room: down one, and back to its first patient
      await page.keyboard.press('ArrowDown');
      if (await here() === was) break;
      for (let last = ''; last !== await here();) { last = await here(); await page.keyboard.press('ArrowLeft'); }
      if (await here() === added) break;
    }
    assert.strictEqual(await here(), added, 'the arrow keys reach the added patient');
    await page.keyboard.press('Enter');
    const said = () => text(page, '#said');
    for (let i = 0; i < 120 && !/not ready/.test(await said()); i++) await page.keyboard.press('ArrowLeft');
    assert.match(await said(), /^That patient is not ready before \d/);
    await page.keyboard.press('Escape');
    await page.click('#reset');
    assert.strictEqual(await page.locator('.piece[tabindex="0"]').count(), 1, 'Tab still finds the board');
  }));

  test.it('a mouse shows a patient on hover and drags them to a new time', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.day);
    const selector = '.piece[aria-label^="Rotator"]';
    const at = await center(page, selector), before = await page.getAttribute(selector, 'aria-label');
    await page.mouse.move(at.x, at.y);
    assert.ok(await tipShown(page), 'hover shows the patient');
    await page.mouse.down();
    await page.mouse.move(at.x + 128, at.y, { steps: 8 });
    await page.mouse.up();
    assert.ok(!(await patients(page)).includes(before), 'the drag moved the patient');
  }));

  test.it('each snag at turnover gets its own answer', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.turn);
    const answers = new Set();
    for (const i of [1, 2, 3]) {
      await page.click(`#snags .chip:nth-child(${i})`);
      answers.add((await text(page, '#turn-title')) + ' ' + (await text(page, '#turn-said')));
    }
    assert.strictEqual(answers.size, 3);
  }));

  test.it('the year turns by keys, by dragging and by spinning', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.year);
    const day = () => page.getAttribute('#grip', 'aria-valuenow').then(Number);
    const reaches = (n) => until(page, (want) => document.getElementById('grip').getAttribute('aria-valuenow') === String(want), n);
    const start = await day();
    await page.focus('#grip');
    await page.keyboard.press('ArrowRight');
    await reaches(start + 1);
    for (let i = 0; i < 15; i++) await page.keyboard.press('PageUp');
    await reaches((start + 15 * 30) % 365 + 1);   // past the end of the year it comes round again

    const shown = await text(page, '#year-date');
    await page.mouse.move(640, 140);
    await page.mouse.down();
    await page.mouse.move(400, 140, { steps: 8 });
    await until(page, (was) => document.getElementById('year-date').textContent !== was, shown);
    await page.mouse.up();
    // The wheel coasts after a drag and announces where it stops. Let that happen first, or it passes for the spin's answer.
    const announced = () => until(page, () => document.getElementById('year-said').textContent !== '');
    await announced();

    await page.evaluate(() => { document.getElementById('year-said').textContent = ''; });
    await page.click('#spin');
    await announced();
    const date = await text(page, '#year-date'), said = await text(page, '#year-said');
    assert.ok(said.startsWith(date + '.'), `"${said}" announces ${date}`);
    // The date itself never says "closed": the announcement and the slider do.
    assert.doesNotMatch(said, /closed/, 'a spin lands on a day the center is open');
    assert.doesNotMatch(await page.getAttribute('#grip', 'aria-valuetext'), /closed/);
  }));

  test.it('the steppers count, stop at both ends and fill in the email', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.yours);
    const [fewerRooms, moreRooms, fewerCases, moreCases] = await page.$$('.stepper button');
    const times = (button, n) => button.evaluate((b, n) => { for (let i = 0; i < n; i++) b.click(); }, n);
    const before = await counts(page);
    await moreRooms.click();
    await fewerCases.click();
    const [rooms, cases] = await counts(page);
    assert.deepStrictEqual([Number(rooms), Number(cases)], [Number(before[0]) + 1, Number(before[1]) - 1]);
    const href = decodeURIComponent(await page.getAttribute('#send', 'href'));
    assert.strictEqual(href.split('?')[0], 'mailto:' + EMAIL);
    assert.ok(href.includes(rooms + ' operating room') && href.includes(cases + ' patient'), href);
    await times(fewerRooms, 30);
    await times(fewerCases, 70);
    assert.deepStrictEqual(await counts(page), ['1', '1']);
    await times(moreRooms, 30);
    await times(moreCases, 99);
    assert.deepStrictEqual(await counts(page), ['10', '60']);
  }));

  test.it('every menu link arrives with its text showing', () => onPage(DESKTOP, async (page) => {
    const parts = ['.desk', '#workflow .side', '.year-text', '.founder-intro', '#contact .side'];
    for (const [i, part] of parts.entries()) {
      await go(page, AT.hero);
      await page.click(`nav a:nth-child(${i + 1})`);
      await until(page, (selector) => {
        const node = document.querySelector(selector), box = node.getBoundingClientRect();
        return box.top < innerHeight && box.bottom > 0 && Number(getComputedStyle(node).opacity) > 0.95;
      }, part);
    }
  }));

  test.it('a phone can tap, scroll past and hold a patient, and tap an upset', () => onPage(PHONE, async (page) => {
    await go(page, AT.day);
    const selector = '.piece[aria-label^="Rotator"]';
    const at = await center(page, selector), piece = await page.$(selector);
    const label = () => piece.getAttribute('aria-label');
    const held = () => piece.evaluate((n) => n.classList.contains('held'));
    const finger = (events) => piece.evaluate((n, events) => {
      for (const [type, x, y] of events) {
        n.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', button: 0, buttons: 1, clientX: x, clientY: y }));
      }
    }, events);
    const before = await label();

    await page.touchscreen.tap(at.x, at.y);
    assert.ok(await tipShown(page), 'a tap shows the patient');

    // All at once, so that a slow machine cannot turn the swipe into a long press.
    await finger([['pointerdown', at.x, at.y], ['pointermove', at.x, at.y + 30], ['pointercancel', at.x, at.y + 30]]);
    await page.waitForTimeout(350);   // longer than a long press takes, to show that none follows
    assert.ok(!(await held()));
    assert.strictEqual(await label(), before, 'a swipe scrolls instead of moving a patient');

    await finger([['pointerdown', at.x, at.y]]);
    await until(page, (n) => n.classList.contains('held'), piece);
    await finger([1, 2, 3, 4, 5, 6].map((i) => ['pointermove', at.x, at.y + i * 9]).concat([['pointerup', at.x, at.y + 54]]));
    assert.notStrictEqual(await label(), before, 'a resting finger picks a patient up and moves them');

    await settle(page);
    await page.locator('#upsets .chip').first().tap();
    assert.strictEqual(await page.getAttribute('#upsets .chip', 'aria-pressed'), 'true');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing scrolls sideways');

    await page.setViewportSize({ width: 750, height: 342 });
    await until(page, () => innerWidth === 750);
    await settle(page);
    const lost = await page.$$eval('.piece', (nodes) => nodes.filter((n) => {
      const q = n.getBoundingClientRect();
      return q.width <= 1 || q.right < 0 || q.left > innerWidth || q.bottom < 0 || q.top > innerHeight;
    }).map((n) => n.getAttribute('aria-label')));
    assert.deepStrictEqual(lost, [], 'turned on its side, every patient is still on the screen');
  }));

  test.it('no text sits under the menu or runs off the screen, from a sideways phone to a large monitor', () => onPage(DESKTOP, async (page) => {
    const sizes = ['2560x1440', '1440x900', '1366x625', '1280x720', '960x600', '900x540', '844x390', '844x340', '667x375', '820x1106', '390x664'];
    const faults = [];
    for (const size of sizes) {
      const [width, height] = size.split('x').map(Number);
      await page.setViewportSize({ width, height });
      await until(page, ([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
      for (const scene of ['day', 'turn', 'year', 'decade']) {
        await go(page, AT[scene]);
        const { checked, bad } = await page.evaluate(() => {
          // The menu's lettering, not its bar: on upright phones the bar's padding overlaps a heading by design.
          const words = document.createRange();
          let menu = document.querySelector('.wordmark').getBoundingClientRect().bottom;
          for (const link of document.querySelectorAll('.bar nav a')) {
            words.selectNodeContents(link);
            menu = Math.max(menu, words.getBoundingClientRect().bottom);
          }
          const bad = [];
          let checked = 0;
          for (const n of document.querySelectorAll('main h1, main h2, main h3, main p, main button, main dl, main address, main li, .room')) {
            const q = n.getBoundingClientRect();
            if (!q.width || !q.height || n.closest('.founder') || n.classList.contains('unseen')) continue;
            let opacity = 1;
            for (let m = n; m && m.nodeType === 1; m = m.parentElement) {
              const s = getComputedStyle(m);
              opacity *= Number(s.opacity);
              if (s.visibility === 'hidden' || s.clipPath !== 'none') opacity = 0;
            }
            if (opacity < 0.5 || q.bottom < 0 || q.top > innerHeight) continue;
            checked++;
            // Rows of chips scroll sideways on purpose.
            const wide = (q.left < -1 || q.right > innerWidth + 1) && !n.closest('.upsets, .choices');
            if (q.top < menu - 1 || q.bottom > innerHeight + 1 || wide) {
              bad.push(`${n.id || n.className || n.tagName} [${[q.left, q.top, q.right, q.bottom].map(Math.round)}] menu ends at ${Math.round(menu)}`);
            }
          }
          return { checked, bad };
        });
        assert.ok(checked > 0, `${size} ${scene} has no text to check`);
        faults.push(...bad.map((b) => `${size} ${scene}: ${b}`));
      }
    }
    assert.deepStrictEqual(faults, []);
  }));

  test.it('Tab only lands on a control that is on the screen in a visible scene', () => onPage(DESKTOP, async (page) => {
    const stops = [], faults = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Alt+Tab');   // WebKit's plain Tab passes over links
      await settle(page);
      const stop = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return null;
        const q = a.getBoundingClientRect();
        let opacity = 1;
        for (let n = a; n && n.nodeType === 1; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
        return {
          name: a.id || a.getAttribute('aria-label') || a.textContent.trim(),
          seen: opacity >= 0.6 && getComputedStyle(a).visibility === 'visible' && q.width > 0 &&
            q.top >= -1 && q.bottom <= innerHeight + 1 && q.left >= -1 && q.right <= innerWidth + 1
        };
      });
      if (!stop) break;
      stops.push(stop.name);
      if (!stop.seen) faults.push(stop.name);
    }
    assert.deepStrictEqual(faults, []);
    for (const name of ['replan', 'reset', 'grip', 'spin', 'One more patient', 'Terms of Service']) assert.ok(stops.includes(name), `Tab reaches ${name}`);
  }));

  test.it('the first screen fits above the browser bar of a phone, with room for the seal', () => onPage(PHONE, async (page) => {
    for (const [width, height] of [[430, 776], [402, 714], [390, 664], [375, 635], [360, 640], [820, 1106]]) {
      await page.setViewportSize({ width, height });
      await until(page, ([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
      const { top, bottom, right } = await page.evaluate(() => {
        const words = document.createRange(), note = document.getElementById('now');
        words.selectNodeContents(note);
        const q = words.getBoundingClientRect();
        return { top: document.querySelector('.hero-text').getBoundingClientRect().top, bottom: q.bottom, right: q.right };
      });
      assert.ok(bottom <= height && right <= width, `${width}x${height}: the note ends at ${Math.round(right)}, ${Math.round(bottom)}`);
      assert.ok(top >= height * 0.42, `${width}x${height}: the words leave the seal only ${Math.round(top)}px`);
    }
  }));

  test.it('the browser can color its own bars like the scene', () => onPage(PHONE, async (page) => {
    const seen = {};
    for (const [scene, where] of Object.entries({ ...AT, founder: "top('founder')" })) {
      await go(page, where);
      const [body, theme] = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, document.querySelector('meta[name="theme-color"]').content]);
      assert.strictEqual(theme, body, scene);
      seen[scene] = body;
    }
    const { hero, day, turn, year, decade, yours, founder } = seen;
    assert.deepStrictEqual([year, decade, yours], [hero, hero, hero], 'the green scenes');
    assert.strictEqual(turn, day, 'the pale scenes');
    assert.strictEqual(new Set([hero, day, founder]).size, 3);
  }));

  test.it('every size says what the products are and that the patients are invented', () => onPage(DESKTOP, async (page) => {
    const homes = {
      scheduling: ['.desk .pitch', '.day-head .narrow', '.make'], workflow: ['.turn .pitch', '.make'], compliance: ['.year .pitch', '.make'],
      invented: ['.desk .pitch', '.day-head .narrow', '.make']
    };
    for (const [width, height] of [[1280, 720], [960, 600], [390, 664], [375, 553], [844, 390], [667, 325]]) {
      await page.setViewportSize({ width, height });
      await until(page, ([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
      const missing = await page.evaluate((homes) => Object.keys(homes).filter((topic) => !homes[topic].some((s) => document.querySelector(s).offsetHeight > 0)), homes);
      assert.deepStrictEqual(missing, [], `${width}x${height}`);
    }
  }));

  test.it('text stays readable against what is drawn behind it, wherever the mouse is', () => onPage(DESKTOP, async (page) => {
    const faults = [];
    for (const scene of ['hero', 'turn', 'year', 'decade', 'yours']) {
      await page.mouse.move(2, 700);
      await go(page, AT[scene]);
      for (const over of [null, 'h1, h2', 'p:not(.now)']) {
        if (over) {
          const spot = await page.evaluate(([scene, over]) => {
            const root = document.getElementById({ hero: 'top', turn: 'workflow', year: 'compliance', decade: 'record', yours: 'contact' }[scene]);
            const q = [...root.querySelectorAll(over)].find((n) => n.offsetHeight > 0).getBoundingClientRect();
            return { x: q.left + Math.min(q.width / 2, 200), y: q.top + q.height / 2 };
          }, [scene, over]);
          await page.mouse.move(spot.x, spot.y);
          await page.waitForTimeout(900);      // the lamp follows the mouse
        }
        for (const [ratio, need, words] of await contrasts(page)) if (ratio < need) faults.push(`${scene}, mouse over ${over}: ${ratio.toFixed(2)} "${words}"`);
      }
    }
    assert.deepStrictEqual(faults, []);
  }));

  test.it('the dial on the contact page leaves with its section', () => onPage(PHONE, async (page) => {
    await go(page, AT.yours);
    const there = await colors(page);
    await go(page, 'document.body.scrollHeight');
    const after = await colors(page);
    assert.ok(there >= DRAWN && after < there / 2, `${there} colors with the dial, ${after} once it has gone`);
  }));

  test.it('all three pages load both fonts without contacting another site', () => onPage(DESKTOP, async (page) => {
    assert.ok(await page.locator('#top h1').isVisible());
    assert.match(await text(page, '#now'), /in San Diego/, 'the script has run');
    assert.ok((await patients(page)).length > 0);
    for (const file of ['index.html', 'privacy.html', 'terms.html']) {
      if (file !== 'index.html') await page.goto(new URL(file, page.url()).href);
      const families = await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].filter(face => face.status === 'loaded').map(face => face.family.replace(/["']/g, '')).sort();
      });
      assert.deepStrictEqual(families, ['Commissioner', 'Faculty Glyphic'], file);
      assert.strictEqual(await page.locator('link[rel="preconnect"], link[rel="dns-prefetch"]').count(), 0, file);
    }
  }));

  test.it('all three pages identify the same site version', () => onPage(DESKTOP, async (page) => {
    const version = page.locator('head meta[name="version"]');
    assert.strictEqual(await version.count(), 1, 'index.html');
    const expected = await version.getAttribute('content');
    assert.match(expected, /^\d+\.\d+\.\d+$/);
    for (const file of ['privacy.html', 'terms.html']) {
      await page.goto(new URL(file, page.url()).href);
      assert.strictEqual(await version.count(), 1, file);
      assert.strictEqual(await version.getAttribute('content'), expected, file);
    }
  }));

  test.it('the footer links to both policies with a clean separator', () => onPage(DESKTOP, async (page) => {
    for (const file of ['index.html', 'privacy.html', 'terms.html']) {
      if (file !== 'index.html') await page.goto(new URL(file, page.url()).href);
      assert.strictEqual(await text(page, 'footer p:has(a)'), 'Privacy Policy · Terms of Service', file);
      assert.deepStrictEqual(await page.locator('footer a').evaluateAll(links => links.map(a => a.getAttribute('href'))),
        ['privacy.html', 'terms.html'], file);
    }
  }));

  test.it('all pages and organization metadata use the business email and omit phone numbers', () => onPage(DESKTOP, async (page) => {
    const organization = JSON.parse(await text(page, 'script[type="application/ld+json"]'));
    assert.strictEqual(organization.email, EMAIL);
    assert.ok(!('telephone' in organization));
    for (const file of ['index.html', 'privacy.html', 'terms.html']) {
      if (file !== 'index.html') await page.goto(new URL(file, page.url()).href);
      assert.strictEqual(await page.locator('a[href^="tel:"]').count(), 0, file);
      assert.doesNotMatch(await text(page, 'main'), /\b\d{3}[-. )]+\d{3}[-. ]+\d{4}\b/, file);
      const contacts = page.locator('a[href^="mailto:"]:not(#send)');
      assert.strictEqual(await contacts.count(), file === 'terms.html' ? 2 : 1, file);
      for (const contact of await contacts.all()) {
        assert.strictEqual(await contact.innerText(), EMAIL, file);
        assert.strictEqual(await contact.getAttribute('href'), 'mailto:' + EMAIL, file);
      }
    }
  }));

  test.it('both policies explain text opt-in and the privacy policy rules out marketing use by others', () => onPage(DESKTOP, async (page) => {
    for (const file of ['terms.html', 'privacy.html']) {
      await page.goto(new URL(file, page.url()).href);
      assert.strictEqual(await text(page, '.effective'), 'Effective Date: December 30, 2026', file);
      const body = await page.locator('main').innerText();
      assert.ok(body.includes('To opt in, provide your mobile number and explicitly agree to receive text notifications from Sigil Science. Providing your number alone does not enroll you.'), file);
      if (file === 'privacy.html') {
        assert.ok(body.includes('We do not share your mobile number or your consent to receive text messages with third parties or affiliates for marketing or promotional purposes.'));
      }
    }
  }));

  test.it('the privacy link in the terms works from a local folder', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(pathToFileURL(path.join(ROOT, 'terms.html')).href);
      assert.strictEqual(await page.locator('main a', { hasText: 'Privacy Policy' }).evaluate(a => a.href),
        pathToFileURL(path.join(ROOT, 'privacy.html')).href);
    } finally {
      await page.close();
    }
  });

  test.it('left open overnight, the page moves on to the next day, but not while it is in use', () => onPage({ ...DESKTOP, startAt: '2027-01-07T16:55:00-08:00' }, async (page) => {
    const day = () => text(page, '#weekday');
    assert.strictEqual(await day(), 'Thursday');
    for (let i = 0; i < 3; i++) {
      await page.clock.fastForward('09:00');
      await page.mouse.move(300 + i * 20, 300);
    }
    await page.clock.fastForward('00:30');
    assert.strictEqual(await day(), 'Thursday', 'closing time does not take the board away from somebody');
    await page.clock.fastForward('14:00:00');
    await until(page, () => document.getElementById('weekday').textContent === 'Friday');
  }));

  test.it('on paper the words are all there, in black', () => onPage(DESKTOP, async (page) => {
    await go(page, AT.year);      // some scenes have faded out by now
    await page.emulateMedia({ media: 'print' });
    const wanted = ['#top h1', '#day-title', '#day-text', '.desk .pitch', '#turn-title', '.turn .pitch', '#year-title', '.year .pitch', '#decade-title', '#founder-title', '#yours-title', 'address'];
    for (const selector of wanted) {
      const look = await page.locator(selector).evaluate((n) => {
        let opacity = 1;
        for (let m = n; m; m = m.parentElement) opacity *= Number(getComputedStyle(m).opacity);
        return [n.offsetHeight > 0, opacity, getComputedStyle(n).color].join(' ');
      });
      assert.strictEqual(look, 'true 1 rgb(0, 0, 0)', selector);
    }
  }));

  test.it('a lost graphics context comes back and draws again', () => onPage(DESKTOP, async (page) => {
    assert.strictEqual(await painterOf(page), 'WebGL');
    const stage = await page.$('#stage');
    await stage.evaluate((s) => {
      const gl = s.getContext('webgl2');
      window.context = { gl, lose: gl.getExtension('WEBGL_lose_context'), lost: false, restored: false };
      s.addEventListener('webglcontextlost', () => { window.context.lost = true; });
      s.addEventListener('webglcontextrestored', () => { window.context.restored = true; });
      window.context.lose.loseContext();
    });
    await until(page, () => window.context.lost && window.context.gl.isContextLost());
    await page.evaluate(() => window.context.lose.restoreContext());
    await until(page, () => window.context.restored && !window.context.gl.isContextLost());
    for (const scene of ['hero', 'day', 'year', 'yours']) {
      await go(page, AT[scene]);
      assert.ok(await colors(page) >= DRAWN, `${scene} is drawn`);
    }
  }));

  const fallbacks = [
    ['a shader that will not compile leaves the flat painter', 'flat', DESKTOP, () => {
      WebGL2RenderingContext.prototype.getShaderParameter = () => false;
      WebGL2RenderingContext.prototype.getProgramParameter = () => false;
    }],
    ['without WebGL the flat painter draws', 'flat', DESKTOP, () => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/.test(type) ? null : original.call(this, type, ...rest);
      };
    }],
    ['with reduced motion the dials are still drawn', 'WebGL', { ...DESKTOP, reducedMotion: 'reduce' }, undefined]
  ];
  for (const [name, painter, options, init] of fallbacks) {
    test.it(name, () => onPage(options, async (page) => {
      for (const scene of ['hero', 'day', 'year', 'yours']) {
        await go(page, AT[scene]);
        assert.ok(await colors(page) >= DRAWN, `${scene} is drawn`);
      }
      assert.strictEqual(await painterOf(page), painter);
    }, init));
  }

  test.it('with scripts off the headline, headings and email still show', () => onPage({ ...DESKTOP, javaScriptEnabled: false }, async (page) => {
    assert.strictEqual((await page.getAttribute('#send', 'href')).split('?')[0], 'mailto:' + EMAIL);
    const wanted = ['#top h1', '#day-title', '#turn-title', '#year-title', '#decade-title', '#founder-title', '#yours-title',
      'address a[href^="mailto:"]'];
    for (const selector of wanted) {
      const shows = await page.locator(selector).evaluate((n) => {
        let opacity = 1;
        for (let m = n; m; m = m.parentElement) opacity *= Number(getComputedStyle(m).opacity);
        const q = n.getBoundingClientRect();
        return n.textContent.trim() !== '' && opacity > 0.9 && getComputedStyle(n).visibility === 'visible' && q.width > 0 && q.height > 0;
      });
      assert.ok(shows, selector);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    const wide = await page.evaluate(() => [...document.querySelectorAll('main h1, main h2, main p, main a')].filter((n) => {
      const words = document.createRange();
      words.selectNodeContents(n);
      return words.getBoundingClientRect().right > innerWidth;
    }).map((n) => n.textContent.trim().slice(0, 40)));
    assert.deepStrictEqual(wide, [], 'words that run off a small phone');
  }));
});
