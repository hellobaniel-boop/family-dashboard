# -*- coding: utf-8 -*-
"""라이브 검증: https://hellobaniel-boop.github.io/family-dashboard/
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/live_verify.py
"""
import datetime
import hashlib
import os
import urllib.request
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.dirname(os.path.dirname(ROOT))
OUT = os.path.join(WS, 'downloads', 'family_dashboard')
URL = 'https://hellobaniel-boop.github.io/family-dashboard/'

RES = []


def check(cond, label, extra=''):
    RES.append((bool(cond), label, extra))
    print(('PASS ' if cond else 'FAIL ') + label + (('  → ' + str(extra)) if extra else ''))


# ---------- 1) HTTP: 전 파일 200 + index MD5 일치
print('=== HTTP 검증 ===')
assets = ['', 'index.html', 'ipad.html', 'manifest.webmanifest', 'sw.js', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
          'fonts/Pretendard-Regular.woff2', 'fonts/Pretendard-SemiBold.woff2', 'fonts/Pretendard-Bold.woff2',
          'fonts/OwnglyphBerryRyeowon.woff2', 'vendor/qrcode.js', 'README.md',
          'audio/start_letsgo.mp3', 'audio/start_start.mp3', 'audio/start_go.mp3',
          'audio/cheer_hurry.mp3', 'audio/cheer_fight.mp3', 'audio/cheer_spurt.mp3',
          'audio/end_timeup.mp3', 'audio/done_clear.mp3', 'audio/done_good.mp3', 'audio/done_perfect.mp3',
          'audio/mom_pickup_30.mp3', 'audio/mom_drop_10.mp3', 'audio/mom_alert.mp3']
for a in assets:
    try:
        r = urllib.request.urlopen(URL + a, timeout=30)
        data = r.read()
        check(r.status == 200 and len(data) > 0, 'HTTP 200 ' + (a or '(root)'), '%d bytes · %s' % (len(data), r.headers.get('Content-Type', '')))
    except Exception as e:
        check(False, 'HTTP 200 ' + (a or '(root)'), str(e))

local_md5 = hashlib.md5(open(os.path.join(ROOT, 'index.html'), 'rb').read()).hexdigest()
live = urllib.request.urlopen(URL + 'index.html', timeout=30).read()
live_md5 = hashlib.md5(live).hexdigest()
check(local_md5 == live_md5, '로컬/실서버 index.html MD5 일치', local_md5)
local_md5_ipad = hashlib.md5(open(os.path.join(ROOT, 'ipad.html'), 'rb').read()).hexdigest()
live_ipad = urllib.request.urlopen(URL + 'ipad.html', timeout=30).read()
live_md5_ipad = hashlib.md5(live_ipad).hexdigest()
check(local_md5_ipad == live_md5_ipad, '로컬/실서버 ipad.html MD5 일치', local_md5_ipad)

