// L'interfaccia sopra la scena: dialoghi, cartello, commit appesi ai rami, diario.
import { html, render, Component } from './vendor/htm-preact.module.js';

const GITHUB = 'https://github.com/valerio-bosco';
const DIARY = 'bosco-diario';
const Sprites = window.BoscoSprites;

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const small = window.matchMedia('(max-width: 759px), (max-height: 520px)');
const icon = (d) => html`<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${d} /></svg>`;

const formatDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
function formatSpan(months) {
  const count = (n, one, many) => (n === 1 ? '1 ' + one : n + ' ' + many);
  if (months < 0.23) return 'pochi giorni';
  if (months < 1) return count(Math.max(1, Math.round((months * 30.4) / 7)), 'settimana', 'settimane');
  if (months < 23) return count(Math.round(months), 'mese', 'mesi');
  return count(Math.floor(months / 12), 'anno', 'anni');
}

class Bosco extends Component {
  state = { mode: 'intro', book: false, open: null, near: null, night: false, failed: false, arrived: false, lines: [], page: 0, chars: 0, diary: false, found: {} };
  tagEls = [];

  componentDidMount() {
    try { this.setState({ found: JSON.parse(localStorage.getItem(DIARY)) || {} }); } catch { /* il diario vale solo per questa visita */ }
    this.typing = setInterval(() => this.type(), 30);
    const self = this;
    try {
      this.forest = window.BoscoForest.mount(this.sceneEl, {
        data: this.props.data, label: this.labelEl, night: false,
        onPick: (id) => (id ? this.show(id) : this.hide()),
        onNear: (id) => this.setState({ near: id }),
        onArrive: (id) => this.arrive(id),
        onObject: (id) => this.touch(id),
        tags: () => this.tagEls, sign: () => this.signEl,
        bar: { get offsetHeight() { return self.barEl?.offsetHeight ?? 0; } },
        dialog: { get offsetHeight() { return self.dialogEl ? self.dialogEl.offsetHeight + 16 : 190; } },
      });
    } catch (err) {
      console.error(err);
      this.setState({ failed: true });
    }
  }
  componentDidUpdate(_, before) {
    const { night, book, diary } = this.state;
    if (night !== before.night) this.forest?.setNight(night);
    if ((book || diary) !== (before.book || before.diary)) {
      this.forest?.setPaused?.(book || diary);
    }
    if (this.state.book && !before.book) this.book.showModal();
    if (this.state.diary && !before.diary) this.diaryEl.focus();
    if (!this.state.diary && before.diary) this.focus();
  }
  componentWillUnmount() { clearInterval(this.typing); if (this.forest) this.forest.destroy(); }

  focus() { this.rootEl.focus({ preventScroll: true }); }
  creature(id) { return this.props.data.creatures.find((c) => c.id === id); }
  repo(id) { return this.props.data.repos.find((r) => r.id === id); }
  stops() { return ['chi-sono', ...this.props.data.repos.map((r) => r.id), 'bosco-fitto']; }
  nameOf(id) {
    if (id === 'chi-sono') return 'Chi sono';
    if (id === 'bosco-fitto') return 'Bosco fitto';
    if (id === 'sito') return 'Questo sito';
    const c = this.creature(id), r = this.repo(id);
    if (c) return this.state.found[id] ? c.name : 'Cosa c’è lì?';
    return r ? r.name : '';
  }

  enter() { if (this.forest) this.forest.enter(); this.setState({ mode: 'walk' }); this.focus(); }
  show(id) {
    this.tagEls = [];
    this.setState({ mode: 'walk', open: id, arrived: false, lines: [], page: 0, chars: 0 });
    if (this.forest) this.forest.goTo(id); else this.arrive(id);
  }
  hide() { if (this.forest) this.forest.release(); this.setState({ open: null, arrived: false }); this.focus(); }
  hop(d) { const all = this.stops(), i = all.indexOf(this.state.open); this.show(all[(i + d + all.length) % all.length]); }
  arrive(id) { this.setState({ arrived: true, lines: this.script(id), page: 0, chars: 0 }); this.note(id); }
  touch(id) {
    const r = this.repo(id);
    if (!r || !r.play || !this.state.arrived) return;
    this.say(r.play); this.note('obj:' + id);
  }
  // Una battuta fuori programma: poi il discorso riprende da dov'era.
  say(text) {
    this.setState((s) => {
      const read = s.chars >= (s.lines[s.page] || '').length;
      return { lines: [text, ...s.lines.slice(s.page + (read ? 1 : 0))], page: 0, chars: 0 };
    });
  }
  note(key) {
    this.setState((s) => {
      if (s.found[key]) return null;
      const found = { ...s.found, [key]: 1 };
      try { localStorage.setItem(DIARY, JSON.stringify(found)); } catch { /* memoria non disponibile */ }
      return { found };
    });
  }
  type() {
    const { lines, page, chars, open } = this.state, line = lines[page] || '';
    if (open && chars < line.length) this.setState({ chars: calm.matches ? line.length : Math.min(line.length, chars + 2) });
  }
  advance() {
    const { lines, page, chars } = this.state;
    if (chars < (lines[page] || '').length) this.setState({ chars: lines[page].length });
    else if (page < lines.length - 1) this.setState({ page: page + 1, chars: 0 });
  }

