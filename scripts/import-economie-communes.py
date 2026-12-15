"""Rebuild from the six files in economie-sources.json. Pass their directory as argument."""
import csv
import hashlib
import io
import json
import sys
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from zipfile import ZipFile

DATA = Path(__file__).resolve().parents[1] / 'src/data/territoires'


def require(valid, message):
    if not valid:
        raise ValueError(message)


def verify(folder):
    for item in json.loads((DATA / 'economie-sources.json').read_text()):
        path = folder / item['file']
        require(path.stat().st_size == item['bytes'], item['file'])
        with path.open('rb') as stream:
            digest = hashlib.file_digest(stream, 'sha256').hexdigest()
        require(digest == item['sha256'], item['file'])


def rows(path, delimiter=','):
    with path.open(encoding='utf-8-sig', newline='') as stream:
        yield from csv.DictReader(stream, delimiter=delimiter)


def geography(folder):
    areas = {r['COM']: r['DEP'] for r in rows(folder / 'cog.csv') if r['TYPECOM'] == 'COM'}
    require(len(areas) == 34875, 'Champ du COG 2026')
    changed = set()
    recoded = {}
    for r in rows(folder / 'mvt.csv'):
        if r['DATE_EFF'] <= '2021-07-01' or r['TYPECOM_AV'] != 'COM':
            continue
        if r['MOD'] in ('21', '32', '50'):
            # No five-year median for mixed boundaries or codes.
            changed.update((r['COM_AV'], r['COM_AP']))
        if r['MOD'] == '50' and r['DATE_EFF'] == '2025-01-01':
            recoded[r['COM_AV']] = r['COM_AP']
    return areas, changed, recoded


def incomes(folder, data):
    measures = {'MED_SL': ('median', 'EUR_YR'), 'PR_MD60': ('poverty', 'PT')}
    with ZipFile(folder / 'comparateur.zip') as archive, archive.open('comparateur.csv') as stream:
        for line in stream:
            if b';DS_FILOSOFI_CC;' not in line:
                continue
            geo, level, code, year, _, key, raw, status, unit, mult, conf = line.decode().strip().split(';')
            if level not in ('COM', 'DEP') or key not in measures:
                continue
            field, expected = measures[key]
            require((year, geo, unit, mult) == ('2023', '2026', expected, '0'), 'Unité Filosofi')
            require(code in data and field not in data[code], 'Code ou doublon Filosofi')
            if conf == 'C':
                value = 'C'
            elif status == 'O' and not raw:
                continue
            else:
                require(conf == 'F' and status == 'A', 'Diffusion Filosofi')
                value = int(raw) if field == 'median' else float(raw)
                require(0 <= value <= (100 if field == 'poverty' else 1000000), field)
            data[code][field] = value


def unemployment(folder, data):
    counts = defaultdict(dict)
    with ZipFile(folder / 'emploi.zip') as archive, archive.open('DS_RP_EMPLOI_LR_PRINC_2023_data.csv') as stream:
        for line in stream:
            if b';2023;' not in line or b'"Y15T64";"_T"' not in line:
                continue
            if b'"COM";"_T";' not in line and b'"DEP";"_T";' not in line:
                continue
            code, level, sex, state, age, educ, measure, freq, status, year, raw = next(csv.reader([line.decode()], delimiter=';'))
            if state not in ('1T2', '2'):
                continue
            require((sex, age, educ, measure, freq, status, year) == ('_T', 'Y15T64', '_T', 'POP', 'A', 'A', '2023'), 'Champ RP')
            require(code in data and state not in counts[code], 'Code ou doublon RP')
            counts[code][state] = Decimal(raw)
    for code, values in counts.items():
        active, unemployed = values['1T2'], values['2']
        require(0 <= unemployed <= active, 'Population active incohérente')
        if active:
            data[code]['unemployment'] = float((100 * unemployed / active).quantize(Decimal('0.1'), rounding=ROUND_HALF_UP))


def property_sales(folder, data, changed):
    for r in rows(folder / 'dvf.csv'):
        code = r['code_geo']
        if r['echelle_geo'] not in ('commune', 'departement') or code not in data:
            continue
        if code in changed:
            data[code]['sales'] = 'boundary'
            continue
        if not r['nb_ventes_whole_apt_maison']:
            continue
        n = int(r['nb_ventes_whole_apt_maison'])
        require('sales' not in data[code] and n > 0, 'Ventes DVF')
        data[code]['sales'] = n
        if n >= 5:
            price = int(r['med_prix_m2_whole_apt_maison'])
            require(price > 0, 'Prix DVF')
            data[code]['price'] = price


def accounts(folder, data, recoded):
    seen = set()
    for r in rows(folder / 'finances.csv', ';'):
        # Overseas icom already includes the last digit of the department.
        code = ('97' if r['dep'] in ('101', '102', '103', '104', '106') else r['dep'][1:]) + r['icom']
        if code not in data:
            code = recoded[code]
        require(code in data and code not in seen and r['an'] == '2025', 'Code ou doublon DGFiP')
        seen.add(code)
        if int(r['pop1']) == 0:
            continue
        for key, field in [('fprod', 'revenue'), ('fcharge', 'expenses'), ('fdette', 'debt')]:
            amount = Decimal(r[key])
            require(amount.is_finite(), 'Montant non fini')
            data[code][field] = float(amount)


def main(folder):
    verify(folder)
    areas, changed, recoded = geography(folder)
    data = {code: {} for code in set(areas) | set(areas.values())}
    incomes(folder, data)
    unemployment(folder, data)
    property_sales(folder, data, changed)
    accounts(folder, data, recoded)
    groups = {dep: {'reference': data[dep], 'communes': {}} for dep in sorted(set(areas.values()))}
    for code, dep in sorted(areas.items()):
        groups[dep]['communes'][code] = data[code]
    # One line per municipality, without a second copy of the directory.
    def encode(item):
        return json.dumps(item, separators=(',', ':'), allow_nan=False)
    chunks = []
    for dep, group in groups.items():
        records = ',\n'.join(encode(k) + ':' + encode(v) for k, v in group['communes'].items())
        chunks.append(encode(dep) + ':{"reference":' + encode(group['reference']) + ',"communes":{\n' + records + '\n}}')
    (DATA / 'economie.json').write_text('{\n' + ',\n'.join(chunks) + '\n}\n', encoding='utf-8')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
