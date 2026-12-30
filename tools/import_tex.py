# -*- coding: utf-8 -*-
"""Chuyen noi dung moi tu pheplanhatmancoi.tex sang HTML theo dinh dang co san cua du an.
Chay: python tools/import_tex.py <duong_dan_tex>
Khong dong vao baidoc*, data/baidoc.
"""
import re, sys, os, html, unicodedata, glob

TEX = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser(r'~\Downloads\pheplanhatmancoi.tex')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

lines = open(TEX, encoding='utf-8').read().split('\n')
lines = [l.rstrip('\r') for l in lines]

def clean_line(l):
    return re.sub(r'(?<!\\)%.*$', '', l)

def seg(a, b):
    """Lay dong a..b (1-based, gom ca hai dau) da bo comment."""
    t = '\n'.join(clean_line(x) for x in lines[a - 1:b])
    t = t.replace('\\textsc{\\missasubsection{Kinh Lạy Cha}\n\\vspace*{2mm}}',
                  '\\missasubsection{Kinh Lạy Cha}')
    return t

# ---------------------------------------------------------------- inline
IGNORE0 = {'noindent', 'newpage', 'clearpage', 'centering', 'selectfont', 'upshape', 'hfill',
           'fill', 'relax', 'tableofcontents', 'perdominum', 'bigskip', 'medskip', 'smallskip',
           'descleezuc', 'descleezun', 'descleezzs', 'descleezub', 'descleezdc', 'descleezuq',
           'descleezdq', 'descleezuz', 'descleezuh', 'greheightstar', 'strut', 'par_'}
ARGS = {'vspace': 1, 'hspace': 1, 'fontsize': 2, 'thispagestyle': 1, 'color': 1, 'fontspec': 1,
        'imagefullw': 1, 'imagefullh': 1, 'imagefull': 1, 'grechangestyle': 2,
        'grechangedim': 3, 'gresetinitiallines': 1, 'gresetlinecolor': 1}
unknown = {}


def read_group(s, i):
    """s[i] phai la '{'. Tra ve (noi_dung, vi_tri_sau_dau_dong)."""
    assert s[i] == '{'
    d = 0
    j = i
    while j < len(s):
        c = s[j]
        if c == '\\':
            j += 2
            continue
        if c == '{':
            d += 1
        elif c == '}':
            d -= 1
            if d == 0:
                return s[i + 1:j], j + 1
        j += 1
    raise ValueError('unbalanced: ' + s[i:i + 60])


def skip_ws(s, i):
    while i < len(s) and s[i] in ' \t\r\n':
        i += 1
    return i


def expand_stacked_gabc(g):
    r"""Mo rong cac dong \mlfour/\mlfive/\mlnine trong Kinh Cau Duc Ba thanh tung cau GABC day du."""
    if '\\mlfour' not in g and '\\mlfive' not in g and '\\mlnine' not in g:
        return g
    ML_N = {'mlfour': 4, 'mlfive': 5, 'mlnine': 9}
    out_lines = []
    for line in g.split('\n'):
        m0 = re.search(r'<v>\\(mlfour|mlfive|mlnine)\{', line)
        if not m0:
            out_lines.append(line)
            continue
        k = ML_N[m0.group(1)]
        # Tach tung cap <v>\ml...{...}</v>(pitch) va giu phan duoi sau cung (vd: (:) mi(g)se... hoac (:) o.p.n.())
        cols = []
        pos = 0
        tail = ''
        pat = re.compile(r'<v>\\(?:mlfour|mlfive|mlnine)((?:\{[^{}]*\})+)</v>\s*\(([^()]*|\[\[[^\]]*\]\])\)')
        for mt in pat.finditer(line):
            args = re.findall(r'\{([^{}]*)\}', mt.group(1))
            while len(args) < k:
                args.append('')
            pitch = mt.group(2)
            if pitch.startswith('[['):
                pitch = 'h'
            cols.append((args, pitch))
            pos = mt.end()
        tail = line[pos:].strip()
        tail = re.sub(r'\(:\?\)\s*', '', tail)
        tail = tail.replace('o.p.n.()', 'o(g)ra(f) pro(g) no(hr1)bis.(h.) (::)')
        tail = re.sub(r'\(\s*[zZ](?:\+[^)]*)?\s*\)', '', tail).strip()
        if not tail.startswith('('):
            tail = '(:) ' + tail
        for r in range(k):
            syls = []
            for args, pitch in cols:
                txt = args[r].strip()
                if not txt:
                    continue
                # Bo dau gach noi cuoi am tiet neu noi lien, them khoang trang neu la tu moi
                if syls and not syls[-1][0].endswith('-'):
                    syls.append((' ', ''))
                syls.append((txt.rstrip('-'), pitch))
            verse = ''.join(('%s(%s)' % (t, p) if p else t) for t, p in syls)
            if verse:
                out_lines.append(verse + ' ' + tail)
    return '\n'.join(out_lines)


