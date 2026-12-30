#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""Trích toàn bộ phần tiếng Việt của bộ "Sách Các Bài Đọc Phụng Vụ Đông Phương"
(Lễ phép Byzantinô) sang JSON cho website.
Nguồn : C:\Users\HP\Desktop\Traduction\Byzantine\lectionary_book\libri_en_vi\*.tex
Kết quả: data/baidoc/byz/index.json + data/baidoc/byz/d/<mã_ngày>.json
"""
import re, os, sys, json, io, collections, shutil

SRC = r"C:\Users\HP\Desktop\Traduction\Byzantine\lectionary_book\libri_en_vi"
OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'baidoc', 'byz'))

MONTHS_VI = {
    'Tháng Chín': 9, 'Tháng Mười': 10, 'Tháng Một': 11, 'Tháng Chạp': 12,
    'Tháng Giêng': 1, 'Tháng Hai': 2, 'Tháng Ba': 3, 'Tháng Tư': 4,
    'Tháng Năm': 5, 'Tháng Sáu': 6, 'Tháng Bảy': 7, 'Tháng Tám': 8,
}
UNKNOWN = collections.Counter()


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


def esc(t):
    return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


SKIP_NOARG = {'viet', 'engl', 'begingroup', 'endgroup', 'small', 'normalsize', 'bfseries', 'itshape',
              'noindent', 'centering', 'relax', 'raggedright'}
SKIP_1 = {'color', 'vspace', 'hspace', 'needspace', 'label', 'pageref'}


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
                    out.append(' ')
                elif nxt in (' ', ','):
                    out.append(' ')
                elif nxt in '&%$#_{}':
                    out.append(nxt)
                elif nxt != '-':
                    out.append(nxt)
                i += 2
                continue
            name = m.group(1)
            i += m.end()
            if name == 'lectiodrop':
                a, i = read_args(s, i, 2)
                out.append('\x01DROP:%s\x02%s\x03' % (latex_inline(a[0]), latex_inline(a[1])))
            elif name == 'par':
                out.append('\x04')
            elif name == 'textperiodcentered':
                out.append('·')
            elif name == 'textemdash':
                out.append('—')
            elif name == 'ldots':
                out.append('…')
            elif name == 'mbox':
                a, i = read_args(s, i, 1)
                out.append(latex_inline(a[0]))
            elif name == 'textbf':
                a, i = read_args(s, i, 1)
                out.append('<b>%s</b>' % latex_inline(a[0]))
            elif name == 'textit':
                a, i = read_args(s, i, 1)
                out.append('<i>%s</i>' % latex_inline(a[0]))
            elif name in SKIP_1:
                a, i = read_args(s, i, 1)
            elif name in SKIP_NOARG:
                pass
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
            if 'rubricred' in st[:60] and '\\bfseries' in st[:60]:
                out.append('<span class="do"><b>%s</b></span>' % latex_inline(inner))
            elif 'rubricred' in st[:60]:
                out.append('<span class="do">%s</span>' % latex_inline(inner))
            elif '\\bfseries' in st[:40]:
                out.append('<b>%s</b>' % latex_inline(inner))
            elif '\\itshape' in st[:40]:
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


def split_paracol_vi(blk):
    """Tách phần cột Việt (cột 1) từ paracol 2 cột (Anh | Việt)."""
    toks = re.split(r'(\\switchcolumn\*?)', blk)
    col = 0
    vi = []
    for tk in toks:
        if tk.startswith('\\switchcolumn'):
            col = 1 - col
        elif col == 1 and tk.strip():
            vi.append(tk)
    return vi


def parse_paracol(blk, ri_label):
    vi_segs = split_paracol_vi(blk)
    if not vi_segs:
        return None
    joined = '\n'.join(vi_segs)
    # Trường hợp dẫn chiếu \colxrefvi{tiêu đề}{tham chiếu}{nhãn}
    mx = re.search(r'\\colxrefvi', joined)
    if mx:
        a, _ = read_args(joined, mx.end(), 3)
        return {'ref': {'h': plain(a[0]), 'c': plain(a[1]), 'l': a[2].strip()}}
    # Trường hợp có bài đọc thật
    head = cit = ''
    bodies = []
    for seg in vi_segs:
        m = re.search(r'\\colheadvi', seg)
        if m:
            a, end = read_args(seg, m.end(), 2)
            head = plain(a[0])
            cit = plain(a[1])
            rest = seg[end:].strip()
            if rest:
                bodies.append(rest)
        else:
            bodies.append(seg)
    html = body_html('\\par '.join(bodies))
    o = {'h': head, 'c': cit, 'x': html}
    if ri_label:
        o['l'] = ri_label
    return o


def parse_file(path, mode):
    """mode = 'normal' | 'menaion' | 'back'"""
    t = open(path, encoding='utf-8').read()
    pat = re.compile(r'\\(litpart|litmonth|litgroup|litday|litmenaionday|litnote|'
                     r'begin\{center\}|label|begin\{paracol\})')
    pos = 0
    cur_month = 0
    cur_day = None
    last_ri = ''
    pending_com_label = ''
    items = []
    day_seq = 0
    while True:
        m = pat.search(t, pos)
        if not m:
            break
        name = m.group(1)
        j = m.end()
        if name == 'litpart':
            a, j = read_args(t, j, 3)
        elif name == 'litmonth':
            a, j = read_args(t, j, 3)
            cur_month = MONTHS_VI.get(plain(a[0]), 0)
        elif name == 'litgroup':
            a, j = read_args(t, j, 3)
        elif name == 'litday':
            a, j = read_args(t, j, 5)
            day_seq += 1
            did = None
            if pending_com_label:
                did = pending_com_label
                pending_com_label = ''
            else:
                did = '%s_%03d' % (mode, day_seq)
            cur_day = {'id': did, 't': plain(a[0]), 'en': plain(a[2]), 'r': '', 'it': []}
            items.append(('day', cur_day))
        elif name == 'litmenaionday':
            a, j = read_args(t, j, 9)
            lab = a[5].strip()
            did = lab.replace('day:', '')
            title = plain(a[0])
            rank = plain(a[1])
            comm = latex_inline(a[3]).replace('\x04', ' ').strip()
            cur_day = {'id': did, 'm': cur_month, 't': title, 'r': rank, 'it': []}
            if comm:
                cur_day['k'] = comm
            items.append(('day', cur_day))
        elif name == 'litnote':
            a, j = read_args(t, j, 2)
            note = plain(a[0])
            if cur_day is not None:
                cur_day['it'].append({'n': note})
            else:
                items.append(('note', note))
        elif name == 'label':
            a, j = read_args(t, j, 1)
            lb = a[0].strip()
            if lb.startswith('ri:'):
                last_ri = lb
            elif lb.startswith('com:'):
                pending_com_label = lb.replace(':', '_')
        elif name == 'begin{center}':
            e = t.find('\\end{center}', j)
            blk = t[j:e]
            j = e + len('\\end{center}')
            mp = re.search(r'\\pageref\{([^}]+)\}', blk)
            if mp and cur_day is not None:
                target = mp.group(1).strip().replace(':', '_')
                txt = plain(re.sub(r'\([^)]*\\pageref\{[^}]+\}[^)]*\)', '', blk))
                txt = re.sub(r'\s+([.,;:])', r'\1', txt).strip()
                cur_day['it'].append({'com': {'t': txt or 'Xem Lễ Chung', 'l': target}})
        else:  # begin{paracol}
            a, j = read_args(t, j, 1)
            e = t.find('\\end{paracol}', j)
            blk = t[j:e]
            j = e + len('\\end{paracol}')
            rd = parse_paracol(blk, last_ri)
            last_ri = ''
            if rd and cur_day is not None:
                cur_day['it'].append(rd)
        pos = j
    return items


def write_json(path, obj):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    return os.path.getsize(path)


def main():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(os.path.join(OUT, 'd'))

    # 1. Phân tích toàn bộ các phần
    specs = [
        ('1', 'Chu kỳ Di động', 'triodion', 'Mùa Chay Cả (Triodion)', 'pars1_triodion.tex', 'p1'),
        ('1', 'Chu kỳ Di động', 'pentecostarion', 'Mùa Phục Sinh (Pentecostarion)', 'pars2_pentecostarion.tex', 'p2'),
        ('1', 'Chu kỳ Di động', 'pentecost', 'Sau Lễ Hiện Xuống', 'pars3_pentecost_cycle.tex', 'p3'),
        ('1', 'Chu kỳ Di động', 'eothina', '11 Bài Evang Kinh Sáng Chúa Nhựt', 'pars4_eothina.tex', 'p4'),
        ('3', 'Phần Chung Các Thánh', 'chung', 'Lễ Chung Các Thánh', 'pars5_commune.tex', 'p5'),
        ('4', 'Lễ Nguyện và Các Phép', 'phep', 'Lễ Nguyện và Các Phép Nghi Lễ', 'pars7_votiva_trebnik.tex', 'p7'),
        ('5', 'Phụ lục', 'phuluc', 'Các Đoạn Evang Còn Lại', 'back_matter.tex', 'p8'),
    ]

    groups = []
    ri_map = {}  # ri:... -> {d: day_id, h, c, x}
    com_map = {}

    for pid, pt, gid, gtitle, fn, prefix in specs:
        raw = parse_file(os.path.join(SRC, fn), prefix)
        days = [x[1] for x in raw if x[0] == 'day']
        notes = [x[1] for x in raw if x[0] == 'note']
        groups.append((pid, pt, {'id': gid, 'title': gtitle, 'notes': notes, 'days': days}))

    # 2. Menaion chia theo 12 tháng (từ Tháng 9 đến Tháng 8 theo năm phụng vụ Đông phương)
    raw6 = parse_file(os.path.join(SRC, 'pars6_menaion.tex'), 'p6')
    bymonth = collections.OrderedDict((m, []) for m in [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8])
    MONTH_NAME = {
        1: 'Tháng Giêng', 2: 'Tháng Hai', 3: 'Tháng Ba', 4: 'Tháng Tư',
        5: 'Tháng Năm', 6: 'Tháng Sáu', 7: 'Tháng Bảy', 8: 'Tháng Tám',
        9: 'Tháng Chín', 10: 'Tháng Mười', 11: 'Tháng Một (Tháng 11)', 12: 'Tháng Chạp (Tháng 12)',
    }
    for x in raw6:
        if x[0] == 'day':
            d = x[1]
            bymonth[d['m']].append(d)
    for m, days in bymonth.items():
        groups.append(('2', 'Lịch Các Thánh 12 Tháng (Menaion)', {'id': 'thang%02d' % m, 'title': MONTH_NAME[m], 'notes': [], 'days': days}))

    # sắp lại thứ tự nhóm theo part id: 1, 2, 3, 4, 5
    groups.sort(key=lambda x: int(x[0]))

    # 3. Lập chỉ mục nhãn ri:... để giải quyết colxrefvi trực tiếp
    day_ids = set()
    for pid, pt, g in groups:
        for d in g['days']:
            day_ids.add(d['id'])
            for it in d['it']:
                if it.get('l') and 'x' in it:
                    ri_map[it['l']] = {'d': d['id'], 'dt': d['t'], 'h': it['h'], 'c': it['c'], 'x': it['x']}
            if d['id'].startswith('com_'):
                com_map[d['id']] = d

    # 4. Giải quyết colxrefvi bằng nội dung bài đọc + ghi chú nguồn; kiểm tra com:
    bad_ri = bad_com = 0
    for pid, pt, g in groups:
        for d in g['days']:
            new_it = []
            for it in d['it']:
                if 'ref' in it:
                    lab = it['ref']['l']
                    tgt = ri_map.get(lab)
                    if not tgt:
                        bad_ri += 1
                        print('Chưa tìm thấy ri:', d['id'], lab)
                        new_it.append(it)
                    else:
                        new_it.append({
                            'h': it['ref']['h'] or tgt['h'],
                            'c': it['ref']['c'] or tgt['c'],
                            'x': tgt['x'],
                            'from': {'d': tgt['d'], 't': tgt['dt']},
                        })
                elif 'com' in it:
                    if it['com']['l'] not in day_ids:
                        bad_com += 1
                        print('Chưa tìm thấy com:', d['id'], it['com']['l'])
                    new_it.append(it)
                else:
                    new_it.append(it)
            d['it'] = new_it

    # 5. Bản đồ lịch cho "Bài đọc ngày hôm nay"
    # - triodion: 73 mục (p1_001 .. p1_073) -> ánh xạ offset từ Phục Sinh (-70 .. -1)
    # - pentecostarion: 57 mục (p2_001 .. p2_057) -> offset 0 .. +56
    # - pentecost: 217 mục (p3_001 .. p3_217) -> offset +57 .. +273
    # - eothina: 11 mục (p4_001 .. p4_011)
    # - menaion: MM-DD -> danh sách day_id
    cal = {
        'triodion': [],
        'pentecostarion': [],
        'pentecost': [],
        'eothina': [],
        'menaion': {},
    }
    for pid, pt, g in groups:
        if g['id'] == 'triodion':
            # ánh xạ từng ngày theo offset từ Phục Sinh
            # tuần Phụng vụ: mục 0 = -70 (CN Thu Thuế & Phariseô)
            # mục 1..63 = -69..-7 (9 tuần * 7 ngày: Hoang Đàng, Thịt, Phô-mai, Chay 1..6)
            # mục 64..67 = -6..-3 (Thứ 2..5 Tuần Thánh)
            # mục 68,69,70 = -2 (Thứ Sáu Tuần Thánh: 3 lễ/giờ)
            # mục 71,72 = -1 (Thứ Bảy Tuần Thánh: 2 lễ/giờ)
            off_map = {}
            off_map[-70] = [g['days'][0]['id']]
            for idx in range(1, 64):
                off = -70 + idx
                off_map[off] = [g['days'][idx]['id']]
            for idx, off in zip([64, 65, 66, 67], [-6, -5, -4, -3]):
                off_map[off] = [g['days'][idx]['id']]
            off_map[-2] = [g['days'][68]['id'], g['days'][69]['id'], g['days'][70]['id']]
            off_map[-1] = [g['days'][71]['id'], g['days'][72]['id']]
            cal['triodion'] = {str(k): v for k, v in sorted(off_map.items())}
        elif g['id'] == 'pentecostarion':
            cal['pentecostarion'] = [d['id'] for d in g['days']]
        elif g['id'] == 'pentecost':
            cal['pentecost'] = [d['id'] for d in g['days']]
        elif g['id'] == 'eothina':
            cal['eothina'] = [d['id'] for d in g['days']]
        elif g['id'].startswith('thang'):
            for d in g['days']:
                mm = re.match(r'm(\d\d)_d(\d\d)_', d['id'])
                if mm:
                    cal['menaion'].setdefault(mm.group(1) + '-' + mm.group(2), []).append(d['id'])

    # 6. Ghi JSON
    index_parts = collections.OrderedDict()
    total_days = total_read = total_bytes = 0
    for pid, pt, g in groups:
        index_parts.setdefault(pid, {'id': pid, 'title': pt, 'groups': []})
        index_parts[pid]['groups'].append({
            'id': g['id'],
            'title': g['title'],
            'notes': g['notes'],
            'days': [{'id': d['id'], 't': d['t'], 'r': d['r']} for d in g['days']],
        })
        for d in g['days']:
            out_day = {'id': d['id'], 't': d['t'], 'r': d['r'], 'it': d['it']}
            if d.get('k'):
                out_day['k'] = d['k']
            sz = write_json(os.path.join(OUT, 'd', d['id'] + '.json'), out_day)
            total_bytes += sz
            total_days += 1
            total_read += sum(1 for x in d['it'] if 'x' in x)
    isize = write_json(os.path.join(OUT, 'index.json'), {'parts': list(index_parts.values()), 'cal': cal})
    print('Dẫn chiếu ri hỏng:', bad_ri, '| com hỏng:', bad_com)
    print('TỔNG: %d ngày lễ, %d bài đọc, %.1f MB dữ liệu ngày, index %.1f KB' % (total_days, total_read, total_bytes / 1048576.0, isize / 1024.0))
    print('Macro chưa xử lý:', dict(UNKNOWN))


if __name__ == '__main__':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
    main()
