# -*- coding: utf-8 -*-
"""Tao day du cac trang con (Vui, Thuong, Mung, Toan bo) cho 7 phuong phap lan hat
va tach Phep ngam tat thanh 4 nhom (Annam, Latinh, Angle, Chu Nho), cap nhat rosaryindex.html.
"""
import os, re, sys
sys.argv = [sys.argv[0]]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_tex as T

ROOT = T.ROOT

# 1. Lay chuan cac khoi <details> tieng Viet tu rosadangngoaivui.html
_sample = open(os.path.join(ROOT, 'rosadangngoaivui.html'), encoding='utf-8').read()
_all_det = re.findall(r'<details>.*?</details>', _sample, flags=re.S)
OPEN_VI = '\n'.join(_all_det[0:6])
DECADE_VI = '\n'.join(_all_det[6:11])
_close_vi = '\n'.join(_all_det[-2:])
_close_vi = _close_vi.replace('của Chúa Giêsu Con lòng Bà gồm phúc lạ. <p', 'của Chúa Giêsu Con lòng Bà gồm phúc lạ.</p> <p')
_close_vi = _close_vi.replace('Con lòng Bà gồm phúc lạ. <p', 'Con lòng Bà gồm phúc lạ.</p> <p')
_close_vi = _close_vi.replace('\n</div>\n', '\n')
CLOSE_VI = _close_vi


def make_details(summary, inner_html):
    return '<details>\n    <summary>%s</summary>\n%s\n</details>' % (T.esc(summary), inner_html.strip())


def sec_map(a, b):
    return {T.norm_title(t): tex for k, t, tex in T.split_sections(a, b) if k == 'sub'}