def clean_gabc(g):
    g = expand_stacked_gabc(g)
    g = g.replace('<v>\\greheightstar</v>', '*')
    g = re.sub(r'<v>\\ml\w+\{([^{}]*)\}(?:\{[^{}]*\})*</v>', r'\1', g)
    g = re.sub(r'\\ml\w+\{([^{}]*)\}(?:\{[^{}]*\})*', r'\1', g)
    g = re.sub(r'<sp>R/</sp>', '℟.', g)
    g = re.sub(r'</?(?:nlba|sc|i|b|sp)>', '', g)
    g = re.sub(r'\{([^{}()]+)\}', r'\1', g)
    g = re.sub(r'\(\s*[zZ](?:0|\+[^)]*)?\s*\)', '', g)
    g = re.sub(r'\[\[[^\]]*\]\]', 'h', g)
    g = re.sub(r'\(:\?\)', '(:)', g)
    g = re.sub(r'(\((?:,|;|:|::)\))([^\s()\]])', r'\1 \2', g)
    g = re.sub(r'\s*\n\s*', ' ', g.strip())
    g = re.sub(r' {2,}', ' ', g)
    return g.strip()


def esc(t):
    return html.escape(t, quote=False)


def inl(s, chunks_mode='both', drop_oremus=False):
    """TeX -> danh sach token: ('t',html) ('par',) ('skip',) ('chant',gabc,annot,dropcap) ('ital',bool) ('center',bool)"""
    out = []
    i = 0
    n = len(s)
    buf = []

    def flush():
        if buf:
            out.append(('t', ''.join(buf)))
            buf.clear()

    pending_annot = ['']
    while i < n:
        c = s[i]
        if c == '\\':
            m = re.match(r'\\([a-zA-Z@]+)\*?', s[i:])
            if not m:
                nx = s[i + 1] if i + 1 < n else ''
                if nx == '\\':
                    flush(); out.append(('par',)); i += 2; continue
                if nx == '+':
                    buf.append('<span class="do">✠</span>'); i += 2; continue
                if nx in '&%$#_{}':
                    buf.append(esc(nx)); i += 2; continue
                if nx == ' ' or nx == ',' or nx == ';':
                    buf.append(' '); i += 2; continue
                i += 2; continue
            name = m.group(1)
            i += m.end()
            if name in ('smallmissadropcap', 'smallmissdropcap', 'latmissdropcap'):
                if buf or (out and out[-1][0] not in ('par', 'skip', 'ital', 'center')):
                    flush(); out.append(('par',))
                a, i = read_group(s, skip_ws(s, i))
                b, i = read_group(s, skip_ws(s, i))
                buf.append('<span class="dropcap">%s</span>%s' % (esc(a), ''.join(
                    t[1] for t in inl(b, chunks_mode, drop_oremus) if t[0] == 't')))
            elif name in ('rubricstext', 'bibref', 'cantussub'):
                a, i = read_group(s, skip_ws(s, i))
                inner = ''.join(t[1] if t[0] == 't' else ' ' for t in inl(a, chunks_mode, drop_oremus))
                buf.append('<span class="do nghieng">%s</span>' % inner)
            elif name in ('textbf',):
                a, i = read_group(s, skip_ws(s, i))
                buf.append('<b>%s</b>' % ''.join(t[1] for t in inl(a, chunks_mode, drop_oremus) if t[0] == 't'))
            elif name in ('textit', 'emph'):
                a, i = read_group(s, skip_ws(s, i))
                buf.append('<i>%s</i>' % ''.join(t[1] for t in inl(a, chunks_mode, drop_oremus) if t[0] == 't'))
            elif name == 'textsc':
                a, i = read_group(s, skip_ws(s, i))
                flush(); out.extend(inl(a, chunks_mode, drop_oremus))
            elif name == 'dots':
                buf.append('…')
            elif name == 'par':
                flush(); out.append(('par',))
            elif name in ('dap', 'response'):
                flush(); out.append(('par',)); buf.append('<span class="do">℟.</span> ')
                out.append(('resp',))
            elif name in ('versicle', 'xuong'):
                flush(); out.append(('par',)); buf.append('<span class="do">℣.</span> ')
                out.append(('resp',))
            elif name == 'oremus':
                if not drop_oremus:
                    flush(); out.append(('par',)); buf.append('<span class="do nghieng">Orémus.</span>')
                    flush(); out.append(('par',))
            elif name == 'chunks':
                a, i = read_group(s, skip_ws(s, i))
                b, i = read_group(s, skip_ws(s, i))
                flush()
                if chunks_mode == 'both':
                    out.append(('par',)); out.append(('ital', True))
                    out.extend(inl(a, chunks_mode, drop_oremus))
                    out.append(('par',)); out.append(('ital', False))
                    out.extend(inl(b, chunks_mode, drop_oremus))
                    out.append(('par',))
                else:
                    picked = a if chunks_mode == 'left' else b
                    out.append(('par',))
                    out.extend(inl(picked, chunks_mode, drop_oremus))
                    out.append(('par',))
            elif name in ('gregocol', 'gregosinglecol'):
                a, i = read_group(s, skip_ws(s, i))
                flush(); out.append(('par',)); out.extend(inl(a, chunks_mode, drop_oremus)); out.append(('par',))
            elif name == 'gregoannotate':
                a, i = read_group(s, skip_ws(s, i))
                flush(); out.append(('annot', a.strip()))
            elif name == 'gregosnippet':
                a, i = read_group(s, skip_ws(s, i))
                if i < n and s[i] == '{':  # doi so thu hai (thuong rong)
                    _, i = read_group(s, i)
                flush(); out.append(('chant', clean_gabc(a), True))
            elif name == 'gregonoinit':
                a, i = read_group(s, skip_ws(s, i))
                flush(); out.append(('chant', clean_gabc(a), False))
            elif name == 'begin':
                a, i = read_group(s, i)
                if a in ('paracol', 'multicols'):
                    _, i = read_group(s, skip_ws(s, i))
                elif a == 'center':
                    flush(); out.append(('par',)); out.append(('center', True))
            elif name == 'end':
                a, i = read_group(s, i)
                if a == 'center':
                    flush(); out.append(('par',)); out.append(('center', False))
            elif name in ARGS:
                for _ in range(ARGS[name]):
                    j = skip_ws(s, i)
                    if j < n and s[j] == '{':
                        _, i = read_group(s, j)
                    elif j < n and s[j] == '[':
                        i = s.index(']', j) + 1
            elif name in IGNORE0:
                if name in ('bigskip', 'medskip', 'smallskip'):
                    flush(); out.append(('skip',))
            else:
                unknown[name] = unknown.get(name, 0) + 1
        elif c in '{}':
            i += 1
        elif c == '~':
            buf.append('&nbsp;'); i += 1
        elif c == '\n':
            # dong trong => ngat doan
            m = re.match(r'\n[ \t]*\n(\s*\n)*', s[i:])
            if m:
                flush(); out.append(('par',)); i += m.end()
            else:
                buf.append(' '); i += 1
        elif c == '-' and s[i:i + 3] == '---':
            buf.append('—'); i += 3
        elif c == '-' and s[i:i + 2] == '--':
            buf.append('–'); i += 2
        elif c == '`' and s[i:i + 2] == '``':
            buf.append('“'); i += 2
        elif c == "'" and s[i:i + 2] == "''":
            buf.append('”'); i += 2
        else:
            buf.append(esc(c)); i += 1
    flush()
    return out


