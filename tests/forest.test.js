// Prove della scena senza browser: three.js vero, renderer e canvas finti, tempo guidato dal test.
// Uso: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA = { ...JSON.parse(fs.readFileSync(path.join(ROOT, 'data/forest.json'), 'utf8')), today: '2026-12-22' };
const IDS = ['chi-sono', ...DATA.repos.map((r) => r.id), 'bosco-fitto'];
console.warn = () => {}; // avviso di deprecazione della versione UMD di three.js
const THREE = require(path.join(ROOT, 'assets/vendor/three.min.js'));

class Element extends EventTarget {
  constructor(w = 0, h = 0) { super(); Object.assign(this, { width: w, height: h, clientWidth: w, clientHeight: h, offsetWidth: 200, offsetHeight: 60, style: {}, children: [] }); }
  setAttribute() {}
  setPointerCapture() {}
  remove() {}
  appendChild(el) { this.children.push(el); }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  getContext() {
    const gradient = { addColorStop() {} };
    return new Proxy({}, { get: (o, k) => o[k] ?? (k === 'createImageData' || k === 'getImageData' ? (...a) => { const [w, h] = a.slice(-2); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; } : () => gradient) });
  }
}

function setup({ calm = false, width = 1200, height = 700, ...opts } = {}) {
  const queue = [], stats = { frames: 0, shadows: 0, sizes: 0 }, events = { arrived: [], picked: [] };
  let now = 0;
  global.document = Object.assign(new EventTarget(), { hidden: false, createElement: () => new Element(1, 1) });
  global.requestAnimationFrame = (fn) => queue.push(fn);
  global.cancelAnimationFrame = () => { queue.length = 0; };
  global.ResizeObserver = class { observe() {} disconnect() {} };
  global.window = { devicePixelRatio: 1, matchMedia: () => ({ matches: calm }) };
  window.THREE = { ...THREE, WebGLRenderer: class {
    constructor({ canvas }) { this.canvas = canvas; this.shadowMap = {}; }
    setPixelRatio() {} setRenderTarget() {} dispose() {}
    setSize(w, h) { stats.sizes++; this.canvas.width = w; this.canvas.height = h; }
    render(scene) { scene.updateMatrixWorld(); if (scene.fog) { stats.frames++; stats.scene = scene; if (this.shadowMap.needsUpdate || this.shadowMap.autoUpdate !== false) stats.shadows++; this.shadowMap.needsUpdate = false; } }
  } };
  global.performance = { now: () => now };
  for (const file of ['sprites', 'forest']) { const p = path.join(ROOT, `assets/${file}.js`); delete require.cache[p]; require(p); }
  const host = new Element(width, height);
  const forest = window.BoscoForest.mount(host, { data: DATA, onArrive: (id) => events.arrived.push(id), onPick: (id) => events.picked.push(id), ...opts });
  const canvas = host.children[0];
  return {
    forest, stats, events, canvas,
    // fa scorrere i fotogrammi finché serve; restituisce i secondi passati
    run(seconds, until, step = 1 / 60) { let t = 0; while (t < seconds && !(until && until())) { now += step * 1000; t += step; const fn = queue.shift(); if (fn) fn(now); } return t; },
    pointer(type, x, more) { canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, pointerType: 'touch', clientX: x, clientY: height * 0.05, ...more })); },
    pause: (ms) => new Promise((ok) => setTimeout(ok, ms)),
    hero() { let x; stats.scene.traverse((o) => { if (o.geometry && o.material?.map?.repeat.x === 0.25) x = o.position.x; }); return x; },
  };
}

test('i metodi usati dall’interfaccia ci sono ancora', () => {
  const { forest } = setup();
  for (const name of ['walk', 'enter', 'goTo', 'release', 'play', 'setNight', 'setPaused', 'advance', 'destroy']) assert.equal(typeof forest[name], 'function', name);
  forest.destroy();
});

for (const [name, size] of [['desktop', {}], ['telefono', { width: 390, height: 760 }], ['telefono in orizzontale', { width: 780, height: 440 }]]) {
  test(`dalla copertina goTo(id) arriva a ogni tappa: ${name}`, () => {
    for (const id of IDS) {
      const s = setup(size);
      s.run(0.3);
      s.forest.goTo(id); // senza passare da enter()
      const seconds = s.run(12, () => s.events.arrived.length);
      assert.deepEqual(s.events.arrived, [id]);
      assert.ok(seconds < 6, `${id}: ${seconds.toFixed(1)} s`);
      s.run(1);
      assert.equal(s.events.arrived.length, 1, 'un solo arrivo');
      s.forest.destroy();
    }
  });
}

test('cambiare meta durante il cammino porta solo all’ultima', () => {
  const s = setup();
  s.forest.goTo('actionstest'); s.run(0.5); s.forest.goTo('openpedal'); s.run(8);
  assert.deepEqual(s.events.arrived, ['openpedal']);
});

test('un id sconosciuto non cambia nulla', () => {
  const s = setup();
  s.forest.goTo('non-esiste'); s.run(1);
  assert.deepEqual(s.events.arrived, []);
});

test('con il movimento ridotto si arriva subito e poi non si ridisegna', () => {
  const s = setup({ calm: true });
  s.forest.goTo('rag');
  assert.ok(s.run(2, () => s.events.arrived.length) < 0.2);
  s.run(1);
  const before = s.stats.frames;
  s.run(3);
  assert.equal(s.stats.frames, before);
  s.forest.setNight(true); s.run(0.2);
  assert.ok(s.stats.frames > before, 'un cambiamento vero si vede');
});

