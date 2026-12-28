/* Turns content.json into the public pages.
   Used by the admin panel (in the browser) and by build.mjs (on a computer). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VLRender = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const ORIGIN = 'https://vortexlabs.bond';
  const FIRST_PHOTOS = 12;

  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');
  const path = (p) => '/' + String(p || '').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
  const visible = (list) => (list || []).filter((x) => !x.hidden);
  const paragraphs = (t) => String(t || '').split(/\n\s*\n/).filter((x) => x.trim())
    .map((x) => `<p>${esc(x.trim()).replace(/\n/g, '<br>')}</p>`).join('\n');

  function img(p, alt, extra) {
    const size = p.w && p.h ? ` width="${Number(p.w)}" height="${Number(p.h)}"` : '';
    return `<img src="${path(p.src)}"${size} alt="${esc(alt)}"${extra || ''}>`;
  }

  function shell(c, o) {
    const discord = safeUrl(c.contact.discordInvite);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<link rel="canonical" href="${ORIGIN}${o.url}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:url" content="${ORIGIN}${o.url}">
${o.image ? `<meta property="og:image" content="${ORIGIN}${path(o.image)}">\n<meta name="twitter:card" content="summary_large_image">` : ''}
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#161b19">
<link rel="icon" href="/assets/logo.webp" type="image/webp">
<link rel="preload" href="/assets/fonts/schibsted-grotesk.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="wrap top-row">
    <a class="brand" href="/"><img src="/assets/logo.webp" width="36" height="36" alt="">${esc(c.site.name)}</a>
    <nav aria-label="Main">
      <a href="/#work">Work</a>
      <a href="/#services">Services</a>
      <a href="/#reviews">Reviews</a>
      <a href="/#contact">Contact</a>
    </nav>
  </div>
</header>
<main id="main">
${o.body}
</main>
<footer class="foot">
  <div class="wrap foot-row">
    <p>${esc(c.site.name)}, run by Gaurav. Not affiliated with Mojang or Microsoft.</p>
    <p>${discord ? `<a href="${esc(discord)}" rel="noopener">Discord</a>` : ''}${safeUrl(c.contact.builtbybit) ? ` <a href="${esc(safeUrl(c.contact.builtbybit))}" rel="noopener">BuiltByBit</a>` : ''}</p>
  </div>
</footer>
<dialog class="viewer" id="viewer" aria-label="Photo viewer">
  <button class="viewer-close" type="button" data-close>Close</button>
  <figure><img id="viewer-img" alt=""><figcaption id="viewer-cap"></figcaption></figure>
  <div class="viewer-nav"><button type="button" data-prev>Previous</button><span id="viewer-n"></span><button type="button" data-next>Next</button></div>
</dialog>
<script src="/assets/site.js" defer></script>
</body>
</html>
`;
  }

  // Wide screenshots fill the frame; menus and odd shapes are shown whole
  const fit = (p) => (p.w && p.h && p.w >= 900 && p.w / p.h > 1.4 && p.w / p.h < 2.4 ? 'fill' : 'whole');

  function hotbar(photos) {
    const list = (photos || []).slice(0, 9);
    if (!list.length) return '';
    const f = list[0];
    return `<div class="show" data-hotbar>
      <figure>
        <div class="stage">${img(f, f.caption || 'Project screenshot', ` data-stage data-fit="${fit(f)}" fetchpriority="high"`)}</div>
        <figcaption data-stage-cap aria-live="polite">${esc(f.caption)}</figcaption>
      </figure>
      <div class="hotbar" role="group" aria-label="Choose a photo">
        ${list.map((p, i) => `<button type="button" class="slot" aria-pressed="${i === 0}" data-src="${path(p.src)}" data-fit="${fit(p)}" data-cap="${esc(p.caption)}" aria-label="${esc(p.caption || 'Photo ' + (i + 1))}">${img(p, '')}</button>`).join('\n        ')}
      </div>
    </div>`;
  }

  const KIND = { private: 'Private project', concept: 'Concept' };
  const meta = (p) => [p.type, p.version, KIND[p.visibility]].filter((x, i, a) => x && a.indexOf(x) === i).map(esc).join(', ');
  const goodLinks = (p) => (KIND[p.visibility] ? [] : (p.links || []).filter((l) => safeUrl(l.url)));

  function access(p) {
    if (p.visibility === 'private') return '<p class="closed">This is a private project.</p>';
    if (p.visibility === 'concept') return '<p class="closed">This is a concept. It shows an idea and has not been built for a client.</p>';
    const links = goodLinks(p);
    return links.length ? `<ul class="links" aria-label="Links">${links.map((l) => `<li><a href="${esc(safeUrl(l.url))}" rel="noopener">${esc(l.title || l.url)}</a></li>`).join('')}</ul>` : '';
  }

  // Buttons above the projects. A type that is not listed here gets its own button.
  const GROUPS = { 'Server setup': 'Servers', 'Discord server': 'Servers', Plugin: 'Plugins', 'Discord bot': 'Discord bots', 'Minecraft skin': 'Skins', 'Texture pack': 'Texture packs', '3D model': '3D models' };
  const group = (p) => GROUPS[p.type] || p.type || 'Other';
  const FIRST_PROJECTS = 13;

  function filters(projects) {
    const names = [...new Set(projects.map(group))];
    if (projects.length <= FIRST_PROJECTS || names.length < 2) return '';
    return `<div class="filters" role="group" aria-label="Kind of work">
    <button type="button" data-group="" aria-pressed="true">All <span>${projects.length}</span></button>${names.map((n) => `
    <button type="button" data-group="${esc(n)}" aria-pressed="false">${esc(n)} <span>${projects.filter((p) => group(p) === n).length}</span></button>`).join('')}
  </div>`;
  }

  function projectCard(p, lead, late) {
    return `<article class="job${lead ? ' job-lead' : ''}" data-kind="${esc(group(p))}"${late ? ' data-late hidden' : ''}>
        <a class="job-pic" href="/${esc(p.id)}" tabindex="-1" aria-hidden="true">${p.cover ? img({ src: p.cover }, '', ' loading="lazy"') : ''}</a>
        <div class="job-text">
          <h3><a href="/${esc(p.id)}">${esc(p.title)}</a></h3>
          <p class="meta">${meta(p)}${p.status ? `. <strong>${esc(p.status)}</strong>` : ''}</p>
          <p>${esc(p.summary)}</p>
        </div>
      </article>`;
  }

  function review(r) {
    const n = Number(r.rating);
    return `<figure class="quote">
        <blockquote>${esc(r.quote)}</blockquote>
        <figcaption><strong>${esc(r.name)}</strong><br>${esc(r.service)}${n ? `, rated ${n} out of 5` : ''}${r.photo && r.photo.src ? `<br><a href="${path(r.photo.src)}" data-view data-cap="${esc('Message from ' + r.name)}">See the original message</a>` : ''}</figcaption>
      </figure>`;
  }

  function renderIndex(c) {
    const projects = visible(c.projects), services = visible(c.services), reviews = visible(c.reviews);
    const discord = safeUrl(c.contact.discordInvite);
    const mail = /^[^\s@]+@[^\s@]+$/.test(c.contact.email || '') ? c.contact.email : '';
    const body = `
<section class="hero">
  <div class="wrap hero-row">
    <div class="hero-text">
      <h1>${esc(c.site.heading)}</h1>
      <p class="lede">${esc(c.site.intro)}</p>
      <p class="actions">${discord ? `<a class="btn" href="${esc(discord)}" rel="noopener">Message me on Discord</a>` : ''}<a class="btn btn-plain" href="#work">See my work</a></p>
    </div>
    ${hotbar(c.site.photos)}
  </div>
</section>
${projects.length ? `<section id="work" class="wrap band">
  <h2>Work</h2>
  ${filters(projects)}
  <div class="jobs">
      ${projects.map((p, i) => projectCard(p, i === 0, filters(projects) && i >= FIRST_PROJECTS)).join('\n      ')}
  </div>${filters(projects) ? `
  <p class="actions"><button type="button" class="btn btn-plain" data-all>Show all ${projects.length} projects</button></p>` : ''}
</section>` : ''}
${services.length ? `<section id="services" class="wrap band">
  <div class="split">
    <div><h2>Services</h2><p class="note">${esc(c.site.servicesNote)}</p></div>
    <dl class="services">
      ${services.map((s) => `<div><dt>${esc(s.name)}${s.price ? `<span class="price">${esc(s.price)}</span>` : ''}</dt><dd>${esc(s.description)}</dd></div>`).join('\n      ')}
    </dl>
  </div>
</section>` : ''}
${reviews.length ? `<section id="reviews" class="wrap band">
  <h2>What clients said</h2>
  <div class="quotes">
      ${reviews.map(review).join('\n      ')}
  </div>
</section>` : ''}
${visible(c.faq).length ? `<section id="questions" class="wrap band">
  <div class="split">
    <h2>Before you order</h2>
    <dl class="services">
      ${visible(c.faq).map((q) => `<div><dt>${esc(q.question)}</dt><dd>${esc(q.answer)}</dd></div>`).join('\n      ')}
    </dl>
  </div>
</section>` : ''}
<section id="contact" class="contact">
  <div class="wrap split">
    <h2>${esc(c.contact.heading)}</h2>
    <div>
      <p class="lede">${esc(c.contact.text)}</p>
      <p class="actions">${discord ? `<a class="btn" href="${esc(discord)}" rel="noopener">Message me on Discord</a>` : ''}${mail ? `<a class="btn btn-plain" href="mailto:${esc(mail)}">Email me</a>` : ''}</p>
      ${c.contact.discordName ? `<p class="handle">Discord username: <strong>${esc(c.contact.discordName)}</strong> <button type="button" class="copy" data-copy="${esc(c.contact.discordName)}">Copy</button></p>` : ''}
    </div>
  </div>
</section>`;
    return shell(c, { title: c.site.title, description: c.site.description, url: '/', image: (c.site.photos && c.site.photos[0] || {}).src, body });
  }

  function renderProject(c, p) {
    const list = visible(c.projects);
    const at = list.findIndex((x) => x.id === p.id);
    const next = list.length > 1 ? list[(at + 1) % list.length] : null;
    const photos = p.photos || [];
    const body = `
<article class="wrap project">
  <p class="back"><a href="/#work">All work</a></p>
  <div class="split project-head">
    <div>
      <h1>${esc(p.title)}</h1>
      <p class="meta">${meta(p)}${p.status ? `. <strong>${esc(p.status)}</strong>` : ''}</p>
    </div>
    <div class="prose">
      ${paragraphs(p.description || p.summary)}
      ${access(p)}
    </div>
  </div>
  ${p.cover ? `<div class="project-cover">${img({ src: p.cover }, p.title)}</div>` : ''}
  ${photos.length ? `<h2>Pictures</h2>
  <div class="shots">
    ${photos.map((x, i) => `<figure${i >= FIRST_PHOTOS ? ' class="more" hidden' : ''}><a href="${path(x.src)}" data-view data-cap="${esc(x.caption)}">${img(x, x.caption || `${p.title}, picture ${i + 1}`, ' loading="lazy"')}</a>${x.caption ? `<figcaption>${esc(x.caption)}</figcaption>` : ''}</figure>`).join('\n    ')}
  </div>
  ${photos.length > FIRST_PHOTOS ? `<p class="actions"><button type="button" class="btn btn-plain" data-more>Show all ${photos.length} pictures</button></p>` : ''}` : ''}
  ${next ? `<p class="next">Next project: <a href="/${esc(next.id)}">${esc(next.title)}</a></p>` : ''}
</article>`;
    return shell(c, { title: `${p.title} | ${c.site.name}`, description: p.summary, url: '/' + p.id, image: p.cover || (photos[0] || {}).src, body });
  }

  /* Every page the website needs, as { "file.html": "<html>" } */
  function renderAll(c) {
    const out = { 'index.html': renderIndex(c) };
    visible(c.projects).forEach((p) => { out[p.id + '.html'] = renderProject(c, p); });
    return out;
  }

  return { renderAll, renderIndex, renderProject, esc, path };
});
