"""Builds the HTML page shells (shared header/footer). Content comes from the admin
(/api/content, rendered by assets/js/site.js). Run: python3 tools/build_pages.py"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

NAV = [
    ('index.html', 'ראשי'),
    ('rules.html', 'כללי התחרות'),
    ('awards.html', 'הפרסים'),
    ('archive.html', 'ארכיון התחרות'),
]

YT = '<svg viewBox="0 0 24 24"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z"/></svg>'
FB = '<svg viewBox="0 0 24 24"><path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>'
X = '<svg viewBox="0 0 24 24"><path d="M18.9 1.2h3.7l-8 9.2 9.4 12.4h-7.4l-5.8-7.6-6.6 7.6H.5l8.6-9.8L0 1.2h7.6l5.2 6.9 6.1-6.9zm-1.3 19.4h2L6.5 3.3H4.3l13.3 17.3z"/></svg>'


def header(active):
    links = '\n'.join(
        f'        <a href="{h}"' + (' aria-current="page"' if h == active else '') + f'>{t}</a>'
        for h, t in NAV)
    return f'''  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="index.html" aria-label="ISTC – דף הבית">
        <img src="assets/img/istc-logo-sm.png" alt="ISTC – Israeli Software Testing Cup" width="104" height="58">
        <span class="brand-text">תחרות הבדיקות<br>הישראלית</span>
      </a>
      <button class="nav-toggle" aria-label="תפריט" aria-expanded="false">☰</button>
      <nav class="nav" aria-label="ניווט ראשי">
{links}
        <a class="nav-ext" href="https://devgeekweek.johnbryce.co.il/" target="_blank" rel="noopener">לאתר DevGeekWeek</a>
      </nav>
    </div>
  </header>'''


FOOTER = f'''  <footer class="site-footer">
    <div class="container footer-grid">
      <div>
        <div class="footer-logos">
          <img src="assets/img/istc-logo-sm.png" alt="ISTC" width="150" height="83" loading="lazy">
          <a href="http://www.itcb.org.il/" target="_blank" rel="noopener" class="footer-itcb" title="ITCB – Israeli Testing Certification Board"><img src="assets/img/itcb-logo-sm.png" alt="ITCB – Israeli Testing Certification Board" width="150" height="50" loading="lazy"></a>
        </div>
        <p id="footer-about"></p>
        <div class="social">
          <a data-social="youtube" href="#" target="_blank" rel="noopener" aria-label="YouTube">{YT}</a>
          <a data-social="facebook" href="#" target="_blank" rel="noopener" aria-label="Facebook">{FB}</a>
          <a data-social="x" href="#" target="_blank" rel="noopener" aria-label="X (Twitter)">{X}</a>
        </div>
      </div>
      <div>
        <h4>ניווט</h4>
        <ul>
          <li><a href="index.html">ראשי</a></li>
          <li><a href="rules.html">כללי התחרות</a></li>
          <li><a href="awards.html">הפרסים</a></li>
          <li><a href="archive.html">ארכיון התחרות</a></li>
          <li><a href="index.html#contact">צור קשר</a></li>
        </ul>
      </div>
      <div>
        <h4>קהילת הבדיקות</h4>
        <ul>
          <li><a href="http://www.itcb.org.il/" target="_blank" rel="noopener">אתר ITCB</a></li>
          <li><a href="http://www.itcb.org.il/index.php?option=com_k2&amp;view=itemlist&amp;layout=category&amp;task=category&amp;id=26&amp;Itemid=866" target="_blank" rel="noopener">מגזין עולם הבדיקות</a></li>
          <li><a href="https://bit.ly/ITCB_Podcast" target="_blank" rel="noopener">TestIL Podcast</a></li>
          <li><a href="https://devgeekweek.johnbryce.co.il/" target="_blank" rel="noopener">DevGeekWeek</a></li>
        </ul>
      </div>
    </div>
    <div class="container copyright">© <span data-year>2026</span> ISTC – Israeli Software Testing Cup · ITCB</div>
  </footer>'''


def page(fname, page_id, title, desc, active, body, extra_js=''):
    html = f'''<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <meta name="claude:search" content="Website of ISTC, the Israeli Software Testing Cup, in Hebrew. Pages for the competition, its schedule, rules, prizes, past reports archive, sponsors, registration and a contact form. Light high-tech design built on the ISTC and ITCB logos.">
  <meta name="description" content="{desc}">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:image" content="https://www.istc.org.il/assets/img/istc-logo.png">
  <meta property="og:locale" content="he_IL">
  <link rel="icon" type="image/png" sizes="32x32" href="assets/img/favicon-32.png">
  <link rel="icon" type="image/png" sizes="192x192" href="assets/img/favicon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Hebrew:wght@400;500;700&family=Rubik:wght@500;700;800;900&family=Assistant:wght@400;600;700&family=Heebo:wght@400;500;700;800;900&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="assets/css/style.css">
  <link rel="stylesheet" href="assets/css/theme-a.css" id="theme-css">
  <script>try{{var t=localStorage.getItem('istc-theme');if(/^[abc]$/.test(t)){{document.documentElement.dataset.theme=t;document.getElementById('theme-css').href='assets/css/theme-'+t+'.css'}}else{{document.documentElement.dataset.theme='a'}}}}catch(e){{document.documentElement.dataset.theme='a'}}</script>
</head>
<body data-page="{page_id}">
{header(active)}

  <main>
{body}
  </main>

{FOOTER}
  <script src="assets/js/main.js"></script>
  <script src="assets/js/themes.js"></script>
  <script src="assets/js/site.js"></script>{extra_js}
</body>
</html>
'''
    open(os.path.join(ROOT, fname), 'w', encoding='utf-8').write(html)


def page_hero(default_title, default_sub):
    return f'''    <section class="page-hero">
      <div class="container">
        <h1 id="page-title">{default_title}</h1>
        <p id="page-subtitle">{default_sub}</p>
      </div>
    </section>
'''


HOME = '''    <section class="hero">
      <div class="container hero-inner">
        <div class="hero-copy" id="hero-content"></div>
        <div class="hero-visual" id="hero-visual" aria-live="polite"></div>
      </div>
    </section>

    <section class="section section--white" id="about">
      <div class="container split" id="about-content"></div>
    </section>

    <section class="section grid-bg video-section" id="video" hidden>
      <div class="container" id="video-content"></div>
    </section>

    <section class="section section--white" id="schedule">
      <div class="container" id="schedule-content"></div>
    </section>

    <section class="section grid-bg" id="results">
      <div class="container" id="stats-content"></div>
    </section>

    <section class="section section--white" id="sponsors">
      <div class="container" id="sponsors-content"></div>
    </section>

    <section class="section grid-bg" id="contact">
      <div class="container">
        <div class="card contact">
          <div class="contact-visual" id="contact-text"></div>
          <form class="contact-form" name="contact" novalidate>
            <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
            <div class="field"><label for="f-name">שם</label><input id="f-name" name="name" type="text" required autocomplete="name"></div>
            <div class="field"><label for="f-email">דואר אלקטרוני</label><input id="f-email" name="email" type="email" required autocomplete="email" dir="ltr"></div>
            <div class="field"><label for="f-subject">נושא</label><input id="f-subject" name="subject" type="text"></div>
            <div class="field"><label for="f-msg">ההודעה</label><textarea id="f-msg" name="message" placeholder="ההודעה..." required></textarea></div>
            <button class="btn btn--blue" type="submit">שלח</button>
            <p class="form-status" role="status" aria-live="polite"></p>
          </form>
        </div>
      </div>
    </section>

    <section class="section section--white map-section" id="map" hidden></section>'''

RULES = page_hero('כללי התחרות', '') + '''
    <section class="section section--white">
      <div class="container split" id="rules-content"></div>
    </section>

    <section class="section grid-bg">
      <div class="container" id="rules-doc"></div>
    </section>'''

AWARDS = page_hero('הפרסים', '') + '''
    <section class="section section--white">
      <div class="container" id="awards-content"></div>
    </section>

    <section class="section grid-bg">
      <div class="container" id="past-awards"></div>
    </section>'''

ARCHIVE = page_hero('ארכיון התחרות', '') + '''
    <section class="section grid-bg">
      <div class="container" id="archive-content"></div>
    </section>'''

REGISTER = page_hero('הרשמה לתחרות', 'ISTC – תחרות הבדיקות הישראלית') + '''
    <section class="section grid-bg">
      <div class="container reg-wrap" id="register-box"><p class="note" style="text-align:center">טוען את טופס ההרשמה…</p></div>
    </section>'''

page('index.html', 'home', 'ISTC | תחרות בדיקות', 'ISTC – תחרות הבדיקות הישראלית, אתגר אולטימטיבי למקצועני בדיקות QA', 'index.html', HOME)
page('rules.html', 'rules', 'כללי התחרות | ISTC', 'כללי ומבנה תחרות הבדיקות הישראלית ISTC', 'rules.html', RULES)
page('awards.html', 'awards', 'הפרסים | ISTC', 'הפרסים בתחרות הבדיקות הישראלית ISTC', 'awards.html', AWARDS)
page('archive.html', 'archive', 'ארכיון התחרות | ISTC', 'ארכיון תחרות הבדיקות הישראלית ISTC – דוחות מוקדמות וגמר', 'archive.html', ARCHIVE)
page('register.html', 'register', 'הרשמה | ISTC', 'הרשמה לתחרות הבדיקות הישראלית ISTC', '', REGISTER,
     '\n  <script src="assets/js/register.js"></script>')
print('pages built')
