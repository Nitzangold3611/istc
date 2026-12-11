// Animated "test code" background: code types itself, a bug crawls across a line,
// gets caught and the line turns green. Used on any <canvas data-code-bg>.
(() => {
  const SNIPPETS = [
    "describe('ISTC 2026 – checkout flow', () => {",
    "  it('applies the discount code', async () => {",
    "    await page.goto('/cart');",
    "    await page.fill('#coupon', 'ISTC10');",
    "    await page.click('button#apply');",
    "    expect(await total()).toBe(90.00);",
    "  });",
    "  it('rejects an expired card', async () => {",
    "    const res = await pay({ card: '4000 0000 0000 0069' });",
    "    expect(res.status).toBe(402);",
    "  });",
    "});",
    "// TODO: boundary values – qty 0, 1, 99, 100",
    "def test_login_locks_after_3_attempts(client):",
    "    for _ in range(3):",
    "        client.post('/login', data={'pw': 'wrong'})",
    "    assert client.get('/me').status_code == 423",
    "Feature: Search",
    "  Scenario: empty query shows recent items",
    "    Given the user is logged in",
    "    When she searches for \"\"",
    "    Then 5 recent items are displayed",
    "const bugs = await jira.search('project = ISTC AND status = Open');",
    "console.assert(bugs.length === 0, 'release blocked');",
    "test.each([[0, false], [17, false], [18, true]])('age %i', (a, ok) => {",
    "  expect(canRegister(a)).toBe(ok);",
    "});",
    "// exploratory session #42 – timebox 90 min",
    "assert response.json()['items'][0]['price'] > 0",
    "cy.get('[data-test=submit]').should('be.disabled');",
  ];
  const KW = /\b(describe|it|test|expect|await|async|const|assert|def|for|in|range|Feature|Scenario|Given|When|Then|return|should|each)\b/g;

  function tokens(line) {
    if (/^\s*(\/\/|#)/.test(line)) return [[line, 'com']];
    const out = [];
    const re = /('[^']*'?|"[^"]*"?)|(\b\d+(?:\.\d+)?\b)|(\b(?:describe|it|test|expect|await|async|const|assert|def|for|in|range|Feature|Scenario|Given|When|Then|return|should|each)\b)/g;
    let last = 0, m;
    while ((m = re.exec(line))) {
      if (m.index > last) out.push([line.slice(last, m.index), 'txt']);
      out.push([m[0], m[1] ? 'str' : m[2] ? 'num' : 'kw']);
      last = m.index + m[0].length;
    }
    if (last < line.length) out.push([line.slice(last), 'txt']);
    return out;
  }

  const COLORS = { txt: '#3b4a6b', kw: '#1d4ed8', str: '#c2410c', num: '#b45309', com: '#9aa6bf', ln: '#c3cbdc' };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.querySelectorAll('canvas[data-code-bg]').forEach(canvas => {
    const ctx = canvas.getContext('2d');
    const dense = canvas.dataset.codeBg !== 'light';
    let W = 0, H = 0, dpr = 1, fs = 14, lh = 22;
    let lines = [];          // {text, typed, state: 'code'|'bug'|'fixed', t}
    let idx = Math.floor(Math.random() * SNIPPETS.length);
    let bug = null;          // {line, x, t}
    let lineNo = 1, running = true, lastType = 0, sinceBug = 0;

    function resize() {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width; H = r.height;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fs = W < 600 ? 12 : 14; lh = Math.round(fs * 1.6);
      ctx.direction = 'ltr';
      ctx.font = `${fs}px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace`;
    }

    function maxLines() { return Math.floor((H - 40) / lh); }

    function addLine(full) {
      const text = SNIPPETS[idx++ % SNIPPETS.length];
      lines.push({ text, typed: full ? text.length : 0, state: 'code', t: 0, n: lineNo++ });
      while (lines.length > maxLines()) lines.shift();
    }

    function prefill() {
      lines = [];
      const n = Math.max(4, maxLines() - 3);
      for (let i = 0; i < n; i++) addLine(true);
    }

    function drawBug(x, y, t) {
      const s = fs / 14;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.strokeStyle = '#e11d48'; ctx.lineWidth = 1.4;
      const wig = Math.sin(t / 60) * 2;
      for (let i = -1; i <= 1; i++) {        // legs
        ctx.beginPath(); ctx.moveTo(-1, i * 3); ctx.lineTo(-7, i * 4 + wig * (i ? 1 : -1)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(1, i * 3); ctx.lineTo(7, i * 4 - wig * (i ? 1 : -1)); ctx.stroke();
      }
      ctx.fillStyle = '#e11d48';
      ctx.beginPath(); ctx.ellipse(0, 0, 4.5, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -7.5, 3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e11d48';
      ctx.beginPath(); ctx.moveTo(-1, -10); ctx.lineTo(-4, -14); ctx.moveTo(1, -10); ctx.lineTo(4, -14); ctx.stroke();
      ctx.restore();
    }

    function draw(now) {
      ctx.clearRect(0, 0, W, H);
      const left = W < 700 ? 16 : Math.max(32, W * 0.04);
      const gutter = left + fs * 2.6;
      const top = 30;
      lines.forEach((ln, i) => {
        const y = top + i * lh;
        // line state backgrounds
        if (ln.state !== 'code') {
          const a = ln.state === 'bug' ? .16 : Math.max(0, .16 - (now - ln.t) / 12000);
          ctx.fillStyle = ln.state === 'bug' ? `rgba(225,29,72,${a * .7})` : `rgba(22,163,74,${a * .7})`;
          ctx.fillRect(0, y - fs, W, lh);
        }
        ctx.fillStyle = COLORS.ln;
        ctx.textAlign = 'right';
        ctx.fillText(String(ln.n), gutter - fs, y);
        ctx.textAlign = 'left';
        let x = gutter;
        let remain = ln.typed;
        for (const [txt, kind] of tokens(ln.text)) {
          if (remain <= 0) break;
          const part = txt.slice(0, remain);
          remain -= part.length;
          ctx.fillStyle = ln.state === 'bug' && kind === 'txt' ? '#be123c' : COLORS[kind];
          ctx.fillText(part, x, y);
          x += ctx.measureText(part).width;
        }
        // cursor on the typing line
        if (ln.typed < ln.text.length && Math.floor(now / 400) % 2 === 0) {
          ctx.fillStyle = '#1d4ed8'; ctx.fillRect(x + 1, y - fs + 3, 2, fs);
        }
        if (ln.state === 'bug') {
          ctx.fillStyle = '#e11d48';
          ctx.fillText('  ✗ FAILED', x, y);
        } else if (ln.state === 'fixed' && now - ln.t < 9000) {
          ctx.fillStyle = '#16a34a';
          ctx.fillText('  ✓ FIXED', x, y);
        }
        ln._end = x; ln._y = y;
      });
      if (bug) {
        const ln = bug.line;
        if (lines.includes(ln)) drawBug(bug.x, ln._y - fs / 3, now);
      }
    }

    function step(now) {
      if (!running) return;
      if (now - lastType > (dense ? 28 : 45)) {
        lastType = now;
        const cur = lines[lines.length - 1];
        if (!cur || cur.typed >= cur.text.length) {
          addLine(false);
          sinceBug++;
        } else {
          cur.typed = Math.min(cur.text.length, cur.typed + 1 + (Math.random() < .3 ? 1 : 0));
        }
      }
      // start a bug every ~6 lines
      if (!bug && sinceBug > 6 && lines.length > 3) {
        const candidates = lines.slice(Math.max(0, lines.length - 6), lines.length - 1).filter(l => l.state === 'code' && l.text.trim().length > 12);
        if (candidates.length) {
          const line = candidates[Math.floor(Math.random() * candidates.length)];
          line.state = 'bug'; line.t = now;
          bug = { line, x: (line._end || 300) + fs * 6, start: now };
          sinceBug = 0;
        }
      }
      if (bug) {
        const gutter = (W < 700 ? 16 : Math.max(32, W * 0.04)) + fs * 2.6;
        bug.x -= 0.9;                                   // crawl leftwards across the code
        if (bug.x < gutter + 20 || now - bug.start > 5200 || !lines.includes(bug.line)) {
          bug.line.state = 'fixed'; bug.line.t = now; bug = null;
        }
      }
      draw(now);
      requestAnimationFrame(step);
    }

    resize(); prefill();
    if (reduce) { draw(0); return; }

    const io = new IntersectionObserver(([e]) => {
      const was = running;
      running = e.isIntersecting && !document.hidden;
      if (running && !was) requestAnimationFrame(step);
    });
    io.observe(canvas);
    document.addEventListener('visibilitychange', () => {
      const was = running;
      running = !document.hidden;
      if (running && !was) requestAnimationFrame(step);
    });
    const ro = new ResizeObserver(() => { resize(); while (lines.length > maxLines()) lines.shift(); draw(performance.now()); });
    ro.observe(canvas);
    requestAnimationFrame(step);
  });
})();