  script(id) {
    const c = this.creature(id), r = this.repo(id);
    if (c) return [c.line];
    if (id === 'chi-sono') return this.props.data.about;
    if (id === 'bosco-fitto') return ['Oltre la nebbia ci sono altri progetti, privati. Si vedono le sagome, non i nomi.', 'Quando uno diventa pubblico la nebbia si apre, e l’albero trova posto lungo il sentiero.'];
    if (r.kind) return [r.summary];
    const g = Sprites.growth(r, this.props.data.today), age = formatSpan(g.age), idle = formatSpan(g.idle);
    const kin = { acero: 'È un acero', quercia: 'È una quercia', ciliegio: 'È un ciliegio', betulla: 'È una betulla', pioppo: 'È un pioppo' }[g.species.label];
    const size = g.height > 7.5 ? 'Questo è tra i più alti del bosco' : g.height > 5 ? 'Questo è cresciuto bene' : 'Questo è ancora piccolo';
    const crown = g.vigor > 0.9 ? 'La chioma è piena perché ci ho lavorato da poco.' : (g.vigor > 0.25 ? 'Le foglie iniziano a ingiallire' : 'Ha le foglie d’autunno') + ': non lo tocco da ' + idle + '.';
    const flat = !this.forest;
    return [
      ...(small.matches || flat ? [r.summary] : []),
      `${size}: ${r.commits} commit e ${r.files} file.` + (flat ? '' : ' Gli ultimi li trovi appesi ai rami.'),
      `L’ho piantato ${age} fa. ${crown}`,
      `${kin}, come ogni albero in cui prevale ${r.language}. E ai suoi piedi c’è ${r.object}: prova a toccarlo.`,
    ];
  }