def build_lang_prayers():
    def col(tex, side, join=True):
        h, _ = T.to_html(tex, chunks_mode=side, join_prose=join)
        return h

    # Latinh
    la_m = sec_map(281, 412)
    la_end = sec_map(3079, 3470)
    l_credo = col(la_m['Kinh Tin Kính các Tông đồ'], 'left')
    l_pater = col(la_m['Kinh Lạy Cha'], 'left')
    l_ave = col(la_m['Kinh Kính Mừng'], 'left')
    l_gloria = col(la_m['Kinh Sáng danh'], 'left')
    l_fatima = col(la_m['Câu than Fatima'], 'left')
    l_req = col(la_m['Kinh Cầu hồn'], 'left')
    l_salve = col(la_end['Kinh Lạy Nữ Vương'], 'left')
    l_lit = col(la_end['Kinh Cầu Đức Bà'], 'left', join=False)
    OPEN_LA = '\n'.join([
        make_details('Credo ...', l_credo),
        make_details('Pater noster ...', l_pater),
        make_details('3 Ave María ...', l_ave),
        make_details('Glória Patri ...', l_gloria),
        make_details('O mi Jesu ...', l_fatima),
        make_details('Réquiem ætérnam ...', l_req),
    ])
    DECADE_LA = '\n'.join([
        make_details('Pater noster ...', l_pater),
        make_details('10 Ave María ...', l_ave),
        make_details('Glória Patri ...', l_gloria),
        make_details('O mi Jesu ...', l_fatima),
        make_details('Réquiem ætérnam ...', l_req),
    ])
    CLOSE_LA = '\n'.join([
        make_details('Salve Regína ...', l_salve),
        make_details('Litaniæ Lauretánæ', l_lit),
    ])

    # Angle
    en_m = sec_map(7365, 7595)
    e_credo = col(en_m['Kinh Tin Kính các Tông đồ'], 'right')
    e_pater = col(en_m['Kinh Lạy Cha'], 'right')
    e_ave = col(en_m['Kinh Kính Mừng'], 'right')
    e_gloria = col(en_m['Kinh Sáng danh'], 'right')
    e_fatima = col(en_m['Câu than Fatima'], 'right')
    e_req = col(en_m['Kinh Cầu hồn'], 'right')
    e_salve = col(en_m['Kinh Lạy Nữ Vương'], 'right')
    OPEN_EN = '\n'.join([
        make_details("Apostles' Creed ...", e_credo),
        make_details('Our Father ...', e_pater),
        make_details('3 Hail Mary ...', e_ave),
        make_details('Glory be ...', e_gloria),
        make_details('O my Jesus ...', e_fatima),
        make_details('Eternal rest ...', e_req),
    ])
    DECADE_EN = '\n'.join([
        make_details('Our Father ...', e_pater),
        make_details('10 Hail Mary ...', e_ave),
        make_details('Glory be ...', e_gloria),
        make_details('O my Jesus ...', e_fatima),
        make_details('Eternal rest ...', e_req),
    ])
    CLOSE_EN = make_details('Hail Holy Queen ...', e_salve)

    # Chu Nho
    cn_m = sec_map(7134, 7363)
    c_credo = col(cn_m['Kinh Tin Kính'], 'right')
    c_pater = col(cn_m['Kinh Lạy Cha'], 'right')
    c_ave = col(cn_m['Kinh Kính Mừng'], 'right')
    c_gloria = col(cn_m['Kinh Sáng danh'], 'right')
    c_fatima = col(cn_m['Câu than Fatima'], 'right')
    c_req = col(cn_m['Kinh Cầu hồn'], 'right')
    c_salve = col(cn_m['Kinh Lạy Nữ Vương'], 'right')
    c_lit, _ = T.to_html(sec_map(5896, 5967)['Kinh cầu Chữ'])
    OPEN_CN = '\n'.join([
        make_details('Kinh Tin Kính ...', c_credo),
        make_details('Kinh Lạy Cha ...', c_pater),
        make_details('3 Kinh Kính Mừng ...', c_ave),
        make_details('Kinh Sáng danh ...', c_gloria),
        make_details('Câu than Fatima ...', c_fatima),
        make_details('Kinh Cầu hồn ...', c_req),
    ])
    DECADE_CN = '\n'.join([
        make_details('Kinh Lạy Cha ...', c_pater),
        make_details('10 Kinh Kính Mừng ...', c_ave),
        make_details('Kinh Sáng danh ...', c_gloria),
        make_details('Câu than Fatima ...', c_fatima),
        make_details('Kinh Cầu hồn ...', c_req),
    ])
    CLOSE_CN = '\n'.join([
        make_details('Kinh Lạy Nữ Vương ...', c_salve),
        make_details('Kinh cầu Chữ', c_lit),
    ])

    return {
        'annam': (OPEN_VI, DECADE_VI, CLOSE_VI),
        'latinh': (OPEN_LA, DECADE_LA, CLOSE_LA),
        'angle': (OPEN_EN, DECADE_EN, CLOSE_EN),
        'chunho': (OPEN_CN, DECADE_CN, CLOSE_CN),
    }


SEASON_TITLES_VI = [
    ('vui', 'mùa Vui', 'Phần thứ Nhất: Năm sự Vui'),
    ('thuong', 'mùa Thương', 'Phần thứ Hai: Năm sự Thương'),
    ('mung', 'mùa Mừng', 'Phần thứ Ba: Năm sự Mừng'),
]


def emit_rosary_pages(prefix, base_title, h1_title, seasons, prayers, intro_html='', has_chant=False):
    open_d, dec_d, close_d = prayers
    full_blocks = []
    if intro_html:
        full_blocks.append(intro_html)
    full_blocks.append(open_d)

    for s_info in seasons:
        slug = s_info['slug']
        label = s_info['label']
        h2 = s_info['h2']
        pre = s_info.get('pre', '')
        mysts = s_info['mysteries']
        post = s_info.get('post', '')
        assert len(mysts) == 5, (prefix, slug, len(mysts))

        sec = ['    <h2 class="main-title">%s</h2>' % T.esc(h2)]
        if pre:
            sec.append(pre)
        for mh in mysts:
            sec.append(mh)
            sec.append(dec_d)
        if post:
            sec.append(post)

        # Trang rieng cho mua
        one = []
        if intro_html:
            one.append(intro_html)
        one.append(open_d)
        one.extend(sec)
        one.append(close_d)
        T.write_page(prefix + slug + '.html', '%s - %s' % (base_title, label), h1_title, '\n'.join(one), has_chant)

        full_blocks.extend(sec)

    full_blocks.append(close_d)
    T.write_page(prefix + '.html', '%s - toàn bộ' % base_title, h1_title, '\n'.join(full_blocks), has_chant)


