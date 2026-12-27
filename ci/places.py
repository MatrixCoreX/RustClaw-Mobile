"""Prepare an offline administrative-name index for the Android build."""
import csv
import hashlib
import io
import json
from pathlib import Path
import subprocess

cn = 'modood/Administrative-divisions-of-China/c49d495b40ac73eb1a66f6eeae5f8fd10696f035/'
hmt = 'airyland/china-area-data/d6d2ef5a42971c38db2f980802d08efb945f1cf8/'
tw = 'donma/TaiwanAddressCityAreaRoadChineseEnglishJSON/233bff2a43ebaea28620fd996ecec23fffc74016/'
world = 'datasets/world-cities/5d81577cf6e93cb06fe53086516fd3c872c8fadd/'
countries = 'datasets/country-list/a75e57aed20f6727ca9efd63cea2d359b711ef1a/'


def source(path, digest):
    # The raw file host sometimes returns 503 during Android builds. Fetch the
    # same immutable revision via the contents API and check the pinned hash.
    owner, repo, revision, file = path.split('/', 3)
    raw = 'https://raw.githubusercontent.com/' + path
    api = f'https://api.github.com/repos/{owner}/{repo}/contents/{file}?ref={revision}'
    cmd = ['curl', '--fail', '--silent', '--show-error', '--retry', '1', '--max-time', '40']
    try:
        data = subprocess.check_output([*cmd, raw])
    except subprocess.CalledProcessError:
        data = subprocess.check_output([*cmd, '-H', 'Accept: application/vnd.github.raw+json', api])
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError('Unexpected dataset: ' + path)
    return data.decode('utf-8-sig')


def rows(path, digest):
    return csv.DictReader(io.StringIO(source(path, digest)))


names = {r['Name']: r['Code'] for r in rows(countries + 'data.csv', '3187a6850a6d2d8f03c099ac6eb2477d38fe7d2a85a3a5c1394eaf12e6e03d76')}
areas = {}
for row in rows(world + 'data/world-cities.csv', '6253ecf464c7d3e93af0d33ceac981076c2bb5b231520198a711717b7e391f60'):
    code = names.get(row['country'])
    if code and code not in ('CN', 'TW', 'HK', 'MO'):
        areas.setdefault(code, {}).setdefault(row['subcountry'], {})[row['name']] = []
mainland = json.loads(source(cn + 'dist/pca.json', '4422a0976fbae5d9feb3f8edafa3eb4964489f8f5162d6ec5034ab3ab3f67649'))
for province, cities in mainland.items():
    if '市辖区' in cities:
        mainland[province] = {province: cities['市辖区'] + cities.get('县', [])}
    else:
        for group in ('省直辖县级行政区划', '自治区直辖县级行政区划'):
            for city in cities.pop(group, []):
                cities[city] = []
areas['CN'] = mainland
port = json.loads(source(hmt + 'data.json', 'c80fb1fa1a2e6e53b987c17549328bedebadeb62ad34cdc3e928e4d1e3b09b28'))
areas['HK'] = {'': {'香港': list(port['810000'].values())}}
areas['MO'] = {'': {'澳门': list(port['820000'].values())}}
island = json.loads(source(tw + 'CityCountyData.json', '5b1c0a6c2581beda37aa042cf47ae88a8e0571f6430d5fda64bc161a87c7e04b'))
areas['TW'] = {'': {entry['CityName']: [r['AreaName'] for r in entry['AreaList']] for entry in island if entry['CityName'].endswith(('市','縣'))}}

assert '西湖区' in areas['CN']['浙江省']['杭州市'] and '海淀区' in areas['CN']['北京市']['北京市']
assert 'San Francisco' in areas['US']['California'] and len(areas['HK']['']['香港']) == 18
assert len(areas) >= 200 and len(areas['TW']['']) >= 22
out = Path('out')
(out / 'places.json').write_text(json.dumps(areas, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
notes = Path('THIRD_PARTY.md').read_text().split('## Offline places')[-1]
notes += '\n' + source(cn + 'LICENSE', 'ee820ff0db4ce628569e0975ac27dc926052a9f85d102b101edb104311ef4d90')
notes += '\n' + source(hmt + 'LICENSE', '7f2ef718d7cb8ad79129d433844beb52e63b2b39125f4640e53b93d84eafbb27')
notes += '\n' + source(tw + 'README.md', '21b6eda0f64b0fe2c2580077fa75f6e2aafbac15898175a0c5f36c3cd5339d85').split('## License')[-1]
(out / 'assets/places-notices.txt').write_text(notes, encoding='utf8')
print('Offline region dictionaries:', len(areas))
