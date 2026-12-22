// Pixel art generata dal codice: alberi, piante, oggetti e viandante.
// Nessuna immagine esterna: ogni sprite nasce da un seme, quindi lo stesso progetto dà sempre lo stesso albero.
(function () {
  const PPU = 20; // pixel di pixel art per unità di mondo

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashText(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function noise2(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const mixRamp = (a, b, t) => a.map((c, i) => c.map((v, k) => Math.round(v + (b[i][k] - v) * t)));

  // Scale di colore, dall'ombra alla luce.
  const RAMPS = {
    oak: ['#1d3b32', '#2f5c34', '#578537', '#93ad40', '#dcd566'].map(hex),
    maple: ['#4b1a27', '#83282a', '#c2452c', '#ea7a3a', '#fcc067'].map(hex),
    cherry: ['#56264b', '#94406a', '#d0688a', '#f3a0ac', '#ffdcd2'].map(hex),
    birch: ['#4c4a22', '#837a2c', '#bfa73a', '#ead45c', '#fdf0a4'].map(hex),
    poplar: ['#173f4a', '#22676a', '#3f9384', '#80bd98', '#cbe6b2'].map(hex),
    sprout: ['#2b5a34', '#478a3c', '#74b644', '#b4dc5c', '#ecf8a0'].map(hex),
    autumn: ['#432327', '#74382a', '#a8622f', '#d2983f', '#eccb74'].map(hex),
    far: ['#16303a', '#1f4644', '#2f6050', '#4b7d58', '#7d9d62'].map(hex),
    farWarm: ['#2c2f36', '#4a4a3c', '#6f6a42', '#98894c', '#c2ad62'].map(hex),
    shade: ['#161c30', '#1f2840', '#2b3650', '#3a4862', '#4d5f7a'].map(hex),
    bark: ['#2a1a20', '#472c28', '#6b4531', '#94673f', '#c39a5e'].map(hex),
    birchBark: ['#5a4c50', '#8f8278', '#c4b8a4', '#e8dfca', '#fff8e6'].map(hex),
    farBark: ['#1c1e28', '#2b2a30', '#403a38', '#5a5044', '#776a55'].map(hex),
  };
  // Il linguaggio principale decide la specie; il secondo colora fiori e frutti.
  const SPECIES = {
    Rust: { ramp: 'maple', label: 'acero' },
    Python: { ramp: 'oak', label: 'quercia' },
    Svelte: { ramp: 'cherry', label: 'ciliegio' },
    JavaScript: { ramp: 'birch', label: 'betulla' },
    TypeScript: { ramp: 'poplar', label: 'pioppo' },
  };
  const FRUIT = { Swift: '#ffe08a', Shell: '#f7f0c0', C: '#ff9d5c', QML: '#8ff0d0', Python: '#ffe36e', HTML: '#ff8a5c', TypeScript: '#9fd8ff', Rust: '#ff8e4a' };

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  // Superficie a pixel su cui dipingere senza antialias.
  function surface(w, h) {
    const c = canvas(w, h), ctx = c.getContext('2d');
    const img = ctx.createImageData(c.width, c.height);
    return {
      c, w: c.width, h: c.height,
      px(x, y, col, a) {
        x |= 0; y |= 0;
        if (x < 0 || y < 0 || x >= c.width || y >= c.height) return;
        const i = (y * c.width + x) * 4;
        img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = a === undefined ? 255 : a;
      },
      rect(x, y, w2, h2, col) {
        const k = typeof col === 'string' ? hex(col) : col;
        for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) this.px(x + i, y + j, k);
      },
      done() { ctx.putImageData(img, 0, 0); return c; },
    };
  }

  // ---- Regole di crescita -------------------------------------------------
  const DAY = 86400000;
  const monthsBetween = (a, b) => Math.max(0, (new Date(b) - new Date(a)) / DAY / 30.4);
  function growth(repo, today) {
    const age = monthsBetween(repo.born, today);
    const idle = monthsBetween(repo.last, today);
    const depth = repo.commits + repo.files / 4;
    return {
      age, idle, depth,
      height: 1.8 + 6.4 * Math.min(1, Math.log(1 + depth) / Math.log(140)), // commit e file
      girth: 1 + 1.5 * Math.min(1, age / 48),                              // anzianità
      vigor: 1 - clamp((idle - 2) / 14, 0, 1),                             // ultimo commit
      species: SPECIES[repo.language] || SPECIES.Python,
    };
  }

  // ---- Alberi -------------------------------------------------------------
  // Restituisce tre strati (chioma dietro, tronco, chioma davanti): separati nello spazio danno parallasse anche dentro l'albero.
  function tree(o) {
    const r = rng(o.seed), H = Math.round(o.height * PPU);
    const segs = [], blobs = [];
    const small = o.height < 4;
    (function grow(x, y, ang, len, wid, depth) {
      const bend = (r() - 0.5) * 0.35;
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      segs.push([x, y, x2, y2, wid, wid * 0.66, bend * len]);
      if (depth === 0) { blobs.push([x2, y2, 0.13 + r() * 0.06]); return; }
      const n = depth === 3 ? 3 : 2 + (r() < 0.35 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const spread = (i - (n - 1) / 2) * (0.62 + r() * 0.3) + (r() - 0.5) * 0.25;
        const a = -Math.PI / 2 + (ang + Math.PI / 2) * 0.62 + spread;
        grow(x2, y2, a, len * (0.6 + r() * 0.16), wid * 0.6, depth - 1);
      }
      if (depth < 3) blobs.push([x2, y2, 0.11 + r() * 0.05]);
    })(0, 0, -Math.PI / 2 + (r() - 0.5) * 0.12, 0.36, 0.068, small ? 2 : 3);
    // qualche ciuffo sparso rompe il profilo a palla
    const count = blobs.length;
    for (let i = 0; i < count * 0.3; i++) {
      const b = blobs[(r() * count) | 0];
      blobs.push([b[0] + (r() - 0.5) * 0.24, b[1] + (r() - 0.5) * 0.2, 0.06 + r() * 0.04]);
    }
    let x0 = 0, x1 = 0, top = 0;
    blobs.forEach((b) => { x0 = Math.min(x0, b[0] - b[2] * 1.15); x1 = Math.max(x1, b[0] + b[2] * 1.15); top = Math.min(top, b[1] - b[2] * 1.15); });
    const s = (H - 4) / -top;
    const flare = H * 0.09 * o.girth;
    const left = Math.max(-x0 * s, flare) + 4, W = Math.ceil(left + Math.max(x1 * s, flare) + 4);
    const base = H - 3;

    // tronco e rami
    const trunk = surface(W, H);
    const bark = RAMPS[o.bark || 'bark'];
    const birch = o.bark === 'birchBark';
    const seed = o.seed & 0xffff;
    segs.forEach((g, gi) => {
      const steps = Math.ceil(Math.hypot(g[2] - g[0], g[3] - g[1]) * s) + 1;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = left + (g[0] + (g[2] - g[0]) * t + Math.sin(t * Math.PI) * g[6]) * s;
        const cy = base + (g[1] + (g[3] - g[1]) * t) * s;
        let half = Math.max(0.6, (g[4] + (g[5] - g[4]) * t) * s * 0.5 * o.girth);
        if (gi === 0) half += flare * 0.42 * Math.pow(1 - t, 5);
        for (let dx = -Math.ceil(half); dx <= half; dx++) {
          if (Math.abs(dx) > half) continue;
          const u = dx / half;
          let tone = 2.1 - u * 1.5 + (noise2((cx + dx) | 0, (cy / 3) | 0, seed) - 0.5) * 1.8;
          if (birch && noise2(gi, (cy / 2) | 0, seed) > 0.78 && u > -0.7) tone = 0;
          let col = bark[clamp(Math.round(tone), 0, 4)];
          if (o.moss && gi === 0 && u < 0.1 && noise2((cx + dx) >> 1, cy >> 1, seed + 9) < o.moss * (0.9 - t * 0.6)) col = RAMPS.oak[u < -0.4 ? 3 : 2];
          trunk.px(cx + dx, cy, col);
        }
      }
    });

    // chioma
    const list = blobs.map((b, i) => ({ x: left + b[0] * s, y: base + b[1] * s, r: b[2] * s * (0.82 + 0.28 * o.fullness), back: i % 5 < 2 }));
    const low = Math.max(...list.map((b) => b.y + b.r));
    const paint = (sel, shade) => {
      const sf = surface(W, H);
      sel.sort((a, b) => a.y - b.y).forEach((b, bi) => {
        const R = Math.ceil(b.r * 1.25);
        for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
          const px = Math.round(b.x) + x, py = Math.round(b.y) + y;
          const leaf = noise2((px + py) >> 1, (px - py) >> 1, seed);
          const edge = noise2(px >> 2, py >> 2, seed + 5);
          const d = Math.hypot(x, y * 1.12) / b.r + (edge - 0.5) * 0.34 + (leaf - 0.5) * 0.2;
          if (d > 1) continue;
          if (noise2(px >> 1, py >> 1, seed + 21) > o.fullness + (1 - d) * 0.25) continue;
          const light = -(x * 0.42 + y * 0.95) / b.r;
          let tone = 1.75 + light * 1.55 + (leaf - 0.5) * 1.7 + (0.55 - py / low) * 1.1 - shade;
          let col = o.ramp[clamp(Math.round(tone), 0, 4)];
          if (o.fruit && !shade && tone > 1.2 && noise2(px >> 1, py >> 1, seed + 77 + bi) > 0.972) col = o.fruit;
          sf.px(px, py, col);
        }
      });
      return sf.done();
    };
    return { w: W, h: H, foot: left, layers: [paint(list.filter((b) => b.back), 1.1), trunk.done(), paint(list.filter((b) => !b.back), 0)] };
  }

  function projectTree(repo, today) {
    const g = growth(repo, today);
    return Object.assign(tree({
      seed: hashText(repo.name), height: g.height, girth: g.girth,
      ramp: mixRamp(RAMPS[g.species.ramp], RAMPS.autumn, (1 - g.vigor) * 0.62),
      fullness: 0.62 + 0.38 * g.vigor,
      fruit: repo.second && FRUIT[repo.second] ? hex(FRUIT[repo.second]) : null,
      bark: repo.language === 'JavaScript' ? 'birchBark' : 'bark',
      moss: clamp((g.age - 6) / 30, 0, 0.8),
    }), { growth: g });
  }

  // Appiattisce gli strati in un solo sprite (fondo e tavola delle regole).
  function flat(t) {
    const c = canvas(t.w, t.h), x = c.getContext('2d');
    t.layers.forEach((l) => x.drawImage(l, 0, 0));
    return c;
  }

  function conifer(seed, height, ramp) {
    const r = rng(seed), H = Math.round(height * PPU), W = Math.round(H * 0.46), sf = surface(W, H), cx = W / 2;
    sf.rect(cx - 2, H * 0.8, 4, H * 0.2, RAMPS.farBark[1]);
    const tiers = 6;
    for (let k = tiers - 1; k >= 0; k--) {
      const top = H * 0.86 * (k / tiers) * 0.86, h = H * 0.3, wide = (W / 2 - 1) * (0.28 + 0.72 * (k / (tiers - 1)));
      for (let y = 0; y < h; y++) {
        const half = wide * Math.pow(y / h, 0.85) + (noise2(y >> 1, k, seed) - 0.5) * 5;
        for (let x = -half; x <= half; x++) {
          const n = noise2((cx + x + y) >> 1, (cx + x - y) >> 1, seed);
          const tone = 2.6 - (y / h) * 2.1 - (x / (half + 1)) * 0.9 + (n - 0.5) * 1.5;
          sf.px(cx + x, top + y, ramp[clamp(Math.round(tone), 0, 4)]);
        }
      }
    }
    r();
    return sf.done();
  }

  // ---- Sottobosco ---------------------------------------------------------
  function tuft(seed, ramp, w, h) {
    const r = rng(seed), sf = surface(w, h);
    for (let i = 0; i < w * 0.8; i++) {
      const x = 2 + r() * (w - 4), lean = (r() - 0.5) * 5, len = h * (0.45 + r() * 0.5), tone = 1 + ((r() * 3) | 0);
      for (let y = 0; y < len; y++) sf.px(x + lean * Math.pow(y / len, 2), h - 1 - y, ramp[clamp(tone + (y > len * 0.7 ? 1 : y < 2 ? -1 : 0), 0, 4)]);
    }
    return sf.done();
  }
  function fern(seed, ramp) {
    const r = rng(seed), w = 34, h = 20, sf = surface(w, h);
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI * (0.12 + 0.76 * (k / 6)), len = 13 + r() * 5;
      for (let i = 0; i < len; i++) {
        const t = i / len, x = w / 2 + Math.cos(a) * i * 1.15, y = h - 1 + Math.sin(a) * i * 1.15 + t * t * 6;
        const s2 = Math.round((1 - Math.abs(t - 0.4)) * 2.4);
        for (let j = -s2; j <= s2; j++) sf.px(x, y + j, ramp[clamp((j < 0 ? 3 : 1) + ((i % 2) ? 0 : -1), 0, 4)]);
      }
    }
    return sf.done();
  }
  function bush(seed, ramp, w, h) {
    const r = rng(seed), sf = surface(w, h);
    const bs = []; for (let i = 0; i < 9; i++) bs.push([w * (0.18 + r() * 0.64), h * (0.45 + r() * 0.35), h * (0.24 + r() * 0.14)]);
    bs.sort((a, b) => a[1] - b[1]).forEach(([bx, by, br]) => {
      for (let y = -br; y <= br; y++) for (let x = -br; x <= br; x++) {
        const px = (bx + x) | 0, py = (by + y) | 0, n = noise2((px + py) >> 1, (px - py) >> 1, seed);
        if (Math.hypot(x, y) / br + (n - 0.5) * 0.4 > 1) continue;
        sf.px(px, py, ramp[clamp(Math.round(1.7 - (y * 0.95 + x * 0.4) / br * 1.5 + (n - 0.5) * 1.6), 0, 4)]);
      }
    });
    for (let x = w * 0.2; x < w * 0.8; x++) sf.px(x, h - 1, ramp[0]);
    return sf.done();
  }
  function flower(col, core) {
    const sf = surface(7, 13), g = RAMPS.oak;
    for (let y = 5; y < 13; y++) sf.px(3, y, g[y % 3 ? 2 : 1]);
    sf.px(2, 9, g[3]); sf.px(4, 10, g[2]); sf.px(1, 8, g[3]);
    [[3, 0], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [4, 2], [5, 2], [2, 3], [3, 3], [4, 3], [3, 4]].forEach(([x, y]) => sf.px(x, y, hex(col)));
    sf.px(3, 2, hex(core));
    return sf.done();
  }
  function art(rows, pal) {
    const sf = surface(rows[0].length, rows.length);
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) sf.px(x, y, hex(pal[ch])); }));
    return sf.done();
  }
  function rock(seed, w, h) {
    const sf = surface(w, h), ramp = ['#2c2a38', '#474554', '#6d6a72', '#98938e', '#c8bfa9'].map(hex);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x / w - 0.5) * 2, v = 1 - y / h, n = noise2(x >> 1, y >> 1, seed);
      if (v > Math.sqrt(Math.max(0, 1 - u * u)) * 0.95 + (noise2(x >> 2, 1, seed) - 0.5) * 0.25) continue;
      let c = ramp[clamp(Math.round(v * 2.6 - u * 1.1 + 0.6 + (n - 0.5)), 0, 4)];
      if (v > 0.62 && noise2(x >> 1, y >> 1, seed + 3) > 0.45) c = RAMPS.oak[2 + (n > 0.6 ? 1 : 0)];
      sf.px(x, y, c);
    }
    return sf.done();
  }

  // ---- Oggetti ------------------------------------------------------------
  const FONT = { 0: ['111', '101', '101', '101', '111'], 2: ['111', '001', '111', '100', '111'], 5: ['111', '100', '111', '001', '111'], 6: ['111', '100', '111', '101', '111'] };
  function milestone(text) {
    const sf = surface(31, 25), b = RAMPS.bark;
    [4, 24].forEach((x) => { sf.rect(x, 2, 3, 23, b[1]); sf.rect(x, 2, 1, 23, b[3]); });
    sf.rect(1, 4, 29, 13, b[2]); sf.rect(1, 4, 29, 1, b[4]); sf.rect(1, 16, 29, 1, b[0]); sf.rect(1, 10, 6, 1, b[1]); sf.rect(25, 8, 5, 1, b[1]);
    [...text].forEach((ch, i) => FONT[ch].forEach((row, y) => [...row].forEach((v, x) => { if (v === '1') sf.px(8 + i * 4 + x, 8 + y, hex('#ffe3a0')); })));
    return sf.done();
  }
  function signpost() {
    const sf = surface(30, 40), b = RAMPS.bark;
    sf.rect(13, 4, 4, 36, b[1]); sf.rect(13, 4, 1, 36, b[3]);
    const plank = (x, y, w, dir) => {
      sf.rect(x, y, w, 8, b[2]); sf.rect(x, y, w, 1, b[4]); sf.rect(x, y + 7, w, 1, b[0]);
      for (let i = 0; i < 4; i++) { const px = dir > 0 ? x + w + i : x - 1 - i; sf.rect(px, y + i, 1, 8 - i * 2, i === 3 ? b[3] : b[2]); }
      for (let i = 3; i < w - 3; i += 1) if (i % 5 !== 0) sf.px(x + i, y + 3 + (i % 3 === 0 ? 1 : 0), b[0]);
    };
    plank(4, 7, 20, 1); plank(6, 18, 19, -1);
    return sf.done();
  }
  function lanternPost() {
    const sf = surface(18, 46), b = RAMPS.bark;
    sf.rect(4, 4, 3, 42, b[1]); sf.rect(4, 4, 1, 42, b[3]); sf.rect(4, 4, 11, 2, b[2]); sf.rect(4, 3, 11, 1, b[4]);
    sf.rect(13, 6, 1, 3, '#2a2430'); sf.rect(10, 9, 7, 2, '#3b3140'); sf.rect(10, 18, 7, 2, '#3b3140');
    sf.rect(11, 11, 5, 7, '#ffb84a'); sf.rect(12, 12, 3, 5, '#fff0b0'); sf.rect(13, 11, 1, 7, '#ffd878');
    return sf.done();
  }
  function campfire() {
    const sf = surface(26, 22), b = RAMPS.bark;
    sf.rect(3, 17, 20, 3, b[1]); sf.rect(3, 17, 20, 1, b[3]); sf.rect(7, 14, 13, 3, b[2]); sf.rect(1, 18, 3, 3, '#6d6a72'); sf.rect(22, 18, 3, 3, '#6d6a72'); sf.rect(9, 20, 8, 2, '#474554');
    const f = [[13, 15, 6, '#e8501e'], [12, 11, 5, '#ff8a2a'], [14, 8, 3, '#ff8a2a'], [13, 13, 4, '#ffc14a'], [13, 14, 2, '#fff2b8'], [12, 5, 1, '#ff8a2a']];
    f.forEach(([cx, cy, r, c]) => { for (let y = -r; y <= r * 0.6; y++) for (let x = -r; x <= r; x++) if (Math.abs(x) + Math.abs(y) * 0.8 <= r) sf.px(cx + x, cy + y, hex(c)); });
    return sf.done();
  }
  function sprout() {
    return art([
      '....................', '......ab............', '....aabbb...........', '...abbbbc....aab....', '...bbbbccd..abbbb...', '....bbccd..abbbbbb..',
      '......cdd..bbbbccc..', '.......dd.bbcccc....', '.......dddccc.......', '........dd..........', '........dd..........', '........de..........',
      '........dd..........', '.....ffffffff.......', '...ffggffgffgff.....', '..ffgfffgffffgff....'],
      { a: '#ecf8a0', b: '#b4dc5c', c: '#74b644', d: '#478a3c', e: '#2b5a34', f: '#6b4531', g: '#94673f' });
  }
  const EMBLEMS = {
    pedal: ['..kkkkkkkkkk..', '.keeeeeeeeeek.', '.kekkekkekkek.', '.kekyekyekyek.', '.keeeeeeeeeek.', 'ykewwwwwwewery', 'ykeeeeeeeeeeky', '.kewwwweeeeek.', '.keeeeeeeeeek.', '.kddddddddddk.', '.kddddssddddk.', '.kdddsssssddk.', '.kddddssddddk.', '..kkkkkkkkkk..'],
    tv: ['....k.....k...', '.....k...k....', '......k.k.....', 'kkkkkkkkkkkkkk', 'kwwwwwwwwwwook', 'kwllllllllwyok', 'kwlssllllewook', 'kwlssslleewyok', 'kwllslleeewook', 'kwlllleeeewook', 'kwwwwwwwwwwook', 'kkkkkkkkkkkkkk', '..kk......kk..'],
    phone: ['..kkkkkkkk..', '.kddddddddk.', '.kdeeeeeedk.', '.kdelleeedk.', '.kdeeeeeedk.', '.kdellleedk.', '.kdeeeeeedk.', '.kdeleeeedk.', '.kdeeeeeedk.', '.kddddddddk.', '.kddgddgddk.', '..kkkkkkkk..', '....yy.y....', '...y..y.yy..'],
    pods: ['...wwwwwwwww...', '..wsssssssssw..', '.wswwwwwwwwwsw.', '.wwkkkkkkkkkww.', '..kswk...ksw k.', '.wwwwwwwwwwwww.', '.wwwwwwlwwwwws.', '.wwwwwwwwwwwss.', '..wwwwwwwwwss..', '...sssssssss...'],
    ring: ['....yyyyyy....', '..yyllllllyy..', '.yyl......lyy.', '.yl........ly.', 'yyl........lyy', 'yl..........ly', 'yl..........ly', 'yyl........oyy', '.yl........oy.', '.yyo......oyy.', '..yyooooooyy..', '....yyyyyy....'],
    mic: ['...kkkkk...', '..kswswsk..', '..kwswswk..', '..kswswsk..', '..kwswswk..', 'k.kswswsk.k', 'k.krrrrrk.k', 'k.krrlrrk.k', '.k.kkkkk.k.', '..kk.k.kk..', '....kkk....', '.....k.....', '.....k.....', '..kkkkkkk..'],
    reel: ['....kkkkkk....', '..kksssssskk..', '.ksssskksssks.', '.kskksk.kkssk.', 'kssk.kssk.kssk', 'ksskkssssskssk', 'kssssskkssssk.', 'ksskksk.kksssk', '.kssk.ks.kssk.', '.kssskssskssk.', '..kkssssssk...', '....kkkkkkyyyy', '..........koko'],
    books: ['..rrrrrrrrrr..', '..rwwwwwwwwr..', '..rrrrrrrrrr..', 'gggggggggggg..', 'gwwwwwwwwwwg..', 'gggggggggggg..', '.bbbbbbbbbbbbb', '.bwwwwwwwwwwwb', '.bbbbbbbbbbbbb', 'ooooooooooooo.', 'owwwwwwwwwwwo.', 'ooooooooooooo.'],
    helm: ['......bb......', '.b....bb....b.', '..b.bbbbbb.b..', '...bb.bb.bb...', '..bb..bb..bb..', '..b...bb...b..', 'bbbbbbllbbbbbb', 'bbbbbbllbbbbbb', '..b...bb...b..', '..bb..bb..bb..', '...bb.bb.bb...', '..b.bbbbbb.b..', '.b....bb....b.', '......bb......'],
  };
  const EMBLEM_COLORS = { k: '#2a2030', r: '#d8482c', w: '#f6efe0', l: '#ffe98a', d: '#46405a', s: '#a9a4ac', y: '#ffc24a', o: '#a86a32', e: '#2f7f86', g: '#4f9a4a', b: '#7a5fc0' };
  const emblem = (name) => art(EMBLEMS[name], name === 'helm' ? Object.assign({}, EMBLEM_COLORS, { b: '#94673f' }) : EMBLEM_COLORS);

  // Viandante: mantello, zaino e lanterna. Quattro fotogrammi affiancati (fermo, passo, fermo, passo).
  function traveler() {
    const body = [
      '......hhhh......', '.....hhhhhh.....', '....hhhhhhhh....', '....hhfffff.....', '....hhfefef.....', '....hhfffff.....', '.....hhfff......', '....yyyyyy......',
      '..pcccyyccc.....', '.ppccccccccc....', '.ppccccccccca...', '.ppcccccccccaf..', '.ppccccccccc.k..', '..pcccccccccnnn.', '...ccccccccclln.', '...cdcccccccnnn.', '...dcccccccdd...'];
    const legs = [['....bb..bb......', '....bb..bb......', '....bb..bb......', '....kkk.kkk.....'], ['....bb...bb.....', '...bb.....bb....', '..kkk......bk...', '...k.......kk...'], ['....bb..bb......', '....bb..bb......', '....bb..bb......', '....kkk.kkk.....'], ['.....bbbb.......', '.....bbbb.......', '....bb.bbb......', '....kk..kkk.....']];
    const pal = { h: '#6b3d2e', f: '#f3c39a', e: '#2a1a20', y: '#ffc24a', c: '#2f7a72', d: '#1d4f52', p: '#94673f', a: '#3f9384', k: '#2a2030', n: '#3b3140', l: '#fff0a0', b: '#4a3a44' };
    const c = canvas(64, 22), x = c.getContext('2d');
    legs.forEach((leg, i) => {
      const bob = i % 2 ? 1 : 0;
      x.drawImage(art(leg, pal), i * 16, 18 - 0);
      x.drawImage(art(body, pal), i * 16, 1 + bob);
    });
    return c;
  }

  // Creature della notte
  const creature = (id) => art(CREATURES[id], { b: '#6b4a3a', d: '#3f2c30', l: '#a8825c', w: '#f6e6c8', y: '#ffd84a', k: '#1d1420', o: '#e8763a', r: '#b84a2a', c: '#7df2e0', t: '#2faeb0', s: '#d8fff0' });
  const CREATURES = {
    gufo: ['.d........d.', '.dd......dd.', '.dbbbbbbbbd.', '.bwwwbbwwwb.', '.bwyywwyywb.', '.bwykwwkywb.', '.bbwwoowwbb.', 'dbblwoowlbbd', 'dbwlwwwwlwbd', 'dbblwllwlbbd', 'dbbwlwwlwbbd', '.dbblwwlbbd.', '..dbbbbbbd..', '...oo..oo...'],
    funghi: ['......cccc..........', '....ccscccc.........', '...ccccccscc...cc...', '...tctttctct..cscc..', '.....sww.....ccccsc.', '.cc..sww.....tctctt.', 'cscc.sww.......sw...', 'tctt.sww.......sw...', '.sw..sww..cc...sw...', '.sw..sww.tctt..sw...', '.sw..sww..sw...sw...'],
    volpe: ['...................o..o.', '...................oo.oo', '...................ooooo', '.www..............ookook', 'wwwoo.............oooooo', 'wwooooo...oooooooooowwwk', '.oooooooooooooooooooww..', '..rooo.ooooooooooooo....', '........oooooooooow.....', '........ooorrroooww.....', '........oo.....oo.......', '........kk.....kk.......', '........kk.....kk.......'],
  };

  // Terreno: erba, sentiero, foglie cadute sotto ogni albero.
  function ground(x0, x1, z0, z1, pathZ, litter) {
    const w = Math.round((x1 - x0) * PPU), h = Math.round((z1 - z0) * PPU), sf = surface(w, h);
    const g = ['#274a34', '#35603a', '#47773c', '#648f42', '#8aa84c'].map(hex), d = ['#6a4836', '#87603f', '#a47a4a', '#c0975c', '#d8b577'].map(hex);
    const smooth = (x, y, k, s) => { // rumore a macchie
      const X = x / k, Y = y / k, ix = Math.floor(X), iy = Math.floor(Y), f = X - ix, e = Y - iy, u = f * f * (3 - 2 * f), v = e * e * (3 - 2 * e);
      const a = noise2(ix, iy, s), b = noise2(ix + 1, iy, s), c2 = noise2(ix, iy + 1, s), d2 = noise2(ix + 1, iy + 1, s);
      return a + (b - a) * u + (c2 - a) * v + (a - b - c2 + d2) * u * v;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const wx = x0 + x / PPU, wz = z0 + y / PPU;
      const n = noise2(x, y >> 1, 3), patch = smooth(x, y * 1.6, 34, 5), fine = smooth(x, y * 1.6, 9, 6);
      let col = g[clamp(Math.round(1.1 + patch * 2 + fine * 0.9 + (n > 0.86 ? 1 : n < 0.1 ? -1 : 0) - 0.6), 0, 4)];
      const dist = Math.abs(wz - pathZ(wx)) + (fine - 0.5) * 0.7;
      if (dist < 0.85) {
        const t = 2.4 - dist * 1.2 + (smooth(x, y * 2, 12, 11) - 0.5) * 1.6 + (n > 0.93 ? 1.2 : n < 0.07 ? -1.3 : 0);
        col = d[clamp(Math.round(t), 0, 4)];
      } else if (dist < 1.0 && n > 0.45) col = d[0];
      if (col !== d[0]) for (const l of litter) {
        const q = Math.hypot((wx - l.x) / l.r, (wz - l.z) / (l.r * 0.55));
        if (q < 1 && noise2(x >> 1, y, 31) > 0.72 + q * 0.26) { col = l.ramp[1 + ((noise2(x >> 1, y, 32) * 4) | 0)]; break; }
      }
      sf.px(x, y, col);
    }
    return sf.done();
  }
  function cliff(w, h) {
    const sf = surface(w, h), r = ['#2b2630', '#40363a', '#5b4b46', '#7a6552', '#9d8565'].map(hex);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const row = (y / 6) | 0, bx = ((x + row * 7) / 13) | 0;
      let t = 1.4 + noise2(bx, row, 7) * 1.8 + (noise2(x >> 1, y >> 1, 9) - 0.5) - (y / h) * 0.8;
      if (y % 6 === 0 || (x + row * 7) % 13 === 0) t -= 1.4;
      let c = r[clamp(Math.round(t), 0, 4)];
      const hang = 4 + noise2(x >> 2, 0, 12) * 7;
      if (y < hang) c = RAMPS.oak[clamp(Math.round(3.4 - (y / hang) * 2.6 + (noise2(x, y, 2) - 0.5)), 0, 4)];
      sf.px(x, y, c);
    }
    return sf.done();
  }
  // Profilo lontano del bosco, bianco: il colore arriva dall'ora del giorno.
  function skyline(w, h, seed) {
    const sf = surface(w, h), r = rng(seed), top = new Float32Array(w).fill(h * 0.5), white = [255, 255, 255];
    for (let k = 0; k < w / 9; k++) {
      const cx = r() * w, H = h * (0.35 + r() * 0.6), pine = r() < 0.5, half = pine ? 7 + r() * 6 : 9 + r() * 12;
      for (let x = -half; x <= half; x++) {
        const px = Math.round((cx + x + w) % w), u = Math.abs(x) / half;
        const y = pine ? h - H * (1 - u) - ((Math.abs(x) | 0) % 3) * 2 : h - H * (0.62 + 0.38 * Math.sqrt(1 - u * u)) + noise2(px >> 1, k, seed) * 4;
        if (y < top[px]) top[px] = y;
      }
    }
    for (let x = 0; x < w; x++) for (let y = Math.max(0, top[x] | 0); y < h; y++) sf.px(x, y, white);
    return sf.done();
  }

  // Banco di foschia ripetibile in orizzontale: pieno al centro, sfrangiato a ciuffi ai bordi.
  function haze(w, h, seed) {
    const sf = surface(w, h), r = rng(seed), white = [255, 255, 255], waves = [1, 2, 3, 5].map((k) => [k, r() * 6.28, r() * 6.28]);
    for (let x = 0; x < w; x++) {
      const at = (i) => waves.reduce((sum, v) => sum + Math.sin((x / w) * 6.2832 * v[0] + v[i]) / v[0], 0) / 2.03;
      const top = h * (0.34 - 0.24 * at(1)), low = h * (0.74 + 0.2 * at(2));
      for (let y = 0; y < h; y++) {
        const d = Math.min(y - top, low - y);
        if (d > noise2(x >> 2, y >> 1, seed) * 6) sf.px(x, y, white, d > 6 ? 150 : 84);
      }
    }
    return sf.done();
  }
  // Due fotogrammi affiancati: ali su, ali giù.
  function bird() {
    const sf = surface(22, 7), ink = [255, 255, 255];
    ['..#.....#..\n...#...#...\n....#.#....\n....###....\n.....#.....', '...........\n...........\n....###....\n..##.#.##..\n.#.......#.'].forEach((frame, f) =>
      frame.split('\n').forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') sf.px(f * 11 + x, y + 1, ink); })));
    return sf.done();
  }

  window.BoscoSprites = { PPU, rng, hashText, RAMPS, SPECIES, FRUIT, growth, tree, projectTree, flat, conifer, tuft, fern, bush, flower, art, rock, milestone, signpost, lanternPost, campfire, sprout, emblem, creature, traveler, ground, cliff, skyline, haze, bird, canvas };
})();
