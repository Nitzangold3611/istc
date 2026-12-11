// Rich text editor for emails (RTL): formatting, links, colors, placeholders and images
// with a choice of position, alignment and size. No dependencies.
//   const ed = RichEditor(container, { placeholders: ['שם הצוות'], upload: async file => url })
//   ed.getHTML(), ed.setHTML(html), ed.onChange = fn
(() => {
  const ALLOWED = new Set(['P', 'BR', 'DIV', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'H1', 'H2', 'H3', 'UL', 'OL', 'LI', 'A', 'IMG', 'BLOCKQUOTE', 'HR', 'FONT']);
  const STYLE_OK = ['text-align', 'color', 'background-color', 'font-weight', 'font-style', 'text-decoration', 'width', 'max-width', 'height', 'margin', 'display', 'border-radius', 'font-size'];
  const SIZES = [['מלא', 600], ['בינוני', 400], ['חצי', 300], ['קטן', 150]];
  const ALIGN = [['ימין', 'right'], ['מרכז', 'center'], ['שמאל', 'left']];

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'class') n.className = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(c => c != null && n.append(c instanceof Node ? c : document.createTextNode(c)));
    return n;
  };

  // Keep only safe tags/attributes (paste from Word/Gmail, and before saving)
  function clean(root) {
    [...root.querySelectorAll('*')].forEach(n => {
      if (!ALLOWED.has(n.tagName)) {
        if (['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'XML', 'O:P'].includes(n.tagName)) n.remove();
        else n.replaceWith(...n.childNodes);
        return;
      }
      if (n.tagName === 'FONT') { // execCommand leftovers → span
        const s = el('span');
        if (n.getAttribute('color')) s.style.color = n.getAttribute('color');
        s.append(...n.childNodes); n.replaceWith(s); return;
      }
      const keep = { href: n.tagName === 'A', src: n.tagName === 'IMG', alt: n.tagName === 'IMG', width: n.tagName === 'IMG', 'data-img': true, dir: true };
      [...n.attributes].forEach(a => {
        if (a.name === 'style') {
          const st = n.style;
          const kept = STYLE_OK.map(p => st.getPropertyValue(p) ? `${p}:${st.getPropertyValue(p)}` : '').filter(Boolean).join(';');
          kept ? n.setAttribute('style', kept) : n.removeAttribute('style');
        } else if (!keep[a.name]) n.removeAttribute(a.name);
      });
      if (n.tagName === 'A') {
        const href = n.getAttribute('href') || '';
        if (!/^(https?:|mailto:|tel:)/i.test(href)) n.removeAttribute('href');
        else { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
      }
      if (n.tagName === 'IMG' && !/^https?:/i.test(n.getAttribute('src') || '')) n.remove();
    });
    return root;
  }

  async function shrink(file, max = 1200) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return file;
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp || bmp.width <= max) return file;
    const c = document.createElement('canvas');
    c.width = max; c.height = Math.round(bmp.height * max / bmp.width);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise(r => c.toBlob(r, type, 0.86));
    return new File([blob], file.name.replace(/\.\w+$/, type === 'image/png' ? '.png' : '.jpg'), { type });
  }

  function imageBlock({ src, alt = '', width = 600, align = 'center', link = '' }) {
    const img = el('img', { src, alt, width: String(width), style: `width:${width}px;max-width:100%;height:auto;display:inline-block;border-radius:8px` });
    const block = el('div', { 'data-img': '1', contenteditable: 'false', style: `text-align:${align};margin:16px 0` });
    block.append(link ? el('a', { href: link, target: '_blank', rel: 'noopener' }, img) : img);
    return block;
  }

  window.RichEditor = function (container, opts = {}) {
    const api = { onChange: () => {} };
    let lastRange = null;
    let selected = null;

    const area = el('div', { class: 'rte-area', contenteditable: 'true', dir: 'rtl', role: 'textbox', 'aria-multiline': 'true', 'aria-label': opts.label || 'תוכן המייל' });
    const changed = () => api.onChange(api.getHTML());

    // ----- selection helpers -----
    document.addEventListener('selectionchange', () => {
      const s = getSelection();
      if (s.rangeCount && area.contains(s.anchorNode)) lastRange = s.getRangeAt(0).cloneRange();
    });
    const restore = () => {
      area.focus();
      if (lastRange && area.contains(lastRange.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(lastRange); }
      else { const r = document.createRange(); r.selectNodeContents(area); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    };
    const exec = (cmd, val = null) => { restore(); document.execCommand('styleWithCSS', false, true); document.execCommand(cmd, false, val); changed(); };

    // ----- toolbar -----
    const btn = (label, title, fn, cls = '') => el('button', { type: 'button', class: 'rte-btn ' + cls, title, 'aria-label': title, onmousedown: e => e.preventDefault(), onclick: fn }, label);
    const sep = () => el('span', { class: 'rte-sep' });
    const color = el('input', { type: 'color', value: '#1d4ed8', title: 'צבע טקסט', class: 'rte-color', oninput: e => exec('foreColor', e.target.value) });
    const block = el('select', { class: 'rte-select', title: 'סוג טקסט', onchange: e => { exec('formatBlock', e.target.value); e.target.value = ''; } },
      el('option', { value: '' }, 'סגנון'), el('option', { value: 'H2' }, 'כותרת גדולה'), el('option', { value: 'H3' }, 'כותרת קטנה'), el('option', { value: 'P' }, 'טקסט רגיל'), el('option', { value: 'BLOCKQUOTE' }, 'ציטוט'));
    const ph = opts.placeholders?.length ? el('select', { class: 'rte-select', title: 'הכנסת פרט אישי של הנרשם', onchange: e => { if (e.target.value) exec('insertText', `{{${e.target.value}}}`); e.target.value = ''; } },
      el('option', { value: '' }, '+ פרט אישי'), ...opts.placeholders.map(p => el('option', { value: p }, p))) : null;

    const toolbar = el('div', { class: 'rte-toolbar', role: 'toolbar' },
      block, sep(),
      btn(el('b', {}, 'B'), 'מודגש', () => exec('bold')),
      btn(el('i', {}, 'I'), 'נטוי', () => exec('italic')),
      btn(el('u', {}, 'U'), 'קו תחתון', () => exec('underline')),
      btn(el('s', {}, 'S'), 'קו חוצה', () => exec('strikeThrough')),
      color, sep(),
      btn('•≡', 'רשימה', () => exec('insertUnorderedList')),
      btn('1≡', 'רשימה ממוספרת', () => exec('insertOrderedList')), sep(),
      btn('⇥', 'יישור לימין', () => exec('justifyRight')),
      btn('≡', 'מרכוז', () => exec('justifyCenter')),
      btn('⇤', 'יישור לשמאל', () => exec('justifyLeft')), sep(),
      btn('🔗', 'קישור', () => {
        const url = prompt('כתובת הקישור (https://...)', 'https://');
        if (url && /^(https?:|mailto:)/i.test(url)) {
          restore();
          if (getSelection().isCollapsed) exec('insertHTML', `<a href="${url.replace(/"/g, '&quot;')}">${url.replace(/</g, '&lt;')}</a>`);
          else exec('createLink', url);
        }
      }),
      btn('⛓̸', 'הסרת קישור', () => exec('unlink')),
      btn('—', 'קו מפריד', () => exec('insertHorizontalRule')),
      btn('🖼 תמונה', 'הוספת תמונה', () => openImagePanel(), 'rte-btn--wide'),
      ph ? [sep(), ph] : null, sep(),
      btn('⌫', 'ניקוי עיצוב', () => exec('removeFormat')),
      btn('↶', 'ביטול', () => exec('undo')),
      btn('↷', 'חזרה', () => exec('redo')));

    // ----- image panel -----
    let pending = null; // {src}
    const status = el('span', { class: 'note' });
    const prev = el('img', { class: 'rte-img-prev', alt: '', hidden: true });
    const url = el('input', { type: 'url', dir: 'ltr', placeholder: 'או הדבקת קישור לתמונה https://…', oninput: e => setPending(e.target.value) });
    const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true, onchange: async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try {
        status.textContent = 'מעלה…';
        const small = await shrink(f);
        const u = await opts.upload(small);
        url.value = u; setPending(u); status.textContent = 'התמונה הועלתה';
      } catch (err) { status.textContent = err.message || 'העלאה נכשלה'; }
    } });
    const where = el('select', {}, el('option', { value: 'cursor' }, 'במקום הסמן בטקסט'), el('option', { value: 'top' }, 'בראש המייל'), el('option', { value: 'bottom' }, 'בסוף המייל'));
    const align = el('select', {}, ...ALIGN.map(([l, v]) => el('option', { value: v, selected: v === 'center' }, l)));
    const size = el('select', {}, ...SIZES.map(([l, v]) => el('option', { value: v }, `${l} (${v}px)`)));
    const alt = el('input', { type: 'text', placeholder: 'תיאור התמונה (לא חובה)' });
    const link = el('input', { type: 'url', dir: 'ltr', placeholder: 'קישור בלחיצה על התמונה (לא חובה)' });
    const insertBtn = el('button', { type: 'button', class: 'btn btn--blue btn-sm', disabled: true, onclick: () => {
      const b = imageBlock({ src: pending, alt: alt.value, width: Number(size.value), align: align.value, link: /^https?:/i.test(link.value) ? link.value : '' });
      if (where.value === 'top') area.prepend(b);
      else if (where.value === 'bottom') area.append(b);
      else {
        restore();
        const r = getSelection().getRangeAt(0);
        // put the image between blocks: after the block that holds the cursor
        let host = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode;
        while (host && host.parentNode !== area) host = host.parentNode;
        host ? host.after(b) : area.append(b);
      }
      if (!b.nextSibling) b.after(el('p', {}, el('br')));
      closeImagePanel(); changed(); select(b);
    } }, 'הוספת התמונה');
    const panel = el('div', { class: 'rte-panel', hidden: true },
      el('div', { class: 'rte-panel-row' },
        el('label', { class: 'btn btn--outline btn-sm', onmousedown: e => e.preventDefault(), onclick: () => file.click() }, 'העלאת תמונה מהמחשב'), file, url),
      el('div', { class: 'rte-panel-row' }, prev, status),
      el('div', { class: 'rte-panel-grid' },
        el('label', {}, 'איפה תופיע', where), el('label', {}, 'יישור', align), el('label', {}, 'גודל', size)),
      el('div', { class: 'rte-panel-grid rte-panel-grid--2' }, el('label', {}, 'תיאור', alt), el('label', {}, 'קישור', link)),
      el('div', { class: 'rte-panel-row' }, insertBtn, el('button', { type: 'button', class: 'btn btn--outline btn-sm', onclick: () => closeImagePanel() }, 'ביטול')));
    function setPending(u) {
      pending = /^https?:\/\//i.test(u) ? u : null;
      insertBtn.disabled = !pending;
      prev.hidden = !pending;
      if (pending) prev.src = pending;
    }
    function openImagePanel() {
      deselect();
      panel.hidden = false; setPending(''); url.value = ''; alt.value = ''; link.value = ''; status.textContent = '';
      where.value = lastRange && area.contains(lastRange.startContainer) ? 'cursor' : 'bottom';
    }
    function closeImagePanel() { panel.hidden = true; }

    // ----- selected image toolbar -----
    const imgBar = el('div', { class: 'rte-imgbar', hidden: true });
    function select(b) {
      deselect();
      selected = b; b.classList.add('is-selected');
      const img = b.querySelector('img');
      const w = Number(img.getAttribute('width')) || 600;
      const a = b.style.textAlign || 'center';
      imgBar.innerHTML = '';
      imgBar.append(
        el('span', { class: 'rte-imgbar-label' }, 'תמונה:'),
        ...ALIGN.map(([l, v]) => btn(l, `יישור ל${l}`, () => { b.style.textAlign = v; changed(); select(b); }, v === a ? 'is-on' : '')),
        sep(),
        ...SIZES.map(([l, v]) => btn(l, `גודל ${v}px`, () => { img.setAttribute('width', v); img.style.width = v + 'px'; changed(); select(b); }, v === w ? 'is-on' : '')),
        sep(),
        btn('↑ למעלה', 'הזזת התמונה למעלה', () => { const p = b.previousElementSibling; if (p) { p.before(b); changed(); select(b); } }),
        btn('↓ למטה', 'הזזת התמונה למטה', () => { const n = b.nextElementSibling; if (n) { n.after(b); changed(); select(b); } }),
        sep(),
        btn('✕ מחיקה', 'מחיקת התמונה', () => { b.remove(); deselect(); changed(); }, 'is-danger'));
      imgBar.hidden = false;
    }
    function deselect() {
      area.querySelectorAll('.is-selected').forEach(x => x.classList.remove('is-selected'));
      selected = null; imgBar.hidden = true;
    }
    area.addEventListener('click', e => {
      const b = e.target.closest('[data-img]');
      if (b && area.contains(b)) { e.preventDefault(); select(b); } else deselect();
    });
    area.addEventListener('keydown', e => {
      if (selected && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); selected.remove(); deselect(); changed(); }
    });

    // ----- paste & input -----
    area.addEventListener('paste', e => {
      const html = e.clipboardData.getData('text/html');
      e.preventDefault();
      if (html) {
        const t = document.createElement('template');
        t.innerHTML = html;
        const wrap = document.createElement('div');
        wrap.append(t.content);
        exec('insertHTML', clean(wrap).innerHTML);
      } else exec('insertText', e.clipboardData.getData('text/plain'));
    });
    area.addEventListener('input', changed);

    api.getHTML = () => {
      const c = area.cloneNode(true);
      c.querySelectorAll('.is-selected').forEach(x => x.classList.remove('is-selected'));
      c.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable'));
      const out = clean(c).innerHTML.trim();
      return out === '<br>' || out === '<p><br></p>' ? '' : out;
    };
    api.setHTML = html => {
      const t = document.createElement('div');
      t.innerHTML = html || '';
      clean(t);
      t.querySelectorAll('[data-img]').forEach(b => b.setAttribute('contenteditable', 'false'));
      area.innerHTML = t.innerHTML || '<p><br></p>';
    };
    api.insertText = txt => exec('insertText', txt);
    api.focus = () => restore();
    api.area = area;

    container.classList.add('rte');
    container.append(toolbar, panel, imgBar, area);
    api.setHTML(opts.html || '');
    return api;
  };
})();
