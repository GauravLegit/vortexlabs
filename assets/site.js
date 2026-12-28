(() => {
  // Hero hotbar: click a slot, or press 1 to 9 like in the game
  document.querySelectorAll('[data-hotbar]').forEach((box) => {
    const slots = [...box.querySelectorAll('.slot')];
    const stage = box.querySelector('[data-stage]');
    const cap = box.querySelector('[data-stage-cap]');
    const choose = (slot) => {
      if (!slot) return;
      slots.forEach((s) => s.setAttribute('aria-pressed', String(s === slot)));
      stage.dataset.fit = slot.dataset.fit;
      stage.src = slot.dataset.src;
      stage.alt = slot.dataset.cap;
      cap.textContent = slot.dataset.cap;
    };
    slots.forEach((s) => s.addEventListener('click', () => choose(s)));
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      if (/^[1-9]$/.test(e.key)) choose(slots[e.key - 1]);
    });
  });

  // "Show all screenshots"
  document.querySelectorAll('[data-more]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.more').forEach((f) => { f.hidden = false; });
    b.parentElement.remove();
  }));

  // Project buttons: one kind of work at a time. /?show=skins#work opens on that kind.
  const kinds = [...document.querySelectorAll('[data-group]')], jobs = [...document.querySelectorAll('.job')], all = document.querySelector('[data-all]');
  if (kinds.length) {
    let open = false;
    const show = (name) => {
      kinds.forEach((k) => k.setAttribute('aria-pressed', k.dataset.group === name));
      jobs.forEach((j) => { j.hidden = name ? j.dataset.kind !== name : !open && 'late' in j.dataset; });
      all.parentElement.hidden = !!name || open;
    };
    const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    kinds.forEach((k) => k.addEventListener('click', () => {
      show(k.dataset.group);
      history.replaceState(null, '', k.dataset.group ? `?show=${slug(k.dataset.group)}#work` : location.pathname);
    }));
    all.addEventListener('click', () => { open = true; show(''); });
    const want = new URLSearchParams(location.search).get('show');
    const start = want && kinds.find((k) => k.dataset.group && slug(k.dataset.group) === want);
    if (start) show(start.dataset.group);
  }

  // Copy the Discord username
  document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; }
    catch { b.textContent = 'Select the name to copy it'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 2500);
  }));

  // Full-screen photo viewer
  const viewer = document.getElementById('viewer');
  if (!viewer) return;
  const pic = document.getElementById('viewer-img');
  const cap = document.getElementById('viewer-cap');
  const count = document.getElementById('viewer-n');
  const nav = viewer.querySelector('.viewer-nav');
  let list = [], at = 0;
  const show = (i) => {
    at = (i + list.length) % list.length;
    pic.src = list[at].href;
    pic.alt = cap.textContent = list[at].dataset.cap || '';
    count.textContent = `${at + 1} of ${list.length}`;
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-view]');
    if (!a || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const shots = a.closest('.shots');
    list = shots ? [...shots.querySelectorAll('a[data-view]')] : [a];
    nav.hidden = list.length < 2;
    nav.style.display = list.length < 2 ? 'none' : '';
    show(list.indexOf(a));
    viewer.showModal();
  });
  viewer.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target.tagName === 'FIGURE') viewer.close();
    if (e.target.closest('[data-prev]')) show(at - 1);
    if (e.target.closest('[data-next]')) show(at + 1);
  });
  viewer.addEventListener('keydown', (e) => {
    if (list.length < 2) return;
    if (e.key === 'ArrowLeft') show(at - 1);
    if (e.key === 'ArrowRight') show(at + 1);
  });
  let x0 = null;
  viewer.addEventListener('touchstart', (e) => { x0 = e.changedTouches[0].clientX; }, { passive: true });
  viewer.addEventListener('touchend', (e) => {
    const d = e.changedTouches[0].clientX - x0;
    if (list.length > 1 && Math.abs(d) > 50) show(at + (d < 0 ? 1 : -1));
  }, { passive: true });
})();
