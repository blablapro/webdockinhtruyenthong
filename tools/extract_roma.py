#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""Trích toàn bộ phần tiếng Việt của bộ "Sách Bài Đọc Toàn Niên" (Lectionarium Latinum Bilingue 1954)
sang JSON cho website: Sổ các thánh (Giờ Kinh Nhất), Giờ Kinh Ban mai (Kinh sách: Kinh Thánh,
Giáo phụ, hạnh các thánh), Lễ Missa (Bài Thư, Phúc âm, lời nguyện).
Nguồn : Sách Bài Đọc Lễ\libri_lat_bilingue\pars*.tex  (lấy cột Việt, bỏ cột Latinh)
Kết quả: data/baidoc/roma/index.json  +  data/baidoc/roma/d/<mã_ngày>.json
"""
import re, os, sys, json, io, collections, shutil

SRC = r"C:\Users\HP\Desktop\Traduction\Sách Bài Đọc Lễ\libri_lat_bilingue"
DO_ROOT = r"C:\Users\HP\Desktop\Traduction\Sách Bài Đọc Lễ\divinum-officium-master\web\www"
OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'baidoc', 'roma'))

MONTHS = ['Một', 'Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười', 'Mười Một', 'Mười Hai']
UNKNOWN = collections.Counter()


# ---------- tiện ích LaTeX ----------
def read_brace(s, i):
    assert s[i] == '{', s[i:i + 40]
    depth = 0
    j = i
    while j < len(s):
        c = s[j]
        if c == '\\':
            j += 2
            continue
        if c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                return s[i + 1:j], j + 1
        j += 1
    raise ValueError('brace không khép: ' + s[i:i + 60])


def read_args(s, i, n):
    args = []
    for _ in range(n):
        while i < len(s) and s[i] in ' \t\r\n':
            i += 1
        a, i = read_brace(s, i)
        args.append(a)
    return args, i


def skip_opt(s, i):
    j = i
    while j < len(s) and s[j] in ' \t':
        j += 1
    if s[j:j + 1] == '[':
        k = s.find(']', j)
        if k > 0:
            return k + 1
    return i


def esc(t):
    return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


FONT_BOLD = ('\\bfseries',)
SKIP_ARGS1 = {'vspace', 'hspace', 'NeedspaceVignetteReading', 'label', 'needspace', 'pageref', 'hspace*', 'vspace*'}
SKIP_NOARG = {'smallskip', 'bigskip', 'medskip', 'noindent', 'centering', 'small', 'normalsize', 'normalfont',
              'clearafterlitday', 'nextvignette', 'phantomsection', 'enspace', 'quad', 'qquad', 'relax',
              'itshape', 'bfseries', 'footnotesize', 'large', 'Large', 'ornamentline', 'raggedright', 'sloppy'}


def latex_inline(s):
    out = []
    i = 0
    n = len(s)
    while i < n:
        c = s[i]
        if c == '\\':
            m = re.match(r'\\([A-Za-z]+)\*?', s[i:])
            if not m:
                nxt = s[i + 1:i + 2]
                if nxt == '\\':
                    j = i + 2
                    if s[j:j + 1] == '*':
                        j += 1
                    j = skip_opt(s, j)
                    out.append(' ')
                    i = j
                    continue
                if nxt in (' ', ','):
                    out.append(' ')
                elif nxt in '&%$#_{}':
                    out.append(nxt)
                elif nxt == '-':
                    pass
                else:
                    out.append(nxt)
                i += 2
                continue
            name = m.group(1)
            i += m.end()
            if name == 'vnum':
                a, i = read_args(s, i, 1)
                out.append('<sup class="ayat">%s</sup>' % esc(a[0].split(':')[-1]))
            elif name == 'lectiodrop':
                a, i = read_args(s, i, 2)
                out.append('\x01DROP:%s\x02%s\x03' % (latex_inline(a[0]), latex_inline(a[1])))
            elif name == 'passiorole':
                a, i = read_args(s, i, 1)
                out.append('<span class="do">%s</span> ' % esc(a[0].strip()))
            elif name == 'passiochristus':
                out.append('<span class="do">✠</span> ')
            elif name in ('crux', 'crossmark'):
                out.append('✠')
            elif name == 'rubric':
                a, i = read_args(s, i, 1)
                out.append('<span class="do nghieng">%s</span>' % latex_inline(a[0]))
            elif name == 'par':
                out.append('\x04')
            elif name == 'ldots':
                out.append('…')
            elif name == 'textbullet':
                out.append('•')
            elif name == 'lectiocolsubhead':
                a, i = read_args(s, i, 1)
                out.append('\x04<span class="giua nghieng">%s</span>\x04' % latex_inline(a[0]).replace('\x04', ' '))
            elif name == 'lectiosubintro':
                a, i = read_args(s, i, 1)
                out.append('\x04<span class="nghieng">%s</span>\x04' % latex_inline(a[0]).replace('\x04', ' '))
            elif name == 'ifnum':
                k = s.find('\\fi', i)
                i = n if k < 0 else k + 3
            elif name == 'nopagebreak':
                i = skip_opt(s, i)
            elif name == 'NeedspaceVignette':
                a, i = read_args(s, i, 2)
            elif name in SKIP_ARGS1:
                a, i = read_args(s, i, 1)
            elif name in SKIP_NOARG:
                pass
            elif name in ('textit', 'emph'):
                a, i = read_args(s, i, 1)
                out.append('<i>%s</i>' % latex_inline(a[0]))
            elif name == 'textbf':
                a, i = read_args(s, i, 1)
                out.append('<b>%s</b>' % latex_inline(a[0]))
            elif name == 'mbox':
                a, i = read_args(s, i, 1)
                out.append(latex_inline(a[0]))
            else:
                UNKNOWN[name] += 1
            continue
        if c == '{':
            try:
                inner, j = read_brace(s, i)
            except Exception:
                i += 1
                continue
            st = inner.lstrip()
            if '\\bfseries' in st[:60] and '\\itshape' in st[:60]:
                out.append('<b><i>%s</i></b>' % latex_inline(inner))
            elif '\\bfseries' in st[:60]:
                out.append('<b>%s</b>' % latex_inline(inner))
            elif '\\itshape' in st[:60] or '\\small\\itshape' in st[:60]:
                out.append('<i>%s</i>' % latex_inline(inner))
            else:
                out.append(latex_inline(inner))
            i = j
            continue
        if c == '}':
            i += 1
            continue
        if c == '~':
            out.append(' ')
        elif c == '%':
            j = s.find('\n', i)
            i = n if j < 0 else j
            continue
        elif c == '-' and s[i:i + 3] == '---':
            out.append('—')
            i += 3
            continue
        elif c == '-' and s[i:i + 2] == '--':
            out.append('–')
            i += 2
            continue
        elif c == '`' and s[i:i + 2] == '``':
            out.append('“')
            i += 2
            continue
        elif c == "'" and s[i:i + 2] == "''":
            out.append('”')
            i += 2
            continue
        else:
            out.append(esc(c) if c in '&<>' else c)
        i += 1
    return ''.join(out)


def plain(s):
    t = latex_inline(s)
    t = re.sub(r'<[^>]+>', '', t)
    t = t.replace('\x04', ' ')
    t = re.sub(r'\x01DROP:([^\x02]*)\x02([^\x03]*)\x03', r'\1\2', t)
    return re.sub(r'\s+', ' ', t).strip().replace('&amp;', '&')


def body_html(s):
    t = latex_inline(s)
    paras = [re.sub(r'\s+', ' ', p.strip()) for p in t.split('\x04')]
    paras = [p for p in paras if p]
    html = '\n'.join(paras)
    first = [True]

    def rep(mm):
        a, b = mm.group(1), mm.group(2)
        if first[0]:
            first[0] = False
            return '<span class="dropcap">%s</span>%s' % (a, b)
        return a + b
    return re.sub(r'\x01DROP:([^\x02]*)\x02([^\x03]*)\x03', rep, html)


def parse_title(arg):
    k = arg.find('{\\normalsize')
    vn = arg if k < 0 else arg[:k]
    vn = re.sub(r'\\\\\*?(\[[^\]]*\])?', ' ', vn)
    return plain(vn)


def split_columns(blk):
    toks = re.split(r'(\\latcol|\\vncol|\\switchcolumn\*?)', blk)
    col = 0
    lat, vn = [], []
    for tk in toks:
        if tk == '\\latcol':
            col = 0
        elif tk == '\\vncol':
            col = 1
        elif tk.startswith('\\switchcolumn'):
            col = 1 - col
        elif tk.strip():
            (vn if col == 1 else lat).append(tk)
    return lat, vn


def first_head(segs):
    """Trả (tiêu đề, nhãn) của \\lectiocolhead đầu tiên trong các đoạn."""
    for seg in segs:
        m = re.search(r'\\lectiocolhead', seg)
        if m:
            a, _ = read_args(seg, m.end(), 2)
            return plain(a[0]), a[1].strip()
    return '', ''


def parse_reading(lat_segs, vn_segs):
    head = intro = cit = sub = ''
    bodies = []
    for seg in vn_segs:
        i = 0
        while True:
            m = re.match(r'\s*\\(lectiocolhead|lectiointro|lectiocit|lectiosubintro)', seg[i:])
            if not m:
                break
            name = m.group(1)
            j = i + m.end()
            if name == 'lectiocolhead':
                a, j = read_args(seg, j, 2)
                head = head or plain(a[0])
            elif name == 'lectiointro':
                a, j = read_args(seg, j, 1)
                intro = intro or latex_inline(a[0]).replace('\x04', ' ').strip()
            elif name == 'lectiosubintro':
                a, j = read_args(seg, j, 1)
                sub = sub or plain(a[0])
            else:
                a, j = read_args(seg, j, 1)
                cit = cit or plain(a[0])
            i = j
        bodies.append(seg[i:])
    html = body_html('\\par '.join(bodies))
    # nhãn: ưu tiên nhãn cột Latinh, rồi nhãn cột Việt bỏ hậu tố _vn
    _, lab = first_head(lat_segs)
    if not lab:
        _, vl = first_head(vn_segs)
        lab = re.sub(r'_vn$', '', vl)
    r = {'h': head, 'x': html}
    if intro:
        r['i'] = intro
    if sub:
        r['i2'] = sub
    if cit:
        r['c'] = cit
    if lab:
        r['l'] = lab
    return r


def parse_part(path):
    t = open(path, encoding='utf-8').read()
    pat = re.compile(r'\\(litpart|seasonbook|litdaydisplay|martyrologiumhead|matutinumhead|missahead|nocturnheadbi|'
                     r'missasubhead|xrefplain|xref|begin\{paracol\})')
    pos = 0
    cur = None
    items = []
    while True:
        m = pat.search(t, pos)
        if not m:
            break
        name = m.group(1)
        j = m.end()
        if name == 'litpart':
            a, j = read_args(t, j, 4)
            items.append(('part', plain(a[1])))
        elif name == 'seasonbook':
            a, j = read_args(t, j, 3)
            items.append(('season', plain(a[2])))
        elif name == 'litdaydisplay':
            a, j = read_args(t, j, 5)
            cur = {'id': a[2], 't': parse_title(a[0]), 'r': plain(a[1]), 'it': []}
            items.append(('day', cur))
        elif cur is None:
            pass
        elif name == 'martyrologiumhead':
            cur['it'].append({'k': 'M', 's': 'Giờ Kinh Nhất'})
        elif name == 'matutinumhead':
            cur['it'].append({'k': 'M', 's': 'Giờ Kinh Ban mai'})
        elif name == 'missahead':
            j2 = skip_opt(t, j)
            j = j2
            cur['it'].append({'k': 'M', 's': 'Lễ Missa'})
        elif name == 'nocturnheadbi':
            a, j = read_args(t, j, 3)
            o = {'k': 'N', 's': plain(a[0])}
            if a[2].strip():
                o['l'] = a[2].strip()
            cur['it'].append(o)
        elif name == 'missasubhead':
            a, j = read_args(t, j, 2)
            o = {'k': 'S', 's': plain(a[0])}
            if a[1].strip():
                o['l'] = a[1].strip()
            cur['it'].append(o)
        elif name == 'xrefplain':
            a, j = read_args(t, j, 2)
            cur['it'].append({'n': plain(a[0]) + ': ' + plain(a[1])})
        elif name == 'xref':
            a, j = read_args(t, j, 3)
            cur['it'].append({'ref': {'h': plain(a[0]), 't': plain(a[1]), 'l': a[2].strip()}})
        else:  # begin{paracol}
            a, j = read_args(t, j, 1)
            e = t.find('\\end{paracol}', j)
            blk = t[j:e]
            j = e
            lat, vn = split_columns(blk)
            if vn:
                rd = parse_reading(lat, vn)
                if rd['x'].strip():
                    cur['it'].append(rd)
                elif lat:
                    UNKNOWN['tieng_viet_trong:' + cur['id']] += 1
        pos = j
    return items


LABEL_SUFFIX = re.compile(r'_(Missa(_\d+)?|Mart|N[1-3]|L\d+|Bened)$')


def day_of_label(lab):
    return LABEL_SUFFIX.sub('', lab)


def write_json(path, obj):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    return os.path.getsize(path)


def load_do_kal1954(valid_ids):
    """Đọc lịch 1954 (Divino Afflatu) từ Divinum Officium: 1570 -> 1888 -> 1906 -> 1939 -> 1954."""
    kdir = os.path.join(DO_ROOT, 'Tabulae', 'Kalendaria')
    raw = {}
    for fn in ('1570.txt', '1888.txt', '1906.txt', '1939.txt', '1954.txt'):
        p = os.path.join(kdir, fn)
        if not os.path.exists(p):
            continue
        for ln in open(p, encoding='utf-8').read().splitlines():
            ln = ln.split('#')[0].strip()
            if not ln or ln.startswith('*') or '=' not in ln:
                continue
            parts = ln.split('=')
            dt = parts[0].strip()
            val = parts[1].strip()
            if val == 'XXXXX':
                raw.pop(dt, None)
            else:
                raw[dt] = [x.strip() for x in val.split('~') if x.strip()]
    # Ánh xạ mã ngày MM-DD -> danh sách day_id hợp lệ trong bộ dữ liệu
    kal = {}
    for dt, codes in sorted(raw.items()):
        if not re.match(r'^\d\d-\d\d$', dt):
            continue
        mapped = []
        for code in codes:
            u = code.replace('-', '_')
            for cand in ('temp_Sancti_' + u, 'sanc_Sancti_' + u):
                if cand in valid_ids:
                    mapped.append(cand)
                    break
        if mapped:
            kal[dt] = mapped
    return kal


def load_do_meta(valid_ids):
    """Đọc [Rank] và [Rule] gốc từ Divinum Officium để tính kết hợp Tempora & Sancti đúng chữ đỏ 1954."""
    hdir = os.path.join(DO_ROOT, 'horas', 'Latin')
    meta = {}
    for did in sorted(valid_ids):
        if did.startswith('temp_Tempora_'):
            rel = os.path.join('Tempora', did[len('temp_Tempora_'):].replace('_', '-') + '.txt')
        elif did.startswith('temp_Sancti_'):
            rel = os.path.join('Sancti', did[len('temp_Sancti_'):].replace('_', '-') + '.txt')
        elif did.startswith('sanc_Sancti_'):
            rel = os.path.join('Sancti', did[len('sanc_Sancti_'):].replace('_', '-') + '.txt')
        else:
            continue
        p = os.path.join(hdir, rel)
        if not os.path.exists(p):
            continue
        txt = open(p, encoding='utf-8').read()
        mrk = re.search(r'^\[Rank\][^\n]*\n([^\n\[]+)', txt, re.M)
        mru = re.search(r'^\[Rule\][^\n]*\n([^\[]+)', txt, re.M)
        rk_line = mrk.group(1).strip() if mrk else ''
        ru_line = mru.group(1).strip() if mru else ''
        parts = rk_line.split(';;')
        rk_val = 0.0
        if len(parts) >= 3:
            try:
                rk_val = float(parts[2].strip())
            except ValueError:
                pass
        info = {'rk': rk_val}
        if 'Dominica' in rk_line:
            info['d'] = 1
        if 'Festum Domini' in ru_line:
            info['fd'] = 1
        if re.search(r'9\s+lectio', ru_line, re.I):
            info['l9'] = 1
        if re.search(r'Lectio1\s+(tempora|OctNat)', ru_line, re.I):
            info['l1t'] = 1
        if re.search(r'\bno93\b', ru_line, re.I):
            info['no93'] = 1
        if 'Octav' in rk_line and ('Epiphan' in rk_line or 'Corp' in rk_line):
            info['oct'] = 1
        if 'Vigilia' in rk_line:
            info['v'] = 1
        meta[did] = info
    return meta


def main():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(os.path.join(OUT, 'd'))
    groups = []  # (part_id, part_title, group)

    items = parse_part(os.path.join(SRC, 'pars1_temporale.tex'))
    cur = None
    gi = 0
    for it in items:
        if it[0] == 'season':
            gi += 1
            cur = {'id': 'mua%02d' % gi, 'title': it[1], 'days': []}
            groups.append(('1', 'Mùa trong năm', cur))
        elif it[0] == 'day':
            if cur is None:
                gi += 1
                cur = {'id': 'mua%02d' % gi, 'title': 'Đầu mùa', 'days': []}
                groups.append(('1', 'Mùa trong năm', cur))
            cur['days'].append(it[1])

    items = parse_part(os.path.join(SRC, 'pars2_commune.tex'))
    groups.append(('2', 'Chung các Thánh', {'id': 'chung', 'title': 'Chung các Thánh', 'days': [i[1] for i in items if i[0] == 'day']}))

    items = parse_part(os.path.join(SRC, 'pars3_sanctorale.tex'))
    bymonth = collections.OrderedDict((m, []) for m in range(1, 13))
    for it in items:
        if it[0] != 'day':
            continue
        mm = re.search(r'Sancti_(\d\d)_(\d\d)', it[1]['id'])
        if mm:
            bymonth[int(mm.group(1))].append(it[1])
        else:
            UNKNOWN['sanc_khong_thang:' + it[1]['id']] += 1
    for m in range(1, 13):
        days = sorted(bymonth[m], key=lambda x: re.search(r'_(\d\d)_(\d\d)', x['id']).group(2) + x['id'])
        groups.append(('3', 'Riêng các Thánh', {'id': 'thang%02d' % m, 'title': 'Tháng ' + MONTHS[m - 1], 'days': days}))

    items = parse_part(os.path.join(SRC, 'pars4_votiva.tex'))
    dd = [i[1] for i in items if i[0] == 'day']
    groups.append(('4', 'Lễ ngoại lệ và Cầu cho kẻ chết', {'id': 'ngoaile', 'title': 'Lễ ngoại lệ', 'days': [d for d in dd if not d['id'].startswith('vot_def')]}))
    groups.append(('4', 'Lễ ngoại lệ và Cầu cho kẻ chết', {'id': 'kechet', 'title': 'Lễ cầu cho kẻ chết', 'days': [d for d in dd if d['id'].startswith('vot_def')]}))

    items = parse_part(os.path.join(SRC, 'pars5_aliquibus_locis.tex'))
    dd = [i[1] for i in items if i[0] == 'day']
    groups.append(('5', 'Lễ địa phương và Tử đạo Việt Nam', {'id': 'diaphuong', 'title': 'Lễ địa phương và Tử đạo Việt Nam', 'days': dd}))

    app_mart = os.path.join(SRC, 'appendix_martyrologium.tex')
    if os.path.exists(app_mart):
        items_m = parse_part(app_mart)
        dd_m = [i[1] for i in items_m if i[0] == 'day']
        if dd_m:
            groups.append(('6', 'Phụ lục Sổ các thánh', {'id': 'so_cacthanh', 'title': 'Sổ các thánh những ngày trống lễ Thánh', 'days': dd_m}))

    # ---- giữ mọi ngày có nội dung (bài đọc, dẫn chiếu hoặc ghi chú)
    ids = set()
    labels = set()
    for pid, pt, g in groups:
        keep = []
        for d in g['days']:
            has = any(('x' in x) or ('ref' in x) or ('n' in x) for x in d['it'])
            if has:
                keep.append(d)
                ids.add(d['id'])
                for x in d['it']:
                    if x.get('l'):
                        labels.add(x['l'])
            else:
                print('Bỏ ngày không nội dung:', d['id'], d['t'])
        g['days'] = keep

    bad = 0
    for pid, pt, g in groups:
        for d in g['days']:
            for x in d['it']:
                if 'ref' in x:
                    lab = x['ref']['l']
                    if lab not in labels and day_of_label(lab) not in ids:
                        bad += 1
                        print('Dẫn chiếu hỏng:', d['id'], '->', lab)
    print('Dẫn chiếu hỏng:', bad)

    index_parts = collections.OrderedDict()
    cal = {'tempora': {}, 'sancti': {}, 'mart': {}}
    total_days = total_read = total_bytes = 0
    for pid, pt, g in groups:
        if not g['days']:
            continue
        index_parts.setdefault(pid, {'id': pid, 'title': pt, 'groups': []})
        index_parts[pid]['groups'].append({'id': g['id'], 'title': g['title'], 'days': [{'id': d['id'], 't': d['t'], 'r': d['r']} for d in g['days']]})
        for d in g['days']:
            sz = write_json(os.path.join(OUT, 'd', d['id'] + '.json'), {'id': d['id'], 't': d['t'], 'r': d['r'], 'it': d['it']})
            total_bytes += sz
            total_days += 1
            total_read += sum(1 for x in d['it'] if 'x' in x)
            kp = re.sub(r'^(temp|sanc|comm|vot|aliq)_', '', d['id'])
            mm = re.match(r'Tempora_(.+)$', kp)
            if mm:
                cal['tempora'].setdefault(mm.group(1), []).append(d['id'])
                if d['id'] == 'temp_Tempora_Nat30' and any(x.get('h') == 'Bài đọc Sổ các thánh' for x in d['it']):
                    cal['mart']['12-30'] = d['id']
                continue
            mm = re.match(r'Sancti_(\d\d)_(\d\d)(.*)$', kp)
            if mm:
                mmdd = mm.group(1) + '-' + mm.group(2)
                cal['sancti'].setdefault(mmdd, []).append(d['id'])
                if mmdd not in cal['mart'] and any(x.get('h') == 'Bài đọc Sổ các thánh' for x in d['it']):
                    cal['mart'][mmdd] = d['id']
                continue
            mm = re.match(r'Sancti_aliquibus_locis_(\d\d)_(\d\d)_', kp)
            if mm:
                mmdd = mm.group(1) + '-' + mm.group(2)
                if mmdd not in cal['mart'] and any(x.get('h') == 'Bài đọc Sổ các thánh' for x in d['it']):
                    cal['mart'][mmdd] = d['id']
                continue
            mm = re.match(r'mart_app_(\d\d)_(\d\d)$', d['id'])
            if mm:
                mmdd = mm.group(1) + '-' + mm.group(2)
                if mmdd not in cal['mart'] and any(x.get('h') == 'Bài đọc Sổ các thánh' for x in d['it']):
                    cal['mart'][mmdd] = d['id']
                continue
            if d['id'].startswith('aliq_pdf_') and any(x.get('h') == 'Bài đọc Sổ các thánh' for x in d['it']):
                md = re.search(r'Ngày\s+(\d+)\s+tháng\s+([^—]+?)(?:\s*—|$)', d['r'])
                if md:
                    dd_i = int(md.group(1))
                    m_txt = md.group(2).strip()
                    if m_txt in MONTHS:
                        mm_i = MONTHS.index(m_txt) + 1
                        mmdd = '%02d-%02d' % (mm_i, dd_i)
                        cal['mart'].setdefault(mmdd, d['id'])
    cal['kal1954'] = load_do_kal1954(ids)
    cal['meta'] = load_do_meta(ids)
    isize = write_json(os.path.join(OUT, 'index.json'), {'parts': list(index_parts.values()), 'cal': cal})
    print('kal1954:', len(cal['kal1954']), '| meta:', len(cal['meta']))
    print('TỔNG: %d ngày lễ, %d bài đọc, %.1f MB dữ liệu ngày, index %.1f KB' % (total_days, total_read, total_bytes / 1048576.0, isize / 1024.0))
    print('Macro chưa xử lý:', dict(UNKNOWN))


if __name__ == '__main__':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
    main()
