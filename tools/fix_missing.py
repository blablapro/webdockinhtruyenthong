# -*- coding: utf-8 -*-
"""Bo sung: (1) 4 kinh Cau bi thieu trong prayers/, (2) trang 'Toan bo' cua Rosa Dang trong va Thanh The."""
import sys, os, re
sys.argv = [sys.argv[0]]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_tex as T

ROOT = T.ROOT
# (1) cac kinh Cau thieu
allc = T.split_sections(3480, 6425)
for src, name in [('Kinh cầu chịu nạn', 'Kinh Cầu chịu nạn'),
                  ('Kinh Cầu Ông Thánh Giuse', 'Kinh Cầu ông thánh Giuse'),
                  ('Kinh cầu rất thánh Trái Tim Đức Chúa Giêsu', 'Kinh Cầu rất thánh Trái Tim Đức Chúa Giêsu'),
                  ('Kinh cầu các Thánh', 'Kinh Cầu các thánh')]:
    f = [s for s in allc if s[0] == 'sub' and T.norm_title(s[1]) == src]
    assert f, src
    h, _ = T.to_html(f[0][2], chunks_mode='right', drop_oremus=True)
    p = os.path.join(ROOT, 'prayers', name + '.html')
    open(p, 'w', encoding='utf-8', newline='\n').write(h + '\n')
    print('GHI', p, len(h))

# (2) trang Toan bo
def rd(n):
    return open(os.path.join(ROOT, n + '.html'), encoding='utf-8').read()

MARK = '<h2 class="main-title">Phần'
for out, parts, title in [('rosadangtrong', ['rosadangtrongvui', 'rosadangtrongthuong', 'rosadangtrongmung'], 'Đàng Trong - toàn bộ'),
                          ('rosathanhthe', ['rosathanhthevui', 'rosathanhthethuong', 'rosathanhthemung'], 'Chầu Thánh Thể - toàn bộ')]:
    texts = [rd(p) for p in parts]
    first = texts[0]
    head = first[:first.index(MARK)]
    head = re.sub(r'<title>.*?</title>', '<title>%s</title>' % title, head)
    body = []
    for k, t in enumerate(texts):
        s = t.index(MARK)
        # cuoi: truoc khoi <details> chua 'Lạy Nữ Vương' (neu co), neu khong thi truoc nut 'Trang trước'
        m = re.search(r'\s*<details>\s*<summary>Lạy Nữ Vương', t[s:])
        e = s + m.start() if m else t.index('<h1 class="main-title"><a href="javascript', s)
        if k == len(texts) - 1:
            e = t.index('<h1 class="main-title"><a href="javascript', s)
        body.append(t[s:e].rstrip() + '\n')
    res = head + '\n'.join(body) + '\n' + t[t.index('<h1 class="main-title"><a href="javascript'):] if False else None
    tail = texts[-1][texts[-1].index('<h1 class="main-title"><a href="javascript'):]
    res = head + '\n'.join(body) + '\n    ' + tail.lstrip()
    open(os.path.join(ROOT, out + '.html'), 'w', encoding='utf-8', newline='\n').write(res)
    print('GHI', out, len(res), 'LNV in parts:', [bool(re.search(r'<summary>Lạy Nữ Vương', x)) for x in texts])