def split_by_regex(text, pattern):
    ms = list(re.finditer(pattern, text))
    pre = text[:ms[0].start()].strip() if ms else text
    parts = []
    for i, m in enumerate(ms):
        s = m.start()
        e = ms[i + 1].start() if i + 1 < len(ms) else len(text)
        parts.append(text[s:e].strip())
    return pre, parts


def simple_seasons_from_tex(a, b, myst_pat, season_titles=SEASON_TITLES_VI):
    secs = [s for s in T.split_sections(a, b) if s[0] == 'sub']
    assert len(secs) == 3, (a, b, len(secs))
    out = []
    for idx, (slug, label, h2) in enumerate(season_titles):
        pre_tex, myst_texs = split_by_regex(secs[idx][2], myst_pat)
        assert len(myst_texs) == 5, (a, idx, len(myst_texs))
        pre_h, _ = T.to_html(pre_tex) if pre_tex else ('', False)
        myst_hs = []
        for mt in myst_texs:
            # Tach \rubricstext{...} dau tien thanh <h2 class="prayer-title"> cho giong ban Dang Ngoai
            m = re.match(r'^\\rubricstext\{([^{}]*)\}\s*(.*)', mt, flags=re.S)
            if m:
                ht = '    <h2 class="prayer-title">%s</h2>\n' % T.esc(m.group(1).strip())
                bh, _ = T.to_html(m.group(2))
                myst_hs.append(ht + bh)
            else:
                bh, _ = T.to_html(mt)
                myst_hs.append(bh)
        out.append({'slug': slug, 'label': label, 'h2': h2, 'pre': pre_h, 'mysteries': myst_hs})
    return out


