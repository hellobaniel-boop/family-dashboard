# -*- coding: utf-8 -*-
"""ipad.html iOS 9.3.2(ES5) 호환 정적 검사
  LD_LIBRARY_PATH=... python3 work/family-tablet-dashboard/tools/check_ipad_es5.py
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

RES = []


def check(cond, label, extra=''):
    RES.append((bool(cond), label, extra))
    print(('PASS ' if cond else 'FAIL ') + label + (('  → ' + str(extra)) if extra else ''))


ipad = open(os.path.join(ROOT, 'ipad.html'), encoding='utf-8').read()
index = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
css = open(os.path.join(ROOT, 'src', 'ipad.style.css'), encoding='utf-8').read()
js = open(os.path.join(ROOT, 'src', 'ipad.app.js'), encoding='utf-8').read()

# ---- inline <script> of ipad.html: 1) <head> 오류 안전망(ES5) + 2) 메인 스크립트 ----
scripts = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', ipad, re.S)
check(len(scripts) == 2, 'ipad.html 인라인 script 2개 (head 오류 안전망 + 메인)', len(scripts))
guard = scripts[0] if len(scripts) >= 1 else ''
script = scripts[-1] if scripts else ''
check('window.onerror' in guard and 'bootErrorBanner' in guard, 'head window.onerror 안전망 스크립트 존재', len(guard))
guard_pos = ipad.find(guard) if guard else -1
head_end = ipad.find('</head>')
main_pos = ipad.find(script) if script else -1
check(0 <= guard_pos < head_end and 0 <= main_pos and guard_pos < main_pos, '오류 안전망이 <head>에서 메인 스크립트보다 먼저 실행', guard_pos)
check(script == js.strip() or len(script) > 1000, 'ipad.html 인라인 script 추출', len(script))

# 0) strict 모드 'lexically nested statement 안 function 선언' 검사
#    iOS 9.3.2 Safari 의 JavaScriptCore (WebKit 601.1.46 Parser.cpp)는 strict 코드에서
#    try/if/for 같은 블록 안의 function NAME(){} 선언을 통째로 SyntaxError로 거부한다.
#    (Safari 10 / WebKit 602 부터 허용) — v1.4.0에서 syncXhr() 안에 function end() 가 들어가
#    ipad.html 전체 스크립트가 파싱 실패하고 '--:--:--' 에서 멈췄다.
REGEX_PREV = set('''( , = : [ ! & | ? { } ; + - * % < > ~ ^'''.split()) | {
    'return', 'typeof', 'case', 'in', 'instanceof', 'delete', 'void', 'throw', 'new', 'do', 'else'}


def _js_tokens(src):
    toks = []
    i, n, prev = 0, len(src), None
    while i < n:
        ch = src[i]
        if ch in ' \t\r\n\f\v':
            i += 1
            continue
        if ch == '/' and i + 1 < n and src[i + 1] == '/':
            j = src.find('\n', i)
            i = n if j < 0 else j + 1
            continue
        if ch == '/' and i + 1 < n and src[i + 1] == '*':
            j = src.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        if ch in "'\"":
            q, j = ch, i + 1
            while j < n:
                if src[j] == '\\':
                    j += 2
                    continue
                if src[j] == q:
                    j += 1
                    break
                j += 1
            toks.append(('str', 's'))
            prev, i = 'str', j
            continue
        if ch == '/' and (prev is None or prev in REGEX_PREV):
            j, in_cls = i + 1, False
            while j < n:
                c = src[j]
                if c == '\\':
                    j += 2
                    continue
                if c == '[':
                    in_cls = True
                elif c == ']':
                    in_cls = False
                elif c == '/' and not in_cls:
                    j += 1
                    break
                elif c == '\n':
                    break
                j += 1
            while j < n and src[j].isalpha():
                j += 1
            toks.append(('regex', 'r'))
            prev, i = 'regex', j
            continue
        if ch.isalpha() or ch in '_$':
            j = i + 1
            while j < n and (src[j].isalnum() or src[j] in '_$'):
                j += 1
            word = src[i:j]
            toks.append(('id', word))
            prev, i = word, j
            continue
        if ch.isdigit():
            j = i + 1
            while j < n and (src[j].isalnum() or src[j] in '._'):
                j += 1
            toks.append(('num', src[i:j]))
            prev, i = 'num', j
            continue
        toks.append(('p', ch))
        prev, i = ch, i + 1
    return toks


def strict_nested_function_decls(src):
    toks = _js_tokens(src)
    out, blocks = [], []
    prev, i, n = None, 0, len(toks)
    while i < n:
        typ, val = toks[i]
        if typ == 'id' and val == 'function':
            j = i + 1
            name = '(anon)'
            if j < n and toks[j][0] == 'id':
                name = toks[j][1]
                j += 1
            if j < n and toks[j] == ('p', '('):
                is_stmt = prev is None or prev in (';', '{', '}', ')', 'else')
                if is_stmt and blocks and blocks[-1] != 'func':
                    out.append(name)
                depth, k = 0, j
                while k < n:
                    if toks[k] == ('p', '('):
                        depth += 1
                    elif toks[k] == ('p', ')'):
                        depth -= 1
                        if depth == 0:
                            break
                    k += 1
                if k + 1 < n and toks[k + 1] == ('p', '{'):
                    blocks.append('func')
                    prev, i = '{', k + 2
                    continue
                prev, i = ')', k + 1
                continue
        if toks[i] == ('p', '{'):
            blocks.append('block')
        elif toks[i] == ('p', '}'):
            if blocks:
                blocks.pop()
        prev, i = (val if typ in ('p', 'id') else typ), i + 1
    return out


nested_decls = strict_nested_function_decls(script)
check(len(nested_decls) == 0, 'strict 모드 블록 안 function 선언 0건 (iOS 9.3.2 SyntaxError 방지)', nested_decls[:5])
nested_guard = strict_nested_function_decls(guard)
check(len(nested_guard) == 0, 'head 오류 안전망도 strict 블록 안 function 선언 0건', nested_guard[:5])

# 1) 금지 문법/API 토큰 (ES6+ · iOS 9.3.2 미지원)
banned = [
    (r'\bconst\b', 'const'),
    (r'\blet\b', 'let'),
    (r'=>', 'arrow =>'),
    (r'`', 'template literal backtick'),
    (r'\?\.', 'optional chaining ?.'),
    (r'\?\?', 'nullish ??'),
    (r'\.\.\.', 'spread/rest ...'),
    (r'\basync\b', 'async'),
    (r'\bawait\b', 'await'),
    (r'\bclass\s+[A-Za-z_$]', 'class 키워드'),
    (r'\bfor\s*\([^;]*\bof\b', 'for..of'),
    (r'Object\.assign', 'Object.assign'),
    (r'Array\.from', 'Array.from'),
    (r'\.includes\s*\(', 'includes()'),
    (r'\.startsWith\s*\(', 'startsWith()'),
    (r'\.endsWith\s*\(', 'endsWith()'),
    (r'\.padStart\s*\(', 'padStart()'),
    (r'\.padEnd\s*\(', 'padEnd()'),
    (r'\.repeat\s*\(', 'String.repeat()'),
    (r'\.find\s*\(', 'Array.prototype.find()'),
    (r'\.findIndex\s*\(', 'Array.prototype.findIndex()'),
    (r'\bfetch\s*\(', 'fetch()'),
    (r'\bfetch\b', 'fetch 단어'),
    (r'\bPromise\b', 'Promise'),
    (r'URLSearchParams', 'URLSearchParams'),
    (r'\bIntl\b', 'Intl'),
    (r'ServiceWorker', 'ServiceWorker'),
    (r'wakeLock|WakeLock', 'WakeLock'),
    (r'ResizeObserver', 'ResizeObserver'),
    (r'\bnew\s+Set\b', 'new Set'),
    (r'\bnew\s+Map\b', 'new Map'),
    (r'\.closest\s*\(', 'Element.closest()'),
    (r'\.remove\s*\(', 'Element.remove()'),
    (r'classList', 'classList'),
    (r'\.dataset\b', 'dataset'),
    (r'Array\.prototype\.includes', 'Array.prototype.includes'),
    (r'DefaultParams\s*=>', 'default params'),
    (r'function\s*\([^)]*=[^)]*\)\s*\{', 'default parameters'),
]
bad_found = []
for pat, name in banned:
    ms = [m for m in re.finditer(pat, guard + '\n' + script)]
    if ms:
        snip = script[max(0, ms[0].start() - 30):ms[0].start() + 40].replace('\n', ' ')
        bad_found.append('%s x%d (%s)' % (name, len(ms), snip))
check(len(bad_found) == 0, 'ES5 금지 토큰 0건 (const/let/=>/backtick/?.??/async/fetch/Promise/Object.assign/includes/padStart 등)', ' / '.join(bad_found[:8]))

# 2) CSS 금지/주의 속성
css_banned = [
    (r'var\s*\(', 'CSS var()'),
    (r'--[A-Za-z][\w-]*\s*:', 'CSS custom property'),
    (r'display\s*:\s*grid', 'display:grid'),
    (r'grid-template', 'grid-template'),
    (r'(?<![A-Za-z-])gap\s*:', 'gap'),
    (r'row-gap|column-gap', 'row-gap/column-gap'),
    (r'backdrop-filter', 'backdrop-filter'),
    (r'position\s*:\s*sticky', 'position:sticky'),
    (r'aspect-ratio', 'aspect-ratio'),
    (r'\bclamp\s*\(', 'clamp()'),
    (r'\d+dvh\b', 'dvh'),
    (r'\binset\s*:', 'inset'),
]
css_bad = []
for pat, name in css_banned:
    ms = [m for m in re.finditer(pat, css)]
    if ms:
        snip = css[max(0, ms[0].start() - 20):ms[0].start() + 30].replace('\n', ' ')
        css_bad.append('%s x%d (%s)' % (name, len(ms), snip))
check(len(css_bad) == 0, 'ipad CSS 금지 토큰 0건 (var/grid/gap/sticky/backdrop/clamp/dvh/inset)', ' / '.join(css_bad[:8]))

# 3) CSS display:flex 앞에 -webkit-flex 동반
flex_displays = re.findall(r'display\s*:\s*flex', css)
wk_flex = re.findall(r'display\s*:\s*-webkit-flex', css)
check(len(flex_displays) == len(wk_flex), 'display:flex 마다 -webkit-flex 동반', '%d/%d' % (len(wk_flex), len(flex_displays)))

# 4) 폰트: woff2 @font-face 없이 시스템 폰트 스택
check('@font-face' not in css and 'woff2' not in ipad, 'ipad.html 웹폰트(@font-face/woff2) 미사용 · 시스템 폰트', '')
check("-apple-system" in css and "Apple SD Gothic Neo" in css, '시스템 폰트 스택 (-apple-system, Apple SD Gothic Neo)', '')
check('apple-mobile-web-app-capable' in ipad and 'apple-touch-icon' in ipad, 'iOS 9 홈 화면 전체화면 메타 · 터치 아이콘', '')

# 5) 데이터: 외부 라이브러리 없음, 최신판과 같은 저장소 키
check("STORAGE_KEY = 'fd_state_v1'" in script and "MOM_ALERT_KEY = 'fd_mom_alerts_v1'" in script, 'localStorage 키 최신판과 동일(fd_state_v1 · fd_mom_alerts_v1)', '')
check('<script src=' not in ipad, '외부 스크립트 없음(단일 파일 · vendor/qrcode.js 불필요)', '')
check('XMLHttpRequest' in script and 'open-meteo.com' in script, '날씨 XMLHttpRequest + Open-Meteo URL', '')
check('37.6249' in script and '127.1520' in script, '좌표 남양주 다산동 37.6249, 127.1520', '')
check(script.count('addEventListener') > 20 and 'XMLHttpRequest' in script, '이벤트 바인딩 정상', '')

# 6) 개인정보 하드코딩 0건 (실명·전화·주소 패턴)
pii_patterns = [r'김유정', r'010-\d{4}-\d{4}', r'9083-3722', r'@gmail\.com', r'역삼동', r'다산동\s*\d+', r'아파트\s*\d+']
pii = []
for pat in pii_patterns:
    if re.search(pat, script) or re.search(pat, ipad):
        pii.append(pat)
check(len(pii) == 0, '개인정보 하드코딩 0건', pii)

# 7) index.html iOS 9 자동 리다이렉트 스니펫 (ES5)
red = re.search(r'<script>\s*/\* iPad 3.*?</script>', index, re.S)
check(red is not None, 'index.html head 에 iOS 9 리다이렉트 스니펫 존재', '')
if red:
    r = red.group(0)
    check(all(x not in r for x in ['const ', 'let ', '=>', '`']), '리다이렉트 스니펫 ES5 전용', '')
    check('CPU OS|iPhone OS|OS) 9[_;]' in r and "location.pathname.replace(/\\/+$/, '').replace(/\\/index\\.html$/i, '')" in r and "location.replace(p + '/ipad.html' + (location.hash || ''))" in r, '리다이렉트 패턴(OS 9_ · CPU OS 9 → pathname 기준 ipad.html + hash)', '')
    check("'/ipad.html'" in r and "'ipad.html'" not in r, 'index.html에 절대경로 ipad.html 이동(상대경로 ipad.html 없음)', '')

# 8) sw.js v6 · ipad.html 캐시 목록 포함
sw = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
check("const VERSION = 'v32'" in sw and "'./ipad.html'" in sw and "'./weather.json'" in sw, 'sw.js VERSION v32 · ipad.html · weather.json CORE 포함', '')

# 9) 준비물 구분선 (index + ipad)
check('sup-row.kid-sep' in css and 'kid-sep' in script, 'ipad 준비물표 아이 블록 구분선(kid-sep · 3px #B58B4F)', '')
icss = open(os.path.join(ROOT, 'src', 'style.css'), encoding='utf-8').read()
check('.sup-row.kid-sep th,.sup-row.kid-sep td{border-top:3px solid #B58B4F' in icss, 'index 준비물표 구분선 CSS(3px #B58B4F)', '')
check("const kidSep = ki > 0 && ri === 0;" in open(os.path.join(ROOT, 'src', 'app.js'), encoding='utf-8').read(), 'index renderSupplies kid-sep 클래스 적용', '')

# 10) ipad.html JS 문법 확인 (node --check 가능하면)
try:
    import subprocess
    for label, code in (('guard', guard), ('main', script)):
        tmp = '/tmp/ipad_check_%s.js' % label
        open(tmp, 'w', encoding='utf-8').write(code)
        p = subprocess.run(['node', '--check', tmp], capture_output=True, text=True)
        check(p.returncode == 0, 'node --check 문법 통과 (%s)' % label, (p.stderr or '').strip()[:200])
except Exception as e:
    print('SKIP node --check:', e)

passed = sum(1 for r in RES if r[0])
print('\n================ ES5 CHECK: %d/%d PASS ================' % (passed, len(RES)))
for ok, label, extra in RES:
    if not ok:
        print('  FAIL:', label, '→', extra)
sys.exit(0 if passed == len(RES) else 1)