test('da fermi le ombre non si ricalcolano a ogni fotogramma', () => {
  const s = setup();
  s.forest.enter(); s.run(6);
  const { frames, shadows } = s.stats;
  s.run(3);
  assert.ok(s.stats.frames - frames > 150);
  assert.ok(s.stats.shadows - shadows <= 6, `${s.stats.shadows - shadows} ombre`);
  s.forest.walk(4); s.run(0.5);
  assert.ok(s.stats.shadows - shadows > 10, 'camminando sì');
});

test('un dispositivo lento perde risoluzione, uno veloce no', () => {
  const fast = setup(); fast.run(4); assert.equal(fast.canvas.width, 1200);
  const slow = setup(); slow.run(8, null, 1 / 25); assert.ok(slow.canvas.width < 1200 && slow.canvas.width >= 600);
});

test('setPaused ferma e riprende il disegno', () => {
  const s = setup();
  s.run(0.5); s.forest.setPaused(true);
  const { frames } = s.stats;
  s.run(1); assert.equal(s.stats.frames, frames);
  s.forest.setPaused(false); s.run(0.5); assert.ok(s.stats.frames > frames);
});

for (const calm of [false, true]) {
  test(`goTo durante la pausa riparte alla ripresa, anche sullo stesso albero${calm ? ' (movimento ridotto)' : ''}`, () => {
    const s = setup({ calm });
    for (const round of [1, 2]) {
      s.forest.setPaused(true); s.forest.goTo('rag'); s.run(1);
      assert.equal(s.events.arrived.length, round - 1);
      s.forest.setPaused(false); s.run(8, () => s.events.arrived.length === round);
      assert.equal(s.events.arrived.length, round);
      s.forest.release(); s.run(1);
    }
  });
}

test('un gesto annullato dal telefono non resta attaccato', () => {
  const s = setup({ width: 390, height: 760 });
  s.forest.enter(); s.run(1);
  s.pointer('pointerdown', 300); s.pointer('pointermove', 280); s.pointer('pointercancel', 280); s.run(2);
  const x = s.hero();
  s.pointer('pointermove', 80); s.run(2);
  assert.equal(s.hero(), x);
});

test('la spinta di un gesto veloce si esaurisce da sola, e il secondo dito è ignorato', async () => {
  const s = setup({ width: 390, height: 760 });
  s.forest.enter(); s.run(1);
  s.pointer('pointerdown', 300);
  for (const x of [280, 255, 225]) { await s.pause(12); s.pointer('pointermove', x); }
  s.pointer('pointermove', 20, { pointerId: 2 });
  s.pointer('pointerup', 225); s.run(0.6);
  const early = s.hero(); s.run(5);
  const rest = s.hero(); s.run(1);
  assert.ok(rest > early && rest < early + 8, `${early} -> ${rest}`);
  assert.equal(s.hero(), rest);
});

test('l’etichetta nomina l’albero sotto il puntatore, anche con un altro in primo piano', () => {
  for (const selected of [null, 'attaccatearr']) {
    const label = new Element(100, 44), named = [];
    let near = null;
    const s = setup({ label, onNear: (id) => { near = id; } });
    s.forest.enter(); s.run(4);
    if (selected) { s.forest.goTo(selected); s.run(5); assert.equal(near, null); }
    for (let x = 10; x < 1200; x += 20) {
      s.pointer('pointermove', x, { pointerType: 'mouse', clientY: 250 }); s.run(0.05);
      if (near && !named.includes(near)) named.push(near);
      assert.notEqual(near, selected ?? undefined);
      // il nome e la posizione parlano dello stesso albero
      if (near) assert.equal(label.style.opacity, 1);
    }
    assert.ok(named.includes(selected ? 'easyserver' : 'openpedal'), named.join());
    s.pointer('pointerleave', 0); s.run(0.1);
    assert.equal(near === null, !!selected, 'senza puntatore torna il più vicino, o nessuno');
  }
});

test('le rovine che si svegliano si raggiungono solo di notte', () => {
  for (const { id, x } of DATA.creatures.filter((c) => c.kind === 'ruin')) {
    let near = null;
    const s = setup({ onNear: (n) => { near = n; } });
    s.forest.enter(); s.forest.walk(x - 4.4); s.run(8);
    assert.notEqual(near, id, 'di giorno è solo pietra');
    s.forest.setNight(true); s.run(3);
    assert.equal(near, id);
    s.forest.goTo(id); s.run(8);
    assert.deepEqual(s.events.arrived, [id]);
  }
});

test('nei primi piani ciò che sta davanti si toglie di mezzo, e poi torna', () => {
  for (const calm of [false, true]) {
    const s = setup({ calm }), front = () => { let n = 0; s.stats.scene.traverse((o) => { if (o.position.z > 2.5 && o.material?.map && o.material.transparent && o.visible && !o.isSprite) n++; }); return n; };
    s.forest.enter(); s.run(1);
    const all = front(); assert.ok(all > 5);
    s.forest.goTo('cineforum'); s.run(8); assert.equal(front(), 0);
    s.forest.release(); s.run(3); assert.equal(front(), all);
  }
});

test('foschia e uccelli hanno la forma attesa', () => {
  setup();
  const { haze, bird } = window.BoscoSprites;
  assert.deepEqual([haze(256, 40, 5).width, haze(256, 40, 5).height], [256, 40]);
  assert.equal(bird().width, 22);
});