# 2. Xay dung 7 phuong phap
def build_7_methods(lang_prayers):
    prayers_vi = lang_prayers['annam']
    prayers_la = lang_prayers['latinh']
    # (1) Ke Giang
    s1 = simple_seasons_from_tex(972, 1035, r'\\rubricstext\{Thứ [^}]+\}')
    emit_rosary_pages('rosangamtatkegiang', 'Phép lần hạt ngắm tắt dòng Kẻ Giảng',
                      'Phép lần hạt ngắm tắt dòng Kẻ Giảng', s1, prayers_vi)

    # (2) Vinh Long
    s2 = simple_seasons_from_tex(1037, 1127, r'\\rubricstext\{Thứ [^}]+\}')
    emit_rosary_pages('rosangamtatvinhlong', 'Phép lần hột gẫm tắt địa phận Vĩnh Long',
                      'Phép lần hột gẫm tắt địa phận Vĩnh Long', s2, prayers_vi)

    # (3) Langsa
    s3 = simple_seasons_from_tex(1129, 1226, r'\\rubricstext\{Thứ [^}]+\}')
    emit_rosary_pages('rosalangsa', 'Các lời nguyện lần hạt bởi tiếng Langsa mà ra',
                      'Các lời nguyện lần hạt bởi tiếng Langsa mà ra', s3, prayers_vi)

    # (4) Ngam tung cau (1228-1684)
    all4 = T.split_sections(1228, 1684)
    intro4_h, _ = T.to_html(all4[0][2])
    subs4 = [s for s in all4 if s[0] == 'sub']
    assert len(subs4) == 3
    s4 = []
    for idx, (slug, label, h2) in enumerate(SEASON_TITLES_VI):
        body_tex = subs4[idx][2]
        # Tach Loi nguyen cuoi mua
        lp = re.search(r'\\rubricstext\{Lời nguyện\s*:\}', body_tex)
        assert lp, idx
        main_tex, post_tex = body_tex[:lp.start()], body_tex[lp.start():]
        _, myst_texs = split_by_regex(main_tex, r'\\rubricstext\{(?:I|II|III|IV|V)\.\s*[^}]+\}')
        assert len(myst_texs) == 5, (idx, len(myst_texs))
        myst_hs = []
        for mt in myst_texs:
            m = re.match(r'^\\rubricstext\{([^{}]*)\}\s*(.*)', mt, flags=re.S)
            ht = '    <h2 class="prayer-title">%s</h2>\n' % T.esc(m.group(1).strip())
            bh, _ = T.to_html(m.group(2))
            myst_hs.append(ht + bh)
        post_h, _ = T.to_html(post_tex)
        s4.append({'slug': slug, 'label': label, 'h2': h2, 'mysteries': myst_hs, 'post': post_h})
    emit_rosary_pages('rosangamtungcau', 'Phép lần hạt Mân côi ngắm từng câu',
                      'Phép lần hạt Mân côi ngắm từng câu', s4, prayers_vi, intro_html=intro4_h)

    # (5) Chau le (1686-1758)
    all5 = T.split_sections(1686, 1758)
    intro5_h, _ = T.to_html(all5[0][2])
    subs5 = [s for s in all5 if s[0] == 'sub']
    assert len(subs5) == 3
    s5 = []
    for idx, (slug, label, h2) in enumerate(SEASON_TITLES_VI):
        body_tex = subs5[idx][2]
        post_tex = ''
        if idx == 2:
            sp = re.search(r'\\rubricstext\{Sau Lễ sẽ đọc', body_tex)
            assert sp
            post_tex = body_tex[sp.start():]
            body_tex = body_tex[:sp.start()]
        _, myst_texs = split_by_regex(body_tex, r'\\rubricstext\{Sự (?:vui|thương|mừng) thứ [^}]+\}')
        assert len(myst_texs) == 5, (idx, len(myst_texs))
        myst_hs = []
        for mt in myst_texs:
            m = re.match(r'^\\rubricstext\{([^{}]*)\}\s*(.*)', mt, flags=re.S)
            ht = '    <h2 class="prayer-title">%s</h2>\n' % T.esc(m.group(1).strip())
            bh, _ = T.to_html(m.group(2))
            myst_hs.append(ht + bh)
        post_h, _ = T.to_html(post_tex) if post_tex else ('', False)
        s5.append({'slug': slug, 'label': label, 'h2': h2, 'mysteries': myst_hs, 'post': post_h})
    emit_rosary_pages('rosachaule', 'Một phương pháp chầu lễ bằng cách lần hạt Mân Côi',
                      'Một phương pháp chầu lễ<br>bằng cách lần hạt Mân Côi', s5, prayers_vi, intro_html=intro5_h)

    # (6) Evang (1760-2095) -> tach thanh Evang Annam va Evang Latinh
    ev_tex = T.seg(1760, 2095)
    ev_tex = re.sub(r'\\begin\{center\}\s*(\\vspace\*?\{[^}]*\})?\s*(\\missasubsection\{[^{}]*\})\s*\\end\{center\}',
                    r'\2', ev_tex)
    pos = [(m.start(), m.end(), m.group(1)) for m in re.finditer(r'\\missasubsection\{([^{}]*)\}', ev_tex)]
    ev_items = [(pos[i][2], ev_tex[pos[i][1]:(pos[i + 1][0] if i + 1 < len(pos) else len(ev_tex))]) for i in range(len(pos))]
    assert len(ev_items) == 18, len(ev_items)
    for lang_key, pfx, title, s_titles, prs in [
            ('right', 'rosaevangannam', 'Phép lần hạt ngắm bằng sách Evang Annam', SEASON_TITLES_VI, prayers_vi),
            ('left', 'rosaevanglatinh', 'Phép lần hạt ngắm bằng sách Evang Latinh', [
                ('vui', 'mùa Vui', 'Mystéria Gaudiósa'),
                ('thuong', 'mùa Thương', 'Mystéria Dolorósa'),
                ('mung', 'mùa Mừng', 'Mystéria Gloriósa'),
            ], prayers_la)]:
        s6 = []
        for idx, (slug, label, h2) in enumerate(s_titles):
            base = idx * 6
            myst_hs = []
            for k in range(1, 6):
                stitle, stex = ev_items[base + k]
                bh, _ = T.to_html(stex, chunks_mode=lang_key)
                myst_hs.append('    <h2 class="prayer-title">%s</h2>\n%s' % (T.esc(T.norm_title(stitle)), bh))
            s6.append({'slug': slug, 'label': label, 'h2': h2, 'mysteries': myst_hs})
        emit_rosary_pages(pfx, title, title, s6, prs)

    # (7) Binh ca Latinh (2563-3078)
    def merge_binhca_block(tex):
        r"""Gop tat ca manh GABC (\gregosnippet + \gregonoinit) trong mot khoi thanh 1 ban nhac hoan chinh,
        dat truoc phan dich tieng Viet."""
        annot = ''
        m_ann = re.search(r'\\gregoannotate\{([^{}]*)\}', tex)
        if m_ann:
            annot = m_ann.group(1).strip()
        # Lay theo thu tu tat ca \gregosnippet{...} va \gregonoinit{...}
        gabcs = []
        i = 0
        while i < len(tex):
            m = re.search(r'\\(gregosnippet|gregonoinit)\s*\{', tex[i:])
            if not m:
                break
            p = i + m.end() - 1
            raw_g, i = T.read_group(tex, p)
            if m.group(1) == 'gregosnippet' and i < len(tex) and tex[i] == '{':
                _, i = T.read_group(tex, i)
            raw_g = raw_g.replace('páu(ji)pe(hi) (z+i)', 'páu(ji)pe(hi)(z+i)')
            gabcs.append(raw_g)
        assert gabcs, tex[:80]

        merged = ''
        for idx_g, g in enumerate(gabcs):
            g = g.strip()
            if idx_g > 0:
                g = re.sub(r'^\s*\(\s*(?:c[b]?[1-4]|f[1-4])\s*\)\s*', '', g)
            if not merged:
                merged = g
                continue
            # Kiem tra xem manh truoc ket thuc giua tu (khong co khoang trang truoc (z+...)) hay het tu
            m_z = re.search(r'(\s*)\([zZ](?:\+[^)]*)?\)\s*$', merged)
            if m_z:
                had_ws = bool(m_z.group(1))
                merged = merged[:m_z.start()]
                if not had_ws:
                    merged += g
                else:
                    if merged.endswith('(::)') and g.startswith('(::)'):
                        g = g[4:].lstrip()
                    merged += ' ' + g
            else:
                if merged.endswith('(::)') and g.startswith('(::)'):
                    g = g[4:].lstrip()
                merged += ' ' + g

        merged = T.clean_gabc(merged)
        lyr = re.sub(r'<[^>]*>', '', re.sub(r'\([^)]*\)', '', merged))
        lyr = re.sub(r'[*†‡]', '', lyr).split()
        ttl = ' '.join(lyr[:6]).rstrip(',;:.') + ' …' if lyr else 'Bình ca'
        a_attr = ' data-annotation="%s"' % T.attr(annot) if annot else ''
        chant_div = '<div class="chant-container"\n     data-gabc="%s"%s data-title="%s">\n</div>' % (
            T.attr(merged), a_attr, T.attr(ttl))

        # Bo cac lenh nhac de lay phan chu + ban dich tieng Viet sach se
        txt_only = re.sub(r'\\gregocol\s*', '', tex)
        txt_only = re.sub(r'\\gregosinglecol\s*', '', txt_only)
        txt_only = re.sub(r'\\gregoannotate\{[^{}]*\}', '', txt_only)
        # Xoa \gregosnippet{...}{...} va \gregonoinit{...}
        for cmd in ('gregosnippet', 'gregonoinit'):
            out_s, pos = [], 0
            while True:
                mm = re.search(r'\\' + cmd + r'\s*\{', txt_only[pos:])
                if not mm:
                    out_s.append(txt_only[pos:])
                    break
                out_s.append(txt_only[pos:pos + mm.start()])
                _, endp = T.read_group(txt_only, pos + mm.end() - 1)
                if cmd == 'gregosnippet' and endp < len(txt_only) and txt_only[endp] == '{':
                    _, endp = T.read_group(txt_only, endp)
                pos = endp
            txt_only = ''.join(out_s)

        # Render cac doan tieng Viet (doi \chunks{rong}{viet} -> viet de giu dung dinh dang dich)
        txt_only = re.sub(r'\\chunks\s*\{\s*\}\s*\{', '{', txt_only)
        vi_html, _ = T.to_html(txt_only)
        return chant_div + ('\n' + vi_html if vi_html.strip() else '')

    bc_secs = [s for s in T.split_sections(2563, 3078) if s[0] == 'sub']
    assert len(bc_secs) == 3, len(bc_secs)
    s7 = []
    for idx, (slug, label, h2) in enumerate(SEASON_TITLES_VI):
        btex = bc_secs[idx][2]
        ce = re.search(r'\\rubricstext\{Ca hát kết thúc năm sự:\}', btex)
        assert ce, idx
        main_t, post_t = btex[:ce.start()], btex[ce.start():]
        pre_t, myst_texs = split_by_regex(main_t, r'\\rubricstext\{Thứ [^}]+\}')
        assert len(myst_texs) == 5, (idx, len(myst_texs))
        m_pre = re.match(r'^(?:\\par\s*|\\gresetinitiallines\{[^}]*\}\s*)*\\rubricstext\{([^{}]*)\}\s*(.*)', pre_t.strip(), flags=re.S)
        pre_h = '<p><span class="do nghieng">%s</span></p>\n%s' % (T.esc(m_pre.group(1).strip()), merge_binhca_block(m_pre.group(2)))
        m_post = re.match(r'^\\rubricstext\{([^{}]*)\}\s*(.*)', post_t.strip(), flags=re.S)
        post_h = '<p><span class="do nghieng">%s</span></p>\n%s' % (T.esc(m_post.group(1).strip()), merge_binhca_block(m_post.group(2)))
        myst_hs = []
        for mt in myst_texs:
            m = re.match(r'^\\rubricstext\{([^{}]*)\}\s*(.*)', mt, flags=re.S)
            ht = '    <h2 class="prayer-title">%s</h2>\n' % T.esc(m.group(1).strip())
            myst_hs.append(ht + merge_binhca_block(m.group(2)))
        s7.append({'slug': slug, 'label': label, 'h2': h2, 'pre': pre_h, 'mysteries': myst_hs, 'post': post_h})
    emit_rosary_pages('rosabinhca', 'Phép lần hạt ngắm bằng Bình ca Latinh',
                      'Phép lần hạt ngắm bằng Bình ca Latinh', s7, prayers_vi, has_chant=True)