  onKey(e) {
    const { diary, open, mode, near } = this.state;
    if (diary) { if (e.key === 'Escape') this.setState({ diary: false }); return; }
    if (e.key === 'Escape' && open) { this.hide(); return; }
    if (mode !== 'walk') return;
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d) { e.preventDefault(); if (open) this.hop(d); else if (this.forest) this.forest.walk(d * 1.6); }
    else if ((e.key === 'Enter' || e.key === ' ') && e.target === this.rootEl) { e.preventDefault(); if (open) this.advance(); else if (near) this.show(near); }
  }

  chapters() {
    const { repos, creatures, today } = this.props.data, withObject = repos.filter((r) => r.emblem);
    this.art = this.art || {
      trees: repos.map((r) => (r.kind ? Sprites.sprout() : Sprites.flat(Sprites.projectTree(r, today))).toDataURL()),
      objects: withObject.map((r) => Sprites.emblem(r.emblem).toDataURL()),
      creatures: creatures.map((c) => Sprites.creature(c.id).toDataURL()),
    };
    return [
      { title: 'Alberi incontrati', hint: 'Da trovare', items: repos.map((r, i) => ({ key: r.id, name: r.kind ? 'Questo sito' : r.name, src: this.art.trees[i] })) },
      { title: 'Oggetti risvegliati', hint: 'Dorme', items: withObject.map((r, i) => ({ key: 'obj:' + r.id, name: r.name, src: this.art.objects[i] })) },
      { title: 'Creature della notte', hint: 'Solo di notte', items: creatures.map((c, i) => ({ key: c.id, name: c.name, src: this.art.creatures[i] })) },
    ];
  }
  drawFace(el) {
    if (!el) return;
    const x = el.getContext('2d');
    x.clearRect(0, 0, 16, 16); x.imageSmoothingEnabled = false;
    x.drawImage(Sprites.traveler(), 1, 1, 13, 13, 1, 3, 13, 13);
  }

  renderTop() {
    const { open, night, found } = this.state, { repos, creatures } = this.props.data;
    const keys = [...repos.map((r) => r.id), ...repos.filter((r) => r.emblem).map((r) => 'obj:' + r.id), ...creatures.map((c) => c.id)];
    return html`<div class=${open ? 'top away' : 'top'}>
      <button class="name" aria-label="Valerio Bosco, chi sono" onClick=${() => this.show('chi-sono')}>Valerio Bosco</button>
      ${!open && html`<button class="quiet" onClick=${() => this.setState({ book: true })}>Erbario</button>`}
      ${!this.state.failed && html`<button class="quiet" onClick=${() => { if (night && this.creature(open)) this.hide(); this.setState({ night: !night }); }}>${night ? 'Tramonto' : 'Notte'}</button>`}
      <button class="quiet" onClick=${() => this.setState({ diary: true })}>Diario ${keys.filter((k) => found[k]).length}/${keys.length}</button>
    </div>`;
  }
  renderPath() {
    return html`<div class="path" ref=${(el) => { this.barEl = el; }}>
      <nav aria-label="Tappe del sentiero">${this.stops().map((id) => html`<button key=${id} class=${'quiet light' + (id === this.state.near ? ' near' : '')} onClick=${() => this.show(id)}>${this.nameOf(id)}</button>`)}</nav>
      ${!this.state.failed && html`<p class="wide">Scorri, trascina o usa le frecce per camminare. Più vai a destra, più torni indietro nel tempo.</p>`}
    </div>`;
  }
  renderTree(tree) {
    return html`<div key=${tree.id}>
      ${tree.log.map(([date, text], i) => html`<div class="tagbox" ref=${(el) => { this.tagEls[i] = el; }}>
        <button class="tag" aria-label=${'Leggi il commit: ' + text} onClick=${() => this.say(`«${text}». Commit del ${formatDate(date)}.`)}><span class="text">${text}</span><time datetime=${date}>${formatDate(date)}</time></button>
      </div>`)}
      <section class="sign" aria-label="Cartello del progetto" ref=${(el) => { this.signEl = el; }}>
        <div class="board">
          <h2>${tree.name.replace(/_/g, '_\u200b')}</h2>
          <p>${tree.summary}</p>
          <p class="facts">Piantato il ${formatDate(tree.born)}. ${tree.languages.join(', ')}.</p>
          <a class="primary" href=${`${GITHUB}/${tree.name}`} target="_blank" rel="noopener">Apri la repo su GitHub</a>
        </div>
      </section>
    </div>`;
  }
  renderDialog(tree) {
    const { open, lines, page, chars } = this.state, line = lines[page] || '';
    return html`<section class="dialog" aria-label="Dialogo" ref=${(el) => { this.dialogEl = el; }}>
      <canvas class="wide" width="16" height="16" aria-hidden="true" ref=${this.drawFace}></canvas>
      <div class="talk">
        <header>
          <span class="who wide">Valerio</span><h2 class="compact">${this.nameOf(open)}</h2>
          ${!this.creature(open) && html`
            <button class="quiet bare icon" aria-label="Tappa precedente" onClick=${() => this.hop(-1)}>${icon('M12 4l-6 6 6 6')}</button>
            <button class="quiet bare icon" aria-label="Tappa successiva" onClick=${() => this.hop(1)}>${icon('M8 4l6 6-6 6')}</button>`}
          <button class="quiet bare close" aria-label="Torna al sentiero" onClick=${() => this.hide()}><span class="wide">Torna al sentiero</span><span class="compact">${icon('M4 4l12 12M16 4L4 16')}</span></button>
        </header>
        <p class="speech" aria-hidden="true">${line.slice(0, chars)}</p>
        <p class="sr" aria-live="polite">${line}</p>
        <div class="actions">
          ${(chars < line.length || page < lines.length - 1) && html`<button class="primary" onClick=${() => this.advance()}>Continua</button>`}
          ${tree && html`<button class="quiet light" onClick=${() => { if (this.forest) this.forest.play(open); this.touch(open); }}>Tocca ${tree.touch}</button>`}
          ${open === 'chi-sono' && html`<a class="link" href=${GITHUB} target="_blank" rel="noopener">Il mio profilo GitHub</a>`}
          ${tree && html`<a class="link compact" href=${`${GITHUB}/${tree.name}`} target="_blank" rel="noopener">Apri la repo su GitHub</a>`}
        </div>
      </div>
    </section>`;
  }
  renderHerbarium() {
    const { repos } = this.props.data;
    const featured = repos.filter((r) => r.featured);
    const groups = [
      ['Da dove cominciare', featured],
      [featured.length ? 'Gli altri alberi' : 'Tutti gli alberi', repos.filter((r) => !r.featured)],
    ];
    const trees = new Map(this.chapters()[0].items.map((t) => [t.key, t.src]));
    const visit = (id) => {
      this.book.close();
      this.setState({ book: false });
      this.focus();
      this.show(id);
    };
    return html`<dialog class="book" aria-labelledby="book-title" ref=${(el) => { this.book = el; }}
      onClose=${() => this.setState({ book: false })} onKeyDown=${(e) => e.stopPropagation()}>
      <header>
        <div><small>Valerio Bosco · ${repos.length} progetti</small><h2 id="book-title">Erbario</h2></div>
        <button class="quiet" onClick=${() => this.book.close()}>Chiudi ×</button>
      </header>
      ${groups.map(([title, entries]) => entries.length > 0 && html`<section key=${title}>
        <h3>${title}</h3>
        ${entries.map((r) => html`<article key=${r.id}>
          <img alt="" src=${trees.get(r.id)} />
          <div>
            <strong>${r.title || this.nameOf(r.id)}</strong> <b>${r.language}</b>
            <p>${r.summary}</p>
            <button aria-label=${'Vai all’albero di ' + r.name} onClick=${() => visit(r.id)}>Vai all’albero →</button>
            <a href=${GITHUB + '/' + r.name} aria-label=${'Codice di ' + r.name + ' su GitHub'} target="_blank" rel="noopener">Codice ↗</a>
          </div>
        </article>`)}
      </section>`)}
    </dialog>`;
  }

  renderDiary() {
    const { found } = this.state, close = () => this.setState({ diary: false });
    return html`<div class="veil" onClick=${(e) => e.target === e.currentTarget && close()}>
      <section class="diary" role="dialog" aria-modal="true" aria-label="Diario del bosco">
        <header><h2>Diario del bosco</h2><button ref=${(el) => { this.diaryEl = el; }} onClick=${close}>Chiudi</button></header>
        ${this.chapters().map((c) => html`<div key=${c.title}>
          <h3>${c.title}: ${c.items.filter((i) => found[i.key]).length} di ${c.items.length}</h3>
          <ul>${c.items.map((i) => html`<li key=${i.key} class=${found[i.key] ? '' : 'hidden'}><img src=${i.src} alt="" />${found[i.key] ? i.name : c.hint}</li>`)}</ul>
        </div>`)}
      </section>
    </div>`;
  }

  render(_, { mode, open, near, arrived, diary, failed }) {
    const repo = this.repo(open), tree = repo && !repo.kind ? repo : null;
    return html`<main class=${'stage' + (failed ? ' no3d' : '')} tabindex="0" aria-label="Il bosco di Valerio" ref=${(el) => { this.rootEl = el; }} onKeyDown=${(e) => this.onKey(e)}>
      <div class="scene" ref=${(el) => { this.sceneEl = el; }}></div>
      <button class="label" tabindex="-1" ref=${(el) => { this.labelEl = el; }} onClick=${() => near && this.show(near)}>${this.nameOf(near)}</button>
      ${mode === 'intro' && html`<div class="cover">
        <div class="intro">
          <small>Software engineer</small>
          <h1>Valerio Bosco</h1>
          <p>Ho trasformato un telefono in un server e scritto pedali per chitarra in Rust. Qui ogni progetto cresce come un albero, un commit alla volta.</p>
          <div class="choices">
            <button class="primary" onClick=${() => this.enter()}>Entra nel bosco →</button>
            <button class="index-btn" onClick=${() => this.setState({ book: true })}>Sfoglia i progetti</button>
          </div>
          <a href=${GITHUB} target="_blank" rel="noopener">GitHub ↗</a>
        </div></div>`}
      ${this.state.book && this.renderHerbarium()}
      ${mode === 'walk' && this.renderTop()}
      ${mode === 'walk' && !open && this.renderPath()}
      ${tree && this.renderTree(tree)}
      ${open && arrived && this.renderDialog(tree)}
      ${diary && this.renderDiary()}
      ${failed && !open && mode === 'walk' && html`<p class="notice">Vista 2D · Scegli una tappa in basso o sfoglia l’Erbario.</p>`}
    </main>`;
  }
}

const root = document.getElementById('bosco');
try {
  const res = await fetch('data/forest.json');
  if (!res.ok) throw new Error('forest.json: ' + res.status);
  const data = { ...(await res.json()), today: new Date().toISOString().slice(0, 10) };
  render(html`<${Bosco} data=${data} />`, root);
} catch (err) {
  console.error(err);
  render(html`<p class="notice">Il bosco non si è caricato. Ricarica la pagina, oppure guarda i miei progetti su <a href=${GITHUB}>GitHub</a>.</p>`, root);
}
