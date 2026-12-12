"""End-to-end test of the admin + registration flow against the LOCAL dev server.
Start first:  node tests/mock-resend.mjs  and
RESEND_API_URL=http://localhost:8899 RESEND_API_KEY=re_test MAIL_FROM='ISTC <noreply@istc.org.il>' NOTIFY_EMAIL=nitzan@example.com node tools/dev-server.mjs
Run:  python3 tests/e2e-admin.py      (needs: pip install playwright && playwright install chromium)"""
import asyncio, json, os, csv, io, re
from playwright.async_api import async_playwright, expect

B = 'http://localhost:8888'
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, 'screens')
os.makedirs(SHOTS, exist_ok=True)
results = []


def ok(name, cond, extra=''):
    results.append((name, bool(cond), extra))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  ({extra})' if extra else ''))


async def shot(pg, name):
    await pg.screenshot(path=os.path.join(SHOTS, name + '.png'), full_page=True)


async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch()
        ctx = await br.new_context(viewport={'width': 1366, 'height': 900}, accept_downloads=True)
        pg = await ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))

        # 1. protected API without login
        r = await pg.request.get(B + '/api/admin/forms')
        ok('admin API requires login', r.status == 401)

        # 2. login: wrong then right
        await pg.goto(B + '/admin.html')
        await pg.fill('#l-email', 'admin@istc.local')
        await pg.fill('#l-pw', 'wrong-password')
        await pg.click('#login-form button')
        await expect(pg.locator('#login-error')).to_have_text('מייל או סיסמה שגויים')
        ok('wrong password rejected', True)
        await shot(pg, '01-login')
        await pg.fill('#l-pw', 'istc-admin-123')
        await pg.click('#login-form button')
        await expect(pg.locator('#app-view')).to_be_visible()
        ok('login works', True)

        # 2b. copy-paste from Hebrew text: invisible marks, spaces and backticks around the password still log in
        for junk in ['\u200f`istc-admin-123`\u200f', ' istc-admin-123 ', '\u2067istc-admin-123\u2069']:
            r = await pg.request.post(B + '/api/admin/login', data={'email': ' \u200fADMIN@istc.local ', 'password': junk})
            ok(f'pasted password accepted ({junk.encode("unicode_escape").decode()})', r.ok)
        r = await pg.request.post(B + '/api/admin/login', data={'email': 'admin@istc.local', 'password': 'istc-admin-12'})
        ok('wrong password still rejected', r.status == 401)

        # 3. edit homepage content: hero accent + add a qualifier round + address
        await pg.locator('summary', has_text=re.compile('^ראש העמוד')).click()
        accent = pg.locator('.field', has=pg.locator('label', has_text='כותרת – החלק הצבעוני')).locator('input')
        await accent.fill('האתגר של 2027')
        await pg.locator('summary', has_text='התחרות').first.click()
        await pg.locator('button.add-btn', has_text='הוספת סבב').click()
        last = pg.locator('.item', has=pg.locator('.item-title')).filter(has_text='סבב 4')
        await last.locator('input').first.fill('20.04')
        await last.locator('textarea').fill('סבב רביעי ביום שני 20 באפריל (זום)')
        await pg.locator('summary', has_text='צור קשר, כתובת ומפה').click()
        addr = pg.locator('.field', has=pg.locator('label', has_text='כתובת (מוצגת באתר)')).locator('input')
        await addr.fill('רחוב הבודקים 1, תל אביב')
        await pg.locator('summary', has_text='סרטון בדף הבית').click()
        vid = pg.locator('.field', has=pg.locator('label', has_text='קישור לסרטון ביוטיוב')).locator('input')
        await vid.fill('not a link')
        await expect(pg.locator('#view .note', has_text='לא זיהיתי')).to_be_visible()
        await vid.fill('https://youtu.be/XgoCh1SdQVU?si=abc')
        await expect(pg.locator('#view .note', has_text='הסרטון יוצג')).to_be_visible()
        ok('admin video preview recognises youtu.be link', 'XgoCh1SdQVU' in (await pg.locator('.video-preview iframe').get_attribute('src')))
        await expect(pg.locator('#dirty')).to_be_visible()
        await shot(pg, '02-home-editor')
        await pg.click('#top-actions >> text=שמירה')
        await expect(pg.locator('#toast')).to_contain_text('נשמר')
        ok('content saved', True)

        # 4. create registration form for 2027, add a field, open it
        await pg.goto(B + '/admin.html#forms')
        await pg.locator('.field', has=pg.locator('label', has_text='שנה')).locator('input').fill('2027')
        await pg.click('text=יצירת הטופס')
        await expect(pg.locator('#view-title')).to_have_text('טופס הרשמה 2027')
        ok('form 2027 created with default fields', await pg.locator('.fb-field').count() == 8)
        await pg.click('text=+ הוספת שדה')
        newf = pg.locator('.fb-field').last
        await newf.locator('.fb-row input').first.fill('רמת ניסיון')
        await newf.locator('select').select_option('radio')
        await newf.locator('.field', has=pg.locator('label', has_text='אפשרויות')).locator('textarea').fill('מתחילים\nמנוסים\nמומחים')
        await newf.locator('label.toggle input').check()
        await pg.locator('label.toggle', has_text='הטופס פתוח להרשמה').locator('input').check()
        await pg.click('#top-actions >> text=שמירה')
        await expect(pg.locator('#toast')).to_contain_text('הטופס נשמר')
        await pg.click('text=לפתוח את הטופס ולהציג כפתור הרשמה בדף הבית')
        await expect(pg.locator('#toast')).to_contain_text('נשמר')
        await shot(pg, '03-form-editor')
        ok('form saved, opened and linked from home', True)

        # 5. public homepage reflects the changes
        pub = await ctx.new_page()
        pub.on('pageerror', lambda e: errors.append(str(e)))
        await pub.goto(B + '/index.html')
        await expect(pub.locator('.hero h1')).to_contain_text('האתגר של 2027')
        ok('home shows edited title', True)
        ok('home shows 4th round', await pub.locator('.rounds li', has_text='20.04').count() == 1)
        ok('home shows address', await pub.locator('.contact-details', has_text='רחוב הבודקים 1').count() == 1)
        ok('map section shown', await pub.locator('#map iframe').count() == 1)
        vsrc = await pub.locator('#hero-visual iframe').get_attribute('src') if await pub.locator('#hero-visual iframe').count() else ''
        ok('home shows YouTube video', 'youtube-nocookie.com/embed/XgoCh1SdQVU' in vsrc, vsrc)
        reg_btn = pub.locator('.hero-copy a.btn--primary')
        ok('registration button shown', await reg_btn.count() == 1 and '2027' in (await reg_btn.get_attribute('href')))
        ok('registration link in nav', await pub.locator('.nav a[data-reg]').count() == 1)
        await shot(pub, '04-public-home')

        # 6. register two teams publicly (with a validation error first)
        await reg_btn.click()
        await expect(pub.locator('form.reg-card')).to_be_visible()
        await pub.click('text=שליחת ההרשמה')
        await expect(pub.locator('.form-status')).to_contain_text('יש לתקן')
        ok('required fields enforced', await pub.locator('.has-error').count() >= 5)
        await shot(pub, '05-register-errors')

        async def register(team, name, email):
            await pub.goto(B + '/register.html?year=2027')
            f = pub.locator('form.reg-card')
            await f.locator('[name=team]').fill(team)
            await f.locator('[name=name]').fill(name)
            await f.locator('[name=email]').fill(email)
            await f.locator('[name=phone]').fill('050-1234567')
            await f.locator('[name=company]').fill('ACME QA')
            await f.locator('[name=members]').fill('חבר א\nחבר ב')
            await f.locator('[name=round]').select_option('סבב 2')
            await f.locator('.choice', has_text='מנוסים').click()
            await f.locator('[name=terms]').check()
            await pub.click('text=שליחת ההרשמה')
            await expect(pub.locator('.reg-done')).to_be_visible()

        await register('באג-באסטרס', 'דנה כהן', 'dana@example.com')
        await shot(pub, '06-register-done')
        await register('Null Pointers', 'יוסי לוי', 'yossi@example.com')
        ok('two registrations submitted', True)
        # duplicate email blocked
        await pub.goto(B + '/register.html?year=2027')
        f = pub.locator('form.reg-card')
        for k, v in [('team', 'x'), ('name', 'x'), ('email', 'dana@example.com'), ('phone', '0501234567'), ('members', 'x')]:
            await f.locator(f'[name={k}]').fill(v)
        await f.locator('[name=round]').select_option('סבב 1')
        await f.locator('.choice', has_text='מומחים').click()
        await f.locator('[name=terms]').check()
        await pub.click('text=שליחת ההרשמה')
        await expect(pub.locator('.form-status')).to_contain_text('כבר רשומה')
        ok('duplicate email blocked', True)

        mail = json.load(open(os.path.join(HERE, '.mail-log.json')))
        conf = [m for m in mail if m['path'] == '/emails' and m['body']['to'] == ['dana@example.com']]
        ok('confirmation email sent to registrant', len(conf) == 1 and 'דנה כהן' in conf[0]['body']['html'] and '<h2>' in conf[0]['body']['html'], conf[0]['body']['subject'] if conf else '')
        ok('admin notified on registration', any(m['body'] and m['body'].get('to') == ['nitzan@example.com'] for m in mail if m['path'] == '/emails'))

        # 7. registrants list, export, email, remove
        await pg.goto(B + '/admin.html#registrants/2027')
        await expect(pg.locator('table.data tbody tr')).to_have_count(2)
        ok('registrants listed', True)
        ok('custom field column shown', await pg.locator('table.data th', has_text='רמת ניסיון').count() == 1)
        await shot(pg, '07-registrants')
        async with pg.expect_download() as dl:
            await pg.click('text=ייצוא לאקסל (CSV)')
        d = await dl.value
        content = open(await d.path(), encoding='utf-8-sig').read()
        rows = list(csv.reader(io.StringIO(content)))
        ok('CSV export has header + 2 rows', len(rows) == 3 and 'שם הצוות' in rows[0] and any('דנה כהן' in c for c in rows[1] + rows[2]), d.suggested_filename)

        await pg.click('#top-actions >> text=שליחת מייל')
        await pg.fill('#m-subject', 'עדכון לקראת ISTC 2027 – {{שם הצוות}}')
        area = pg.locator('#m-editor .rte-area')
        await area.click()
        await pg.keyboard.type('שלום ')
        await pg.locator('#m-editor select[title="הכנסת פרט אישי של הנרשם"]').select_option('שם ראש הצוות')
        await pg.keyboard.type(',')
        await pg.keyboard.press('Enter')
        await pg.keyboard.press('Control+b')
        await pg.keyboard.type('המוקדמות מתחילות בקרוב!')
        await pg.keyboard.press('Control+b')
        # image: upload, put it at the top, centered, half size
        await pg.click('#m-editor >> text=🖼 תמונה')
        await pg.locator('#m-editor .rte-panel input[type=file]').set_input_files(os.path.join(os.path.dirname(HERE), 'assets/img/competition.jpg'))
        await expect(pg.locator('#m-editor .rte-panel .note')).to_have_text('התמונה הועלתה')
        sel = pg.locator('#m-editor .rte-panel select')
        await sel.nth(0).select_option('top')
        await sel.nth(1).select_option('center')
        await sel.nth(2).select_option('300')
        await pg.locator('#m-editor .rte-panel input[placeholder^="תיאור"]').fill('עמדת בדיקות')
        await pg.click('#m-editor >> text=הוספת התמונה')
        first = area.locator(':scope > *').first
        ok('image inserted at the top', await first.get_attribute('data-img') == '1')
        await expect(pg.locator('#m-editor .rte-imgbar')).to_be_visible()
        await pg.locator('#m-editor .rte-imgbar button', has_text='קטן').click()
        await pg.locator('#m-editor .rte-imgbar button', has_text='↓ למטה').click()
        ok('image moved down below the text', await area.locator(':scope > *').first.get_attribute('data-img') is None)
        ok('image resized to small', await area.locator('img').get_attribute('width') == '150')
        await shot(pg, '08-mail-dialog')
        await pg.click('#m-tab-preview')
        await expect(pg.locator('#m-preview-note')).to_contain_text('dana@example.com')
        frame = pg.frame_locator('#m-preview-frame')
        await expect(frame.locator('body')).to_contain_text('שלום דנה כהן')
        ok('preview shows personalised email with image', await frame.locator('img[alt="עמדת בדיקות"]').count() == 1)
        await shot(pg, '08b-mail-preview')
        await pg.click('#m-tab-edit')
        await pg.fill('#m-test-to', 'qa-team@example.com')
        n0 = len(json.load(open(os.path.join(HERE, '.mail-log.json'))))
        await pg.click('#m-test')
        await expect(pg.locator('#m-status')).to_contain_text('qa-team@example.com')
        tl = json.load(open(os.path.join(HERE, '.mail-log.json')))[n0:]
        ok('test email goes to the chosen address', len(tl) == 1 and tl[0]['body'][0]['to'] == ['qa-team@example.com'] and tl[0]['body'][0]['subject'].startswith('[בדיקה]'))
        n_before = len(json.load(open(os.path.join(HERE, '.mail-log.json'))))
        await pg.click('#m-send')
        await expect(pg.locator('#m-status')).to_contain_text('נשלחו 2 מיילים')
        mail = json.load(open(os.path.join(HERE, '.mail-log.json')))[n_before:]
        batch = [m for m in mail if m['path'] == '/emails/batch']
        msgs = batch[0]['body'] if batch else []
        personal = sorted(x['subject'] for x in msgs)
        ok('bulk email sent personalised', len(msgs) == 2 and 'עדכון לקראת ISTC 2027 – באג-באסטרס' in personal, str(personal))
        dana = next((x for x in msgs if x['to'] == ['dana@example.com']), {})
        html = dana.get('html', '')
        ok('email html has image with absolute URL', bool(re.search(r'<img[^>]+src="http://localhost:8888/api/file/[^"]+"', html)))
        ok('email html keeps bold + name', ('<b>' in html or '<strong>' in html or 'font-weight' in html) and 'שלום דנה כהן' in html)
        ok('email has plain-text version', 'שלום דנה כהן' in dana.get('text', ''))
        img = await pg.request.get(re.search(r'src="(http://localhost:8888/api/file/[^"]+)"', html).group(1)) if 'api/file' in html else None
        ok('uploaded image is served', img is not None and img.status == 200 and img.headers['content-type'].startswith('image/'))
        await pg.keyboard.press('Escape')

        await pg.locator('table.data tbody tr', has_text='יוסי לוי').locator('button.icon-btn.danger').click()
        await expect(pg.locator('table.data tbody tr')).to_have_count(1)
        ok('registrant removed', True)

        # 8. contact form → messages tab
        await pub.goto(B + '/index.html#contact')
        await pub.fill('#f-name', 'רוני')
        await pub.fill('#f-email', 'roni@example.com')
        await pub.fill('#f-subject', 'שאלה על הגמר')
        await pub.fill('#f-msg', 'מתי מתפרסמים הזוכים?')
        await pub.click('form[name=contact] button')
        await expect(pub.locator('form[name=contact] .form-status')).to_contain_text('נשלחה')
        await pg.goto(B + '/admin.html#messages')
        await expect(pg.locator('.msg')).to_have_count(1)
        ok('contact message appears in admin', True)
        await shot(pg, '09-messages')

        # 9. users
        await pg.goto(B + '/admin.html#users')
        await pg.locator('#view .field', has=pg.locator('label', has_text='מייל')).first.locator('input').fill('team@istc.org.il')
        await pg.locator('.field', has=pg.locator('label', has_text='סיסמה ראשונית')).locator('input').fill('Strong-pass-1')
        await pg.click('text=הוספה')
        await expect(pg.locator('table.data tbody tr')).to_have_count(2)
        ok('second admin user added', True)
        # second user logs in on another "device"
        other = await br.new_context()
        r = await other.request.post(B + '/api/admin/login', data={'email': 'team@istc.org.il', 'password': 'Strong-pass-1'})
        ok('second user can log in', r.ok)
        ok('second user session works', (await other.request.get(B + '/api/admin/me')).status == 200)
        # admin resets the second user's password
        await pg.locator('table.data tbody tr', has_text='team@istc.org.il').locator('text=איפוס סיסמה').click()
        await expect(pg.locator('.reset-box')).to_be_visible()
        newpw = await pg.locator('.reset-box input').input_value()
        ok('random password suggested', newpw.startswith('Istc-') and len(newpw) >= 14, newpw)
        await shot(pg, '10-users')
        await pg.locator('.reset-box button', has_text='איפוס').first.click()
        await expect(pg.locator('.reset-box')).to_contain_text('הסיסמה אופסה')
        await shot(pg, '10b-user-reset')
        ok('reset ends the other user\'s existing session', (await other.request.get(B + '/api/admin/me')).status == 401)
        r_old = await other.request.post(B + '/api/admin/login', data={'email': 'team@istc.org.il', 'password': 'Strong-pass-1'})
        r_new = await other.request.post(B + '/api/admin/login', data={'email': 'team@istc.org.il', 'password': newpw})
        ok('old password rejected, new one works', r_old.status == 401 and r_new.ok)
        await other.close()
        # admin cannot reset own password through this route; own change keeps this browser logged in
        r = await pg.request.post(B + '/api/admin/users/admin%40istc.local/password', data={'password': 'whatever-123'}, headers={'x-requested-with': 'istc-admin'})
        ok('self reset via admin route refused', r.status == 400)
        await pg.locator('summary', has_text='שינוי הסיסמה שלי').click()
        await pg.locator('#view .field', has=pg.locator('label', has_text='סיסמה נוכחית')).locator('input').fill('istc-admin-123')
        await pg.locator('#view .field', has=pg.locator('label', has_text='סיסמה חדשה')).last.locator('input').fill('istc-admin-456')
        await pg.click('text=עדכון סיסמה')
        await expect(pg.locator('#toast')).to_contain_text('הסיסמה עודכנה')
        ok('own password change keeps me logged in', (await pg.request.get(B + '/api/admin/me')).status == 200)

        # 10. archive editor + mobile admin
        await pg.goto(B + '/admin.html#archive')
        await shot(pg, '11-archive-editor')
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.goto(B + '/admin.html#registrants/2027')
        await pg.wait_for_timeout(500)
        await shot(pg, '12-admin-mobile')

        # 11. logout
        await pg.set_viewport_size({'width': 1366, 'height': 900})
        await pg.click('#logout')
        await expect(pg.locator('#login-view')).to_be_visible()
        r = await pg.request.get(B + '/api/admin/forms')
        ok('logout clears session', r.status == 401)

        ok('no JavaScript errors', not errors, '; '.join(errors[:3]))
        await br.close()

    passed = sum(1 for r in results if r[1])
    print(f'\n{passed}/{len(results)} checks passed')
    return passed == len(results)

if __name__ == '__main__':
    raise SystemExit(0 if asyncio.run(main()) else 1)