# 3. Tach Phep ngam tat -> 4 ngon ngu (Annam, Latinh, Angle, Chu Nho)
def parse_ngamtat():
    raw = T.seg(2102, 2480)
    # Tach 3 mua
    s_pos = list(re.finditer(r'\\missasubsection\{([^{}]*)\}', raw))
    assert len(s_pos) == 3
    seasons = []
    for si in range(3):
        s_body = raw[s_pos[si].end():(s_pos[si + 1].start() if si + 1 < 3 else len(raw))]
        blocks = re.split(r'\\imagefullw\{[^}]+\}', s_body)[1:]
        assert len(blocks) == 5, (si, len(blocks))
        mysts = []
        for blk in blocks:
            # Gom tat ca cac cap \chunks{L}{R} trong block nay
            all_L, all_R = [], []
            idx = 0
            while True:
                p = blk.find('\\chunks', idx)
                if p == -1:
                    break
                p = T.skip_ws(blk, p + len('\\chunks'))
                L, idx = T.read_group(blk, p)
                p = T.skip_ws(blk, idx)
                R, idx = T.read_group(blk, p)
                all_L.append(L.strip())
                all_R.append(R.strip())
            L_text = '\n\\par\n'.join(all_L)
            R_text = '\n\\par\n'.join(all_R)

            # Sua 2 loi tran duoi cau Anh ngu trong file TeX goc (T1, M2) va nhan Ngu tg trong M5
            en_tail = ''
            m_tail = re.search(r'\n\s*\\noindent\s+(for our sins\.|seek the desire for heavenly things\.)', R_text)
            if m_tail:
                en_tail = ' ' + m_tail.group(1)
                R_text = R_text[:m_tail.start()] + R_text[m_tail.end():]
            R_text = R_text.replace(r'\hfill    \rubricstext{Ngũ tg:}', '')

            # Tach L thanh Latinh va Angle (tai \bibref{In the ...})
            m_en = re.search(r'\\bibref\{In the [^}]+\}', L_text)
            assert m_en, L_text
            lat_tex = L_text[:m_en.start()].strip()
            eng_tex = (L_text[m_en.start():].strip() + en_tail).strip()

            # Tach R thanh Annam va Chu Nho (tai \bibref{... tưởng:} hoac \smallmissdropcap thu 2 trong M5)
            m_cn = re.search(r'\\bibref\{[^}]*tưởng:\}', R_text)
            if m_cn:
                annam_tex = R_text[:m_cn.start()].strip()
                cn_tex = R_text[m_cn.start():].strip()
            else:
                drops = list(re.finditer(r'\\smallmissdropcap\{', R_text))
                assert len(drops) == 2, R_text
                annam_tex = R_text[:drops[1].start()].strip()
                cn_tex = r'\bibref{Ngũ tưởng:}' + '\n\\par\n' + R_text[drops[1].start():].strip()

            mysts.append({'latinh': lat_tex, 'annam': annam_tex, 'angle': eng_tex, 'chunho': cn_tex})
        seasons.append(mysts)
    return seasons


