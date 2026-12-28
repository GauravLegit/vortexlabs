/* The "Edit my website" page.
   Everything is edited here in the browser. Nothing changes on the website until Publish,
   which saves all changes to GitHub in one go. */
(() => {
  const REPO = 'GauravLegit/vortexlabs';
  const BRANCH = 'main';
  const API = `https://api.github.com/repos/${REPO}`;
  const KEY = 'vortex_gh_token';
  const KEY_PAGE = 'https://github.com/settings/personal-access-tokens/new?name=VortexLabs%20website&description=Lets%20me%20edit%20vortexlabs.bond&target_name=GauravLegit&expires_in=365&contents=write';
  const MAX_SIDE = 1920;
  const RESERVED = ['index', 'admin', '404', 'gallery', 'assets', 'media', 'content', 'build'];

  const app = document.getElementById('app');
  const dialog = document.getElementById('dialog');
  const toastBox = document.getElementById('toast');

  let token = '';
  let practice = false;
  let content = null;       // what is being edited
  let saved = '';           // JSON of what is on the website
  let baseSha = '';         // GitHub's id of the content.json we started from
  let uploads = new Map();  // new pictures: path -> Blob
  let links = new Map();    // path -> temporary address, to show new pictures
  let view = { tab: 'projects' };
  let undoStack = [];
  let busy = false;

  /* ---------- small helpers ---------- */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));
    return el;
  }
  let toastTimer;
  function toast(text, ms = 4500) {
    toastBox.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastBox.textContent = ''; }, ms);
  }
  const srcOf = (p) => links.get(p) || VLRender.path(p);
  const dirty = () => JSON.stringify(content) !== saved;
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const byId = (id) => content.projects.find((p) => p.id === id);

  function closeDialog() { if (dialog.open) dialog.close(); dialog.replaceChildren(); dialog.className = ''; }
  dialog.addEventListener('cancel', (e) => { if (busy) e.preventDefault(); });
  function openDialog(title, body, opts = {}) {
    closeDialog();
    dialog.className = opts.small ? 'small' : '';
    dialog.append(
      h('div', { class: 'dlg-head' }, h('h2', { id: 'dlg-title' }, title), h('div', { class: 'row' }, opts.tools, h('button', { type: 'button', onclick: closeDialog }, 'Close'))),
      h('div', { class: 'dlg-body' }, body));
    dialog.setAttribute('aria-labelledby', 'dlg-title');
    dialog.showModal();
  }
  function ask(title, text, yes, onYes, danger) {
    openDialog(title, [h('p', {}, text), h('div', { class: 'row' },
      h('button', { type: 'button', class: danger ? 'danger' : 'main-btn', onclick: () => { closeDialog(); onYes(); } }, yes),
      h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))], { small: true });
  }

  /* ---------- draft: survives closing the tab ---------- */
  const db = () => new Promise((ok, no) => {
    const r = indexedDB.open('vortexlabs-admin', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('draft');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  async function draft(mode, value) {
    try {
      const d = await db();
      return await new Promise((ok, no) => {
        const s = d.transaction('draft', mode === 'get' ? 'readonly' : 'readwrite').objectStore('draft');
        const r = mode === 'get' ? s.get('now') : mode === 'set' ? s.put(value, 'now') : s.delete('now');
        r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
      });
    } catch { return undefined; }
  }
  let draftTimer;
  function keepDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      if (practice) return;
      if (dirty()) draft('set', { content, uploads, baseSha });
      else draft('del');
    }, 400);
  }

  /* ---------- changing things ---------- */
  function remember() {
    const now = JSON.stringify(content);
    if (undoStack[undoStack.length - 1] !== now) undoStack.push(now);
    if (undoStack.length > 60) undoStack.shift();
  }
  function change(fn, message) {
    remember(); fn(); keepDraft(); draw();
    if (message) toast(message);
  }
  function undo() {
    let last = undoStack.pop();
    while (last && last === JSON.stringify(content)) last = undoStack.pop();
    if (!last) return;
    content = JSON.parse(last);
    if (view.id && !byId(view.id)) view = { tab: 'projects' };
    keepDraft(); draw(); toast('Undone');
  }
  const move = (list, from, to) => { if (to >= 0 && to < list.length) list.splice(to, 0, list.splice(from, 1)[0]); };

  /* A labelled text box tied to one value */
  function field(label, obj, key, o = {}) {
    let armed = true;
    const input = h(o.area ? 'textarea' : 'input', o.area ? { rows: o.rows || 3 } : { type: o.type || 'text', step: o.step, min: o.min, max: o.max });
    if (o.placeholder) input.placeholder = o.placeholder;
    input.value = obj[key] ?? '';
    input.addEventListener('focus', () => { armed = true; });
    input.addEventListener('input', () => {
      if (armed) { remember(); armed = false; }
      obj[key] = o.type === 'number' ? (input.value === '' ? '' : Number(input.value)) : input.value;
      keepDraft(); drawBar();
    });
    return h('label', { class: 'field' }, h('span', {}, label), o.help && h('small', {}, o.help), input);
  }

  /* ---------- pictures ---------- */
  async function shrink(file) {
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { throw new Error(`"${file.name}" is not a picture this browser can open. Use PNG, JPG or WebP.`); }
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    let blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.86));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
    return { blob, w: c.width, h: c.height, ext: blob.type === 'image/webp' ? 'webp' : 'jpg' };
  }
  async function addPictures(files, folder) {
    const out = [], problems = [];
    let n = 0;
    for (const f of files) {
      toast(`Preparing picture ${++n} of ${files.length}`, 60000);
      try {
        const s = await shrink(f);
        const src = `media/${folder}/${newId()}.${s.ext}`;
        uploads.set(src, s.blob); links.set(src, URL.createObjectURL(s.blob));
        out.push({ src, w: s.w, h: s.h, caption: '' });
      } catch (e) { problems.push(e.message); }
    }
    toast(problems.length ? problems.join(' ') : `${out.length} picture${out.length === 1 ? '' : 's'} added`, problems.length ? 9000 : 3500);
    return out;
  }
  function dropZone(text, multiple, onFiles) {
    const input = h('input', { type: 'file', accept: 'image/*', multiple });
    const zone = h('label', { class: 'drop' }, h('strong', {}, text), h('br'), multiple ? 'Drag pictures here, or click to choose. You can pick many at once.' : 'Drag a picture here, or click to choose one.', input);
    const take = (list) => { const f = [...list]; if (f.length) onFiles(multiple ? f : f.slice(0, 1)); };
    input.addEventListener('change', () => take(input.files));
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('over'));
    zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); take(e.dataTransfer.files); });
    return zone;
  }
  // A picture dropped beside the box must not replace the whole page
  ['dragover', 'drop'].forEach((t) => window.addEventListener(t, (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); }));

  function photoGrid(list, extra) {
    let from = null;
    return h('div', { class: 'photos' }, list.map((p, i) => {
      const cap = h('input', { type: 'text', placeholder: 'Caption (optional)', 'aria-label': `Caption for picture ${i + 1}` });
      cap.value = p.caption || '';
      let armed = true;
      cap.addEventListener('focus', () => { armed = true; });
      cap.addEventListener('input', () => { if (armed) { remember(); armed = false; } p.caption = cap.value; keepDraft(); drawBar(); });
      const box = h('div', { class: 'photo' },
        h('img', { src: srcOf(p.src), alt: p.caption || `Picture ${i + 1}`, draggable: 'true', loading: 'lazy' }),
        h('div', { class: 'in' }, cap, h('div', { class: 'row' },
          h('button', { type: 'button', 'aria-label': 'Move earlier', title: 'Move earlier', disabled: i === 0, onclick: () => change(() => move(list, i, i - 1)) }, '←'),
          h('button', { type: 'button', 'aria-label': 'Move later', title: 'Move later', disabled: i === list.length - 1, onclick: () => change(() => move(list, i, i + 1)) }, '→'),
          extra && extra(p),
          h('button', { type: 'button', class: 'danger', onclick: () => change(() => list.splice(i, 1), 'Picture removed. Press Undo to bring it back.') }, 'Remove'))));
      box.addEventListener('dragstart', (e) => { if (e.target.tagName !== 'IMG') return; from = i; box.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); });
      box.addEventListener('dragend', () => { from = null; box.classList.remove('dragging'); });
      box.addEventListener('dragover', (e) => { if (from != null) { e.preventDefault(); box.classList.add('target'); } });
      box.addEventListener('dragleave', () => box.classList.remove('target'));
      box.addEventListener('drop', (e) => { if (from != null) { e.preventDefault(); const f = from; from = null; if (f !== i) change(() => move(list, f, i)); else box.classList.remove('target'); } });
      return box;
    }));
  }

  /* ---------- screens ---------- */
  const TABS = [['projects', 'Projects'], ['reviews', 'Reviews'], ['services', 'Services'], ['questions', 'Before you order'], ['home', 'Home page'], ['contact', 'Contact']];

  function drawBar() {
    const bar = document.getElementById('bar');
    if (!bar) return;
    const d = dirty();
    bar.replaceChildren(h('div', { class: 'bar-in' },
      h('div', { class: 'bar-state' }, h('strong', {}, practice ? 'Practice mode' : d ? 'You have changes that are not on the website yet' : 'Everything is published')),
      h('button', { type: 'button', disabled: !undoStack.length, onclick: undo }, 'Undo'),
      h('button', { type: 'button', onclick: preview }, 'Preview'),
      h('button', { type: 'button', class: 'main-btn', disabled: !practice && !d, onclick: practice ? () => { practice = false; content = null; uploads.clear(); undoStack = []; setup(); } : confirmPublish }, practice ? 'Connect to publish' : 'Publish')));
  }

  function draw() {
    const y = scrollY;
    const body = view.id ? projectEditor(byId(view.id)) : { projects, reviews, services, questions, home, contact }[view.tab]();
    app.replaceChildren(
      h('header', { class: 'bar', id: 'bar' }),
      h('div', { class: 'layout' },
        h('nav', { class: 'tabs', 'aria-label': 'Parts of the website' }, TABS.map(([id, name]) => h('button', { type: 'button', 'aria-current': view.tab === id ? 'page' : null, onclick: () => go({ tab: id }) }, name)),
          h('button', { type: 'button', onclick: more }, 'More')),
        h('main', {}, body)));
    drawBar();
    scrollTo(0, y);
  }
  function go(v) { view = v; draw(); scrollTo(0, 0); }

  const head = (title, text, btn) => h('div', { class: 'head' }, h('div', {}, h('h1', {}, title), text && h('p', { class: 'soft' }, text)), btn);
  const orderButtons = (list, i) => [
    h('button', { type: 'button', 'aria-label': 'Move up', title: 'Move up', disabled: i === 0, onclick: () => change(() => move(list, i, i - 1)) }, '↑'),
    h('button', { type: 'button', 'aria-label': 'Move down', title: 'Move down', disabled: i === list.length - 1, onclick: () => change(() => move(list, i, i + 1)) }, '↓')];
  const hideButton = (x) => h('button', { type: 'button', onclick: () => change(() => { x.hidden = !x.hidden; }, x.hidden ? 'It will show again after you publish' : 'It will be hidden after you publish') }, x.hidden ? 'Show' : 'Hide');

  function projects() {
    const list = content.projects;
    return [head('Projects', 'The first project is shown biggest on the home page.', h('button', { type: 'button', class: 'main-btn', onclick: addProject }, 'Add project')),
      list.map((p, i) => h('div', { class: 'item' },
        p.cover ? h('img', { class: 'thumb', src: srcOf(p.cover), alt: '' }) : h('div', { class: 'thumb' }),
        h('div', {}, h('h2', {}, p.title || 'No name yet', ' ', p.hidden && h('span', { class: 'tag' }, 'Hidden')), h('p', { class: 'soft' }, `${{ private: 'Private, ', concept: 'Concept, ' }[p.visibility] || ''}${p.type || 'No type'}, ${p.photos.length} picture${p.photos.length === 1 ? '' : 's'}`)),
        h('div', { class: 'row' }, orderButtons(list, i), hideButton(p), h('button', { type: 'button', onclick: () => go({ tab: 'projects', id: p.id }) }, 'Edit'))))];
  }

  function addProject() {
    const input = h('input', { type: 'text', maxLength: 60 });
    const err = h('p', { class: 'error', hidden: true, role: 'alert' });
    const save = (e) => {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) { err.textContent = 'Type a name first.'; err.hidden = false; return; }
      const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'project';
      let id = base, n = 2;
      while (RESERVED.includes(id) || byId(id)) id = `${base}-${n++}`;
      closeDialog();
      view = { tab: 'projects', id };
      change(() => content.projects.push({ id, title, type: '', version: '', status: '', visibility: 'public', links: [], summary: '', description: '', cover: '', photos: [], hidden: false }));
      scrollTo(0, 0);
    };
    openDialog('Add project', h('form', { onsubmit: save }, h('label', { class: 'field' }, h('span', {}, 'Project name'), input), err, h('div', { class: 'row' }, h('button', { type: 'submit', class: 'main-btn' }, 'Add project'))), { small: true });
    input.focus();
  }

  function projectEditor(p) {
    return [
      h('div', { class: 'row', style: 'margin-bottom:18px' }, h('button', { type: 'button', onclick: () => go({ tab: 'projects' }) }, 'Back to projects')),
      head(p.title || 'Project', p.hidden ? 'This project is hidden from the website.' : null, h('div', { class: 'row' }, hideButton(p),
        h('button', { type: 'button', class: 'danger', onclick: () => ask('Delete this project?', `"${p.title}" and its pictures will leave the website when you publish. You can press Undo before that.`, 'Delete project', () => { view = { tab: 'projects' }; change(() => { content.projects = content.projects.filter((x) => x.id !== p.id); }, 'Project deleted. Press Undo to bring it back.'); }, true) }, 'Delete'))),
      h('section', { class: 'panel' }, h('h2', {}, 'Details'),
        field('Name', p, 'title'),
        h('div', { class: 'two' }, field('Type', p, 'type', { placeholder: 'Plugin, Server setup, Discord bot, Minecraft skin, Texture pack, 3D model' }), field('Version', p, 'version', { placeholder: 'Minecraft 1.21' })),
        field('One-line summary', p, 'summary', { area: true, rows: 2, help: 'Shown on the home page.' }),
        field('Full description', p, 'description', { area: true, rows: 7, help: "Shown on the project's own page. Leave an empty line to start a new paragraph." }),
        field('Note', p, 'status', { help: 'Optional. For example: Coming soon.' }),
      ),
      accessPanel(p),
      h('section', { class: 'panel' }, h('h2', {}, 'Main picture'),
        p.cover && h('img', { class: 'cover', src: srcOf(p.cover), alt: 'Current main picture' }),
        dropZone(p.cover ? 'Change the main picture' : 'Add a main picture', false, async (f) => { const [x] = await addPictures(f, p.id); if (x) change(() => { p.cover = x.src; }); }),
        h('p', { class: 'soft' }, 'A wide picture works best, about twice as wide as it is tall.')),
      h('section', { class: 'panel' }, h('h2', {}, `Screenshots (${p.photos.length})`),
        dropZone('Add screenshots', true, async (f) => { const x = await addPictures(f, p.id); if (x.length) change(() => p.photos.push(...x)); }),
        photoGrid(p.photos, (x) => h('button', { type: 'button', onclick: () => change(() => { p.cover = x.src; }, 'Set as the main picture') }, 'Use as main')))];
  }

  const KINDS = [
    ['public', 'Public', 'Anyone can get it. You can add links.'],
    ['private', 'Private or personal', 'Shows "This is a private project" and no links.'],
    ['concept', 'Concept', 'An idea or demo, clearly labelled as not built for a client.']];
  function accessPanel(p) {
    const kind = p.visibility || 'public';
    p.links = p.links || [];
    return h('section', { class: 'panel' }, h('h2', {}, 'Public or private'),
      h('fieldset', { class: 'choices' }, h('legend', {}, 'What kind of project is this?'),
        KINDS.map(([id, name, help]) => h('label', {}, h('input', { type: 'radio', name: 'kind', value: id, checked: kind === id, onchange: () => {
          change(() => { p.visibility = id; if (id === 'public' && !p.links.length) p.links.push({ title: '', url: '' }); });
          const el = document.querySelector(`input[name=kind][value=${id}]`); if (el) el.focus({ preventScroll: true });
        } }), h('strong', {}, name), h('small', {}, help)))),
      kind === 'public' && [
        h('h3', { style: 'margin-bottom:12px' }, 'Links'),
        p.links.map((l, i) => h('div', { class: 'link-row' },
          field('Title', l, 'title', { placeholder: 'Buy on BuiltByBit' }), field('Link', l, 'url', { type: 'url', placeholder: 'https://' }),
          h('button', { type: 'button', class: 'danger', 'aria-label': `Remove link ${i + 1}`, onclick: () => change(() => p.links.splice(i, 1), 'Link removed. Press Undo to bring it back.') }, 'Remove'))),
        h('button', { type: 'button', onclick: () => { change(() => p.links.push({ title: '', url: '' })); const t = document.querySelectorAll('.link-row'); t[t.length - 1].querySelector('input').focus(); } }, 'Add link'),
        h('p', { class: 'soft', style: 'margin-top:12px' }, 'Visitors see the title, and clicking it opens the link.')],
      kind === 'private' && h('p', { class: 'soft' }, 'The text and pictures you add still show on the website, so leave out anything secret. Links you typed earlier are removed when you publish.'));
  }

  function questions() {
    const list = content.faq = content.faq || [];
    return [head('Before you order', 'Clear answers build trust. Only show answers that are true for you.', h('button', { type: 'button', class: 'main-btn', onclick: () => { change(() => list.push({ question: '', answer: '', hidden: false })); scrollTo(0, document.body.scrollHeight); } }, 'Add question')),
      list.map((q, i) => h('section', { class: 'panel' },
        h('div', { class: 'head' }, h('h2', {}, q.question || 'New question', ' ', q.hidden && h('span', { class: 'tag' }, 'Hidden')), h('div', { class: 'row' }, orderButtons(list, i), hideButton(q),
          h('button', { type: 'button', class: 'danger', onclick: () => change(() => list.splice(i, 1), 'Question deleted. Press Undo to bring it back.') }, 'Delete'))),
        field('Question', q, 'question'), field('Answer', q, 'answer', { area: true })))];
  }

  function reviews() {
    const list = content.reviews;
    return [head('Reviews', 'Only add real reviews, word for word. The screenshot is the proof.', h('button', { type: 'button', class: 'main-btn', onclick: () => { change(() => list.unshift({ id: newId(), name: '', service: '', rating: 5, quote: '', photo: null, hidden: false })); scrollTo(0, 0); } }, 'Add review')),
      list.map((r, i) => h('section', { class: 'panel' },
        h('div', { class: 'head' }, h('h2', {}, r.name || 'New review', ' ', r.hidden && h('span', { class: 'tag' }, 'Hidden')), h('div', { class: 'row' }, orderButtons(list, i), hideButton(r),
          h('button', { type: 'button', class: 'danger', onclick: () => change(() => list.splice(i, 1), 'Review deleted. Press Undo to bring it back.') }, 'Delete'))),
        field('What they said', r, 'quote', { area: true }),
        h('div', { class: 'two' }, field("Client's name", r, 'name'), field('What you made for them', r, 'service')),
        h('div', { class: 'two' }, field('Rating out of 5', r, 'rating', { type: 'number', step: '0.1', min: '0', max: '5' })),
        r.photo && r.photo.src && h('img', { src: srcOf(r.photo.src), alt: 'Screenshot of the review', style: 'max-width:100%;max-height:200px;display:block;margin-bottom:12px' }),
        dropZone(r.photo ? 'Change the screenshot' : 'Add a screenshot of the message', false, async (f) => { const [x] = await addPictures(f, 'reviews'); if (x) change(() => { r.photo = { src: x.src, w: x.w, h: x.h }; }); })))];
  }

  function services() {
    const list = content.services;
    return [head('Services', 'What people can order from you.', h('button', { type: 'button', class: 'main-btn', onclick: () => { change(() => list.push({ name: '', description: '', price: '', hidden: false })); scrollTo(0, document.body.scrollHeight); } }, 'Add service')),
      h('section', { class: 'panel' }, field('Text beside the list', content.site, 'servicesNote', { area: true, rows: 2, help: 'A good place for your price range and delivery time.' })),
      list.map((s, i) => h('section', { class: 'panel' },
        h('div', { class: 'head' }, h('h2', {}, s.name || 'New service', ' ', s.hidden && h('span', { class: 'tag' }, 'Hidden')), h('div', { class: 'row' }, orderButtons(list, i), hideButton(s),
          h('button', { type: 'button', class: 'danger', onclick: () => change(() => list.splice(i, 1), 'Service deleted. Press Undo to bring it back.') }, 'Delete'))),
        h('div', { class: 'two' }, field('Name', s, 'name'), field('Price', s, 'price', { placeholder: 'From $40', help: 'Optional.' })),
        field('Description', s, 'description', { area: true })))];
  }

  function home() {
    const s = content.site;
    return [head('Home page', 'The first thing visitors see.'),
      h('section', { class: 'panel' }, h('h2', {}, 'Text'),
        field('Big heading', s, 'heading', { area: true, rows: 2 }), field('Text under the heading', s, 'intro', { area: true })),
      h('section', { class: 'panel' }, h('h2', {}, `Hotbar pictures (${s.photos.length} of 9)`),
        h('p', { class: 'soft', style: 'margin-bottom:14px' }, 'Visitors click the slots to flip through these. The first one shows when the page opens.'),
        s.photos.length < 9 && h('div', { class: 'row', style: 'margin-bottom:14px' }, h('button', { type: 'button', onclick: pickPhoto }, 'Choose from my projects')),
        s.photos.length < 9 && dropZone('Upload new pictures', true, async (f) => { const x = await addPictures(f.slice(0, 9 - s.photos.length), 'home'); if (x.length) change(() => s.photos.push(...x)); }),
        photoGrid(s.photos)),
      h('section', { class: 'panel' }, h('h2', {}, 'Google and link previews'),
        field('Page title', s, 'title'), field('Short description', s, 'description', { area: true, rows: 2, help: 'Shown in Google, and when someone shares your link on Discord.' }))];
  }
  function pickPhoto() {
    openDialog('Choose a picture', content.projects.filter((p) => p.photos.length && p.visibility !== 'concept').map((p) => [h('h3', {}, p.title), h('div', { class: 'pick' }, p.photos.map((x, i) =>
      h('button', { type: 'button', 'aria-label': x.caption || `${p.title} picture ${i + 1}`, onclick: () => { closeDialog(); change(() => content.site.photos.push({ ...x, caption: x.caption || p.title }), 'Picture added to the hotbar'); } }, h('img', { src: srcOf(x.src), alt: '', loading: 'lazy' }))))]));
  }

  function contact() {
    const c = content.contact;
    return [head('Contact', 'How people reach you.'), h('section', { class: 'panel' },
      field('Heading', c, 'heading'), field('Text', c, 'text', { area: true }),
      field('Discord invite link', c, 'discordInvite', { type: 'url', help: 'Make it an invite that never expires.' }),
      field('Discord username', c, 'discordName'),
      field('Email', c, 'email', { type: 'email', help: 'Optional. Anyone can see it on the website.' }),
      field('BuiltByBit profile link', c, 'builtbybit', { type: 'url', help: 'Optional.', placeholder: 'https://builtbybit.com/' }))];
  }

  function more() {
    openDialog('More', [
      h('p', {}, h('a', { href: '/', target: '_blank', rel: 'noopener' }, 'Open my website')),
      h('div', { class: 'row' },
        dirty() && h('button', { type: 'button', class: 'danger', onclick: () => ask('Throw away your changes?', 'Everything goes back to what is on the website now.', 'Throw away changes', () => { content = JSON.parse(saved); uploads.clear(); undoStack = []; draft('del'); go({ tab: 'projects' }); toast('Back to the published version'); }, true) }, 'Throw away my changes'),
        !practice && h('button', { type: 'button', onclick: () => ask('Disconnect this device?', 'The access key is removed from this browser. Do this on any computer that is not yours.', 'Disconnect', () => { localStorage.removeItem(KEY); draft('del').then(() => location.reload()); }) }, 'Disconnect this device'))], { small: true });
  }

  /* ---------- preview ---------- */
  function preview() {
    const p = view.id && byId(view.id);
    let html = p ? VLRender.renderProject(content, p) : VLRender.renderIndex(content);
    for (const [path, url] of links) html = html.split(`"${VLRender.path(path)}"`).join(`"${url}"`);
    html = html.replace('<head>', '<head><style>a,button{pointer-events:none}</style>').replace(/<script[\s\S]*?<\/script>/g, '');
    const frame = h('iframe', { class: 'preview', title: 'Preview of the page', sandbox: 'allow-same-origin', srcdoc: html });
    const phone = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { const on = frame.classList.toggle('phone'); phone.textContent = on ? 'Computer size' : 'Phone size'; } }, 'Phone size');
    openDialog(p ? `Preview: ${p.title}` : 'Preview: home page', frame, { tools: phone });
  }

  /* ---------- publishing ---------- */
  function problems() {
    const out = [];
    const link = (v, what) => { if (v && !/^https?:\/\/\S+$/i.test(v.trim())) out.push(`${what} must start with https://`); };
    content.projects.forEach((p) => {
      if (!p.title.trim()) out.push('A project has no name.');
      if (!p.hidden && !p.summary.trim()) out.push(`"${p.title}" needs a one-line summary.`);
      if ((p.visibility || 'public') === 'public') (p.links || []).forEach((l) => {
        if (!l.title.trim() && !l.url.trim()) return;
        if (!l.title.trim()) out.push(`A link in "${p.title}" has no title.`);
        if (!l.url.trim()) out.push(`"${l.title}" in "${p.title}" has no link.`);
        link(l.url, `The link "${l.title}" in "${p.title}"`);
      });
    });
    content.reviews.forEach((r) => { if (!r.hidden && (!r.quote.trim() || !r.name.trim())) out.push('A review is missing its text or the client\'s name.'); });
    content.services.forEach((s) => { if (!s.hidden && !s.name.trim()) out.push('A service has no name.'); });
    (content.faq || []).forEach((q) => { if (!q.hidden && (!q.question.trim() || !q.answer.trim())) out.push('A question under Before you order is not finished.'); });
    if (!content.site.heading.trim()) out.push('The home page needs a big heading.');
    link(content.contact.discordInvite, 'The Discord invite link'); link(content.contact.builtbybit, 'The BuiltByBit link');
    return [...new Set(out)];
  }
  function confirmPublish() {
    const bad = problems();
    if (bad.length) {
      openDialog('Fix this first', h('ul', {}, bad.map((b) => h('li', {}, b))), { small: true });
      return;
    }
    ask('Publish your changes?', 'Everyone will see them on vortexlabs.bond in a minute or two.', 'Publish', publish);
  }

  async function gh(path, opts = {}) {
    let res;
    try {
      res = await fetch(API + path, { cache: 'no-store', ...opts, headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
    } catch { throw new Error('No internet connection, or GitHub is not answering. Your changes are safe here. Try again soon.'); }
    if (res.ok) return res.status === 204 ? null : res.json();
    if (res.status === 401) throw Object.assign(new Error('Your access key has expired or is wrong. Make a new one.'), { auth: true });
    if (res.status === 403 || res.status === 404) throw Object.assign(new Error('Your access key is not allowed to edit this website. Make a new one, choose the "vortexlabs" repository and set Contents to "Read and write".'), { auth: true });
    if (res.status === 409 || res.status === 422) throw new Error('GitHub could not save this. Someone may have changed the website at the same moment. Try Publish again.');
    throw new Error(`GitHub had a problem (code ${res.status}). Your changes are safe here. Try again soon.`);
  }
  const base64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  const usedPictures = (c) => new Set([...c.site.photos.map((x) => x.src), ...c.projects.flatMap((p) => [p.cover, ...p.photos.map((x) => x.src)]), ...c.reviews.map((r) => r.photo && r.photo.src)].filter(Boolean));

  async function publish() {
    if (busy) return;
    busy = true;
    const line = h('p', { role: 'status' }, 'Starting');
    closeDialog();
    dialog.className = 'small';
    dialog.append(h('div', { class: 'dlg-body' }, h('h2', {}, 'Publishing'), line, h('p', { class: 'soft' }, 'Keep this page open.')));
    dialog.showModal();
    try {
      const ref = await gh(`/git/ref/heads/${BRANCH}`);
      const commit = await gh(`/git/commits/${ref.object.sha}`);
      const tree = await gh(`/git/trees/${commit.tree.sha}?recursive=1`);
      const there = new Map(tree.tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.sha]));
      if (there.get('content.json') !== baseSha) throw new Error('The website was changed from another device after you opened this page. Copy any text you want to keep, then use More, Throw away my changes, and reload.');

      const next = JSON.parse(JSON.stringify(content));
      next.updated = new Date().toISOString();
      // The files are public on GitHub, so links of private projects must not be saved
      next.projects.forEach((p) => { p.links = p.visibility && p.visibility !== 'public' ? [] : (p.links || []).filter((l) => l.url.trim()); });
      const used = usedPictures(next), before = usedPictures(JSON.parse(saved));
      const entries = [];
      const fresh = [...uploads.keys()].filter((p) => used.has(p) && !there.has(p));
      let n = 0;
      for (const p of fresh) {
        line.textContent = `Uploading picture ${++n} of ${fresh.length}`;
        const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: await base64(uploads.get(p)), encoding: 'base64' }) });
        entries.push({ path: p, mode: '100644', type: 'blob', sha: blob.sha });
      }
      line.textContent = 'Saving your pages';
      const text = JSON.stringify(next, null, 2);
      const pages = VLRender.renderAll(next);
      const add = (path, body) => entries.push({ path, mode: '100644', type: 'blob', content: body });
      add('content.json', text);
      Object.entries(pages).forEach(([f, body]) => add(f, body));
      const gone = [...Object.keys(VLRender.renderAll(JSON.parse(saved))).filter((f) => !(f in pages)), ...[...before].filter((p) => !used.has(p) && p.startsWith('media/'))];
      gone.filter((f) => there.has(f)).forEach((path) => entries.push({ path, mode: '100644', type: 'blob', sha: null }));

      const newTree = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: commit.tree.sha, tree: entries }) });
      const made = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'Update website from the admin panel', tree: newTree.sha, parents: [ref.object.sha] }) });
      await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: made.sha }) });
      const after = await gh(`/contents/content.json?ref=${made.sha}`);

      content = next; saved = JSON.stringify(next); baseSha = after.sha;
      uploads.clear(); undoStack = [];
      clearTimeout(draftTimer); await draft('del');
      busy = false;
      draw();
      openDialog('Published', [h('p', { id: 'live', role: 'status' }, 'Saved. The website is updating, which usually takes a minute or two.'), h('div', { class: 'row' }, h('a', { class: 'button main-btn', href: '/', target: '_blank', rel: 'noopener' }, 'Open my website'))], { small: true });
      watchLive(next.updated);
    } catch (e) {
      busy = false;
      openDialog('It did not publish', [h('p', {}, e.message), h('div', { class: 'row' }, e.auth && h('button', { type: 'button', class: 'main-btn', onclick: () => { closeDialog(); setup(); } }, 'Make a new key'))], { small: true });
    }
  }
  async function watchLive(stamp) {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 6000));
      try {
        const live = await (await fetch(`/content.json?t=${Date.now()}`, { cache: 'no-store' })).json();
        if (live.updated === stamp) {
          const el = document.getElementById('live');
          if (el) el.textContent = 'Your changes are live on the website.';
          toast('Your changes are live on the website', 7000);
          return;
        }
      } catch { /* try again */ }
    }
  }

  /* ---------- opening the panel ---------- */
  const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

  async function start() {
    app.replaceChildren(h('p', { class: 'loading' }, 'Opening your website'));
    const file = await gh(`/contents/content.json?ref=${BRANCH}`);
    content = JSON.parse(decode(file.content));
    saved = JSON.stringify(content); baseSha = file.sha; undoStack = [];
    const d = await draft('get');
    if (d && d.baseSha === baseSha) {
      content = d.content; uploads = d.uploads || new Map();
      uploads.forEach((b, p) => links.set(p, URL.createObjectURL(b)));
      toast('Your unpublished changes are still here');
    } else if (d) {
      toast('The website changed since your last visit, so your old unpublished changes were dropped', 9000);
      draft('del');
    }
    go({ tab: 'projects' });
  }
  async function startPractice() {
    content = await (await fetch('/content.json', { cache: 'no-store' })).json();
    saved = JSON.stringify(content); practice = true; undoStack = [];
    go({ tab: 'projects' });
  }

  function setup(message) {
    const input = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'github_pat_' });
    const err = h('p', { class: 'error', role: 'alert', hidden: !message }, message || '');
    const connect = async (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!/^(github_pat_|ghp_|gho_)/.test(v)) { err.textContent = 'That does not look like a key. It starts with github_pat_'; err.hidden = false; return; }
      token = v;
      try { await start(); localStorage.setItem(KEY, v); } catch (x) { token = ''; setup(x.message); }
    };
    app.replaceChildren(h('div', { class: 'setup' },
      h('h1', {}, 'Edit my website'),
      h('p', {}, 'Connect this device once. After that, this page opens straight away.'),
      h('section', { class: 'panel' }, h('h2', {}, 'Connect'),
        h('ol', {},
          h('li', {}, h('a', { href: KEY_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Open the GitHub key page'), ' and sign in as GauravLegit.'),
          h('li', {}, 'Under ', h('strong', {}, 'Repository access'), ', choose ', h('strong', {}, 'Only select repositories'), ', then pick ', h('strong', {}, 'vortexlabs'), '.'),
          h('li', {}, 'Under ', h('strong', {}, 'Permissions'), ', check that ', h('strong', {}, 'Contents'), ' is set to ', h('strong', {}, 'Read and write'), '.'),
          h('li', {}, 'Press ', h('strong', {}, 'Generate token'), ', copy it and paste it here.')),
        h('form', { onsubmit: connect }, h('label', { class: 'field' }, h('span', {}, 'Access key'), h('small', {}, 'It stays in this browser. Never send it to anyone.'), input), err, h('button', { type: 'submit', class: 'main-btn' }, 'Connect'))),
      h('p', {}, 'Want to look around first? In practice mode you can try everything, and nothing is published.'),
      h('p', { style: 'margin-top:12px' }, h('button', { type: 'button', onclick: () => startPractice().catch(() => toast('Could not load the website content')) }, 'Try practice mode'))));
  }

  window.addEventListener('beforeunload', (e) => { if (busy || (practice && content && dirty())) e.preventDefault(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && content && !practice && dirty()) draft('set', { content, uploads, baseSha }); });

  localStorage.removeItem('vortex_admin_session');
  token = localStorage.getItem(KEY) || '';
  if (token) start().catch((e) => { if (e.auth) { localStorage.removeItem(KEY); setup(e.message); } else setup(e.message); });
  else setup();
})();