def attr(v):
    return v.replace('&', '&amp;').replace('"', '&quot;')


def render(tokens):
    """token -> HTML cac the p / div. Tra (html, co_chant)."""
    res = []
    cur = []
    state = {'ital': False, 'center': False, 'annot': ''}
    has_chant = [False]

    def flush_p():
        txt = ''.join(cur).strip()
        cur.clear()
        txt = re.sub(r'(\s|&nbsp;)+$', '', txt)
        if not re.sub(r'<[^>]+>|\s|&nbsp;', '', txt):
            return
        if state['ital']:
            txt = '<i>%s</i>' % txt
        cls = ''
        if state['center']:
            cls = ' class="giua"'
        elif re.match(r'(<i>)?<span class="do">[℟℣]', txt):
            cls = ' class="thut"'
        res.append('<p%s>%s</p>' % (cls, txt))

    for t in tokens:
        k = t[0]
        if k == 't':
            cur.append(t[1])
        elif k == 'resp':
            pass
        elif k in ('par', 'skip'):
            if state['center'] and k == 'par' and ''.join(cur).strip():
                cur.append('<br>')
            else:
                flush_p()
        elif k == 'ital':
            flush_p(); state['ital'] = t[1]
        elif k == 'center':
            flush_p(); state['center'] = t[1]
        elif k == 'annot':
            state['annot'] = t[1]
        elif k == 'chant':
            flush_p()
            a = ' data-annotation="%s"' % attr(state['annot']) if state['annot'] else ''
            d = '' if t[2] else ' data-dropcap="false"'
            lyr = re.sub(r'<[^>]*>', '', re.sub(r'\([^)]*\)', '', t[1]))
            lyr = re.sub(r'[*†‡]', '', lyr).split()
            ttl = ' '.join(lyr[:6]).rstrip(',;:.') + ' …' if lyr else 'Bình ca'
            d += ' data-title="%s"' % attr(ttl)
            res.append('<div class="chant-container"\n     data-gabc="%s"%s%s>\n</div>' % (attr(t[1]), a, d))
            state['annot'] = ''
            has_chant[0] = True
    flush_p()
    # <br> thua cuoi doan trong khoi giua
    out = '\n'.join(res)
    out = re.sub(r'(<br>)+</p>', '</p>', out)
    return out, has_chant[0]