def build_ngamtat_4langs(lang_prayers):
    seasons = parse_ngamtat()
    SPECS = [
        ('annam', 'Phép ngắm tắt Annam', SEASON_TITLES_VI),
        ('latinh', 'Phép ngắm tắt Latinh', [
            ('vui', 'mùa Vui', 'Mystéria Gaudiósa'),
            ('thuong', 'mùa Thương', 'Mystéria Dolorósa'),
            ('mung', 'mùa Mừng', 'Mystéria Gloriósa'),
        ]),
        ('angle', 'Phép ngắm tắt Ănglê', [
            ('vui', 'mùa Vui', 'The Joyful Mysteries'),
            ('thuong', 'mùa Thương', 'The Sorrowful Mysteries'),
            ('mung', 'mùa Mừng', 'The Glorious Mysteries'),
        ]),
        ('chunho', 'Phép ngắm tắt Chữ Nho', SEASON_TITLES_VI),
    ]
    for key, title, s_titles in SPECS:
        s_list = []
        for idx, (slug, label, h2) in enumerate(s_titles):
            m_hs = []
            for m in seasons[idx]:
                tex = m[key]
                # Tach \bibref{...} dau tien thanh <h2 class="prayer-title">
                mb = re.match(r'^\\bibref\{([^{}]*)\}\s*(?:\\par\s*)?(.*)', tex, flags=re.S)
                if mb:
                    ht = '    <h2 class="prayer-title">%s</h2>\n' % T.esc(mb.group(1).strip())
                    bh, _ = T.to_html(mb.group(2))
                    m_hs.append(ht + bh)
                else:
                    bh, _ = T.to_html(tex)
                    m_hs.append(bh)
            s_list.append({'slug': slug, 'label': label, 'h2': h2, 'mysteries': m_hs})
        emit_rosary_pages('rosangamtat' + key, title, title, s_list, lang_prayers[key])


