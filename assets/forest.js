// La scena: un diorama 3D fatto di sprite in pixel art, con luce, nebbia e profondità di campo.
// Uso: const bosco = BoscoForest.mount(elemento, opzioni); poi bosco.enter(), bosco.goTo(id), bosco.release(), bosco.setNight(true).
// goTo(id) funziona da qualunque stato, copertina compresa. bosco.setPaused(true) ferma il disegno quando qualcosa copre la scena.
// Opzioni di misura, facoltative: opts.dialog e opts.bar, oggetti con offsetHeight, per tenere la terra sopra dialogo e barra.
(function () {
  const S = window.BoscoSprites, PPU = S.PPU;
  const WORLD = { x0: -16, x1: 122, back: -9, front: 4.6 };
  const pathZ = (x) => 1.5 + Math.sin(x * 0.21) * 0.45 + Math.sin(x * 0.083 + 1) * 0.4;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

  // Due ore del giorno, stessa scena.
  const DUSK = { skyTop: '#6f7fae', skyMid: '#f2a07a', skyLow: '#ffdc9a', fog: '#e8a57c', far1: '#dd9d80', far2: '#c78d7c', ambient: '#c9a6b8', ambientI: 1.6, sun: '#ffd3a0', sunI: 2.75, lamp: 7, water: '#c98a78', waterHi: '#ffe2ae', exposure: 1.02 };
  const NIGHT = { skyTop: '#101a3c', skyMid: '#26386a', skyLow: '#4a6590', fog: '#223258', far1: '#2c3f6b', far2: '#1b2a4e', ambient: '#6d84c8', ambientI: 1.15, sun: '#93b4ff', sunI: 1.15, lamp: 20, water: '#1b2f56', waterHi: '#8fb2ea', exposure: 1.15 };

  function mount(host, opts) {
    const T = window.THREE, data = opts.data, reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    host.appendChild(canvas);

    const scene = new T.Scene();
    scene.fog = new T.Fog(0xffffff, 23, 62);
    const camera = new T.PerspectiveCamera(30, 1, 1, 120);
    const uniforms = { uTime: { value: 0 }, uNight: { value: 0 } };
    // Raffiche che attraversano il bosco da sinistra a destra: la chioma si piega e poi torna.
    const WIND = 'float gust(float x, float t){ float g = sin(t * .42 - x * .11) * .6 + sin(t * .23 - x * .047 + 2.) * .4; return smoothstep(.15, .95, g); }\n';
    const disposables = [];

    // ---- Materiali e sprite ----
    function texture(c) {
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      t.magFilter = T.NearestFilter;
      t.minFilter = T.LinearMipmapLinearFilter;
      disposables.push(t);
      return t;
    }
    // Gli sprite prendono luce in modo uniforme: il volume è già dipinto nei pixel.
    const flatLight = T.ShaderChunk.lights_lambert_pars_fragment.replace('saturate( dot( geometryNormal, directLight.direction ) )', '0.8');
    function spriteMaterial(c, sway, extra) {
      const m = new T.MeshLambertMaterial(Object.assign({ map: texture(c), alphaTest: 0.5 }, extra));
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uniforms.uTime;
        sh.vertexShader = 'uniform float uTime;\n' + WIND + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float ph = instanceMatrix[3].x;
          #else
            float ph = modelMatrix[3].x;
          #endif
          float push = gust(ph, uTime);
          transformed.x += (sin(uTime * 1.1 + ph * 0.7) + 0.5 * sin(uTime * 2.3 + ph * 1.9) * (1. + push) + push * 1.6) * ${sway.toFixed(3)} * uv.y * uv.y;`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_lambert_pars_fragment>', flatLight);
      };
      m.customProgramCacheKey = () => 'sprite' + sway;
      disposables.push(m);
      return m;
    }
    // Piano con il piede nell'origine.
    function footPlane(w, h, foot) {
      const g = new T.PlaneGeometry(w / PPU, h / PPU);
      g.translate((w / 2 - (foot === undefined ? w / 2 : foot)) / PPU, h / PPU / 2, 0);
      disposables.push(g);
      return g;
    }
    function sprite(c, x, y, z, o) {
      o = o || {};
      const m = new T.Mesh(footPlane(c.width, c.height, o.foot), spriteMaterial(c, o.sway || 0));
      m.position.set(x, y, z);
      if (o.scale) m.scale.setScalar(o.scale);
      m.castShadow = o.shadow !== false;
      scene.add(m);
      return m;
    }
    function scatter(c, places, sway, o) {
      if (!places.length) return;
      const m = new T.InstancedMesh(footPlane(c.width, c.height), spriteMaterial(c, sway, o && o.mat), places.length);
      const mat = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), s = new T.Vector3();
      places.forEach((a, i) => { p.set(a[0], a[1], a[2]); s.set((a[4] ? -1 : 1) * a[3], a[3], 1); m.setMatrixAt(i, mat.compose(p, q, s)); });
      m.material.side = T.DoubleSide;
      m.castShadow = !!(o && o.shadow);
      m.frustumCulled = false;
      scene.add(m);
      return m;
    }
    const glowCanvas = (() => { const c = S.canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.42)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c; })();
    const glowTex = texture(glowCanvas); glowTex.magFilter = T.LinearFilter;
    const glows = [];
    function glow(x, y, z, size, color, dusk, night) {
      const m = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
      m.position.set(x, y, z); m.scale.setScalar(size);
      m.userData = { dusk, night, size };
      scene.add(m); glows.push(m);
      return m;
    }

    // ---- Cielo e sfondo ----
    const skyU = { a: { value: new T.Color() }, b: { value: new T.Color() }, c: { value: new T.Color() }, uNight: uniforms.uNight, uTime: uniforms.uTime };
    const sky = new T.Mesh(new T.PlaneGeometry(260, 90), new T.ShaderMaterial({
      uniforms: skyU, depthWrite: false,
      vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 a,b,c; uniform float uNight, uTime; varying vec2 v;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1))) * 43758.5); }
        void main(){ float y = clamp((v.y + 14.) / 34., 0., 1.);
          vec3 col = y < .42 ? mix(c, b, y / .42) : mix(b, a, (y - .42) / .58);
          vec2 cell = floor(v * 3.); col += step(.9965, h(cell)) * uNight * smoothstep(.3,.7,y) * vec3(.8,.9,1.1) * (.72 + .28 * sin(uTime * (.6 + h(cell + 3.) * 1.8) + h(cell + 7.) * 40.));
          vec2 s = v - vec2(-15., 4.5); float d = length(floor(s * 4.) / 4.);
          vec3 disc = mix(vec3(1.6,1.15,.62), vec3(1.1,1.2,1.35), uNight);
          col += disc * (smoothstep(3.1, 2.9, d) * .9 + .35 * exp(-d * .16)) * mix(1., .55, uNight);
          gl_FragColor = vec4(col, 1.); }`,
    }));
    sky.position.set(0, 8, -58); scene.add(sky);
    const farLayers = [[-46, 15, 3, 'far1', 0.25], [-36, 12.5, 8, 'far2', 0.12]].map(([z, h, seed, key, follow]) => {
      const c = S.skyline(1400, 220, seed), t = texture(c);
      t.wrapS = T.RepeatWrapping; t.repeat.x = 2;
      const m = new T.Mesh(new T.PlaneGeometry(200, h), new T.MeshBasicMaterial({ map: t, alphaTest: 0.5, fog: false }));
      m.position.set(40, h / 2 - 1, z); m.userData = { key, follow }; scene.add(m);
      return m;
    });

    // ---- Terreno ----
    const litter = [];
    const trees = data.repos.filter((r) => !r.kind).map((r) => ({ repo: r, art: S.projectTree(r, data.today) }));
    trees.forEach((t) => { if (t.art.growth.vigor < 0.6 || t.repo.language === 'Rust' || t.repo.language === 'Svelte') litter.push({ x: t.repo.x, z: t.repo.z + 0.4, r: t.art.w / PPU * 0.5, ramp: t.art.ramp || S.RAMPS[t.art.growth.species.ramp] }); });
    const span = WORLD.x1 - WORLD.x0, mid = (WORLD.x0 + WORLD.x1) / 2, depth = WORLD.front - WORLD.back;
    const groundMesh = new T.Mesh(new T.PlaneGeometry(span, depth), new T.MeshLambertMaterial({ map: texture(S.ground(WORLD.x0, WORLD.x1, WORLD.back, WORLD.front, pathZ, litter)) }));
    groundMesh.rotation.x = -Math.PI / 2; groundMesh.position.set(mid, 0, (WORLD.back + WORLD.front) / 2); groundMesh.receiveShadow = true; scene.add(groundMesh);
    const TERRACE = 1.7;
    const cliffTex = texture(S.cliff(220, TERRACE * PPU)); cliffTex.wrapS = T.RepeatWrapping; cliffTex.repeat.x = span / 11;
    const wall = new T.Mesh(new T.PlaneGeometry(span, TERRACE), new T.MeshLambertMaterial({ map: cliffTex })); wall.position.set(mid, TERRACE / 2, WORLD.back); wall.receiveShadow = true; scene.add(wall);
    const topTex = texture(S.ground(0, 14, 0, 14, () => 99, [])); topTex.wrapS = topTex.wrapT = T.RepeatWrapping; topTex.repeat.set(span / 14, 2);
    const terrace = new T.Mesh(new T.PlaneGeometry(span, 28), new T.MeshLambertMaterial({ map: topTex })); terrace.rotation.x = -Math.PI / 2; terrace.position.set(mid, TERRACE, WORLD.back - 14); terrace.receiveShadow = true; scene.add(terrace);
    const bank = new T.Mesh(new T.PlaneGeometry(span, 0.9), wall.material); bank.position.set(mid, -0.45, WORLD.front); scene.add(bank);

    const LAMPS = [15.6, 22.6, 29.4, 37.6, 45.2, 51.2, 59, 64.8, 73.2];
    const waterU = { uTime: uniforms.uTime, uNight: uniforms.uNight, lamps: { value: LAMPS.map((x) => x + 0.42) }, fire: { value: data.camp.x + 1.5 }, base: { value: new T.Color() }, hi: { value: new T.Color() } };
    const water = new T.Mesh(new T.PlaneGeometry(span, 14), new T.ShaderMaterial({
      uniforms: waterU,
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `uniform float uTime, uNight, fire, lamps[${LAMPS.length}]; uniform vec3 base, hi; varying vec3 w;
        // Riflesso di una luce: una scia verticale spezzata in righe di pixel dalle increspature.
        float streak(vec2 p, float x, float wide){ float d = abs(p.x - x + sin(p.y * 7. + uTime * 1.3) * .16); return step(d, wide * (.55 + .45 * sin(p.y * 23. - uTime * 2.1))) * smoothstep(10.5, 5., p.y); }
        void main(){ vec2 p = floor(w.xz * vec2(12., 20.)) / vec2(12., 20.);
          float a = sin(p.x * 1.7 + uTime * .7 + sin(p.y * 5.) * 1.2) * sin(p.y * 9. - uTime * .5 + p.x * .6);
          float b = sin(p.x * 3.1 - uTime * .9) * sin(p.y * 13. + p.x);
          vec3 c = base * mix(.62, 1., smoothstep(4.6, 8., w.z));
          c = mix(c, hi, step(.62, a) * .5 + step(.8, b) * .5);
          c = mix(c, hi, step(w.z, 4.78 + .06 * sin(p.x * 3. + uTime)) * .7);
          float lit = 0.; for (int i = 0; i < ${LAMPS.length}; i++) lit += streak(p, lamps[i], .34);
          c += vec3(1., .62, .26) * lit * mix(.12, .75, uNight) + vec3(1., .45, .16) * streak(p, fire, .6) * mix(.25, .9, uNight);
          gl_FragColor = vec4(c, 1.); }`,
    }));
    water.rotation.x = -Math.PI / 2; water.position.set(mid, -0.7, WORLD.front + 7); scene.add(water);

    // ---- Vegetazione di contorno ----
    const r = S.rng(20);
    const busy = (x, z) => Math.hypot(x - data.camp.x - 0.4, (z - data.camp.z) * 0.8) < 2.6 || data.repos.some((q) => Math.abs(q.x - (q.kind ? 0 : 1.5) - x) < 1.3 && z > q.z - 0.2 && z < q.z + 2.2) || data.stones.some((q) => Math.abs(q.x - x) < 1.1 && z > -0.6);
    const nearTree = (x, z, m) => trees.some((t) => Math.abs(t.repo.x - x) < m && Math.abs(t.repo.z - z) < 1.2);
    const onPath = (x, z) => Math.abs(z - pathZ(x)) < 1.05;
    const wild = [
      S.conifer(5, 6.5, S.RAMPS.far), S.conifer(9, 8, S.RAMPS.far), S.conifer(13, 5.6, S.RAMPS.farWarm),
      S.flat(S.tree({ seed: 31, height: 6.4, girth: 1.2, ramp: S.RAMPS.far, fullness: 1, bark: 'farBark' })),
      S.flat(S.tree({ seed: 47, height: 5.4, girth: 1.1, ramp: S.RAMPS.farWarm, fullness: 0.95, bark: 'farBark' })),
      S.flat(S.tree({ seed: 63, height: 7.4, girth: 1.4, ramp: S.RAMPS.far, fullness: 1, bark: 'farBark' })),
    ];
    const wildPlaces = wild.map(() => []);
    for (let x = WORLD.x0 - 4; x < WORLD.x1 + 4; x += 0.95) {
      const k = (r() * wild.length) | 0, z = WORLD.back - 0.8 - Math.pow(r(), 1.4) * 13;
      wildPlaces[k].push([x + r(), TERRACE, z, 0.85 + r() * 0.4, r() < 0.5]);
    }
    wild.forEach((c, i) => scatter(c, wildPlaces[i], 0.05, { shadow: true }));

    const kinds = [
      { c: [1, 2, 3, 4].map((s) => S.tuft(s, S.RAMPS[s < 4 ? 'oak' : 'far'], 13 + s, 7 + s)), n: 1150, sway: 0.06, z: [-8.6, 4.5], s: [0.65, 0.5] },
      { c: [S.fern(1, S.RAMPS.poplar), S.fern(2, S.RAMPS.oak)], n: 110, sway: 0.06, z: [-8.6, -3], s: [0.8, 0.5] },
      { c: [S.bush(2, S.RAMPS.oak, 40, 24), S.bush(7, S.RAMPS.far, 46, 28), S.bush(9, S.RAMPS.poplar, 34, 22)], n: 90, sway: 0.03, z: [-8.7, -4.8], s: [0.9, 0.6], shadow: true },
      { c: [S.flower('#ff9ab0', '#ffe36e'), S.flower('#fff2d0', '#ffb04a'), S.flower('#b99cf0', '#ffe36e'), S.flower('#ff8a4a', '#fff2b8')], n: 260, sway: 0.07, z: [-7, 4.5], s: [0.8, 0.5] },
      { c: [S.rock(4, 26, 16), S.rock(6, 16, 10)], n: 40, sway: 0, z: [-8, -4], s: [0.7, 0.6], shadow: true },
    ];
    kinds.forEach((k) => {
      const places = k.c.map(() => []);
      for (let i = 0; i < k.n; i++) {
        const x = lerp(WORLD.x0, WORLD.x1, r()), z = lerp(k.z[0], k.z[1], r());
        if (onPath(x, z) || busy(x, z) || (k.shadow && nearTree(x, z, 1.4))) continue;
        places[(r() * k.c.length) | 0].push([x, 0, z, k.s[0] + r() * k.s[1], r() < 0.5]);
      }
      k.c.forEach((c, i) => scatter(c, places[i], k.sway, { shadow: k.shadow }));
    });
    // Quinte in primo piano: fuori fuoco, danno profondità quando ci si muove.
    const reeds = [S.tuft(11, S.RAMPS.far, 40, 34), S.bush(12, S.RAMPS.far, 56, 30), S.fern(13, S.RAMPS.far)];
    const reedPlaces = reeds.map(() => []);
    for (let x = WORLD.x0; x < WORLD.x1; x += 4.2 + r() * 5) reedPlaces[(r() * 3) | 0].push([x, -0.9, 7.6 + r() * 1.6, 0.9 + r() * 0.5, r() < 0.5]);
    // Tutto ciò che sta davanti al viandante: nei primi piani si dissolve, per non coprire l'albero.
    const front = [], inFront = (m, wide) => { m.material.transparent = true; front.push({ m, wide }); };
    reeds.forEach((c, i) => inFront(scatter(c, reedPlaces[i], 0.12)));

    // ---- Rovine ----
    // z negativa: dietro gli alberi. Tra il sentiero e la riva: il viandante ci passa dietro. Oltre la riva: quinte fuori fuoco, solo se lo schermo è largo.
    // Quelle basse davanti al sentiero sono più piccole: coprono le gambe, non il viso.
    data.ruins.forEach(({ id, x, z, flip }) => {
      const m = sprite(S.ruin(id), x, z > WORLD.front ? -0.7 : 0, z, { scale: z > 0 && z < WORLD.front && id !== 'arco' ? 0.85 : 1.25, shadow: z < 0 });
      if (flip) { m.scale.x *= -1; m.material.side = T.DoubleSide; }
      if (z > 0) inFront(m, z > WORLD.front);
    });
    const bough = S.bough(8);
    data.boughs.forEach((x, i) => { const m = sprite(bough, x, 4.9, 7.4, { scale: 1.1, shadow: false }); if (i % 2) { m.scale.x *= -1; m.material.side = T.DoubleSide; } inFront(m, true); });

    // ---- Alberi dei progetti ----
    const targets = [], pickables = [];
    function addTarget(id, x, z, height, width, stand) {
      const m = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial());
      m.position.set(x, height / 2, z + 0.3); m.visible = false; m.userData.id = id; scene.add(m);
      const t = { id, x, z, height, width, stand, meshes: [] };
      targets.push(t); pickables.push(m);
      return t;
    }
    trees.forEach(({ repo, art }) => {
      const w = art.w / PPU, h = art.h / PPU;
      const t = addTarget(repo.id, repo.x, repo.z, h, w * 0.92, repo.x + 1.7);
      art.layers.forEach((layer, i) => t.meshes.push(sprite(layer, repo.x, 0, repo.z + [-0.42, 0, 0.42][i], { foot: art.foot, sway: i === 1 ? 0.02 : 0.07 })));
      const e = S.emblem(repo.emblem), ex = repo.x - 1.25 - art.growth.girth * 0.25;
      t.emblem = sprite(e, ex, 0.02, repo.z + 1.15, { scale: 1.5 }); t.emblem.material.side = T.DoubleSide; t.meshes.push(t.emblem);
      t.halo = glow(ex, 0.5, repo.z + 1.2, 2.6, '#ffce7a', 0.1, 0.35);
      t.stand = repo.x + 0.9 + art.growth.girth * 0.35; t.standZ = repo.z + 1.7; t.sign = true;
      const hit = new T.Mesh(new T.PlaneGeometry(1.7, 1.7), new T.MeshBasicMaterial()); hit.visible = false; hit.position.set(ex, 0.75, repo.z + 1.5); hit.userData = { id: repo.id, object: true }; scene.add(hit); pickables.push(hit);
    });
    const site = data.repos.find((q) => q.kind === 'sprout');
    addTarget(site.id, site.x, site.z, 1.6, 1.8, site.x + 1.2).meshes.push(sprite(S.sprout(), site.x, 0, site.z, { sway: 0.05 }));
    glow(site.x, 0.6, site.z + 0.1, 3, '#d8ff8a', 0.35, 0.55);

    const camp = data.camp;
    const campTarget = addTarget('chi-sono', camp.x + 0.6, camp.z, 2.4, 4, camp.x + 2.6);
    campTarget.meshes.push(sprite(S.signpost(), camp.x - 0.5, 0, camp.z - 0.4, { scale: 1.1 }));
    const fire = sprite(S.campfire(), camp.x + 1.5, 0, camp.z + 0.5, { shadow: false }); campTarget.meshes.push(fire);
    const fireGlow = glow(camp.x + 1.5, 0.7, camp.z + 0.6, 5, '#ff9a4a', 0.5, 0.85);
    data.stones.forEach((s) => sprite(S.milestone(s.text), s.x, 0, pathZ(s.x) - 1.35));

    // Il bosco fitto: progetti privati, solo sagome senza nome.
    const grove = data.grove;
    addTarget('bosco-fitto', grove.x, grove.z, 8.5, 13, grove.x - 3);
    const shade = ['#1a2238', '#243049', '#303f5a', '#3f526c', '#56708a'].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
    const silhouettes = [0, 1, 2, 3].map((i) => S.flat(S.tree({ seed: 90 + i * 7, height: 5 + i, girth: 1.2, ramp: shade, fullness: 1, bark: 'shade' })));
    const places = silhouettes.map(() => []);
    for (let i = 0; i < data.groveTrees; i++) places[i % 4].push([grove.x - 6 + (i * 13) / data.groveTrees + r(), 0, -1.8 - ((i * 7) % 5) * 1.1 - i * 0.03, 0.85 + r() * 0.3, i % 2 === 0]);
    silhouettes.forEach((c, i) => scatter(c, places[i], 0.05, { shadow: true }));
    const mists = [];
    for (let i = 0; i < 9; i++) { const m = glow(grove.x - 7 + i * 2, 1 + (i % 3) * 0.7, 0.9 - (i % 3) * 0.5, 9, '#a9c0d8', 0.17, 0.12); m.scale.set(11, 3.4, 1); mists.push(m); }

    // Creature che compaiono solo di notte
    data.creatures.forEach((q) => {
      const isRuin = q.kind === 'ruin', onSign = q.z === null, z = onSign ? pathZ(q.x) - 1.3 : q.z, y = onSign ? 1.02 : 0;
      const t = isRuin ? addTarget(q.id, q.x, z, 3.4, 3, q.x - 2.4) : addTarget(q.id, q.x, z, 2.2, 1.8, q.x - 1.7);
      t.nightOnly = true;
      if (isRuin) {
        // la pietra c'è sempre: di notte si accende e si può raggiungere
        t.meshes.push(sprite(S.ruin(q.id), q.x, 0, z, { scale: 1.25 }));
        const light = S.ruinGlow(q.id);
        t.body = new T.Mesh(footPlane(light.width, light.height), new T.MeshBasicMaterial({ map: texture(light), alphaTest: 0.02, transparent: true, fog: false }));
        t.body.scale.setScalar(1.25); t.body.position.set(q.x, 0, z + 0.03); scene.add(t.body);
        t.halo = glow(q.x, 1.9, z + 0.1, 4.5, q.glow, 0, 0.16); t.labelY = 3.8; t.far = 11.5 - z * 0.3;
        return;
      }
      const m = sprite(S.creature(q.id), q.x, y, z, { shadow: false, scale: 1.15 }); t.meshes.push(m); t.body = m;
      t.halo = glow(q.x, y + 0.5, z + 0.1, q.id === 'funghi' ? 4 : 1.8, q.id === 'funghi' ? '#6ff2e0' : '#ffd890', 0, q.id === 'funghi' ? 0.7 : 0.25);
    });
    const here = (t) => !t.nightOnly || night > 0.6;

    // ---- Luci ----
    const ambient = new T.AmbientLight(); scene.add(ambient);
    const sun = new T.DirectionalLight(); sun.castShadow = true; sun.shadow.mapSize.set(2048, 1024);
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 17, bottom: -13, near: 1, far: 80 }); sun.shadow.bias = -0.002; sun.shadow.radius = 1.5;
    scene.add(sun, sun.target);
    const lampSpots = [];
    const post = S.lanternPost();
    for (const x of LAMPS) { const z = pathZ(x) - 1.5; sprite(post, x, 0, z, { foot: 5 }); const lx = x + 0.42, ly = 1.6; glow(lx, ly, z + 0.05, 2.6, '#ffc46a', 0.3, 0.95); lampSpots.push([lx, ly, z + 0.5]); }
    const fireLight = new T.PointLight('#ff8c3a', 10, 13, 1.7); fireLight.position.set(camp.x + 1.5, 1, camp.z + 1.1); scene.add(fireLight);
    const lamps = [0, 1, 2].map(() => { const l = new T.PointLight('#ffb765', 0, 12, 1.6); scene.add(l); return l; });
    const carry = new T.PointLight('#ffd08a', 0, 7, 1.6); scene.add(carry);

    // Fasci di sole
    const rayC = S.canvas(64, 64); { const x = rayC.getContext('2d'); const g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const v = x.createLinearGradient(0, 0, 0, 64); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = v; x.fillRect(0, 0, 64, 64); }
    const rayMat = new T.MeshBasicMaterial({ map: texture(rayC), color: '#ffcf8a', transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.2 });
    for (let x = -10; x < 112; x += 5.5 + r() * 4) { const m = new T.Mesh(new T.PlaneGeometry(1.6 + r() * 2, 17), rayMat); m.position.set(x, 6, -4.5 - r() * 3); m.rotation.z = 0.62; scene.add(m); }

    // Foschia bassa tra gli alberi lontani: banchi di pixel che scorrono a velocità diverse.
    const hazeTex = texture(S.haze(256, 40, 5)); hazeTex.wrapS = T.RepeatWrapping;
    const haze = [[-9.9, 2.5, 0.010, 0.34], [-13.5, 3.4, -0.006, 0.42]].map(([z, y, speed, alpha]) => {
      const t = hazeTex.clone(); t.needsUpdate = true; t.repeat.x = (span + 20) / 12.8; disposables.push(t);
      const m = new T.Mesh(new T.PlaneGeometry(span + 20, 2.4), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, opacity: alpha }));
      m.position.set(mid, y, z); m.userData = { speed, alpha }; scene.add(m); return m;
    });
    // Uno stormo attraversa il cielo del tramonto. Di notte dorme.
    const birdTex = texture(S.bird()); birdTex.repeat.x = 0.5; birdTex.minFilter = T.NearestFilter;
    const flock = [[0, 0], [-1.3, 0.55], [-1.5, -0.5], [-2.8, 1], [-3.1, -0.9]].map(([dx, dy], i) => {
      const t = birdTex.clone(); t.needsUpdate = true; disposables.push(t);
      const m = new T.Mesh(new T.PlaneGeometry(0.66, 0.42), new T.MeshBasicMaterial({ map: t, alphaTest: 0.5, transparent: true, fog: false, color: '#5b3a4c' }));
      m.userData = { dx, dy, i }; scene.add(m); return m;
    });

    // ---- Particelle: polline di giorno, lucciole di notte, foglie che cadono ----
    const N = 240, pPos = new Float32Array(N * 3), pSeed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pPos.set([r() * 34, 0.3 + r() * 6.5, -8 + r() * 14], i * 3); pSeed[i] = r(); }
    const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pPos, 3)); pg.setAttribute('seed', new T.BufferAttribute(pSeed, 1));
    const pU = { uTime: uniforms.uTime, uNight: uniforms.uNight, uX: { value: 0 }, uScale: { value: 1 } };
    const motes = new T.Points(pg, new T.ShaderMaterial({
      uniforms: pU, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `attribute float seed; uniform float uTime, uNight, uX, uScale; varying float a;
        void main(){ vec3 p = position; p.x += uTime * (.12 + seed * .25); p.x = uX - 17. + mod(p.x - uX, 34.);
          p.y += sin(uTime * (.4 + seed) + seed * 40.) * .4; p.z += cos(uTime * .5 + seed * 60.) * .3;
          float blink = smoothstep(.1, 1., sin(uTime * (1. + seed * 1.6) + seed * 90.));
          a = mix(.35, blink * 1.7, uNight) * step(seed, mix(1., .6, uNight));
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = uScale * mix(.05, .1, uNight) / -mv.z; }`,
      fragmentShader: 'uniform float uNight; varying float a; void main(){ gl_FragColor = vec4(mix(vec3(1.,.85,.55), vec3(.95,1.3,.35), uNight) * a, 1.); }',
    }));
    motes.frustumCulled = false; scene.add(motes);
    const leafSrc = trees.filter((t) => t.art.growth.vigor < 0.6 || t.repo.language === 'Rust' || t.repo.language === 'Svelte');
    const L = leafSrc.length * 26, lp = new Float32Array(L * 3), lc = new Float32Array(L * 3), ls = new Float32Array(L);
    for (let i = 0; i < L; i++) { const t = leafSrc[i % leafSrc.length], w = t.art.w / PPU, h = t.art.h / PPU; lp.set([t.repo.x + (r() - 0.5) * w * 0.8, h * (0.5 + r() * 0.3), t.repo.z + 0.3 + r() * 1.6], i * 3); const c = new T.Color().setRGB(...S.RAMPS[t.art.growth.species.ramp][2 + ((r() * 2) | 0)].map((v) => v / 255), T.SRGBColorSpace); lc.set([c.r, c.g, c.b], i * 3); ls[i] = r(); }
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(lp, 3)); lg.setAttribute('tint', new T.BufferAttribute(lc, 3)); lg.setAttribute('seed', new T.BufferAttribute(ls, 1));
    const leaves = new T.Points(lg, new T.ShaderMaterial({
      uniforms: pU,
      vertexShader: `attribute vec3 tint; attribute float seed; uniform float uTime, uNight, uScale; varying vec3 c;
        void main(){ vec3 p = position; float f = fract(uTime * (.05 + seed * .05) + seed * 7.); p.y *= 1. - f; p.x += f * 2.2 + sin(f * 18. + seed * 9.) * .3; c = tint * mix(1.1, .3, uNight);
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = uScale * .1 / -mv.z; }`,
      fragmentShader: 'varying vec3 c; void main(){ gl_FragColor = vec4(c, 1.); }',
    }));
    leaves.frustumCulled = false; scene.add(leaves);

    // ---- Viandante ----
    const heroTex = S.traveler(), hero = sprite(heroTex, 4.4, 0, pathZ(4.4), {});
    hero.geometry.dispose(); hero.geometry = footPlane(16, 22);
    hero.scale.setScalar(1.3);
    hero.material.map.repeat.x = 0.25; hero.material.map.minFilter = T.NearestFilter; hero.material.side = T.DoubleSide;
    let heroX = 4.4, goalX = 4.4, facing = 1, stride = 0;

    // ---- Post: sfocatura per profondità, bagliore, vignettatura ----
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), postScene = new T.Scene(); quad.frustumCulled = false; postScene.add(quad);
    const half = { type: T.HalfFloatType, depthBuffer: false };
    const main = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }); main.depthTexture = new T.DepthTexture(4, 4);
    const rtA = new T.WebGLRenderTarget(4, 4, half), rtB = new T.WebGLRenderTarget(4, 4, half), rtC = new T.WebGLRenderTarget(4, 4, half), rtD = new T.WebGLRenderTarget(4, 4, half);
    const vs = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
    const blurMat = new T.ShaderMaterial({
      uniforms: { t: { value: null }, d: { value: new T.Vector2() }, cut: { value: 0 } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D t; uniform vec2 d; uniform float cut; varying vec2 v;
        vec3 s(vec2 p){ vec3 c = min(texture2D(t, p).rgb, vec3(4.)); return cut > 0. ? max(c - cut, 0.) : c; }
        void main(){ vec3 c = s(v) * .204; c += (s(v + d * 1.41) + s(v - d * 1.41)) * .304; c += (s(v + d * 3.29) + s(v - d * 3.29)) * .094; gl_FragColor = vec4(c, 1.); }`,
    });
    const outMat = new T.ShaderMaterial({
      uniforms: { sharp: { value: main.texture }, soft: { value: rtB.texture }, bloom: { value: rtD.texture }, depth: { value: main.depthTexture }, focus: { value: 20 }, exposure: { value: 1 }, near: { value: 1 }, far: { value: 120 }, uNight: uniforms.uNight },
      vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D sharp, soft, bloom, depth; uniform float focus, exposure, near, far, uNight; varying vec2 v;
        void main(){ float z = texture2D(depth, v).x; float d = near * far / (far - z * (far - near));
          float coc = clamp((d - focus - 5.) / 12., 0., 1.) + clamp((focus - 6.5 - d) / 3.5, 0., 1.);
          coc = max(coc, smoothstep(.32, .5, abs(v.y - .5)) * .55);
          vec3 c = mix(texture2D(sharp, v).rgb, texture2D(soft, v).rgb, clamp(coc, 0., 1.));
          c += texture2D(bloom, v).rgb * mix(.5, .8, uNight);
          c *= exposure; float l = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(l), c, 1.02);
          c = mix(c, 1. - .5 * exp(-(c - .5) * 2.), step(.5, c));
          vec2 q = v - .5; c *= 1. - dot(q, q) * .62;
          c = max(c, 0.); c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
          gl_FragColor = vec4(c, 1.); }`,
    });
    const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(postScene, ortho); };
    const blur = (from, to, x, y, cut) => { blurMat.uniforms.t.value = from.texture; blurMat.uniforms.d.value.set(x / to.width, y / to.height); blurMat.uniforms.cut.value = cut || 0; pass(blurMat, to); };

    // ---- Stato ----
    let W = 1, H = 1, scale = 1, night = opts.night ? 1 : 0, nightGoal = night, mode = opts.start || 'intro', selected = null, hovered = null, nearest = null, shown = null;
    const mouse = { x: 0, y: 0 }, soft = { x: 0, y: 0 }, cam = { x: 9.2, y: 6.2, z: 25, ly: 3.7, ox: 0, oy: 0 };
    let arrived = null, heroZ = pathZ(4.4), popId = null, popT = 9;
    let running = true, paused = false, raf = 0, last = 0, time = 0, slow = 0.016, frames = 0, stale = true, drawn = '';
    let veil = 1, hoverAt = null, pointer = null, fling = 0;
    // Le ombre degli sprite non oscillano: si ridisegnano solo quando si muove chi le proietta, o il sole che segue la camera.
    renderer.shadowMap.autoUpdate = false;
    let shadowKey = '';
    const onLost = (e) => e.preventDefault(), onRestored = () => { shadowKey = drawn = ''; resize(); wake(); };
    canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onRestored);

    function resize() {
      W = Math.max(1, host.clientWidth); H = Math.max(1, host.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * scale;
      renderer.setPixelRatio(1); renderer.setSize(Math.round(W * dpr), Math.round(H * dpr), false);
      const w = canvas.width, h = canvas.height;
      main.setSize(w, h); rtA.setSize(w >> 1, h >> 1); rtB.setSize(w >> 1, h >> 1); rtC.setSize(w >> 2, h >> 2); rtD.setSize(w >> 2, h >> 2);
      camera.aspect = W / H; camera.fov = W / H < 0.8 ? 36 : 30;
      pU.uScale.value = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
      stale = false; drawn = '';
    }
    const ca = new T.Color(), cb = new T.Color();
    const mix = (key, out) => out.copy(ca.set(DUSK[key])).lerp(cb.set(NIGHT[key]), night);
    function applyHour() {
      uniforms.uNight.value = night;
      mix('skyTop', skyU.a.value); mix('skyMid', skyU.b.value); mix('skyLow', skyU.c.value); mix('fog', scene.fog.color);
      farLayers.forEach((m) => mix(m.userData.key, m.material.color));
      mix('ambient', ambient.color); ambient.intensity = lerp(DUSK.ambientI, NIGHT.ambientI, night);
      mix('sun', sun.color); sun.intensity = lerp(DUSK.sunI, NIGHT.sunI, night);
      mix('water', waterU.base.value); mix('waterHi', waterU.hi.value);
      rayMat.opacity = lerp(0.2, 0.015, night);
      outMat.uniforms.exposure.value = lerp(DUSK.exposure, NIGHT.exposure, night);
      glows.forEach((g) => { g.material.opacity = lerp(g.userData.dusk, g.userData.night, night); });
      haze.forEach((m) => { mix('fog', m.material.color); m.material.color.lerp(ca.set('#ffffff'), 0.22); m.material.opacity = m.userData.alpha * lerp(1, 0.6, night); });
      hero.material.emissive.set('#3a2a20').multiplyScalar(0.25 + night * 0.4);
    }

    function step(dt) {
      const calm = reduced.matches;
      time += calm ? 0 : dt; uniforms.uTime.value = time;
      if (night !== nightGoal) { night = calm ? nightGoal : clamp(night + Math.sign(nightGoal - night) * dt / 1.6, 0, 1); applyHour(); }
      if (fling) { walk(fling * dt); fling = calm || Math.abs(fling) < 0.4 ? 0 : fling * Math.exp(-4.5 * dt); }

      // viandante
      const gap = goalX - heroX, speed = clamp(Math.abs(gap) * 2.4, 3.2, 30);
      const walking = Math.abs(gap) > 0.04;
      if (walking) { heroX = calm ? goalX : heroX + Math.sign(gap) * Math.min(Math.abs(gap), speed * dt); facing = gap > 0 ? 1 : -1; stride += dt * clamp(speed, 5, 13) * 0.95; }
      hero.material.map.offset.x = walking && !calm ? (Math.floor(stride) % 4) / 4 : 0;
      hero.scale.x = 1.3 * facing; 
      const sel = selected && targets.find((t) => t.id === selected);
      // accanto a un albero il viandante lascia il sentiero e gli va vicino
      const toZ = sel && sel.standZ !== undefined && Math.abs(gap) < 4 ? sel.standZ : pathZ(heroX);
      heroZ = calm ? toZ : lerp(heroZ, toZ, ease(5, dt)); hero.position.set(heroX, 0, heroZ);

      // camera
      const tan = Math.tan((camera.fov * Math.PI) / 360), narrow = W < 760;
      let to;
      if (mode === 'intro') to = { x: narrow ? 11.2 : 9.4, y: 6, z: narrow ? 27 : 24.5, ly: 3.9, ox: 0, oy: 0 };
      else if (sel) {
        // primo piano: la terra sta appena sopra il dialogo e la cima della chioma può uscire dall'inquadratura
        const floor = H - (opts.dialog ? opts.dialog.offsetHeight : 170) - (sel.id === 'bosco-fitto' ? 105 : sel.id === 'chi-sono' ? 64 : narrow ? 44 : 40);
        const ppu = Math.min(floor / (sel.height * 0.8), (W * (narrow ? 0.98 : 0.6)) / clamp(sel.width, narrow ? 5.4 : 4, 10), H * 0.18);
        const dist = Math.max(sel.far || 7.5, H / (2 * tan * ppu)), mid = sel.height / 2, side = sel.sign && !compact();
        to = { x: sel.sign ? sel.x : (sel.x + heroX) / 2, y: mid + 0.6, z: sel.z + dist, ly: mid, ox: side ? W * 0.17 : 0, oy: H / 2 + mid * ppu - floor };
      } else {
        // a passeggio: se lo schermo è basso la barra delle tappe coprirebbe il sentiero, e la scena sale quanto basta
        const bar = opts.bar ? opts.bar.offsetHeight : narrow ? 72 : 98, ppu = H / (2 * tan * 21), feet = H / 2 + (3.1 + 1.15) * ppu;
        to = { x: heroX + facing * (narrow ? 0.7 : 1.2), y: 5.1, z: 21, ly: 3.1, ox: 0, oy: Math.max(0, feet - (H - bar)) };
      }
      const k = calm ? 1 : ease(sel || mode === 'intro' ? 2.6 : 3.2, dt);
      for (const key in cam) cam[key] = lerp(cam[key], to[key], k);
      const ms = calm ? 0 : ease(4, dt); soft.x = lerp(soft.x, mouse.x, ms); soft.y = lerp(soft.y, mouse.y, ms);
      const drift = calm ? 0 : Math.sin(time * 0.35) * 0.18;
      camera.position.set(cam.x + soft.x * 1.9 + drift, cam.y - soft.y * 0.9, cam.z);
      camera.lookAt(cam.x + soft.x * 0.5, cam.ly - soft.y * 0.15, sel ? sel.z : -1.5);
      camera.setViewOffset(W, H, cam.ox, cam.oy, W, H);
      camera.updateMatrixWorld();
      outMat.uniforms.focus.value = cam.z + (sel ? -sel.z : 1.5);
      farLayers.forEach((m) => { m.position.x = 40 + (cam.x - 40) * m.userData.follow * 2; }); sky.position.x = cam.x;
      pU.uX.value = cam.x;
      const sx = Math.round(cam.x * 4) / 4;
      sun.position.set(sx - 17, 20, -15); sun.target.position.set(sx, 0, -2);

      if (sel && arrived !== sel.id && Math.abs(goalX - heroX) < 0.1 && Math.abs(cam.z - to.z) < 1.2 && Math.abs(cam.x - to.x) < 0.7) { arrived = sel.id; if (opts.onArrive) opts.onArrive(sel.id); }
      placeOnTree(sel);

      // oggetti che si animano e creature notturne
      popT += dt;
      targets.forEach((t) => {
        if (t.emblem) { const on = t.id === popId && popT < 1.5 && !calm, u = popT / 1.5; t.emblem.position.y = 0.02 + (on ? Math.abs(Math.sin(u * Math.PI * 3)) * 0.8 * (1 - u) : 0); t.emblem.rotation.y = on ? (1 - Math.pow(1 - u, 3)) * Math.PI * 4 : 0; t.halo.scale.setScalar(t.id === popId && popT < 1.5 ? 2.6 + Math.sin(u * Math.PI) * 4 : 2.6); if (t.id === popId && popT < 1.5) t.halo.material.opacity = 0.9; else t.halo.material.opacity = lerp(0.1, 0.35, night); }
        if (t.nightOnly) { t.body.visible = here(t); if (t.body.material.fog === false) t.body.material.opacity = clamp((night - 0.6) / 0.4, 0, 1); }
      });

      // primo piano: sfuma quando si guarda qualcosa da vicino
      veil = calm ? (sel ? 0 : 1) : lerp(veil, sel ? 0 : 1, ease(5, dt));
      front.forEach(({ m, wide }) => { m.visible = veil > 0.03 && !(wide && narrow); m.material.opacity = veil; m.material.alphaTest = 0.5 * veil; });

      // foschia e stormo
      haze.forEach((m) => { m.visible = scale > 0.7; m.material.map.offset.x = time * m.userData.speed; }); // sui dispositivi lenti la foschia è la prima a sparire
      const flight = (time % 46) / 46;
      flock.forEach((m) => {
        const { dx, dy, i } = m.userData;
        m.visible = !calm && night < 0.5 && flight < 0.6;
        m.position.set(cam.x - 22 + flight * 80 + dx * 0.8, 9.1 + dy * 0.7 + Math.sin(time * 0.7 + i) * 0.15, -9);
        m.material.map.offset.x = ((time * 3.2 + i * 0.37) % 1 < 0.55 ? 0 : 0.5);
      });

      // luci vive
      const flick = calm ? 1 : 0.9 + 0.1 * Math.sin(time * 11) * Math.sin(time * 7.3);
      fireLight.intensity = lerp(16, 46, night) * flick; fireGlow.scale.setScalar(5 * flick);
      const near = lampSpots.map((p) => [Math.abs(p[0] - cam.x), p]).sort((a, b) => a[0] - b[0]);
      lamps.forEach((l, i) => { const n = near[i]; l.position.set(...n[1]); l.intensity = lerp(DUSK.lamp, NIGHT.lamp, night) * clamp(1.6 - n[0] / 13, 0, 1); });
      carry.position.set(heroX + facing * 0.5, 0.9, heroZ + 0.6); carry.intensity = lerp(1, 5, night);
      mists.forEach((m, i) => { m.position.x = grove.x - 7 + i * 2 + Math.sin(time * 0.2 + i) * 0.8; });

      // evidenza e cartello
      if (mode === 'walk' && !selected) {
        let best = null, bd = 3.4;
        targets.forEach((t) => { if (!here(t)) return; const d = Math.abs((t.id === 'bosco-fitto' ? clamp(heroX, t.x - 6, t.x + 6) : t.x) - heroX) - (t.nightOnly ? 1.4 : 0); if (d < bd) { bd = d; best = t; } });
        nearest = best ? best.id : null;
      }
      if (hoverAt && mode === 'walk') { const id = pick(hoverAt), other = id === 'object' || id === selected ? null : id; pointer = hoverAt; hoverAt = null; hovered = other; canvas.style.cursor = id && id !== selected ? 'pointer' : 'grab'; }
      // L'etichetta nomina l'albero sotto il puntatore, altrimenti il più vicino a chi cammina. Il nome lo scrive l'interfaccia, quindi va avvisata a ogni cambio.
      const lit = mode === 'walk' ? hovered || (selected ? null : nearest) : null;
      if (lit !== shown) { shown = lit; if (opts.onNear) opts.onNear(lit); }
      targets.forEach((t) => { const goal = t.id === lit ? 0.16 : 0; t.glow = lerp(t.glow || 0, goal, ease(8, dt)); t.meshes.forEach((m) => m.material.color.setRGB(1 + t.glow * 2, 1 + t.glow * 1.7, 1 + t.glow * 1.2)); });
      if (opts.label) {
        const t = lit && targets.find((q) => q.id === lit);
        if (t) {
          const p = new T.Vector3(t.id === 'bosco-fitto' ? clamp(heroX + 2, t.x - 5, t.x + 5) : t.x, t.labelY || Math.min(t.height * 0.5 + 0.9, 3.4), t.z + 1).project(camera), bw = opts.label.offsetWidth;
          let x = (p.x * 0.5 + 0.5) * W - bw / 2, y = (0.5 - p.y * 0.5) * H;
          // in primo piano segue il puntatore, così non finisce dietro al cartello
          if (selected && pointer) { const b = host.getBoundingClientRect(); x = pointer.clientX - b.left - bw / 2; y = Math.max(12, pointer.clientY - b.top - opts.label.offsetHeight - 14); }
          opts.label.style.transform = `translate(${clamp(x, 12, W - bw - 12)}px, ${y}px)`;
        }
        opts.label.style.opacity = t ? 1 : 0; opts.label.style.pointerEvents = t ? 'auto' : 'none';
      }
    }
    // Commit appesi ai rami e cartello: elementi della pagina ancorati a punti del mondo, così seguono la parallasse.
    const at = (x, y, z) => { const p = new T.Vector3(x, y, z).project(camera); return [(p.x * 0.5 + 0.5) * W, (0.5 - p.y * 0.5) * H]; };
    // Impaginazione compatta: la decide il foglio di stile nascondendo il cartello.
    const compact = () => { const sign = opts.sign && opts.sign(); return W < 760 || !!sign && sign.offsetWidth === 0; };
    function placeOnTree(sel) {
      const on = sel && arrived === sel.id && sel.sign, narrow = compact(), tags = opts.tags ? opts.tags().filter(Boolean) : [], sign = opts.sign && opts.sign();
      if (sign) {
        if (on) {
          const [x, y] = at(sel.stand + 0.8, 0, sel.standZ - 0.2), w = sign.offsetWidth, h = sign.offsetHeight;
          sign.style.transform = `translate(${clamp(Math.max(x, W * 0.58), 12, W - w - 24)}px, ${y - h}px)`;
        }
        sign.style.opacity = on ? 1 : 0; sign.style.visibility = on ? 'visible' : 'hidden';
      }
      // due cartellini affiancati sui rami alti, il terzo sotto
      let row = narrow ? 22 : 92;
      tags.forEach((el, i) => {
        if (on) {
          const w = el.offsetWidth, [x, y] = at(sel.x, sel.height * 0.88, sel.z + 0.6), wide = Math.max((at(sel.x + sel.width * 0.25, 0, sel.z)[0] - at(sel.x, 0, sel.z)[0]), w / 2 + 7);
          if (i === 0) row = Math.max(row, y);
          const yy = i === 2 ? row + Math.max(tags[0].offsetHeight, tags[1].offsetHeight) + 24 : row + i * 14;
          el.style.transform = `translate(${clamp(x + [-1, 1, -0.75][i] * wide - w / 2, narrow ? 8 : 20, W - w - 8)}px, ${yy}px)`;
        }
        el.style.opacity = on ? 1 : 0; el.style.visibility = on ? 'visible' : 'hidden';
      });
    }
    // Tutto ciò che, con il movimento ridotto, può cambiare un fotogramma: se è uguale al precedente non si ridisegna.
    const signature = () => [veil, cam.x, cam.y, cam.z, cam.ly, cam.ox, cam.oy, soft.x, soft.y, heroX, heroZ, night, popId && popT < 1.6 ? popT : 0, ...targets.map((t) => t.glow || 0)].map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join();
    function draw() {
      if (stale) resize();
      const pop = popId && popT < 1.6 ? popT.toFixed(2) : '', key = [sun.position.x, heroX.toFixed(2), heroZ.toFixed(2), hero.material.map.offset.x, facing, night > 0.6, pop].join();
      if (key !== shadowKey) { shadowKey = key; renderer.shadowMap.needsUpdate = true; }
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      blur(main, rtA, 1.6, 0); blur(rtA, rtB, 0, 1.6); blur(rtB, rtA, 2.6, 0); blur(rtA, rtB, 0, 2.6);
      blur(rtB, rtC, 1.5, 0, 0.62); blur(rtC, rtD, 0, 1.5); blur(rtD, rtC, 3, 0); blur(rtC, rtD, 0, 3);
      pass(outMat, null);
    }
    function loop(now) {
      raf = 0; if (!running || paused) return;
      const raw = (now - last) / 1000 || 0.016; last = now;
      step(Math.min(raw, 0.05));
      if (!reduced.matches) { draw(); drawn = ''; }
      else { const sig = signature(); if (sig !== drawn || stale) { draw(); drawn = sig; } }
      // Se il dispositivo fatica scende la risoluzione, non la fluidità. Il cambio avviene prima del prossimo disegno, così lo schermo non lampeggia.
      if (++frames > 20 && raw < 0.5) { slow = lerp(slow, raw, 0.06); if (slow > 0.024 && scale > 0.5) { scale = Math.max(0.5, scale - 0.17); slow = 0.016; frames = 0; stale = true; } }
      raf = requestAnimationFrame(loop);
    }
    function wake() { if (running && !paused && !raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } }

    // ---- Input ----
    const ray = new T.Raycaster(), v2 = new T.Vector2();
    function pick(e) {
      const b = host.getBoundingClientRect();
      v2.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2);
      ray.setFromCamera(v2, camera);
      const hits = ray.intersectObjects(pickables).filter((q) => here(targets.find((t) => t.id === q.object.userData.id)));
      const small = hits.find((q) => q.object.userData.object || targets.find((t) => t.id === q.object.userData.id).nightOnly), hit = small || hits[0];
      if (hit && selected && hit.object.userData.object && hit.object.userData.id === selected) return 'object';
      return hit ? hit.object.userData.id : null;
    }
    const LIMIT = [-6, 86];
    const walk = (dx) => { hovered = null; goalX = clamp(goalX + dx, LIMIT[0], LIMIT[1]); };
    let drag = null;
    const on = {
      pointermove(e) {
        const b = host.getBoundingClientRect();
        if (e.pointerType !== 'touch') { mouse.x = ((e.clientX - b.left) / b.width) * 2 - 1; mouse.y = ((e.clientY - b.top) / b.height) * 2 - 1; }
        if (drag) {
          if (e.pointerId !== drag.id) return;
          const dx = e.clientX - drag.x; drag.moved += Math.abs(dx); drag.x = e.clientX;
          const dt = Math.max(1, e.timeStamp - drag.t); drag.t = e.timeStamp; drag.speed = lerp(drag.speed, (-dx / W) * 22 / (dt / 1000), 0.4);
          if (mode === 'walk' && !selected && drag.moved > 5) walk((-dx / W) * 22);
          if (e.pointerType === 'touch') mouse.x = clamp(mouse.x - dx / 160, -1, 1);
        } else if (mode === 'walk' && e.pointerType !== 'touch') hoverAt = { clientX: e.clientX, clientY: e.clientY };
        wake();
      },
      pointerdown(e) {
        if (drag) return;
        drag = { id: e.pointerId, x: e.clientX, t: e.timeStamp, moved: 0, speed: 0 }; fling = 0;
        try { canvas.setPointerCapture(e.pointerId); } catch { /* puntatore già rilasciato */ }
      },
      pointerup(e) {
        const d = drag; if (!d || e.pointerId !== d.id) return;
        drag = null; if (e.pointerType === 'touch') mouse.x = 0;
        if (mode !== 'walk') return;
        // un gesto veloce fa ancora qualche passo
        if (d.moved > 8) { if (!selected && !reduced.matches && e.timeStamp - d.t < 80) fling = clamp(d.speed * 0.6, -14, 14); wake(); return; }
        const id = pick(e); if (id === 'object') { popId = selected; popT = 0; if (opts.onObject) opts.onObject(selected); } else if (id && id !== selected) opts.onPick(id); else if (!id && selected) opts.onPick(null);
        else if (!id) { const b = host.getBoundingClientRect(); walk(((e.clientX - b.left) / b.width - 0.5) * 12); }
      },
      pointercancel(e) { if (drag && e.pointerId === drag.id) { drag = null; mouse.x = 0; } },
      pointerleave(e) { if (opts.label && e.relatedTarget === opts.label) return; hoverAt = hovered = null; if (!drag) mouse.x = mouse.y = 0; },
      wheel(e) { if (mode !== 'walk' || selected) return; e.preventDefault(); walk((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 0.35 : 0.011)); },
    };
    canvas.style.touchAction = 'none';
    for (const k in on) canvas.addEventListener(k, on[k], k === 'wheel' ? { passive: false } : undefined);
    document.addEventListener('visibilitychange', wake);
    const offLabel = (e) => { if (e.relatedTarget !== canvas) hovered = null; };
    if (opts.label) opts.label.addEventListener('pointerleave', offLabel);
    const ro = new ResizeObserver(() => { stale = true; if (!raf) { step(0); draw(); } }); ro.observe(host);
    resize(); applyHour(); wake();

    return {
      walk,
      enter() { mode = 'walk'; },
      goTo(id) { const t = targets.find((q) => q.id === id); if (!t) return; mode = 'walk'; selected = id; arrived = null; hovered = null; fling = 0; goalX = clamp(t.stand, LIMIT[0], LIMIT[1]); },
      release() { selected = null; arrived = null; nearest = null; },
      setPaused(v) { paused = !!v; if (paused) { cancelAnimationFrame(raf); raf = 0; } else wake(); },
      play(id) { popId = id; popT = 0; },
      setNight(v) { nightGoal = v ? 1 : 0; },
      // per le prove: avanza la scena di n secondi e disegna un solo fotogramma
      advance(sec) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; for (let t = 0; t < sec; t += 0.05) step(0.05); draw(); },
      destroy() { running = false; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', wake); if (opts.label) opts.label.removeEventListener('pointerleave', offLabel); canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored); disposables.forEach((d) => d.dispose()); [main, rtA, rtB, rtC, rtD].forEach((t) => t.dispose()); renderer.dispose(); canvas.remove(); },
    };
  }
  window.BoscoForest = { mount };
})();