def to_html(texsrc, chunks_mode='both', drop_oremus=False, join_prose=False):
    h, ch = render(inl(texsrc, chunks_mode=chunks_mode, drop_oremus=drop_oremus))
    if join_prose:
        while True:
            nh = re.sub(r'(<p>(?:(?!</p>).)*)</p>\n<p>(?!<span class="(?:dropcap|do))', r'\1 ', h)
            if nh == h:
                break
            h = nh
    return h, ch


def plain(htmltext):
    t = re.sub(r'<div class="chant-container".*?</div>', ' ', htmltext, flags=re.S)
    t = re.sub(r'<[^>]+>', ' ', t)
    return html.unescape(t)


# ---------------------------------------------------------------- tach muc
HEAD_RE = re.compile(r'\\(gothictitle|missasubsection)\{([^{}]*)\}')


def split_sections(a, b):
    """Tra ve danh sach (kind, title, noi_dung_tex). kind: 'intro'|'gothic'|'sub'."""
    t = seg(a, b)
    parts = []
    last = 0
    cur = ('intro', '', 0)
    pos = []
    for m in HEAD_RE.finditer(t):
        pos.append((m.start(), m.end(), m.group(1), m.group(2)))
    res = []
    prev_kind, prev_title, prev_start = 'intro', '', 0
    for s_, e_, kind, title in pos:
        res.append((prev_kind, prev_title, t[prev_start:s_]))
        prev_kind = 'gothic' if kind == 'gothictitle' else 'sub'
        prev_title, prev_start = title, e_
    res.append((prev_kind, prev_title, t[prev_start:]))
    return res