def update_rosaryindex():
    groups = [
        ('Bản Đàng Ngoài', 'rosadangngoai'),
        ('Bản Đàng Trong', 'rosadangtrong'),
        ('Bản  chầu Thánh Thể', 'rosathanhthe'),
        ('Văn Côi thánh nguyệt tán tụng thi ca', 'rosacachvan'),
        ('Ngắm tắt dòng Kẻ Giảng', 'rosangamtatkegiang'),
        ('Gẫm tắt địa phận Vĩnh Long', 'rosangamtatvinhlong'),
        ('Lời nguyện bởi tiếng Langsa', 'rosalangsa'),
        ('Ngắm từng câu', 'rosangamtungcau'),
        ('Phương pháp chầu lễ', 'rosachaule'),
        ('Phép lần hạt ngắm bằng sách Evang Annam', 'rosaevangannam'),
        ('Phép lần hạt ngắm bằng sách Evang Latinh', 'rosaevanglatinh'),
        ('Lần hạt bằng Bình ca Latinh', 'rosabinhca'),
        ('Phép ngắm tắt Annam', 'rosangamtatannam'),
        ('Phép ngắm tắt Latinh', 'rosangamtatlatinh'),
        ('Phép ngắm tắt Ănglê', 'rosangamtatangle'),
        ('Phép ngắm tắt Chữ Nho', 'rosangamtatchunho'),
    ]
    body = ['    <h1 class="main-title"><a href="rosagioithieu.html">Về chuỗi và phép lần hạt Mân côi</a></h1>']
    for title, pfx in groups:
        body.append('    <h1 class="main-title">%s</h1>' % title)
        body.append('    <h1 class="prayer-title"><a href="%svui.html">mùa Vui</a></h1>' % pfx)
        body.append('    <h1 class="prayer-title"><a href="%sthuong.html">mùa Thương</a></h1>' % pfx)
        body.append('    <h1 class="prayer-title"><a href="%smung.html">mùa Mừng</a></h1>' % pfx)
        body.append('    <h1 class="prayer-title"><a href="%s.html">Toàn bộ</a></h1>' % pfx)

    html_txt = '''<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Phép lần hạt Rôsariô</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Crimson+Pro:ital,wght@0,200..900;1,200..900&family=Noto+Serif:ital,wght@0,100..900;1,100..900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="style.css"> 
    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />
<meta http-equiv="Pragma" content="no-cache" />
<meta http-equiv="Expires" content="0" /><!-- CSS bạn cung cấp -->
</head>
<body id="dinhvaocanhtren">
%s

<h1 class="main-title"><a href="javascript:void(0);" onclick="history.back(); return false;">Trang trước</a></h1>
<h1 class="main-title"><a href="index.html">Trang Chủ</a></h1>
    <script src="scripts.js"></script>
</body>
</html>
''' % '\n'.join(body)
    open(os.path.join(ROOT, 'rosaryindex.html'), 'w', encoding='utf-8', newline='\n').write(html_txt)


if __name__ == '__main__':
    lp = build_lang_prayers()
    build_7_methods(lp)
    build_ngamtat_4langs(lp)
    update_rosaryindex()
    for old in ['rosangamtatvui.html', 'rosangamtatthuong.html', 'rosangamtatmung.html', 'rosangamtat.html',
                'rosaevangvui.html', 'rosaevangthuong.html', 'rosaevangmung.html', 'rosaevang.html']:
        p = os.path.join(ROOT, old)
        if os.path.exists(p):
            os.remove(p)
            print('XOA', old)
    print('\n'.join(T.REPORT))
