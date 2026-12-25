# -*- coding: utf-8 -*-
"""V1.5.16 (sw v37) · 우리 집 방 엄마 일정 정리 스크립트 (1회성 · 방 코드는 실행 인자/env 로만 받음)
   - rooms/{ROOM}/state.json 의 기본 엄마 일정 4개를 삭제하고 tombstone('mom:<id>') 을 남긴다.
   - 나머지 데이터(kids·supplies·family·settings·...)는 그대로 보존.
실행: FAMILY_ROOM_CODE=... python3 work/family-tablet-dashboard/tools/v37_room_cleanup.py [--apply]
"""
import json
import os
import sys
import time
import urllib.request

BASE = 'https://family-dashboard-af579-default-rtdb.asia-southeast1.firebasedatabase.app'
ROOM = os.environ.get('FAMILY_ROOM_CODE', '').strip()
APPLY = '--apply' in sys.argv

if not ROOM:
    print('FAMILY_ROOM_CODE env 필요')
    sys.exit(2)

url = BASE + '/rooms/' + ROOM + '/state.json'
with urllib.request.urlopen(url, timeout=30) as r:
    j = json.load(r)

d = j.get('data', {})
mom = d.get('momItems') or []
print('before: rev', j.get('rev'), 'by', j.get('by'), 'momItems', len(mom))
for x in mom:
    print('  -', x.get('id'), x.get('title'), 'u=' + str(x.get('u')))

if not mom:
    print('이미 엄마 일정 0개 — 변경 없음')
    sys.exit(0)

now = int(time.time() * 1000)
max_u = max([int(x.get('u') or 0) for x in mom] + [0])
new_rev = max(now, int(j.get('rev') or 0) + 1, max_u + 1)
tb = dict(d.get('tombstones') or {})
for x in mom:
    key = 'mom:' + str(x.get('id'))
    tb[key] = max(int(tb.get(key) or 0), new_rev, int(x.get('u') or 0) + 1)
d['momItems'] = []
d['tombstones'] = tb
d.setdefault('meta', {})
d['meta']['updatedAt'] = new_rev
payload = {'v': j.get('v', 2), 'rev': new_rev, 'by': 'v37-cleanup', 'data': d}
print('after plan: rev', new_rev, 'momItems 0 · tombstones', {k: tb[k] for k in tb if k.startswith('mom:')})
if not APPLY:
    print('dry run — --apply 로 실제 반영')
    sys.exit(0)

req = urllib.request.Request(url, data=json.dumps(payload, ensure_ascii=False).encode('utf-8'), method='PUT',
                             headers={'Content-Type': 'application/json'})
with urllib.request.urlopen(req, timeout=30) as r:
    print('PUT', r.status)
with urllib.request.urlopen(url, timeout=30) as r:
    j2 = json.load(r)
print('verify: rev', j2.get('rev'), 'by', j2.get('by'), 'momItems', len(j2['data'].get('momItems', [])),
      'momTombstones', {k: v for k, v in (j2['data'].get('tombstones') or {}).items() if k.startswith('mom:')})
print('verify: kids', len(j2['data'].get('kids', [])), 'supplies keys', list((j2['data'].get('supplies') or {}).keys()),
      'tombstone keys', list((j2['data'].get('tombstones') or {}).keys()))