def norm_title(t):
    t = re.sub(r'\\\\', ' ', t)
    t = re.sub(r'^[\s†‡§]+', '', t.strip())
    return re.sub(r'\s+', ' ', t)


# ---------------------------------------------------------------- dedupe
def normtxt(s):
    s = unicodedata.normalize('NFC', s).lower()
    s = re.sub(r'[\W\d_]+', ' ', s)
    return ' ' + s.strip() + ' '


def build_corpus():
    corp = []
    skip_dirs = (os.sep + '.git' + os.sep, os.sep + 'audio' + os.sep, os.sep + 'baidoc', os.sep + 'data' + os.sep)
    for p in glob.glob(os.path.join(ROOT, '**', '*.html'), recursive=True):
        if any(d in p for d in skip_dirs):
            continue
        if os.path.basename(p) in GENERATED:
            continue
        try:
            corp.append(open(p, encoding='utf-8').read())
        except Exception:
            pass
    big = ' '.join(re.sub(r'<[^>]+>', ' ', c) for c in corp)
    return normtxt(html.unescape(big))


def is_dup(text, corpus):
    w = normtxt(text).split()
    if len(w) < 12:
        return False
    k = 6
    n = min(8, len(w) - k)
    idxs = sorted(set(int(j * (len(w) - k) / max(n - 1, 1)) for j in range(n)))
    hit = sum(1 for j in idxs if (' ' + ' '.join(w[j:j + k]) + ' ') in corpus)
    return hit / len(idxs) >= 0.6


# ---------------------------------------------------------------- trang
HEAD = '''<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>%(title)s</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Crimson+Pro:ital,wght@0,200..900;1,200..900&family=Noto+Serif:ital,wght@0,100..900;1,100..900&display=swap"  rel="stylesheet">
    <link rel="stylesheet" href="style.css">
    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />
<meta http-equiv="Pragma" content="no-cache" />
<meta http-equiv="Expires" content="0" />
%(extra)s</head>
<body>
    <h1 class="main-title">%(h1)s</h1>
'''
TAIL = '''    <h1 class="main-title"><a href="javascript:void(0);" onclick="history.back(); return false;">Trang trước</a></h1>
    <h1 class="main-title"><a href="index.html">Về lại Trang Chủ</a></h1>
    <script src="scripts.js"></script>
</body>
</html>
'''
GENERATED = set()
REPORT = []


def build_body(secs, mode, corpus, dedupe, skip_titles=(), only_titles=None, page=''):
    """secs: ket qua split_sections. mode: 'details'|'flat'."""
    body = []
    any_chant = False
    open_details = False
    pending_h = None
    for kind, title, tex in secs:
        title = norm_title(title)
        if kind == 'sub' and only_titles is not None and title not in only_titles:
            continue
        if kind == 'sub' and title in skip_titles:
            REPORT.append('  [bo qua - chi dinh] %s :: %s' % (page, title))
            continue
        h, ch = to_html(tex)
        any_chant |= ch
        if kind == 'sub' and dedupe and is_dup(plain(h), corpus):
            REPORT.append('  [bo qua - da co trong du an] %s :: %s' % (page, title))
            continue
        if kind == 'intro':
            if h.strip():
                body.append(h)
            continue
        if kind == 'gothic':
            if open_details:
                body.append('    </details>'); open_details = False
            pending_h = '    <h1 class="main-title">%s</h1>' % esc(title).replace('\\', '')
            if h.strip():
                body.append(pending_h); pending_h = None
                body.append(h)
            continue
        # sub
        if pending_h:
            body.append(pending_h); pending_h = None
        if mode == 'details':
            if open_details:
                body.append('    </details>')
            body.append('    <details>\n    <summary class="prayer-title">%s</summary>' % esc(title))
            open_details = True
        else:
            body.append('    <h2 class="prayer-title">%s</h2>' % esc(title))
        if h.strip():
            body.append(h)
        else:
            body.append('')
    if open_details:
        body.append('    </details>')
    return '\n'.join(body), any_chant


