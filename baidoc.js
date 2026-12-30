/* Ứng dụng tra cứu & đọc Bài đọc trong Phụng vụ (Rôma & Byzantinô) */
(function () {
  'use strict';

  const RITE = document.body.dataset.rite; // 'roma' | 'byz'
  const BASE = RITE === 'roma' ? 'data/baidoc/roma' : 'data/baidoc/byz';
  const cache = new Map();
  let INDEX = null;
  let byzCal = 'greco'; // 'greco' | 'russo'
  let activePartId = null;
  let activeDayId = null;
  let xrefSeq = 0;

  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function normSearch(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
  }

  async function fetchJson(rel) {
    const url = BASE + '/' + rel;
    if (cache.has(url)) return cache.get(url);
    const p = fetch(url, { cache: 'no-store' }).then((res) => {
      if (!res.ok) throw new Error('HTTP ' + res.status + ' khi tải ' + url);
      return res.json();
    });
    cache.set(url, p);
    return p;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toYmd(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseYmd(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return new Date();
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function addDays(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  function daysBetween(a, b) {
    const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((utcA - utcB) / 86400000);
  }

  function fmtViDate(d) {
    const days = ['Chúa nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    return days[d.getDay()] + ', ngày ' + d.getDate() + ' tháng ' + (d.getMonth() + 1) + ' năm ' + d.getFullYear();
  }

  function fmtByzDate(d) {
    return 'ngày ' + d.getDate() + ' tháng ' + (d.getMonth() + 1) + ' năm ' + d.getFullYear();
  }

  // ---------------- Tính ngày Phục Sinh ----------------
  function gregorianEaster(Y) {
    const a = Y % 19;
    const b = Math.floor(Y / 100);
    const c = Y % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(Y, month - 1, day);
  }

  function julianToGregorianDelta(Y) {
    return Math.floor(Y / 100) - Math.floor(Y / 400) - 2;
  }

  function orthodoxPascha(Y) {
    const a = Y % 4;
    const b = Y % 7;
    const c = Y % 19;
    const d = (19 * c + 15) % 30;
    const e = (2 * a + 4 * b - d + 34) % 7;
    const jMonth = Math.floor((d + e + 114) / 31);
    const jDay = ((d + e + 114) % 31) + 1;
    const delta = julianToGregorianDelta(Y);
    return new Date(Y, jMonth - 1, jDay + delta);
  }

  // ---------------- Lịch Phụng vụ Rôma 1954 ----------------
  function romaAdvent1(Y) {
    const nov30 = new Date(Y, 10, 30);
    const wd = nov30.getDay();
    const diff = wd <= 3 ? -wd : 7 - wd;
    return addDays(nov30, diff);
  }

  function romaMonthFirstSunday(Y, m0) {
    const d1 = new Date(Y, m0, 1);
    const wd = d1.getDay();
    if (wd === 0) return d1;
    if (wd <= 3) return addDays(d1, -wd);
    return addDays(d1, 7 - wd);
  }

  function romaMeta(id, cal) {
    return (cal.meta && cal.meta[id]) || { rk: 0 };
  }

  function romaIsSunday(id) {
    return /_0a?$/.test(id || '');
  }

  function romaAdjustedTemporaRank(id, cal) {
    const m = romaMeta(id, cal);
    let rk = m.rk || 0;
    if (rk === 0 && /^temp_Tempora_/.test(id || '')) rk = 1.15; // Ngày thường thường niên
    if (romaIsSunday(id) && rk > 0 && rk < 5.1) rk = 4.9; // Divino Afflatu: Chúa nhật thường thắng Duplex majus
    return rk;
  }

  // Lập kế hoạch kết hợp Tempora + Sancti + Scriptura + Martyrologium theo luật Divino Afflatu (1954)
  function computeRomaPlan(date, cal) {
    const Y = date.getFullYear();
    const M = date.getMonth() + 1;
    const D = date.getDate();
    const wd = date.getDay();
    const { keys, sundayFallbackKey } = romaTemporaKeysForDate(date, cal);
    const fallbackDayId = resolveSpecialFallbackId(sundayFallbackKey, cal);

    const tempIds = [];
    keys.forEach((k) => (cal.tempora[k] || []).forEach((id) => {
      if (!tempIds.includes(id)) tempIds.push(id);
    }));

    // Tách Scriptura Occurrens (081..115) và Tempora chính
    let occDayId = tempIds.find((id) => /^temp_Tempora_(08|09|10|11)\d_/.test(id) && !/^temp_Tempora_093_[356]$/.test(id)) || null;
    let tDayId = tempIds.find((id) => id !== occDayId) || occDayId || fallbackDayId;
    if (occDayId === tDayId && fallbackDayId && fallbackDayId !== tDayId) {
      // Ngày thường tháng 8-11: Rank là Feria (1.15), Phiên canh I là occDayId, Lễ Missa là fallbackDayId
    }

    // Năm nhuận tháng 2 (theo horascommon.pl dòng 234)
    const isLeap = (Y % 4 === 0 && Y % 100 !== 0) || (Y % 400 === 0);
    let mmdd = pad2(M) + '-' + pad2(D);
    if (isLeap && M === 2 && D === 24) mmdd = '02-23';

    const kalList = (cal.kal1954 && cal.kal1954[mmdd]) || (cal.sancti[mmdd] || []);
    let sDayId = kalList[0] || null;
    let sCommemos = kalList.slice(1);

    let tRank = tDayId ? romaAdjustedTemporaRank(tDayId, cal) : 0;
    const sMeta = sDayId ? romaMeta(sDayId, cal) : { rk: 0 };
    let sRank = sMeta.rk || 0;
    if (tDayId === 'temp_Tempora_Epi1_0' && Math.abs(sRank - 5.6) < 0.05) sRank = 2.9;

    // Thứ Bảy kính Đức Bà (Santa Maria in Sabbato) khi không có lễ/ngày thường bậc cao
    let isSatBMV = false;
    let scripturaId = occDayId || tDayId;
    if (wd === 6 && tRank < 1.4 && sRank < 1.4 && !(sMeta.v)) {
      isSatBMV = true;
      const c10 = /Adv/.test(tDayId || '') ? 'vot_Commune_C10a'
        : (M === 1 || (M === 2 && D === 1)) ? 'vot_Commune_C10b'
        : /Epi|Quad/.test(tDayId || '') ? 'vot_Commune_C10c'
        : /Pasc/.test(tDayId || '') ? 'vot_Commune_C10Pasc'
        : 'vot_Commune_C10a';
      if (dayLookup.has(c10)) {
        tDayId = c10;
        tRank = 1.3;
      }
    }

    // Xác định thắng cuộc giữa Tempora và Sancti (horascommon.pl dòng 478-514)
    let sanctoralWins = false;
    const isSunday = tDayId ? romaIsSunday(tDayId) : (wd === 0);
    if (!sDayId || isSatBMV) {
      sanctoralWins = false;
    } else if (tRank >= 7 && sRank < 6) {
      sanctoralWins = false;
    } else if (sRank > tRank) {
      sanctoralWins = true;
    } else if (isSunday && !/^temp_Tempora_Nat1/.test(tDayId || '') && sMeta.fd && sRank >= 2 && tRank <= 5) {
      sanctoralWins = true;
    }

    const winnerId = sanctoralWins ? sDayId : (tDayId || sDayId);
    const wMeta = romaMeta(winnerId, cal);
    const wRank = sanctoralWins ? sRank : tRank;

    // Danh sách Kính nhớ (Commemoratio)
    const commemos = [];
    if (sanctoralWins) {
      if (tDayId && tDayId !== winnerId && !(wRank >= 7) && !/^temp_Sancti_01_01/.test(winnerId)) {
        if (tRank >= (wRank >= 5 ? 2.1 : 1.5) || isSunday) {
          commemos.push(tDayId);
        }
      }
      sCommemos.forEach((id) => { if (id !== winnerId) commemos.push(id); });
    } else {
      if (sDayId && sDayId !== winnerId && !(tRank >= 7 && sRank < 6)) {
        if (!(isSunday && romaMeta(sDayId, cal).v && M < 12)) commemos.push(sDayId);
      }
      sCommemos.forEach((id) => {
        if (id !== winnerId && !(isSunday && romaMeta(id, cal).v && M < 12)) commemos.push(id);
      });
    }

    const rawMmdd = pad2(M) + '-' + pad2(D);
    const martDayId = (cal.mart && (cal.mart[rawMmdd] || (rawMmdd === '02-29' ? cal.mart['02-28'] : null))) || null;

    // Danh sách nút xem lẻ (ngoài bản hợp nhất) gồm Tempora, Sancti và Lễ địa phương cùng ngày
    const extras = [];
    const seen = new Set();
    const addExtra = (id) => {
      if (!id || seen.has(id) || !dayLookup.has(id)) return;
      seen.add(id);
      extras.push(dayLookup.get(id));
    };
    tempIds.forEach(addExtra);
    kalList.forEach(addExtra);
    (cal.sancti[pad2(M) + '-' + pad2(D)] || []).forEach(addExtra);

    return {
      date,
      mmdd: pad2(M) + '-' + pad2(D),
      winnerId,
      sanctoralWins,
      tDayId,
      sDayId,
      scripturaId,
      fallbackDayId,
      martDayId,
      commemos,
      wMeta,
      wRank,
      tRank,
      sRank,
      isSunday,
      extras,
    };
  }

  // Trả về các khóa Tempora và khóa Chúa nhật trước tương ứng cho ngày dương lịch
  function romaTemporaKeysForDate(date, cal) {
    const Y = date.getFullYear();
    const M = date.getMonth() + 1;
    const D = date.getDate();
    const wd = date.getDay();
    const easter = gregorianEaster(Y);
    const diffE = daysBetween(date, easter);
    const adv1 = romaAdvent1(Y);
    const diffAdv = daysBetween(date, adv1);
    const keys = [];
    let sundayFallbackKey = null;

    if (diffAdv >= 0) {
      if (M === 12 && D >= 24) {
        if (D === 29) keys.push('Nat29');
        else if (D === 30) keys.push('Nat30');
        else if (D === 31) keys.push('Nat31');
        if (D >= 26 && D <= 31) {
          if (wd === 0) keys.push('Nat1_0');
          else {
            // Tìm Chúa nhật trong Bát nhật Giáng sinh nếu đã qua, ngược lại lấy lễ Giáng sinh
            const dec25wd = new Date(Y, 11, 25).getDay();
            const sunInOctave = dec25wd === 0 ? null : 25 + (7 - dec25wd);
            sundayFallbackKey = (sunInOctave && D > sunInOctave) ? 'Nat1_0' : '__DEC25__';
          }
        }
      } else {
        const w = Math.floor(diffAdv / 7) + 1;
        if (w <= 4) {
          keys.push('Adv' + w + '_' + wd);
          if (wd !== 0) sundayFallbackKey = 'Adv' + w + '_0';
        }
      }
    } else if (M === 1 && D <= 13) {
      if (D >= 2 && D <= 5) {
        if (wd === 0) keys.push('Nat2_0');
        else {
          const jan1wd = new Date(Y, 0, 1).getDay();
          const sunDay = jan1wd === 0 ? 8 : 1 + (7 - jan1wd);
          sundayFallbackKey = (sunDay <= 5 && D > sunDay) ? 'Nat2_0' : '__JAN01__';
        }
      } else if (D >= 7 && D <= 12) {
        if (wd === 0) keys.push('Epi1_0', 'Epi1_0a');
        else {
          keys.push('Epi1_' + wd);
          const jan6wd = new Date(Y, 0, 6).getDay();
          const sunDay = 6 + ((7 - jan6wd) % 7 || 7);
          sundayFallbackKey = (D > sunDay) ? 'Epi1_0' : '__JAN06__';
        }
      }
    } else if (diffE < -63) {
      const epi1 = new Date(Y, 0, 7);
      const sunAfterEpi = addDays(epi1, (7 - epi1.getDay()) % 7);
      const w = Math.floor(daysBetween(date, sunAfterEpi) / 7) + 1;
      if (w >= 1 && w <= 6) {
        keys.push('Epi' + w + '_' + wd);
        if (wd !== 0) sundayFallbackKey = 'Epi' + w + '_0';
      }
    } else if (diffE >= -63 && diffE <= -43) {
      const w = Math.floor((diffE + 63) / 7) + 1;
      keys.push('Quadp' + w + '_' + wd);
      if (wd !== 0) sundayFallbackKey = 'Quadp' + w + '_0';
    } else if (diffE >= -42 && diffE <= -1) {
      const w = Math.floor((diffE + 42) / 7) + 1;
      keys.push('Quad' + w + '_' + wd);
    } else if (diffE >= 0 && diffE <= 55) {
      const w = Math.floor(diffE / 7);
      keys.push('Pasc' + w + '_' + wd);
      if (w === 2 && wd >= 4 && wd <= 6) sundayFallbackKey = 'Pasc2_3'; // Bát nhật thánh Giuse
      if (w === 3 && (wd === 1 || wd === 2)) sundayFallbackKey = 'Pasc2_3';
      if (w === 5 && (wd === 5 || wd === 6)) sundayFallbackKey = 'Pasc5_4'; // Bát nhật Thăng thiên
      if (w === 6 && wd >= 1 && wd <= 3) sundayFallbackKey = 'Pasc5_4';
    } else {
      const w = Math.floor((diffE - 56) / 7) + 1;
      if (w === 1) {
        keys.push('Pent01_' + wd);
        if (wd === 0) keys.push('Pent01_0a');
        else sundayFallbackKey = 'Pent01_0';
      } else if (w <= 23) {
        keys.push('Pent' + pad2(w) + '_' + wd);
        if (wd !== 0) {
          sundayFallbackKey = 'Pent' + pad2(w) + '_0';
        }
        if (M >= 8 && M <= 11) {
          let occM = M;
          let s1 = romaMonthFirstSunday(Y, occM - 1);
          if (date < s1) {
            occM = M - 1;
            s1 = romaMonthFirstSunday(Y, occM - 1);
          }
          if (occM >= 8 && occM <= 11) {
            const ow = Math.floor(daysBetween(date, s1) / 7) + 1;
            if (occM === 9 && ow === 3 && (wd === 3 || wd === 5 || wd === 6)) {
              keys.push('093_' + wd);
            }
            const occKey = pad2(occM) + ow + '_' + wd;
            if (cal.tempora[occKey]) keys.push(occKey);
          }
        }
      } else {
        const weeksLeft = Math.floor((daysBetween(adv1, date) - 1) / 7);
        if (weeksLeft === 0) {
          sundayFallbackKey = 'Pent24_0';
          if (wd === 0) keys.push('Pent24_0');
        } else {
          const epiIdx = 7 - weeksLeft;
          if (epiIdx >= 3 && epiIdx <= 6) {
            sundayFallbackKey = 'PentEpi' + epiIdx + '_0';
            if (wd === 0) keys.push('PentEpi' + epiIdx + '_0');
          }
        }
        const s1 = romaMonthFirstSunday(Y, 10);
        const ow = Math.floor(daysBetween(date, s1) / 7) + 1;
        const occKey = '11' + ow + '_' + wd;
        if (cal.tempora[occKey]) keys.push(occKey);
      }
    }
    return { keys, sundayFallbackKey };
  }

  function resolveSpecialFallbackId(fbKey, cal) {
    if (!fbKey) return null;
    if (fbKey === '__DEC25__') return 'temp_Sancti_12_25';
    if (fbKey === '__JAN01__') return 'temp_Sancti_01_01';
    if (fbKey === '__JAN06__') return 'temp_Sancti_01_06';
    const arr = cal.tempora[fbKey];
    return arr && arr.length ? arr[0] : null;
  }

  function inferSundayFallbackFromId(dayId) {
    if (!dayId) return null;
    if (dayId === 'temp_Tempora_Nat29' || dayId === 'temp_Tempora_Nat30' || dayId === 'temp_Tempora_Nat31') {
      return 'temp_Tempora_Nat1_0';
    }
    const m = /^temp_Tempora_(Adv\d|Epi\d|Quadp\d|Pent\d\d)_([1-6])$/.exec(dayId);
    if (m) return 'temp_Tempora_' + m[1] + '_0';
    const m2 = /^temp_Tempora_Pasc(2|3)_([12456])$/.exec(dayId);
    if (m2) return 'temp_Tempora_Pasc2_3';
    const m3 = /^temp_Tempora_Pasc(5|6)_([12356])$/.exec(dayId);
    if (m3) return 'temp_Tempora_Pasc5_4';
    return null;
  }

  function computeRomaToday(date, cal) {
    const M = date.getMonth() + 1;
    const D = date.getDate();
    const { keys, sundayFallbackKey } = romaTemporaKeysForDate(date, cal);
    const fallbackDayId = resolveSpecialFallbackId(sundayFallbackKey, cal);

    const candidates = [];
    const seen = new Set();
    const pushId = (id, withFallback) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      const meta = dayLookup.get(id);
      if (meta) candidates.push({ ...meta, fallbackMassDayId: withFallback ? fallbackDayId : null });
    };

    keys.forEach((k) => (cal.tempora[k] || []).forEach((id) => pushId(id, true)));
    // Nếu ngày thường chưa có mục Tempora nào (vd: tuần sau Hiện xuống ngoài Tháng 8-11), lấy Chúa nhật trước
    if (candidates.length === 0 && fallbackDayId) {
      const fbMeta = dayLookup.get(fallbackDayId);
      if (fbMeta) {
        seen.add(fallbackDayId);
        candidates.push({
          ...fbMeta,
          fallbackMassDayId: null,
        });
      }
    }

    const mmdd = pad2(M) + '-' + pad2(D);
    (cal.sancti[mmdd] || []).forEach((id) => pushId(id, false));

    candidates.sort((a, b) => {
      const diff = romaRankScore(b) - romaRankScore(a);
      if (diff !== 0) return diff;
      const aSan = a.id.includes('Sancti_') ? 1 : 0;
      const bSan = b.id.includes('Sancti_') ? 1 : 0;
      return bSan - aSan;
    });
    return candidates;
  }

  // ---------------- Lịch Phụng vụ Byzantinô ----------------
  function computeByzToday(date, cal, mode) {
    const Y = date.getFullYear();
    let pYear = Y;
    let pascha = orthodoxPascha(Y);
    if (daysBetween(date, pascha) < -70) {
      pYear = Y - 1;
      pascha = orthodoxPascha(pYear);
    } else {
      const nextP = orthodoxPascha(Y + 1);
      if (daysBetween(date, nextP) >= -70) {
        pYear = Y + 1;
        pascha = nextP;
      }
    }
    const diff = daysBetween(date, pascha);
    const movableIds = [];
    let movableNote = '';

    if (diff >= -70 && diff <= -1) {
      (cal.triodion[String(diff)] || []).forEach((id) => movableIds.push(id));
    } else if (diff >= 0 && diff <= 56) {
      const id = cal.pentecostarion[diff];
      if (id) movableIds.push(id);
    } else if (diff >= 57) {
      const idx = diff - 57;
      if (idx < cal.pentecost.length) {
        movableIds.push(cal.pentecost[idx]);
      } else {
        const extraWeeks = Math.floor((idx - cal.pentecost.length) / 7);
        const dayInWeek = (diff - 57) % 7;
        const wrapWeek = 26 + (extraWeeks % 4);
        const wrapIdx = wrapWeek * 7 + dayInWeek;
        if (cal.pentecost[wrapIdx]) {
          movableIds.push(cal.pentecost[wrapIdx]);
          movableNote = 'Năm nay có nhiều tuần dư sau lễ Hiện Xuống nên chu kỳ thường niên đọc lặp lại tuần trước Chúa Nhựt Ông Giakêu.';
        }
      }
    }

    let eothinaId = null;
    if (date.getDay() === 0 && (diff >= 56 || diff < -7)) {
      const wFromAllSaints = diff >= 56
        ? Math.floor((diff - 56) / 7)
        : Math.floor((daysBetween(date, orthodoxPascha(pYear - 1)) - 56) / 7);
      const eoIdx = ((wFromAllSaints % 11) + 11) % 11;
      eothinaId = cal.eothina[eoIdx] || null;
    }

    const fixedDate = mode === 'russo' ? addDays(date, -julianToGregorianDelta(Y)) : date;
    const mmdd = pad2(fixedDate.getMonth() + 1) + '-' + pad2(fixedDate.getDate());
    const menaionIds = cal.menaion[mmdd] || [];

    return { pascha, diff, fixedDate, movableIds, movableNote, eothinaId, menaionIds };
  }

  // ---------------- Kết xuất HTML ngày lễ ----------------
  const dayLookup = new Map();
  const groupLookup = new Map();

  function formatBodyParas(html) {
    return String(html || '')
      .split(/\n+/)
      .filter((p) => p.trim())
      .map((p) => {
        const t = p.trim();
        let cls = 'bd-para';
        if (/^<span class="giua\b/.test(t)) cls += ' giua';
        else if (/<span class="dropcap">/.test(t)) cls += ' has-dropcap';
        else cls += ' thut';
        return '<p class="' + cls + '">' + t + '</p>';
      })
      .join('');
  }

  function formatCrux(s) {
    return String(s || '').replace(/✠/g, '<span class="bd-crux">✠</span>');
  }

  // ---------------- Kết hợp Phụng vụ Rôma (Tempora + Sancti + Scriptura + Martyrologium) ----------------
  function splitRomaHours(day) {
    const items = day.it || [];
    const hasHours = items.some((x) => x.k === 'M');
    const hours = [];
    if (!hasHours) {
      hours.push({ title: 'Bài đọc', items: items.slice() });
      return { hasHours: false, hours };
    }
    let cur = null;
    items.forEach((it) => {
      if (it.k === 'M') {
        cur = { title: it.s, items: [] };
        hours.push(cur);
      } else {
        if (!cur) {
          cur = { title: 'Bài đọc', items: [] };
          hours.push(cur);
        }
        cur.items.push(it);
      }
    });
    return { hasHours: true, hours };
  }

  function extractNocturnItems(day, nTag) {
    const { hours } = splitRomaHours(day);
    const mat = hours.find((hr) => hr.title.includes('Ban mai'));
    if (!mat) return [];
    const items = mat.items;
    const idx = items.findIndex((x) => x.k === 'N' && x.l && x.l.endsWith('_' + nTag));
    if (idx >= 0) {
      const out = [];
      for (let i = idx; i < items.length; i++) {
        if (i > idx && (items[i].k === 'N' || items[i].k === 'M')) break;
        if (nTag === 'N1' && items[i].ref && items[i].ref.h && /Phiên canh II|II–III/i.test(items[i].ref.h)) continue;
        out.push(items[i]);
      }
      return out;
    }
    return [];
  }

  function hasRealNocturn1(matItems) {
    const n1Start = matItems.findIndex((x) => x.k === 'N' && x.l && x.l.endsWith('_N1'));
    if (n1Start >= 0) {
      for (let i = n1Start + 1; i < matItems.length; i++) {
        if (matItems[i].k === 'N') break;
        if ('x' in matItems[i] || 'ref' in matItems[i]) return true;
      }
    }
    // Nếu có note "Đọc Sách Sấm truyền theo mùa..." mà không có N1 thật
    return false;
  }

  function isGospelHomilyN1(n1Items) {
    const firstRead = n1Items.find((x) => 'x' in x);
    return !!(firstRead && firstRead.i && firstRead.i.includes('✠'));
  }

  function extractHomilyNinth(day) {
    // Ưu tiên Bài đọc VII (bài giảng Phúc âm Chúa nhật/Lễ) hoặc Bài đọc I của ngày Mùa Chay/Chay mùa
    const items = day.it || [];
    const idx7 = items.findIndex((x) => x.l && x.l.endsWith('_L7'));
    if (idx7 >= 0) return collectReadingPlusHomily(items, idx7, 1);
    const n1 = extractNocturnItems(day, 'N1');
    if (isGospelHomilyN1(n1)) {
      const idx1 = n1.findIndex((x) => 'x' in x);
      if (idx1 >= 0) return collectReadingPlusHomily(n1, idx1, 1);
    }
    return [];
  }

  function extractSaintLegend(day) {
    const items = day.it || [];
    const l3 = items.find((x) => x.l && x.l.endsWith('_L3') && 'x' in x);
    if (l3) return l3;
    const l4 = items.find((x) => x.l && x.l.endsWith('_L4') && 'x' in x);
    return l4 || null;
  }

  function extractOratio(day) {
    const items = day.it || [];
    const mIdx = items.findIndex((x) => x.k === 'M' && x.s.includes('Missa'));
    const slice = mIdx >= 0 ? items.slice(mIdx) : items;
    return slice.find((x) => x.h === 'Lời nguyện' && 'x' in x) || null;
  }

  async function buildCombinedRomaDay(plan) {
    const ids = new Set([plan.winnerId, plan.scripturaId, plan.tDayId, plan.fallbackDayId, plan.martDayId, ...plan.commemos].filter(Boolean));
    const loaded = new Map();
    await Promise.all(Array.from(ids).map(async (id) => {
      try {
        loaded.set(id, await fetchJson('d/' + encodeURIComponent(id) + '.json'));
      } catch (_) {}
    }));

    const winner = loaded.get(plan.winnerId);
    if (!winner) return null;
    const scriptura = plan.scripturaId ? loaded.get(plan.scripturaId) : null;
    const tDay = plan.tDayId ? loaded.get(plan.tDayId) : null;
    const martDay = plan.martDayId ? loaded.get(plan.martDayId) : null;

    const { hours } = splitRomaHours(winner);
    const outHours = [];

    // 1. Giờ Kinh Nhất (Sổ các thánh — ưu tiên từ winner, nếu không có lấy từ martDay của ngày dương lịch)
    const prime = hours.find((hr) => hr.title.includes('Kinh Nhất'));
    if (prime) {
      outHours.push(prime);
    } else if (martDay) {
      const mItem = (martDay.it || []).find((x) => x.h === 'Bài đọc Sổ các thánh' && 'x' in x);
      if (mItem) {
        outHours.push({ title: 'Giờ Kinh Nhất', items: [mItem] });
      }
    }

    // 2. Giờ Kinh Ban mai (kết hợp Phiên canh I từ Tempora/Scriptura + Phiên canh II-III từ Winner + Bài đọc IX Kính nhớ)
    const mat = hours.find((hr) => hr.title.includes('Ban mai'));
    if (mat) {
      const matItems = [];
      const hasOwnN1 = hasRealNocturn1(mat.items);
      const needsTempN1 = !hasOwnN1 || plan.wMeta.l1t;
      const isSimplex = plan.sanctoralWins && plan.wRank < 2;

      if (plan.sanctoralWins && needsTempN1 && scriptura && scriptura.id !== winner.id) {
        const scripN1 = extractNocturnItems(scriptura, 'N1');
        if (scripN1.length && !isGospelHomilyN1(scripN1)) {
          if (isSimplex) {
            // Lễ đơn (3 bài đọc): Bài đọc I-II theo mùa + Bài đọc III hạnh thánh
            const l12 = scripN1.filter((x) => x.k === 'N' || (x.h && (x.h === 'Bài đọc I' || x.h === 'Bài đọc II')));
            const leg = extractSaintLegend(winner);
            matItems.push(...l12);
            if (leg) matItems.push({ ...leg, h: 'Bài đọc III' });
          } else {
            matItems.push({ k: 'N', s: 'Phiên canh thứ I (theo mùa: ' + scriptura.t + ')' });
            matItems.push(...scripN1.filter((x) => x.k !== 'N'));
          }
        } else if (scripN1.length && isGospelHomilyN1(scripN1)) {
          // Ngày Mùa Chay/Chay mùa không có Sấm truyền: giữ chú thích hoặc Phiên canh I của ngày Lễ
          matItems.push({ n: 'Phiên canh thứ I: Ngày thường ' + scriptura.t + ' đọc bài giảng Phúc âm; theo chữ đỏ, Phiên canh thứ I đọc từ Lễ Chung các Thánh.' });
        }
      } else if (!plan.sanctoralWins && !hasOwnN1 && scriptura && scriptura.id !== winner.id) {
        const scripN1 = extractNocturnItems(scriptura, 'N1');
        if (scripN1.length) matItems.push(...scripN1);
        const hasOwnN2 = mat.items.some((x) => x.k === 'N' && x.l && x.l.endsWith('_N2'));
        if (!hasOwnN2) {
          const scripN2 = extractNocturnItems(scriptura, 'N2');
          if (scripN2.length) matItems.push(...scripN2);
        }
      }

      // Gắn phần còn lại của Giờ Kinh Ban mai từ winner (bỏ chú thích N1 thay thế nếu đã nạp N1 thật)
      const replacedN1 = matItems.some((x) => 'x' in x);
      let skipOwnN1 = replacedN1 && hasOwnN1;
      for (const it of mat.items) {
        if (replacedN1 && it.n && it.n.startsWith('Phiên canh thứ I')) continue;
        if (skipOwnN1) {
          if (it.k === 'N' && it.l && !it.l.endsWith('_N1')) {
            skipOwnN1 = false;
          } else {
            continue;
          }
        }
        // Tránh trùng lặp ref IX ở cuối các Lễ đơn nếu đã gộp vào III
        if (isSimplex && it.ref && it.ref.h && it.ref.h.includes('Kính nhớ')) continue;
        matItems.push(it);
      }

      // Bài đọc IX (Kính nhớ Tempora nếu Sancti thắng, hoặc Kính nhớ Sancti vào ngày thường)
      if (plan.sanctoralWins && !plan.wMeta.no93 && !plan.wMeta.oct && plan.wRank < 7 && tDay && !/Nat(29|30|31)/.test(tDay.id)) {
        const hom = extractHomilyNinth(tDay);
        if (hom.length && (plan.isSunday || plan.tRank >= 2.0)) {
          matItems.push({ k: 'N', s: 'Kính nhớ ở Bài đọc IX (' + tDay.t + ')' });
          hom.forEach((it, idx) => {
            matItems.push(idx === 0 && it.h ? { ...it, h: 'Bài đọc IX' } : it);
          });
        }
      } else if (!plan.sanctoralWins && !plan.isSunday && plan.commemos.length) {
        for (const cid of plan.commemos) {
          const cDay = loaded.get(cid);
          const leg = cDay ? extractSaintLegend(cDay) : null;
          if (leg) {
            matItems.push({ k: 'N', s: 'Bài đọc cuối — Kính nhớ (' + cDay.t + ')' });
            matItems.push({ ...leg, h: 'Bài đọc IX (hoặc III) Kính nhớ' });
            break;
          }
        }
      }

      outHours.push({ title: 'Giờ Kinh Ban mai', items: matItems });
    }

    // 3. Lễ Missa (từ winner hoặc lặp lại Chúa nhật trước + Lời nguyện Kính nhớ)
    const missa = hours.find((hr) => hr.title.includes('Missa'));
    const missaItems = [];
    if (missa && missa.items.some((x) => ('x' in x) || ('ref' in x))) {
      missaItems.push(...missa.items);
    } else if (plan.fallbackDayId && plan.fallbackDayId !== winner.id) {
      const fbMeta = dayLookup.get(plan.fallbackDayId);
      const targetLabel = plan.fallbackDayId === 'temp_Sancti_12_25' ? 'temp_Sancti_12_25_M3' : (plan.fallbackDayId + '_Missa');
      missaItems.push({ ref: { h: 'Lễ Missa', t: fbMeta ? fbMeta.t : plan.fallbackDayId, l: targetLabel } });
    }

    // Thêm Lời nguyện Kính nhớ của các lễ đồng hành nếu chưa có
    const existingCommemTexts = missaItems.filter((x) => x.h === 'Kính nhớ').map((x) => normSearch(x.x));
    for (const cid of plan.commemos) {
      const cDay = loaded.get(cid);
      if (!cDay) continue;
      const ora = extractOratio(cDay);
      if (!ora) continue;
      const already = existingCommemTexts.some((txt) => txt.includes(normSearch(cDay.t).slice(0, 14)));
      if (!already) {
        missaItems.push({
          h: 'Kính nhớ',
          x: '<span class="giua nghieng">' + esc(cDay.t) + '.</span>\n' + ora.x,
        });
      }
    }
    if (missaItems.length) {
      outHours.push({ title: 'Lễ Missa', items: missaItems });
    }

    // Hợp nhất thành đối tượng ngày để dựng giao diện
    const flatItems = [];
    outHours.forEach((hr) => {
      flatItems.push({ k: 'M', s: hr.title });
      flatItems.push(...hr.items);
    });
    const commNames = plan.commemos.map((id) => (loaded.get(id) || dayLookup.get(id) || {}).t).filter(Boolean);
    const rankLine = [winner.r, commNames.length ? 'Kính nhớ: ' + commNames.join('; ') : ''].filter(Boolean).join(' · ');

    return {
      id: winner.id,
      t: winner.t,
      r: rankLine,
      it: flatItems,
      _alreadyCombined: true,
    };
  }

  async function renderRomaCombinedToday(plan, date) {
    const viewer = $('bd-viewer');
    viewer.innerHTML = '<p class="bd-empty">Đang nạp bài đọc…</p>';
    const day = await buildCombinedRomaDay(plan);
    if (!day) {
      viewer.innerHTML = '<p class="bd-empty">Không nạp được bài đọc cho ngày này.</p>';
      return;
    }
    viewer.innerHTML = renderDayCard(day, '', null, null);
    await autoResolveXrefs(viewer, new Set([day.id + '|']), 0);
  }

  function renderReadingHtml(it) {
    let h = '<div class="bd-reading"' + (it.l ? ' id="' + esc(it.l) + '"' : '') + '>';
    if (it.h) h += '<div class="bd-read-head">' + esc(it.h) + '</div>';
    if (it.i) h += '<div class="bd-read-intro">' + formatCrux(it.i) + '</div>';
    if (it.i2) h += '<div class="bd-read-intro">' + esc(it.i2) + '</div>';
    if (it.c) h += '<div class="bd-read-cit">' + esc(it.c) + '</div>';
    if (it.from) {
      h += '<div class="bd-read-from">(Theo: <a href="javascript:void(0)" data-open-day="' + esc(it.from.d) + '">' + esc(it.from.t) + '</a>)</div>';
    }
    h += formatBodyParas(it.x);
    h += '</div>';
    return h;
  }

  function labelToRomaDayId(lab) {
    return String(lab || '').replace(/(_loco\d+)?_(Missa(_\d+)?|Mart|N[1-3]|L\d+|Bened)$/, '');
  }

  function renderXrefBox(label, text, targetDayId, exactLabel, refHeading) {
    const uid = 'xref-' + (++xrefSeq);
    return (
      '<div class="bd-xref-box" id="' + uid + '" data-auto-day="' + esc(targetDayId) + '" data-auto-label="' + esc(exactLabel || '') + '" data-auto-head="' + esc(refHeading || label) + '">' +
      '<div class="bd-xref-head">' +
      'Theo <a href="javascript:void(0)" data-open-day="' + esc(targetDayId) + '">' + esc(text || label) + '</a>' +
      '</div>' +
      '<div class="bd-xref-body"><p class="bd-note">Đang tải nguyên bản…</p></div>' +
      '</div>'
    );
  }

  function romaDayHasMissa(day) {
    const items = day.it || [];
    const mIdx = items.findIndex((x) => x.k === 'M' && x.s.includes('Missa'));
    if (mIdx < 0) return false;
    return items.slice(mIdx + 1).some((x) => ('x' in x) || ('ref' in x));
  }

  function renderRomaItemsSlice(items) {
    return items.map((it) => {
      if ('x' in it) return renderReadingHtml(it);
      if (it.k === 'N') return '<div class="bd-nocturn">' + esc(it.s) + '</div>';
      if (it.k === 'S') return '<div class="bd-subhead">' + esc(it.s) + '</div>';
      if (it.ref) return renderXrefBox(it.ref.h, it.ref.t, labelToRomaDayId(it.ref.l), it.ref.l, it.ref.h);
      if (it.n) return '<p class="bd-note">' + esc(it.n) + '</p>';
      return '';
    }).join('');
  }

  function renderRomaDayBody(day, fallbackMassDayId, martDayId) {
    const { hasHours, hours } = splitRomaHours(day);

    // Nếu ngày đang xem chưa có Giờ Kinh Nhất (Sổ các thánh) mà ngày dương lịch có -> đặt lên trước Giờ Kinh Ban mai
    if (!day._alreadyCombined) {
      const hasPrime = hours.some((hr) => hr.title.includes('Kinh Nhất'));
      if (!hasPrime && martDayId && martDayId !== day.id) {
        const mMeta = dayLookup.get(martDayId);
        hours.unshift({
          title: 'Giờ Kinh Nhất',
          items: [{
            ref: {
              h: 'Bài đọc Sổ các thánh',
              t: mMeta ? mMeta.t : martDayId,
              l: martDayId + '_Mart',
            },
          }],
        });
      }

      // Nếu ngày thường không có Lễ Missa riêng -> tự động thêm giờ Lễ Missa lặp lại từ Chúa nhật trước
      const hasMissa = romaDayHasMissa(day);
      const fbId = !hasMissa ? (fallbackMassDayId || inferSundayFallbackFromId(day.id)) : null;
      if (fbId && fbId !== day.id) {
        const fbMeta = dayLookup.get(fbId);
        const fbLabel = fbMeta ? fbMeta.t : 'Chúa nhật trước';
        const targetLabel = fbId === 'temp_Sancti_12_25' ? 'temp_Sancti_12_25_M3' : (fbId + '_Missa');
        hours.push({
          title: 'Lễ Missa',
          items: [{
            ref: {
              h: 'Lễ Missa',
              t: fbLabel,
              l: targetLabel,
            },
          }],
        });
      }
    }

    if (!hasHours && hours.length === 1) {
      return renderRomaItemsSlice(hours[0].items);
    }

    let jumpHtml = '<div class="bd-jumpbar">';
    jumpHtml += '<button type="button" class="bd-btn bd-btn-sm active" data-hour-filter="all">Tất cả</button>';
    hours.forEach((hr, idx) => {
      const hid = 'hr-' + day.id + '-' + idx;
      jumpHtml += '<button type="button" class="bd-btn bd-btn-sm" data-hour-filter="' + esc(hid) + '">' + esc(hr.title) + '</button>';
    });
    jumpHtml += '</div>';

    let bodyHtml = '';
    hours.forEach((hr, idx) => {
      const hid = 'hr-' + day.id + '-' + idx;
      bodyHtml += '<section class="bd-hour" id="' + esc(hid) + '">';
      bodyHtml += '<div class="bd-hour-head">' + esc(hr.title) + '</div>';
      bodyHtml += renderRomaItemsSlice(hr.items);
      bodyHtml += '</section>';
    });

    return jumpHtml + bodyHtml;
  }

  function renderByzDayBody(day) {
    let html = '';
    if (day.k) {
      html += '<div class="bd-commem">' + day.k + '</div>';
    }
    (day.it || []).forEach((it) => {
      if ('x' in it) {
        html += renderReadingHtml(it);
      } else if (it.com) {
        html += renderXrefBox('Bài đọc', it.com.t, it.com.l, '', '');
      } else if (it.ref) {
        html += renderXrefBox(it.ref.h, it.ref.c, it.ref.l, it.ref.l, it.ref.h);
      } else if (it.n) {
        html += '<p class="bd-note">' + esc(it.n) + '</p>';
      }
    });
    return html;
  }

  function renderDayCard(day, badge, fallbackMassDayId, martDayId) {
    let html = '<article class="bd-day-card">';
    if (badge) html += '<div class="bd-day-tag">' + esc(badge) + '</div>';
    html += '<h2 class="bd-day-title">' + esc(day.t) + '</h2>';
    if (day.r) html += '<p class="bd-day-meta">' + esc(day.r) + '</p>';
    html += RITE === 'roma' ? renderRomaDayBody(day, fallbackMassDayId, martDayId) : renderByzDayBody(day);
    html += '</article>';
    return html;
  }

  function romanToInt(s) {
    const map = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9 };
    return map[s] || 0;
  }

  function collectReadingPlusHomily(items, startIdx, count) {
    const out = [];
    let taken = 0;
    let i = startIdx;
    while (i < items.length) {
      const it = items[i];
      if (it.k === 'M' || it.k === 'N' || it.k === 'S') break;
      if ('x' in it) {
        if (it.h === '') {
          // phần giảng giải đi liền theo bài Phúc âm vừa lấy
          out.push(it);
        } else if (taken < count) {
          out.push(it);
          taken++;
        } else {
          break;
        }
      } else if ('ref' in it || 'n' in it) {
        if (taken < count) {
          out.push(it);
          taken++;
        } else {
          break;
        }
      }
      i++;
    }
    return out;
  }

  function extractTargetFromDay(day, exactLabel, refHeading) {
    const items = day.it || [];
    if (!exactLabel) {
      return renderRomaItemsSlice(items);
    }

    // 1. Dẫn chiếu cả ngày (Giờ Kinh Ban mai và Lễ Missa)
    if (exactLabel === day.id || /^vot_def_/.test(exactLabel) && !/_Missa/.test(exactLabel)) {
      return renderRomaDayBody(day, null);
    }

    // 2. Dẫn chiếu một lễ riêng trong Giáng sinh (_M1, _M2, _M3) hoặc Làm phép lá (_Bened)
    const subIdx = items.findIndex((x) => x.l === exactLabel && (x.k === 'S' || x.k === 'N'));
    if (subIdx >= 0) {
      const hdr = refHeading || '';
      const stopOnNextNocturn = !/II–III|I–II|I–III/.test(hdr);
      const stopAtN3 = /I–II\b/.test(hdr);
      const slice = [];
      for (let i = subIdx; i < items.length; i++) {
        const it = items[i];
        if (i > subIdx) {
          if (it.k === 'M') break;
          if (it.k === 'S') break;
          if (it.k === 'N') {
            if (stopOnNextNocturn) break;
            if (stopAtN3 && it.l && it.l.endsWith('_N3')) break;
          }
        }
        slice.push(it);
      }
      return renderRomaItemsSlice(slice);
    }

    // 3. Dẫn chiếu dãy bài đọc (Các Bài đọc I–III, IV–VI, VII–IX, VIII–IX, I–IX, ...)
    const rangeM = /([IVX]+)\s*[–-]\s*([IVX]+)/.exec(refHeading || '');
    const oneIdx = items.findIndex((x) => x.l === exactLabel);
    if (oneIdx >= 0) {
      const count = rangeM ? Math.max(1, romanToInt(rangeM[2]) - romanToInt(rangeM[1]) + 1) : 1;
      const slice = collectReadingPlusHomily(items, oneIdx, count);
      return renderRomaItemsSlice(slice);
    }

    // 4. Dẫn chiếu phần Sổ các thánh (_Mart)
    if (exactLabel.endsWith('_Mart')) {
      const martItem = items.find((x) => x.h === 'Bài đọc Sổ các thánh' && 'x' in x);
      if (martItem) return renderReadingHtml(martItem);
    }

    // 5. Dẫn chiếu toàn bộ phần Lễ Missa (_Missa)
    if (exactLabel.endsWith('_Missa')) {
      const mIdx = items.findIndex((x) => x.k === 'M' && x.s.includes('Missa'));
      const slice = mIdx >= 0 ? items.slice(mIdx + 1) : items;
      return renderRomaItemsSlice(slice);
    }

    return renderRomaDayBody(day, null);
  }

  // Tự động nạp toàn bộ dẫn chiếu trong vùng chứa (đệ quy tối đa 3 tầng để xử lý dẫn chiếu bắc cầu)
  async function autoResolveXrefs(container, visited, depth) {
    if (depth >= 3) return;
    const boxes = Array.from(container.querySelectorAll('.bd-xref-box[data-auto-day]:not([data-resolved])'));
    if (!boxes.length) return;
    await Promise.all(boxes.map(async (box) => {
      box.dataset.resolved = '1';
      const targetDayId = box.dataset.autoDay;
      const exactLabel = box.dataset.autoLabel || '';
      const refHeading = box.dataset.autoHead || '';
      const sig = targetDayId + '|' + exactLabel;
      const body = box.querySelector('.bd-xref-body');
      if (visited.has(sig)) {
        body.innerHTML = '<p class="bd-note">(Dẫn chiếu vòng tới ' + esc(targetDayId) + ')</p>';
        return;
      }
      try {
        const day = await fetchJson('d/' + encodeURIComponent(targetDayId) + '.json');
        body.innerHTML = extractTargetFromDay(day, exactLabel, refHeading);
        const nextVisited = new Set(visited);
        nextVisited.add(sig);
        await autoResolveXrefs(body, nextVisited, depth + 1);
      } catch (err) {
        body.innerHTML = '<p class="bd-note" style="color:#A52A2A">Không tải được nguyên bản: ' + esc(err.message) + '</p>';
      }
    }));
  }

  // ---------------- Điều khiển giao diện ----------------
  async function showSingleDay(dayId, badge, scrollToViewer, fallbackMassDayId, martDayId) {
    activeDayId = dayId;
    document.querySelectorAll('.bd-day-link').forEach((el) => {
      el.classList.toggle('active', el.dataset.dayId === dayId);
    });
    const viewer = $('bd-viewer');
    viewer.innerHTML = '<p class="bd-empty">Đang nạp bài đọc…</p>';
    try {
      const day = await fetchJson('d/' + encodeURIComponent(dayId) + '.json');
      viewer.innerHTML = renderDayCard(day, badge || (groupLookup.get(dayId) || ''), fallbackMassDayId || null, martDayId || null);
      if (scrollToViewer) {
        const panel = $('bd-catalog-panel');
        const cbtn = $('bd-catalog-btn');
        if (panel && !panel.hidden) {
          panel.hidden = true;
          if (cbtn) cbtn.classList.remove('active');
        }
        viewer.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      await autoResolveXrefs(viewer, new Set([dayId + '|']), 0);
    } catch (err) {
      viewer.innerHTML = '<p class="bd-empty" style="color:#A52A2A">Không tải được bài đọc: ' + esc(err.message) + '</p>';
    }
  }

  async function renderToday() {
    const dateInput = $('bd-date-input');
    const date = parseYmd(dateInput.value);
    const pillsBox = $('bd-today-pills');
    const infoBox = $('bd-today-info');
    const viewer = $('bd-viewer');

    if (RITE === 'roma') {
      const plan = computeRomaPlan(date, INDEX.cal);
      if (!plan.winnerId) {
        pillsBox.innerHTML = '';
        pillsBox.hidden = true;
        viewer.innerHTML = '<p class="bd-empty">Không tìm thấy ngày phụng vụ tương ứng trong mục lục. Bạn có thể chọn ngày trong mục lục bên dưới.</p>';
        return;
      }
      pillsBox.innerHTML = '';
      // Chỉ hiện thanh chọn lễ khi ngày đó có nhiều hơn 1 lễ (tránh nút lặp lại tên lễ duy nhất)
      const otherExtras = plan.extras.filter((c) => c.id !== plan.winnerId);
      if (otherExtras.length > 0) {
        pillsBox.hidden = false;
        const mainBtn = document.createElement('button');
        mainBtn.type = 'button';
        mainBtn.className = 'bd-btn bd-btn-sm active';
        const winMeta = dayLookup.get(plan.winnerId);
        mainBtn.textContent = 'Phụng vụ hôm nay: ' + (winMeta ? winMeta.t : plan.winnerId);
        mainBtn.addEventListener('click', () => {
          pillsBox.querySelectorAll('.bd-btn').forEach((b) => b.classList.remove('active'));
          mainBtn.classList.add('active');
          renderRomaCombinedToday(plan, date);
        });
        pillsBox.appendChild(mainBtn);

        otherExtras.forEach((c) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'bd-btn bd-btn-sm';
          btn.textContent = c.t;
          if (c.r) btn.title = c.r;
          btn.addEventListener('click', () => {
            pillsBox.querySelectorAll('.bd-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            showSingleDay(c.id, fmtViDate(date), false, plan.fallbackDayId, plan.martDayId);
          });
          pillsBox.appendChild(btn);
        });
      } else {
        pillsBox.hidden = true;
      }
      await renderRomaCombinedToday(plan, date);
    } else {
      const res = computeByzToday(date, INDEX.cal, byzCal);
      const calName = byzCal === 'greco' ? 'Theo lịch Grêcô (Lịch Mới)' : 'Theo lịch Russô (Lịch Cũ — chậm 13 ngày)';
      infoBox.textContent =
        fmtViDate(date) + ' · ' + calName +
        ' · Lịch Các Thánh: ' + fmtByzDate(res.fixedDate) +
        ' · Phục Sinh Chính Thống năm ' + res.pascha.getFullYear() + ': ' + fmtByzDate(res.pascha);

      const slots = [];
      res.movableIds.forEach((id) => slots.push({ id, tag: 'Chu kỳ Di động' }));
      if (res.eothinaId) slots.push({ id: res.eothinaId, tag: 'Bài Evang Kinh Sáng Chúa Nhựt' });
      res.menaionIds.forEach((id) => slots.push({ id, tag: 'Lịch Các Thánh (' + (byzCal === 'greco' ? 'Grêcô' : 'Russô') + ')' }));

      pillsBox.innerHTML = '';
      pillsBox.hidden = slots.length <= 1;
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'bd-btn bd-btn-sm active';
      allBtn.textContent = 'Xem tất cả (' + slots.length + ')';
      allBtn.addEventListener('click', () => renderByzSlots(slots, res.movableNote, null, allBtn));
      pillsBox.appendChild(allBtn);

      slots.forEach((sl) => {
        const meta = dayLookup.get(sl.id);
        if (!meta) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bd-btn bd-btn-sm';
        btn.textContent = sl.tag + ': ' + meta.t.replace(/^Ngày \d+ Tháng [^—]+—\s*/, '');
        btn.addEventListener('click', () => renderByzSlots([sl], '', sl.id, btn));
        pillsBox.appendChild(btn);
      });

      await renderByzSlots(slots, res.movableNote, null, allBtn);
    }
  }

  async function renderByzSlots(slots, movableNote, singleId, activeBtn) {
    const pillsBox = $('bd-today-pills');
    pillsBox.querySelectorAll('.bd-btn').forEach((b) => b.classList.remove('active'));
    if (activeBtn) activeBtn.classList.add('active');

    const viewer = $('bd-viewer');
    if (!slots.length) {
      viewer.innerHTML = '<p class="bd-empty">Không có mục bài đọc cho ngày này.</p>';
      return;
    }
    viewer.innerHTML = '<p class="bd-empty">Đang nạp bài đọc…</p>';
    try {
      const days = await Promise.all(slots.map((sl) => fetchJson('d/' + encodeURIComponent(sl.id) + '.json').then((d) => ({ d, tag: sl.tag }))));
      let html = '';
      if (movableNote && !singleId) {
        html += '<p class="bd-note">' + esc(movableNote) + '</p>';
      }
      days.forEach(({ d, tag }) => {
        html += renderDayCard(d, tag, null);
      });
      viewer.innerHTML = html;
      await autoResolveXrefs(viewer, new Set(), 0);
    } catch (err) {
      viewer.innerHTML = '<p class="bd-empty" style="color:#A52A2A">Không tải được bài đọc: ' + esc(err.message) + '</p>';
    }
  }

  function renderBrowse(filterText) {
    const box = $('bd-browse-list');
    const q = normSearch(filterText || '');
    const parts = INDEX.parts;

    if (q) {
      const matches = [];
      parts.forEach((p) => {
        p.groups.forEach((g) => {
          g.days.forEach((d) => {
            if (normSearch(d.t + ' ' + d.r + ' ' + g.title).includes(q)) {
              matches.push({ d, gTitle: g.title });
            }
          });
        });
      });
      if (!matches.length) {
        box.innerHTML = '<p class="bd-empty">Không tìm thấy kết quả phù hợp.</p>';
        return;
      }
      const ul = document.createElement('ul');
      ul.className = 'bd-day-list';
      matches.slice(0, 120).forEach(({ d, gTitle }) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bd-day-link' + (d.id === activeDayId ? ' active' : '');
        btn.dataset.dayId = d.id;
        btn.innerHTML = esc(d.t) + '<span class="bd-day-rank">' + esc(gTitle + (d.r ? ' · ' + d.r : '')) + '</span>';
        btn.addEventListener('click', () => showSingleDay(d.id, gTitle, true, null));
        li.appendChild(btn);
        ul.appendChild(li);
      });
      box.innerHTML = '';
      if (matches.length > 120) {
        const note = document.createElement('p');
        note.className = 'bd-note';
        note.textContent = 'Hiển thị 120/' + matches.length + ' kết quả đầu tiên. Hãy nhập thêm từ khóa để thu hẹp.';
        box.appendChild(note);
      }
      box.appendChild(ul);
      return;
    }

    const part = parts.find((p) => p.id === activePartId) || parts[0];
    box.innerHTML = '';
    part.groups.forEach((g, idx) => {
      const det = document.createElement('details');
      det.className = 'bd-group';
      if (part.groups.length === 1 || (idx === 0 && part.groups.length <= 2)) det.open = true;

      const sum = document.createElement('summary');
      sum.textContent = g.title + ' (' + g.days.length + ')';
      det.appendChild(sum);

      if (g.notes && g.notes.length) {
        g.notes.forEach((n) => {
          const p = document.createElement('p');
          p.className = 'bd-note';
          p.textContent = n;
          det.appendChild(p);
        });
      }

      const ul = document.createElement('ul');
      ul.className = 'bd-day-list';
      g.days.forEach((d) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bd-day-link' + (d.id === activeDayId ? ' active' : '');
        btn.dataset.dayId = d.id;
        btn.innerHTML = esc(d.t) + (d.r ? '<span class="bd-day-rank">' + esc(d.r) + '</span>' : '');
        btn.addEventListener('click', () => showSingleDay(d.id, part.title + ' · ' + g.title, true, null));
        li.appendChild(btn);
        ul.appendChild(li);
      });
      det.appendChild(ul);
      box.appendChild(det);
    });
  }

  function setupBrowse() {
    const tabsBox = $('bd-part-tabs');
    tabsBox.innerHTML = '';
    activePartId = INDEX.parts[0].id;
    INDEX.parts.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bd-btn' + (idx === 0 ? ' active' : '');
      btn.textContent = p.title;
      btn.addEventListener('click', () => {
        activePartId = p.id;
        tabsBox.querySelectorAll('.bd-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        $('bd-search-input').value = '';
        renderBrowse('');
      });
      tabsBox.appendChild(btn);
    });
    renderBrowse('');
  }

  // Ủy thác sự kiện click cho bộ lọc giờ kinh & chuyển trang lễ
  document.addEventListener('click', async (ev) => {
    const hf = ev.target.closest('[data-hour-filter]');
    if (hf) {
      ev.preventDefault();
      const target = hf.dataset.hourFilter;
      const bar = hf.closest('.bd-jumpbar');
      const card = hf.closest('.bd-day-card');
      if (bar && card) {
        bar.querySelectorAll('[data-hour-filter]').forEach((b) => b.classList.remove('active'));
        hf.classList.add('active');
        card.querySelectorAll('.bd-hour').forEach((sec) => {
          sec.hidden = target !== 'all' && sec.id !== target;
        });
      }
      return;
    }
    const openEl = ev.target.closest('[data-open-day]');
    if (openEl) {
      ev.preventDefault();
      await showSingleDay(openEl.dataset.openDay, null, true, null);
      return;
    }
  });

  async function init() {
    const dateInput = $('bd-date-input');
    dateInput.value = toYmd(new Date());

    $('bd-today-btn').addEventListener('click', () => {
      dateInput.value = toYmd(new Date());
      renderToday();
    });
    $('bd-prev-day').addEventListener('click', () => {
      dateInput.value = toYmd(addDays(parseYmd(dateInput.value), -1));
      renderToday();
    });
    $('bd-next-day').addEventListener('click', () => {
      dateInput.value = toYmd(addDays(parseYmd(dateInput.value), 1));
      renderToday();
    });
    dateInput.addEventListener('change', renderToday);

    $('bd-catalog-btn').addEventListener('click', (e) => {
      const panel = $('bd-catalog-panel');
      const hidden = !panel.hidden;
      panel.hidden = hidden;
      e.target.classList.toggle('active', !hidden);
      if (!hidden) $('bd-search-input').focus();
    });

    $('bd-toggle-ayat').addEventListener('click', (e) => {
      const hidden = document.body.classList.toggle('hide-ayat');
      e.target.classList.toggle('active', !hidden);
    });

    $('bd-search-input').addEventListener('input', (e) => renderBrowse(e.target.value));

    if (RITE === 'byz') {
      const gBtn = $('bd-cal-greco');
      const rBtn = $('bd-cal-russo');
      const setCal = (m) => {
        byzCal = m;
        gBtn.classList.toggle('active', m === 'greco');
        rBtn.classList.toggle('active', m === 'russo');
        renderToday();
      };
      gBtn.addEventListener('click', () => setCal('greco'));
      rBtn.addEventListener('click', () => setCal('russo'));
    }

    try {
      INDEX = await fetchJson('index.json');
      INDEX.parts.forEach((p) =>
        p.groups.forEach((g) =>
          g.days.forEach((d) => {
            dayLookup.set(d.id, d);
            groupLookup.set(d.id, p.title + ' · ' + g.title);
          })
        )
      );
      setupBrowse();
      await renderToday();
    } catch (err) {
      $('bd-viewer').innerHTML =
        '<p class="bd-empty" style="color:#A52A2A">Không nạp được mục lục bài đọc (' + esc(err.message) + '). ' +
        'Nếu mở trực tiếp file HTML từ ổ đĩa, hãy chạy qua máy chủ web cục bộ (HTTP).</p>';
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