console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])

    # ---------- 2) 가로 1280×800 (고정 시각 10:35) + 실시간 날씨 + SW
    print('\n=== 라이브 가로 1280×800 ===')
    ctx = b.new_context(viewport={'width': 1280, 'height': 800}, locale='ko-KR', timezone_id='Asia/Seoul')
    pg = ctx.new_page()
    attach(pg, 'live-land')
    pg.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    wx = []
    pg.on('response', lambda r: wx.append((r.status, r.url)) if 'open-meteo.com' in r.url else None)
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(2000)
    check(pg.title().startswith('우리집 가족 대시보드'), '라이브 페이지 제목', pg.title())
    check(pg.inner_text('#clockHM') == '10:35' and pg.inner_text('#clockSec').isdigit() and len(pg.inner_text('#clockSec')) == 2, '라이브 상단 시계', pg.inner_text('#clockHM') + ' ' + pg.inner_text('#clockSec'))
    check(pg.inner_text('#clockDate') == '2026년 12월 22일 화요일', '라이브 날짜·요일', pg.inner_text('#clockDate'))
    wbox = pg.inner_text('#weatherBox').replace('\n', ' ')
    check(len(wx) >= 1 and wx[-1][0] == 200 and '°' in wbox and '최고' in wbox and '최저' in wbox, '라이브 Open-Meteo 실수신 + 날씨 표시', wbox + ' / ' + str(wx[:1]))
    check(pg.inner_text('#calloutText') == '둘째야, 책 읽어주기 할 시간이야!', '라이브 호명 배너', pg.inner_text('#calloutText'))
    check(pg.locator('.kidcol').count() == 2 and pg.locator('.kdial svg').count() == 2 and pg.locator('.rt').count() == 8 and pg.locator('.dial-minnum').count() == 24 and pg.locator('.dial-hour').count() == 48, '라이브 2컬럼·확대 24h 동그리 시계(5분 숫자 24·시 48)·루틴 8개')
    check(pg.locator('#suppliesPanel').is_visible() and pg.locator('.sup-row').count() == 6 and pg.locator('.sup-cell.today').count() == 6 and pg.inner_text('.sup-title') == '🎒 하루일정&준비물' and pg.locator('.sup-dayh').count() == 7 and pg.locator('.sup-summary .ss-item').count() == 2 and pg.locator('.sup-hint').count() == 0 and pg.locator('.sup-x').count() == 0 and pg.locator('.sup-addrow').count() == 0, '라이브 🎒 하루일정&준비물 6줄·7일(월~일)·오늘(화) 강조·오늘/내일 요약', pg.inner_text('[data-sup-toggle]'))
    check(pg.evaluate("(() => { const s = document.querySelector('#suppliesPanel').getBoundingClientRect(); const b = document.querySelector('#board').getBoundingClientRect(); return s.top >= 0 && s.bottom <= b.top + 1; })()"), '라이브 준비물 표가 아이 카드 위(아이들 보드 최상단)')
    check(pg.locator('.sup-row[data-kid="k1"] .sup-badge').count() == 3 and pg.locator('.sup-row[data-kid="k1"] .sup-badge').nth(2).inner_text() == '행사·메모', '라이브 첫째 3줄(복장·준비물·행사·메모)')
    sep = pg.evaluate("""(function () { var r = document.querySelector('.sup-row.kid-sep'); if (!r) return ['none']; var td = r.querySelector('.sup-cell'); var cs = getComputedStyle(td); return [document.querySelectorAll('.sup-row.kid-sep').length, cs.borderTopWidth, cs.borderTopColor]; })()""")
    check(sep[0] == 1 and sep[1] == '3px' and sep[2] == 'rgb(181, 139, 79)', '라이브 준비물표 첫째↔둘째 구분선 3px #B58B4F', str(sep))
    check(pg.evaluate("document.fonts.check('16px Pretendard') && document.fonts.check('16px OwnglyphBerry')"), '라이브 브랜드 서체 로드')
    check(pg.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '라이브 1280×800 넘침 없음')
    pg.screenshot(path=os.path.join(OUT, 'live_landscape_1280.png'))
    print('  saved live_landscape_1280.png')

    # 👩 엄마 일정 탭 · 다음 일정 프리뷰
    pv = pg.inner_text('#momPreview').replace('\n', ' ')
    check(pg.locator('#modeBar').is_visible() and '엄마' in pg.inner_text('#modeBar') and '11:00' in pv, '라이브 모드 탭 + 하단 엄마 다음 일정 프리뷰', pv)
    pg.click('#momPreview')
    pg.wait_for_timeout(300)
    check(pg.locator('#momPanel').is_visible() and pg.locator('#momList .mrow').count() == 4 and pg.inner_text('#momSummary') == '오늘 완료 0/4', '라이브 👩 엄마 일정 탭 렌더 (기본 샘플 4개)', pg.inner_text('#momSummary'))
    check(pg.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '라이브 엄마 일정 탭 넘침 없음')
    pg.screenshot(path=os.path.join(OUT, 'live_mom_tab_1280.png'))
    print('  saved live_mom_tab_1280.png')
    pg.click('.modebtn[data-mode="kids"]')
    pg.wait_for_timeout(250)

    # SW + manifest
    sw = pg.evaluate("""async() => {
      try {
        const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(x => setTimeout(() => x(null), 6000))]);
        return reg && reg.active ? reg.active.scriptURL + ' | ' + reg.scope : 'not-ready';
      } catch (e) { return 'err ' + e; }
    }""")
    check('sw.js' in str(sw) and 'not-ready' not in str(sw), '서비스 워커 등록·활성', sw)
    man = pg.evaluate("""async() => { const r = await fetch('./manifest.webmanifest'); const j = await r.json(); return [r.status, j.name, j.display, (j.icons||[]).length]; }""")
    check(man[0] == 200 and man[1] == '우리집 가족 대시보드' and man[2] == 'standalone', 'manifest 로드', str(man))
    sw_txt = urllib.request.urlopen(URL + 'sw.js', timeout=30).read().decode('utf-8')
    check("const VERSION = 'v19'" in sw_txt, 'sw.js 캐시 VERSION v19', '')

    # 미션 체크 & ⭐
    k1 = pg.locator('.kidcol[data-kid="k1"]')
    k1.locator('.rt').first.locator('.rt-done').click()
    pg.wait_for_timeout(350)
    check('10 P' in k1.locator('.kpoints').inner_text().replace('\n', ' ') and k1.locator('[data-kdone]').inner_text() == '1/4 완료', '라이브 완료 → ⭐ 10 P · 1/4 완료', k1.locator('.kpoints').inner_text().replace('\n', ' ') + ' / ' + k1.locator('[data-kdone]').inner_text())
    pg.screenshot(path=os.path.join(OUT, 'live_mission_checked_1280.png'))
    ctx.close()

    # ---------- 3) 야간 22:30
    print('\n=== 라이브 야간 22:30 ===')
    ctx = b.new_context(viewport={'width': 1280, 'height': 800}, locale='ko-KR', timezone_id='Asia/Seoul')
    np_ = ctx.new_page()
    attach(np_, 'live-night')
    np_.clock.install(time=datetime.datetime(2026, 12, 22, 22, 30, 0))
    np_.goto(URL, wait_until='networkidle')
    np_.wait_for_timeout(1000)
    check(np_.locator('#nightOverlay').is_visible() and np_.inner_text('#nightHM') == '22:30', '라이브 22:30 야간 수면 시계 자동', np_.inner_text('#nightHM') + np_.inner_text('#nightSec'))
    np_.screenshot(path=os.path.join(OUT, 'live_night_mode_1280.png'))
    print('  saved live_night_mode_1280.png')
    ctx.close()

    # ---------- 4) 세로 390×844
    print('\n=== 라이브 세로 390×844 ===')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='ko-KR', timezone_id='Asia/Seoul')
    pp_ = ctx.new_page()
    attach(pp_, 'live-portrait')
    pp_.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    pp_.goto(URL, wait_until='networkidle')
    pp_.wait_for_timeout(1600)
    check(pp_.locator('#kidTabs button').count() == 4, '라이브 세로 아이 탭 4개(첫째·둘째·엄마·가족)', pp_.locator('#kidTabs').inner_text().replace('\n', ' '))
    wbox2 = pp_.inner_text('#weatherBox').replace('\n', ' ')
    check('°' in wbox2 and '최고' in wbox2, '라이브 세로 날씨 표시', wbox2)
    check(pp_.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '라이브 390 가로 넘침 없음')
    check(pp_.locator('#suppliesPanel').is_visible() and pp_.locator('.sup-row').count() == 6 and pp_.evaluate("document.querySelector('.sup-scroll').scrollWidth > document.querySelector('.sup-scroll').clientWidth") and pp_.locator('.sup-cell.today').count() == 6, '라이브 세로 390: 준비물 6줄·표만 가로 스크롤·오늘 열 강조')
    pp_.screenshot(path=os.path.join(OUT, 'live_portrait_390.png'))
    print('  saved live_portrait_390.png')
    pp_.click('#kidTabs button[data-tab="family"]')
    pp_.wait_for_timeout(300)
    check(pp_.locator('#familyPanel').is_visible(), '라이브 세로 가족 탭')
    pp_.click('#kidTabs button[data-tab="mom"]')
    pp_.wait_for_timeout(300)
    check(pp_.locator('#momPanel').is_visible() and pp_.locator('#momList .mrow').count() == 4, '라이브 세로 👩 엄마 탭(일정 4개)')
    pp_.screenshot(path=os.path.join(OUT, 'live_mom_tab_390.png'))
    print('  saved live_mom_tab_390.png')
    ctx.close()

    # ---------- 5) iPad 3 (iOS 9.3.2) UA → 라이브 자동 리다이렉트 + ipad.html 동작
    print('\n=== 라이브 iPad 3 (iOS 9.3.2) 자동 리다이렉트 ===')
    UA_IPAD3 = 'Mozilla/5.0 (iPad; CPU OS 9_3_2 like Mac OS X) AppleWebKit/601.1.46 (KHTML, like Gecko) Version/9.0 Mobile/15E148 Safari/601.1'
    ictx = b.new_context(viewport={'width': 1024, 'height': 768}, locale='ko-KR', timezone_id='Asia/Seoul', user_agent=UA_IPAD3)
    ipg = ictx.new_page()
    attach(ipg, 'live-ipad')
    ipg.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    ipg.goto(URL, wait_until='domcontentloaded')
    try:
        ipg.wait_for_url('**/ipad.html*', timeout=10000)
    except Exception:
        pass
    ipg.wait_for_timeout(1800)
    check('ipad.html' in ipg.url, '라이브 iPad iOS 9.3.2 UA → ipad.html 자동 이동', ipg.url)
    check(ipg.title() == '우리집 가족 대시보드 · 아이패드' and ipg.inner_text('#clockHM') == '10:35', '라이브 ipad.html 시계 10:35', ipg.title() + ' / ' + ipg.inner_text('#clockHM'))
    check(ipg.locator('.kidcol').count() == 2 and ipg.locator('.sup-row.kid-sep').count() == 1 and ipg.locator('.dial-minnum').count() == 24, '라이브 ipad.html 2컬럼 · 준비물 구분선 · V1.4 시계')
    ipg.screenshot(path=os.path.join(OUT, 'live_ipad3_1024.png'))
    print('  saved live_ipad3_1024.png')
    ictx.close()
    b.close()

print('\nconsole errors:', len(console_errors), console_errors[:5])
print('page errors:', len(page_errors), page_errors[:5])
check(len(console_errors) == 0 and len(page_errors) == 0, '라이브 콘솔 에러 0건')

passed = sum(1 for r in RES if r[0])
failed = [r for r in RES if not r[0]]
print('\n================ LIVE RESULT: %d/%d PASS ================' % (passed, len(RES)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)
with open(os.path.join(OUT, 'live_verify_report.txt'), 'w', encoding='utf-8') as f:
    f.write('라이브 검증: %s\n통과 %d / %d\n\n' % (URL, passed, len(RES)))
    for ok, label, extra in RES:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d / page errors: %d\n' % (len(console_errors), len(page_errors)))