def write_page(fn, title, h1, body, chant, folder=''):
    extra = '<script type="text/javascript" src="exsurge.js"></script>\n\n' if chant else ''
    txt = HEAD % {'title': esc(title), 'h1': h1, 'extra': extra} + body + '\n' + TAIL
    path = os.path.join(ROOT, folder, fn)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(txt)
    GENERATED.add(fn)
    REPORT.append('GHI %s (%d bytes, chant=%s)' % (os.path.join(folder, fn), len(txt.encode('utf-8')), chant))


def sub_range(secs_all, titles):
    return [s for s in secs_all if s[0] != 'sub' or norm_title(s[1]) in titles]


if __name__ == '__main__':
    stage = sys.argv[2] if len(sys.argv) > 2 else 'all'
    PAGES = []
    # (tep, tieu_de, dong_dau, dong_cuoi, mode, dedupe)
    PAGES += [
        ('rosagioithieu.html', 'Về chuỗi và phép lần hạt Mân côi', 'Về chuỗi Môi Khôi và phép lần hạt Mân côi', 182, 279, 'flat', False),
        ('kinhlatinhviet.html', 'Các kinh cần biết Latinh - Việt', 'Các kinh cần biết Latinh - Việt', 281, 412, 'details', False),
        ('chantbinhcalatinh.html', 'Các bài hát Bình ca Latinh cần biết', 'Các bài hát Bình ca Latinh cần biết', 2482, 2561, 'flat', False),
        ('kinhducba.html', 'Kinh về Đức Bà', 'Kinh ngợi khen Đức Bà<br>và kinh hát các lễ Đức Bà', 6427, 7132, 'details', True),
        ('nghithucthanhle.html', 'Kinh dâng lễ và nghi thức Thánh lễ Misa', 'Kinh dâng lễ và<br>nghi thức Thánh lễ Misa', 7596, 8901, 'flat', False),
        ('kinhbosung.html', 'Các kinh bổ sung', 'Các kinh bổ sung', 8902, 10096, 'details', True),
        ('kinhcauhon.html', 'Kinh Cầu hồn', 'Kinh Cầu hồn', 10098, 10494, 'details', True),
    ]
    GENERATED.update(p[0] for p in PAGES)
    corpus = build_corpus()
    # cac kinh da co trong du an (theo ten) -> chi giu cac kinh moi
    ONLY = {'kinhbosung.html': {
        'Kinh Lạy ơn Đức Chúa Giêsu nhân thay', 'Kinh Lạy Chúa Chúa định cho tôi',
        'Kinh dọn mình chịu lễ', 'Kinh cám ơn chịu lễ', 'Kinh Săngti', 'Kinh Chịu lễ thiêng liêng',
        'Kinh Ớ linh hồn Chúa Kitô', 'Kinh ca vịnh ba Thánh Trẻ', 'Kinh Cầu ban sáng', 'Kinh Cầu ban tối',
        'Kinh Cám Tạ Đức Chúa Giêsu', 'Kinh Cám Tạ Đức Bà', 'Kinh Dâng bảy lời cầu', 'Kinh Cầu xin',
        'Kinh Thánh Mẫu ân tứ', 'Kinh Hồng ân', 'Kinh A rất Thánh Giá', 'Kinh Dâng hạt', 'Kinh Dấu đanh'}}
    GENERATED.update(p[0] for p in PAGES)
    for fn, title, h1, a, b, mode, dedupe in PAGES:
        secs = split_sections(a, b)
        only = ONLY.get(fn)
        body, chant = build_body(secs, mode, corpus, dedupe, only_titles=only, page=fn)
        # trang co nhac -> khong dung <details> (do rong khi an)
        if chant and mode == 'details':
            body, chant = build_body(secs, 'flat', corpus, dedupe, only_titles=only, page=fn)
        write_page(fn, title, h1, body, chant)

    # Cac ban kinh co -> 4 muc rieng biet
    bancu_parts = []
    for title, a, b, col in [
            ('Bản kinh dòng Tên', 7134, 7363, 'left'),
            ('Bản kinh chữ Nho', 7134, 7363, 'right'),
            ('Bản kinh Đàng trong cũ', 7365, 7595, 'left'),
            ('Bản kinh tiếng Ănglê', 7365, 7595, 'right')]:
        bancu_parts.append('    <h1 class="main-title">%s</h1>' % title)
        for kind, stitle, tex in split_sections(a, b):
            if kind != 'sub':
                continue
            h, _ = to_html(tex, chunks_mode=col, join_prose=True)
            bancu_parts.append('    <details>\n    <summary class="prayer-title">%s</summary>' % esc(norm_title(stitle)))
            if h.strip():
                bancu_parts.append(h)
            bancu_parts.append('    </details>')
    write_page('kinhbancu.html', 'Các bản kinh cổ', 'Các bản kinh cổ', '\n'.join(bancu_parts), False)

    # Van Coi thanh nguyet tan tung thi ca -> 4 trang (hien dang rong)
    for fn, h1, a, b in [
            ('rosacachvanvui.html', 'Văn Côi thánh nguyệt tán tụng thi ca<br>mùa Vui', 638, 761),
            ('rosacachvanthuong.html', 'Văn Côi thánh nguyệt tán tụng thi ca<br>mùa Thương', 762, 838),
            ('rosacachvanmung.html', 'Văn Côi thánh nguyệt tán tụng thi ca<br>mùa Mừng', 839, 970),
            ('rosacachvan.html', 'Văn Côi thánh nguyệt tán tụng thi ca', 638, 970)]:
        secs = split_sections(a, b)
        body, chant = build_body(secs, 'flat', '', False, page=fn)
        write_page(fn, 'Văn Côi thánh nguyệt tán tụng thi ca', h1, body, chant)

    # Cac kinh Cau moi -> prayers/*.html (nap bang napKinhVao)
    LIT = [('Kinh cầu Đức Chúa Giêsu Hài Đồng', 'Kinh Cầu Đức Chúa Giêsu Hài Đồng'),
           ('Kinh cầu Mình Thánh Chúa', 'Kinh Cầu Mình Thánh Chúa'),
           ('Kinh cầu Chữ', 'Kinh Cầu Chữ'),
           ('Kinh cầu Đức Chúa Bà trọng thể', 'Kinh Cầu Đức Bà trọng thể'),
           ('Thánh Mẫu Thi Kinh', 'Thánh Mẫu Thi Kinh'),
           ('Kinh cầu Trái tim rất thánh Đức Bà', 'Kinh Cầu Trái tim rất thánh Đức Bà'),
           ('Kinh cầu Các thánh Thiên Thần', 'Kinh Cầu các thánh Thiên Thần'),
           ('Kinh cầu Ông thánh Phanxicô Xavie', 'Kinh Cầu ông thánh Phanxicô Xaviê')]
    allc = split_sections(3480, 6425)
    for src, name in LIT:
        found = [s for s in allc if s[0] == 'sub' and norm_title(s[1]) == src]
        assert found, src
        h, ch = to_html(found[0][2])
        path = os.path.join(ROOT, 'prayers', name + '.html')
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            f.write(h + '\n')
        REPORT.append('GHI prayers/%s.html (%d ky tu)' % (name, len(h)))
    print('\n'.join(REPORT))
    print('UNKNOWN MACROS:', unknown)
