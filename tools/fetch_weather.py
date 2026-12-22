#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Open-Meteo(남양주 다산동) → weather.json 생성 · GitHub Actions 30분 자동 갱신용

아이패드 3(iOS 9.3.2)은 Let's Encrypt(ISRG Root X1)를 신뢰하지 못해 api.open-meteo.com
직접 요청이 TLS 단계에서 실패한다. 그래서 이 스크립트를 GitHub Actions에서 30분마다 돌려
'같은 출처(https://hellobaniel-boop.github.io/family-dashboard/weather.json)' 파일로
저장하고, 대시보드는 ./weather.json 을 1순위로 읽는다.

사용법:
  python3 tools/fetch_weather.py [출력경로]
  (기본 출력경로: 저장소 루트의 weather.json)
"""
import datetime
import json
import os
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT_DEFAULT = os.path.join(ROOT, 'weather.json')

LAT = '37.6249'
LON = '127.1520'
PLACE = '남양주 다산동'
API = (
    'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON +
    '&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m'
    '&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max'
    '&timezone=Asia%2FSeoul&forecast_days=1'
)
KST = datetime.timezone(datetime.timedelta(hours=9))


def fetch(timeout=20, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(API, headers={'User-Agent': 'family-dashboard-weather-bot'})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                if r.status != 200:
                    raise RuntimeError('HTTP %s' % r.status)
                j = json.loads(r.read().decode('utf-8'))
            cur = j.get('current') or {}
            if cur.get('temperature_2m') is None:
                raise RuntimeError('no current temperature in response')
            return j
        except Exception as e:  # noqa: BLE001 - 재시도 후 마지막 오류를 그대로 올린다
            last = e
            if i + 1 < tries:
                time.sleep(2 * (i + 1))
    raise last


def build(j):
    cur = j.get('current') or {}
    daily = j.get('daily') or {}
    now = datetime.datetime.now(KST)

    def first(arr):
        return arr[0] if isinstance(arr, list) and arr else None

    def r1(v):
        return None if v is None else round(float(v), 10)

    return {
        'location': PLACE,
        'source': 'open-meteo',
        'generatedAt': now.isoformat(timespec='seconds'),
        'generatedAtKst': now.strftime('%Y-%m-%d %H:%M KST'),
        'date': str(cur.get('time') or '')[:10],
        'time': str(cur.get('time') or '')[11:16],
        'temp': r1(cur.get('temperature_2m')),
        'feels': r1(cur.get('apparent_temperature')),
        'code': cur.get('weather_code'),
        'hum': cur.get('relative_humidity_2m'),
        'max': r1(first(daily.get('temperature_2m_max'))),
        'min': r1(first(daily.get('temperature_2m_min'))),
        'pop': first(daily.get('precipitation_probability_max')),
        'current': {
            'time': cur.get('time'),
            'temperature_2m': cur.get('temperature_2m'),
            'apparent_temperature': cur.get('apparent_temperature'),
            'weather_code': cur.get('weather_code'),
            'relative_humidity_2m': cur.get('relative_humidity_2m'),
        },
        'daily': {
            'time': daily.get('time') or [],
            'temperature_2m_max': daily.get('temperature_2m_max') or [],
            'temperature_2m_min': daily.get('temperature_2m_min') or [],
            'weather_code': daily.get('weather_code') or [],
            'precipitation_probability_max': daily.get('precipitation_probability_max') or [],
        },
    }


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else OUT_DEFAULT
    raw = fetch()
    data = build(raw)
    tmp = out + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')
    os.replace(tmp, out)
    print('wrote', out, '| temp', data['temp'], '| max', data['max'], '| min', data['min'],
          '| pop', data['pop'], '| code', data['code'], '| time', data['time'],
          '| generatedAt', data['generatedAt'])


if __name__ == '__main__':
    main()
