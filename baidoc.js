/* Ứng dụng tra cứu & đọc Bài đọc trong Phụng vụ (Rôma & Byzantinô) */
(function () {
  'use strict';

  const RITE = document.body.dataset.rite; // 'roma' | 'byz'
  const BASE = RITE === 'roma' ? 'data/baidoc/roma' : 'data/baidoc/byz';
  const cache = new Map();
  let INDEX = null;
  let EXPANDED = null;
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

  // ---------------- Lịch Phụng vụ Byzantinô (Typikon Nga & Hy Lạp) ----------------
  const BYZ_LORD_GREAT_FEASTS = new Set(['09-14', '12-25', '01-01', '01-06', '08-06']);
  const BYZ_THEOTOKOS_GREAT_FEASTS = new Set(['09-08', '11-21', '08-15']);
  const BYZ_SPECIAL_CROSS_FEASTS = new Set(['02-02', '03-25']);
  const BYZ_WEEKDAY_SAINT_ONLY = new Set([
    '01-17', '01-20', '01-25', '01-30', '06-24', '06-29',
    '07-08', '07-15', '08-29', '09-26', '10-01', '11-08', '12-06',
  ]);

  function byzFixedToCivil(fYear, fMonth1, fDay, mode) {
    if (mode === 'russo') {
      return new Date(fYear, fMonth1 - 1, fDay + julianToGregorianDelta(fYear));
    }
    return new Date(fYear, fMonth1 - 1, fDay);
  }

  function byzPentecostDayId(cal, weekNum, dowIdx) {
    if (weekNum >= 2 && weekNum <= 32) {
      return cal.pentecost[(weekNum - 2) * 7 + dowIdx] || null;
    }
    if (weekNum === 33 && cal.extraWeek33 && dowIdx <= 4) {
      return cal.extraWeek33[dowIdx] || null;
    }
    return null;
  }

  function byzRankScore(rankStr, mmdd) {
    if (BYZ_LORD_GREAT_FEASTS.has(mmdd)) return 7;
    if (BYZ_THEOTOKOS_GREAT_FEASTS.has(mmdd) || BYZ_SPECIAL_CROSS_FEASTS.has(mmdd)) return 6;
    const r = String(rankStr || '');
    if (r.includes('Đại Lễ')) return 6;
    if (r.includes('Canh Thức')) return 5;
    if (r.includes('Polyeleos')) return 4;
    if (r.includes('Vinh Tụng Ca')) return 3;
    return 1;
  }

  function computeByzPlan(date, cal, mode) {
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
    const diff = daysBetween(date, pascha); // 0 = Pascha, 49 = Pentecost, 56 = All Saints
    const wd = date.getDay(); // 0 = CN .. 6 = Thứ Bảy
    const delta = julianToGregorianDelta(Y);
    const fixedDate = mode === 'russo' ? addDays(date, -delta) : date;
    const fY = fixedDate.getFullYear();
    const fM = fixedDate.getMonth() + 1;
    const fD = fixedDate.getDate();
    const mmdd = pad2(fM) + '-' + pad2(fD);
    const fixedMenaionIds = cal.menaion[mmdd] || [];
    const ms = cal.movSpecial || {};

    // Xác định các mốc lễ di động gắn với Lịch Cố Định
    const exaltYear = pYear;
    const exaltCivil = byzFixedToCivil(exaltYear, 9, 14, mode);
    const sunAfterExalt = addDays(exaltCivil, 7 - exaltCivil.getDay()); // nếu 14/9 là CN -> +7; nếu T2 -> +6
    const monAfterSunAfterExalt = addDays(sunAfterExalt, 1);

    // Các ngày đặc biệt m*_d00_* (Tổ Phụ, Trước/Sau Suy Tôn, Giáng Sinh, Hiển Linh, Công Đồng VII, Thánh Juong Thượng Hải)
    let specialFixedId = null;
    let specialKey = null;
    let royalHoursId = null;

    if (fM === 9 && fD >= 7 && fD <= 13) {
      if (wd === 6 && ms.EXALT_SAT_PRE) { specialFixedId = ms.EXALT_SAT_PRE; specialKey = 'EXALT_SAT_PRE'; }
      if (wd === 0 && ms.EXALT_SUN_PRE) { specialFixedId = ms.EXALT_SUN_PRE; specialKey = 'EXALT_SUN_PRE'; }
    } else if (fM === 9 && fD >= 15 && fD <= 21) {
      if (wd === 6 && ms.EXALT_SAT_POST) { specialFixedId = ms.EXALT_SAT_POST; specialKey = 'EXALT_SAT_POST'; }
      if (wd === 0 && ms.EXALT_SUN_POST) { specialFixedId = ms.EXALT_SUN_POST; specialKey = 'EXALT_SUN_POST'; }
    } else if (fM === 10 && fD >= 11 && fD <= 17 && wd === 0 && ms.FATHERS_7TH) {
      specialFixedId = ms.FATHERS_7TH;
      specialKey = 'FATHERS_7TH';
    } else if (fM === 12 && fD >= 11 && fD <= 17 && wd === 0 && ms.FOREFATHERS) {
      specialFixedId = ms.FOREFATHERS;
      specialKey = 'FOREFATHERS';
    } else if (fM === 12 && fD >= 18 && fD <= 24) {
      if (wd === 6 && ms.NAT_SAT_PRE) { specialFixedId = ms.NAT_SAT_PRE; specialKey = 'NAT_SAT_PRE'; }
      if (wd === 0 && ms.NAT_SUN_PRE) { specialFixedId = ms.NAT_SUN_PRE; specialKey = 'NAT_SUN_PRE'; }
    }

    // Đêm Vọng & Giờ Kinh Vương Giả Lễ Giáng Sinh (22–24/12)
    const natEveCivil = byzFixedToCivil(fM === 12 ? fY : fY, 12, 24, mode);
    if (fM === 12 && fD >= 22 && fD <= 24) {
      const eveWd = natEveCivil.getDay();
      if (eveWd === 0 || eveWd === 6) {
        if (wd === 5 && ms.NAT_EVE) { royalHoursId = ms.NAT_EVE; }
        if (fD === 24 && ms.NAT_EVE_WEEKEND) {
          // Nếu 24/12 rơi vào Thứ Bảy hay Chúa Nhựt: bài Thứ Bảy/CN trước Giáng Sinh làm chính + kèm mục Đêm Vọng cuối tuần
          if (!specialFixedId) { specialFixedId = ms.NAT_EVE_WEEKEND; specialKey = 'NAT_EVE_WEEKEND'; }
        }
      } else if (fD === 24 && ms.NAT_EVE) {
        specialFixedId = ms.NAT_EVE;
        specialKey = 'NAT_EVE';
      }
    }

    // Thứ Bảy / Chúa Nhựt sau Giáng Sinh (26/12–01/01, ngoại trừ trùng 01/01 Cắt Bì)
    if (!specialFixedId && ((fM === 12 && fD >= 26) || (fM === 1 && fD === 1))) {
      if (wd === 6 && ms.NAT_SAT_POST && mmdd !== '01-01') { specialFixedId = ms.NAT_SAT_POST; specialKey = 'NAT_SAT_POST'; }
      if (wd === 0 && ms.NAT_SUN_POST) { specialFixedId = ms.NAT_SUN_POST; specialKey = 'NAT_SUN_POST'; }
    }

    // Chu kỳ Hiển Linh (06/01 ± 7 ngày)
    const theoYear = fM === 12 ? fY + 1 : fY;
    const theoCivil = byzFixedToCivil(theoYear, 1, 6, mode);
    const theoDelta = daysBetween(date, theoCivil);
    if (!specialFixedId && theoDelta >= -7 && theoDelta <= -1) {
      if (wd === 6 && ms.THEO_SAT_PRE) { specialFixedId = ms.THEO_SAT_PRE; specialKey = 'THEO_SAT_PRE'; }
      if (wd === 0 && ms.THEO_SUN_PRE) { specialFixedId = ms.THEO_SUN_PRE; specialKey = 'THEO_SUN_PRE'; }
    } else if (!specialFixedId && theoDelta >= 1 && theoDelta <= 7) {
      if (wd === 6 && ms.THEO_SAT_POST) { specialFixedId = ms.THEO_SAT_POST; specialKey = 'THEO_SAT_POST'; }
      if (wd === 0 && ms.THEO_SUN_POST) { specialFixedId = ms.THEO_SUN_POST; specialKey = 'THEO_SUN_POST'; }
    }
    if (fM === 1 && fD >= 3 && fD <= 5) {
      const theoEveCivil = byzFixedToCivil(fY, 1, 5, mode);
      const eveWd = theoEveCivil.getDay();
      if (eveWd === 0 || eveWd === 6) {
        if (wd === 5 && ms.THEO_EVE) { royalHoursId = ms.THEO_EVE; }
        if (fD === 5 && ms.THEO_EVE_LITURGY && !specialFixedId) { specialFixedId = ms.THEO_EVE_LITURGY; specialKey = 'THEO_EVE_LITURGY'; }
      } else if (fD === 5) {
        if (ms.THEO_EVE) royalHoursId = ms.THEO_EVE;
        if (ms.THEO_EVE_LITURGY) { specialFixedId = ms.THEO_EVE_LITURGY; specialKey = 'THEO_EVE_LITURGY'; }
      }
    }
    if (mode === 'russo' && fM === 6 && wd === 6 && Math.abs(fD - 19) <= 3 && ms.ST_JOHN_SHANGHAI) {
      if (!specialFixedId) { specialFixedId = ms.ST_JOHN_SHANGHAI; specialKey = 'ST_JOHN_SHANGHAI'; }
    }

    // 1. Tính Chu kỳ Di động (Triodion / Pentecostarion / Sau Hiện Xuống + Bước nhảy Luca)
    const triodionIds = [];
    let pentId = null;
    let apId = null;
    let evId = null;
    let movableNote = '';
    const isAllSaintsRus = diff === 63; // p3_007 (CN 2 sau Hiện Xuống)

    if (diff >= -70 && diff <= -1) {
      (cal.triodion[String(diff)] || []).forEach((id) => triodionIds.push(id));
    } else if (diff >= 0 && diff <= 56) {
      pentId = cal.pentecostarion[diff] || null;
    } else if (diff >= 57) {
      const rawWeek = Math.floor((diff - 57) / 7) + 2; // 2..32+
      const dowIdx = (diff - 57) % 7; // 0=T2..6=CN
      const wkJump = Math.floor((daysBetween(monAfterSunAfterExalt, pascha) - 57) / 7) + 2;
      let apWeek = rawWeek;
      let evWeek = rawWeek;

      if (date >= monAfterSunAfterExalt) {
        evWeek = rawWeek + (18 - wkJump);
        if (evWeek !== apWeek) {
          movableNote = (mode === 'russo' ? 'Theo Luật Bước Nhảy Luca (Lịch Russô): ' : 'Theo Luật Bước Nhảy Luca (Lịch Grêcô): ')
            + 'Thư Thánh đọc theo Tuần ' + apWeek + ', Evang đọc theo Tuần ' + evWeek + ' sau Lễ Hiện Xuống.';
        }
      } else if (mode === 'russo' && rawWeek >= 18 && date > exaltCivil && dowIdx <= 4) {
        // Tuần chuyển tiếp ngay sau Suy Tôn trước CN sau Suy Tôn: đọc bù Tuần 11 Mattheô
        evWeek = 11;
        movableNote = 'Tuần chuyển tiếp sau Lễ Suy Tôn (Lịch Russô): Thư Thánh theo Tuần ' + apWeek + ', Evang đọc bù Tuần 11 Mattheô trước khi sang Bước Nhảy Luca.';
      }

      // Luật Nga tuần trước CN Tổ Phụ (khi CN Tổ Phụ rơi vào tuần 30+ dùng lại Col 3:4-11 & Lc 14:16-24)
      if (mode === 'russo' && dowIdx === 6 && !specialKey && fM === 12 && fD >= 4 && fD <= 10) {
        if (apWeek === 29) apWeek = 30;
        if (evWeek === 28) evWeek = 29;
      }

      // Xử lý tuần dư cuối năm (sau Lễ Hiển Linh hoặc trước Triodion)
      if (diff === -77 && wd === 0 && !specialKey) {
        // Chúa Nhựt Ông Giakêu (ngay trước CN Thu Thuế -70)
        apId = cal.pentecost[216]; // p3_217
        evId = cal.pentecost[216];
      } else {
        // Khi sang tuần 33/34 sau Hiện Xuống (giai đoạn sau Hiển Linh)
        let effApWeek = apWeek;
        if (mode === 'russo' && effApWeek > 32 && theoDelta > 0 && (18 - wkJump) >= 0) {
          effApWeek = effApWeek - 1;
        }
        if (effApWeek > 32) {
          if (effApWeek === 33 && dowIdx <= 4) {
            apId = byzPentecostDayId(cal, 33, dowIdx);
          } else if (dowIdx <= 4) {
            apId = byzPentecostDayId(cal, 32 + ((effApWeek - 33) % 2), dowIdx) || byzPentecostDayId(cal, 32, dowIdx);
          } else if (dowIdx === 5) {
            apId = byzPentecostDayId(cal, 32, 5);
          } else {
            apId = byzPentecostDayId(cal, 31 - ((effApWeek - 33) % 2), 6);
          }
        } else {
          apId = byzPentecostDayId(cal, effApWeek, dowIdx);
        }

        if (evWeek > 33) {
          if (dowIdx <= 4) {
            evId = byzPentecostDayId(cal, 32 + ((evWeek - 34) % 2), dowIdx);
          } else if (dowIdx === 5) {
            evId = byzPentecostDayId(cal, 32, 5);
          } else {
            evId = byzPentecostDayId(cal, 31, 6);
          }
        } else if (evWeek === 33 && dowIdx >= 5) {
          evId = byzPentecostDayId(cal, dowIdx === 5 ? 32 : 31, dowIdx);
        } else {
          evId = byzPentecostDayId(cal, evWeek, dowIdx);
        }
      }
    }

    // 2. Evang Kinh Sáng Chúa Nhựt (Eothina 1..11) & Cung Bát Âm (Glas 1..8)
    let eothinaId = null;
    let glas = null;
    if (wd === 0 && (diff >= 56 || diff < -7)) {
      const wFromAllSaints = diff >= 56
        ? Math.floor((diff - 56) / 7)
        : Math.floor((daysBetween(date, orthodoxPascha(pYear - 1)) - 56) / 7);
      const eoIdx = ((wFromAllSaints % 11) + 11) % 11;
      eothinaId = cal.eothina[eoIdx] || null;
    }
    if (wd === 0) {
      if (diff >= 7) {
        glas = (((Math.floor(diff / 7) - 1) % 8) + 8) % 8 + 1;
      } else if (diff < -7) {
        const prevDiff = daysBetween(date, orthodoxPascha(pYear - 1));
        glas = (((Math.floor(prevDiff / 7) - 1) % 8) + 8) % 8 + 1;
      }
    }

    // 3. Áp dụng Luật Kết Hợp Typikon (Precedence / Suppression)
    const primaryMenaionId = fixedMenaionIds[0] || null;
    const primaryMeta = primaryMenaionId ? dayLookup.get(primaryMenaionId) : null;
    const menaionRank = byzRankScore(primaryMeta ? primaryMeta.r : '', mmdd);
    const isLordGreatFeast = BYZ_LORD_GREAT_FEASTS.has(mmdd) || diff === -7 || (diff >= 0 && diff <= 6) || diff === 39 || diff === 49 || diff === 50;
    const isPresentation = mmdd === '02-02';
    const isAnnunciation = mmdd === '03-25';
    const isInGreatLentWeekday = diff >= -48 && diff <= -8 && wd >= 1 && wd <= 5;
    const isWeek1Lent = diff >= -48 && diff <= -44;
    const isHolyWeekWeekday = diff >= -6 && diff <= -1;
    const isTriodionSunday = wd === 0 && diff >= -70 && diff <= -7;
    const isPentecostSunday = wd === 0 && diff >= 0 && diff <= 56;
    const isCheesefareAliturgical = diff === -53 || diff === -51; // Thứ Tư & Thứ Sáu tuần Phô-mát không cử hành Thánh Lễ

    let suppressEothina = false;
    let suppressMovableLiturgy = false;
    let keepMenaionInLiturgy = false;
    let keepMenaionIfLoadedHasPair = false;
    let keepMenaionUevAndVespers = false;
    let presentationTriodionMix = false;
    let rubricNotes = [];

    if (BYZ_LORD_GREAT_FEASTS.has(mmdd)) {
      // Đại Lễ Chúa cố định (14/09, 25/12, 01/01, 06/01, 06/08) thay thế toàn bộ Di động & Eothina
      suppressMovableLiturgy = true;
      suppressEothina = true;
      keepMenaionInLiturgy = true;
      keepMenaionUevAndVespers = true;
      rubricNotes.push('Đại Lễ của Chúa thay thế các bài đọc chu kỳ di động và Evang Kinh Sáng Chúa Nhựt.');
    } else if (isLordGreatFeast) {
      // Đại Lễ Chúa di động (Lễ Lá, Tuần Bát Nhật Phục Sinh, Thăng Thiên, Ngũ Tuần) giữ trọn bài Triodion/Pentecostarion
      suppressEothina = true;
      keepMenaionInLiturgy = false;
      keepMenaionUevAndVespers = false;
    } else if (isPresentation && (isTriodionSunday || isPentecostSunday)) {
      // Lễ Dâng Chúa (02/02) trùng Chúa Nhựt Triodion (VD 15/02/2026): Giờ Chiều & Kinh Sáng của Lễ (thay Eothina), Phụng vụ Lễ dùng CN Triodion!
      presentationTriodionMix = true;
      suppressEothina = true;
      keepMenaionUevAndVespers = true;
      keepMenaionInLiturgy = false;
      rubricNotes.push('Lễ Dâng Chúa trùng Chúa Nhựt Triodion: Giờ Chiều và Giờ Kinh Sáng lấy theo Lễ Dâng Chúa (thay Eothina); Thánh Lễ đọc bài Chúa Nhựt.');
    } else if (isAnnunciation && (isInGreatLentWeekday || isHolyWeekWeekday || isTriodionSunday || diff === 0)) {
      // Lễ Truyền Tin (25/03) rơi vào Mùa Chay / Tuần Thánh: kết hợp
      keepMenaionUevAndVespers = true;
      keepMenaionInLiturgy = !isTriodionSunday;
      if (wd === 0) suppressEothina = true;
      rubricNotes.push('Lễ Truyền Tin trong Mùa Chay / Tuần Thánh: kết hợp các bài đọc Truyền Tin với Phụng vụ theo mùa.');
    } else if (isHolyWeekWeekday || (diff >= 0 && diff <= 6)) {
      // Tuần Thánh & Tuần Bát Nhật Phục Sinh: ưu tiên tuyệt đối Triodion / Pentecostarion
      suppressEothina = true;
      keepMenaionInLiturgy = false;
      keepMenaionUevAndVespers = false;
    } else if (isInGreatLentWeekday || isCheesefareAliturgical) {
      // Ngày thường Mùa Chay Cả (T2–T6) và Thứ Tư/Thứ Sáu Phô-mát: không cử hành Liturgy Thánh thường
      keepMenaionInLiturgy = BYZ_THEOTOKOS_GREAT_FEASTS.has(mmdd) || BYZ_SPECIAL_CROSS_FEASTS.has(mmdd);
      keepMenaionUevAndVespers = !isWeek1Lent && menaionRank >= 5;
    } else if (wd === 0) {
      // Chúa Nhựt:
      if (BYZ_THEOTOKOS_GREAT_FEASTS.has(mmdd) || BYZ_SPECIAL_CROSS_FEASTS.has(mmdd)) {
        suppressEothina = true;
        keepMenaionUevAndVespers = true;
        keepMenaionInLiturgy = true;
      } else if (specialKey && (specialKey === 'FOREFATHERS' || specialKey === 'NAT_SUN_PRE' || specialKey === 'NAT_EVE_WEEKEND' || specialKey === 'THEO_EVE_LITURGY')) {
        // Các Chúa Nhựt di động đặc biệt có bài thay thế riêng (Tổ Phụ, Trước Giáng Sinh, Đêm Vọng cuối tuần)
        suppressMovableLiturgy = true;
        keepMenaionInLiturgy = false; // bài Thánh nhỏ nhường cho Chúa Nhựt
        rubricNotes.push('Chúa Nhựt di động đặc biệt (' + ((dayLookup.get(specialFixedId) || {}).t || specialKey) + ') được cử hành chính tại Thánh Lễ.');
      } else if (specialKey) {
        // Các Chúa Nhựt Trước/Sau Suy Tôn, Các Tổ Phụ Công Đồng VII, Sau Giáng Sinh, Trước/Sau Hiển Linh: giữ kết hợp với bài Chúa Nhựt p3
        keepMenaionInLiturgy = !isTriodionSunday && !isPentecostSunday && menaionRank >= 3;
        keepMenaionIfLoadedHasPair = !isTriodionSunday && !isPentecostSunday && (mode === 'russo' || mmdd === '12-27');
        keepMenaionUevAndVespers = keepMenaionInLiturgy;
        rubricNotes.push('Chúa Nhựt kính nhớ (' + ((dayLookup.get(specialFixedId) || {}).t || specialKey) + ') kết hợp với bài đọc Chúa Nhựt theo tuần.');
      } else if (!isTriodionSunday && !isPentecostSunday && (menaionRank >= 4 || (mode === 'russo' && menaionRank >= 3))) {
        // Thánh bậc Polyeleos / Canh Thức (hoặc Vinh Tụng Ca Trọng bên Nga) trùng Chúa Nhựt ngoài Triodion/Pentecostarion -> giữ kết hợp đủ 4 bài
        keepMenaionUevAndVespers = true;
        keepMenaionInLiturgy = true;
      } else if (!isTriodionSunday && !isPentecostSunday && (mode === 'russo' || mmdd === '12-27')) {
        // Bên Nga (và lễ Thánh Têphanô 27/12): nếu Thánh trong ngày có đủ cặp Tông Đồ Thư + Evang thì kết hợp đọc cả 4 bài
        keepMenaionIfLoadedHasPair = true;
      }
    } else {
      // Thứ Hai – Thứ Bảy ngoài Mùa Chay:
      if (specialKey && (specialKey === 'NAT_EVE_WEEKEND' || specialKey === 'THEO_EVE_LITURGY')) {
        suppressMovableLiturgy = true;
      }
      if (BYZ_THEOTOKOS_GREAT_FEASTS.has(mmdd) || BYZ_SPECIAL_CROSS_FEASTS.has(mmdd)) {
        // Đại Lễ Đức Bà (08/09, 21/11, 15/08): thay hoàn toàn bài ngày thường
        suppressMovableLiturgy = true;
        keepMenaionUevAndVespers = true;
        keepMenaionInLiturgy = true;
      } else if (mode === 'russo' && BYZ_WEEKDAY_SAINT_ONLY.has(mmdd) && !(diff >= -48 && diff <= -8)) {
        // Các Lễ Trọng lớn ngày thường bên Nga đọc riêng bài Lễ tại Thánh Lễ
        keepMenaionUevAndVespers = true;
        keepMenaionInLiturgy = true;
        suppressMovableLiturgy = true;
      } else if (menaionRank >= 4) {
        // Lễ Canh Thức / Polyeleos (VD 26/12 Hội Đức Mẹ, 07/01 Hội Thánh Juong) -> kết hợp cả 4 bài Theo mùa + Phần Lễ
        keepMenaionUevAndVespers = true;
        keepMenaionInLiturgy = true;
      } else if (mode === 'russo' && menaionRank >= 3) {
        // Lễ Vinh Tụng Ca Trọng bên Nga: đọc kết hợp đủ 4 bài
        keepMenaionUevAndVespers = true;
        keepMenaionInLiturgy = true;
      } else if (mode === 'russo' && !royalHoursId && specialKey !== 'NAT_EVE' && specialKey !== 'THEO_EVE') {
        // Ngày thường bên Nga: theo WebTypikon, hễ Thánh trong ngày có đủ cặp Tông Đồ + Evang (VD Tiên Tri Đaniel 17/12 J = 30/12 G) thì kết hợp đọc cả 4 bài
        keepMenaionIfLoadedHasPair = true;
      }
    }

    if (movableNote) rubricNotes.unshift(movableNote);

    return {
      pascha,
      diff,
      glas,
      fixedDate,
      mmdd,
      mode,
      wd,
      triodionIds,
      pentId,
      apId: suppressMovableLiturgy ? null : apId,
      evId: suppressMovableLiturgy ? null : evId,
      eothinaId: suppressEothina ? null : eothinaId,
      specialFixedId,
      specialKey,
      royalHoursId,
      fixedMenaionIds,
      keepMenaionUevAndVespers,
      keepMenaionInLiturgy,
      keepMenaionIfLoadedHasPair,
      presentationTriodionMix,
      isLordGreatFeast,
      isInGreatLentWeekday,
      isHolyWeekWeekday,
      isAllSaintsRus,
      rubricNotes,
    };
  }

  function buildCombinedByzDay(plan, loaded) {
    const getDay = (id) => (id ? loaded.get(id) : null);
    const triDays = plan.triodionIds.map(getDay).filter(Boolean);
    const pentDay = getDay(plan.pentId);
    const apDay = getDay(plan.apId);
    const evDay = getDay(plan.evId);
    const eoDay = getDay(plan.eothinaId);
    const spDay = getDay(plan.specialFixedId);
    const rhDay = getDay(plan.royalHoursId);
    const menDays = plan.fixedMenaionIds.map(getDay).filter(Boolean);

    const hours = [];
    const pushHour = (title, items) => {
      const clean = items.filter((it) => it && (('x' in it) || ('com' in it) || ('ref' in it)));
      if (clean.length) hours.push({ title, items: clean });
    };

    // Đặc biệt: Thứ Sáu Tuần Thánh hoặc Thứ Bảy Tuần Thánh hoặc Tuần Thánh -> giữ nguyên cấu trúc đặc thù của Triodion (kẹp Truyền Tin nếu trùng 25/03)
    if (plan.isHolyWeekWeekday && triDays.length) {
      const hwItems = [];
      triDays.forEach((td) => {
        if (triDays.length > 1) hwItems.push({ n: td.t });
        (td.it || []).forEach((it) => hwItems.push(it));
      });
      if (plan.keepMenaionUevAndVespers || plan.keepMenaionInLiturgy) {
        menDays.forEach((md) => {
          hwItems.push({ n: 'Kết hợp Lễ cố định: ' + md.t });
          (md.it || []).forEach((it) => hwItems.push(it));
        });
      }
      pushHour('Các Giờ Kinh Tuần Thánh', hwItems);
    } else {
      // 1. Giờ Thứ Sáu (Mùa Chay Cả: bài Isaia hr6 đi trước Giờ Chiều)
      const hr6Items = [];
      triDays.forEach((td) => {
        (td.it || []).forEach((it) => { if (it.s === 'hr6') hr6Items.push(it); });
      });
      if (hr6Items.length) pushHour('Giờ Thứ Sáu (Mùa Chay Cả)', hr6Items);

      // 2. Các Giờ Kinh Vương Giả (nếu vào Vọng Giáng Sinh / Hiển Linh)
      const royalItems = [];
      const collectRoyal = (dObj) => {
        if (!dObj) return;
        (dObj.it || []).forEach((it) => royalItems.push(it));
      };
      if (rhDay) collectRoyal(rhDay);
      if (spDay && spDay.t.includes('Vương Giả')) collectRoyal(spDay);
      if (royalItems.length) pushHour('Các Giờ Kinh Vương Giả', royalItems);

      // 3. Giờ Kinh Chiều (Parêmia Cựu Ước từ Triodion / Pentecostarion / Menaion)
      const vespItems = [];
      triDays.forEach((td) => {
        (td.it || []).forEach((it) => { if (it.s === 'ot') vespItems.push(it); });
      });
      if (pentDay) {
        (pentDay.it || []).forEach((it) => { if (it.s === 'ot') vespItems.push(it); });
      }
      if (plan.keepMenaionUevAndVespers || (plan.mmdd === '12-24' || plan.mmdd === '01-05')) {
        menDays.forEach((md) => {
          (md.it || []).forEach((it) => { if (it.s === 'ot') vespItems.push(it); });
        });
      }
      if (vespItems.length) pushHour('Giờ Kinh Chiều', vespItems);

      // 4. Giờ Kinh Sáng (Eothina hoặc Evang Kinh Sáng của Đại Lễ / Thánh Trọng)
      const matItems = [];
      if (eoDay) {
        (eoDay.it || []).forEach((it) => matItems.push(it));
      }
      if (pentDay) {
        (pentDay.it || []).forEach((it) => { if (it.s === 'uev') matItems.push(it); });
      }
      triDays.forEach((td) => {
        (td.it || []).forEach((it) => { if (it.s === 'uev') matItems.push(it); });
      });
      if (plan.keepMenaionUevAndVespers) {
        menDays.forEach((md) => {
          (md.it || []).forEach((it) => { if (it.s === 'uev') matItems.push(it); });
        });
      }
      if (matItems.length) pushHour('Giờ Kinh Sáng', matItems);

      // 5. Phụng Vụ Thánh Lễ (Thứ tự chuẩn Typikon: 1. Thư Theo mùa -> 2. Thư Các Thánh -> 3. Evang Theo mùa -> 4. Evang Các Thánh)
      const menHasAp = menDays.some((md) => (md.it || []).some((it) => it.s === 'ap'));
      const menHasEv = menDays.some((md) => (md.it || []).some((it) => it.s === 'ev'));
      const includeMenaionLit = plan.keepMenaionInLiturgy || (plan.keepMenaionIfLoadedHasPair && menHasAp && menHasEv);

      const litApSeason = [];
      const litApSaint = [];
      const litEvSeason = [];
      const litEvSaint = [];
      const pushTagged = (arr, it, srcLabel) => {
        arr.push(srcLabel ? Object.assign({}, it, { _srcLabel: srcLabel }) : it);
      };
      const collectLit = (dObj, skipRussianAllSaints, toSaintBucket, srcLabel) => {
        if (!dObj) return;
        const its = dObj.it || [];
        its.forEach((it, idx) => {
          if (skipRussianAllSaints && dObj.id === 'p3_007' && idx >= 2) return;
          if (it.s === 'ap') pushTagged(toSaintBucket ? litApSaint : litApSeason, it, srcLabel);
          else if (it.s === 'ev' || (!it.s && 'x' in it)) pushTagged(toSaintBucket ? litEvSaint : litEvSeason, it, srcLabel);
        });
      };

      // Nếu ngày thường Mùa Chay Cả không có Liturgy (chỉ có 6th Hour + Vespers), không mở mục Thánh Lễ trừ khi có Lễ trọng (Truyền Tin)
      if (!plan.isInGreatLentWeekday || includeMenaionLit) {
        if (plan.presentationTriodionMix) {
          // 15/02/2026: Liturgy chỉ đọc CN Triodion
          triDays.forEach((td) => collectLit(td, false, false, 'Theo mùa'));
        } else {
          // Các bài Theo mùa / Lễ Di động (Triodion / Pentecostarion / Sau Hiện Xuống / CN Đặc biệt)
          if (spDay && !spDay.t.includes('Vương Giả')) collectLit(spDay, false, false, 'Theo mùa (Lễ Di động)');
          if (triDays.length) triDays.forEach((td) => collectLit(td, false, false, 'Theo mùa'));
          if (pentDay) collectLit(pentDay, false, false, 'Theo mùa');

          // Khi apDay và evDay từ chu kỳ Sau Hiện Xuống (có thể khác tuần nhau!)
          if (apDay) {
            (apDay.it || []).forEach((it, idx) => {
              if (plan.mode === 'greco' && apDay.id === 'p3_007' && idx >= 2) return;
              if (it.s === 'ap') pushTagged(litApSeason, it, 'Theo mùa');
            });
          }
          if (evDay) {
            (evDay.it || []).forEach((it, idx) => {
              if (plan.mode === 'greco' && evDay.id === 'p3_007' && idx >= 2) return;
              if (it.s === 'ev') pushTagged(litEvSeason, it, 'Theo mùa');
            });
          }

          // Phần các Thánh / Lễ (Menaion)
          if (includeMenaionLit) {
            menDays.forEach((md) => collectLit(md, false, true, 'Phần các Thánh'));
          }
        }
      }
      const hasBothLayers = (litApSeason.length > 0 && litApSaint.length > 0) || (litEvSeason.length > 0 && litEvSaint.length > 0);
      const rawLit = [...litApSeason, ...litApSaint, ...litEvSeason, ...litEvSaint];
      if (rawLit.length) {
        // Bỏ trùng lặp bài đọc giống hệt nhau
        const seenCid = new Set();
        const deduped = rawLit.filter((it) => {
          const key = (it.h || '') + '|' + (it.c || '');
          if (key && key !== '|') {
            if (seenCid.has(key)) return false;
            seenCid.add(key);
          }
          return true;
        }).map((it) => {
          const copy = Object.assign({}, it, { _hideFrom: true });
          if (!hasBothLayers && copy._srcLabel) delete copy._srcLabel;
          return copy;
        });
        pushHour('Thánh Lễ', deduped);
      }

      // Lưu trạng thái có kẹp Menaion để dựng tiêu đề ngày chính xác
      plan._resolvedIncludeMenaion = includeMenaionLit;
    }

    // Tạo tiêu đề ngày tổng hợp & dòng Kính nhớ
    const titleParts = [];
    const menShown = plan._resolvedIncludeMenaion || plan.keepMenaionUevAndVespers;
    if (BYZ_LORD_GREAT_FEASTS.has(plan.mmdd) && menDays[0]) {
      titleParts.push(menDays[0].t.replace(/^Ngày \d+ Tháng [^—]+—\s*/, ''));
    } else if (spDay) {
      titleParts.push(spDay.t);
    } else if (triDays[0]) {
      titleParts.push(triDays[0].t);
    } else if (pentDay) {
      titleParts.push(pentDay.t);
    } else if (menDays[0] && (menShown || plan.mmdd === '02-02')) {
      titleParts.push(menDays[0].t.replace(/^Ngày \d+ Tháng [^—]+—\s*/, ''));
    } else if (apDay) {
      let baseT = apDay.t;
      if (plan.mode === 'greco' && apDay.id === 'p3_007') {
        baseT = 'Chúa Nhựt Thứ Nhì Sau Lễ Hiện Xuống';
      }
      titleParts.push(baseT);
    } else if (menDays[0]) {
      titleParts.push(menDays[0].t.replace(/^Ngày \d+ Tháng [^—]+—\s*/, ''));
    }

    if (plan.presentationTriodionMix && menDays[0]) {
      titleParts.push(menDays[0].t.replace(/^Ngày \d+ Tháng [^—]+—\s*/, ''));
    } else if (!plan.isLordGreatFeast && menDays[0] && menShown) {
      const mt = menDays[0].t.replace(/^Ngày \d+ Tháng [^—]+—\s*/, '');
      if (!titleParts.includes(mt)) titleParts.push(mt);
    }

    const subtitleBits = [];
    if (plan.fixedDate) {
      const thNames = ['', 'Giêng', 'Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười', 'Một', 'Chạp'];
      subtitleBits.push('Ngày ' + plan.fixedDate.getDate() + ' tháng ' + thNames[plan.fixedDate.getMonth() + 1]);
    }
    if (eoDay && !plan.isLordGreatFeast) subtitleBits.push(eoDay.t);
    if (menDays.length && !menShown) {
      const mFirst = menDays[0].t.replace(/^Ngày \d+ Tháng [^—]+—\s*/, '');
      if (mFirst && !titleParts.includes(mFirst)) subtitleBits.push('Kính nhớ: ' + mFirst);
    }
    if (plan.rubricNotes && plan.rubricNotes.length) {
      subtitleBits.push(plan.rubricNotes.join(' · '));
    }
    const commTexts = menDays.map((m) => m.k).filter(Boolean);

    // 6. Phần Mở Rộng (Lời nguyện · Hạnh Các Thánh · Giáo phụ)
    if (EXPANDED) {
      const allScriptureShown = [];
      hours.forEach((hr) => hr.items.forEach((it) => { if ('x' in it) allScriptureShown.push(it); }));

      // 6a. Lời nguyện (Troparion & Kontakion — gọn 1 mẫu mỗi lễ/chủ thể)
      const hymnHourItems = collectByzPlanHymns(plan);
      if (hymnHourItems.length) {
        hours.unshift({ title: 'Lời nguyện', items: hymnHourItems });
      }

      // 6b. Hạnh Các Thánh (Synaxarion cố định + di động)
      const synHourItems = collectByzPlanSynaxarion(plan);
      if (synHourItems.length) {
        const insertIdx = hymnHourItems.length ? 1 : 0;
        hours.splice(insertIdx, 0, { title: 'Hạnh Các Thánh', items: synHourItems });
      }

      // 6c. Bài giảng Giáo phụ theo các bài đọc hôm nay
      const homHourItems = collectByzPlanHomilies(plan, allScriptureShown, [
        ...triDays,
        pentDay,
        spDay,
        eoDay,
        apDay,
        evDay,
        ...(plan._resolvedIncludeMenaion || plan.keepMenaionUevAndVespers ? menDays : []),
      ]);
      if (homHourItems.length) {
        hours.push({ title: 'Giáo phụ', items: homHourItems });
      }
    }

    return {
      title: titleParts.join(' — ') || 'Bài đọc Phụng vụ Đông Phương',
      rank: subtitleBits.join(' · '),
      commem: commTexts.join('<br>'),
      hours,
      notes: plan.rubricNotes,
    };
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
    if (it.h) h += '<div class="bd-read-head">' + esc(it.h) + (it._srcLabel ? ' <span class="bd-src-tag">(' + esc(it._srcLabel) + ')</span>' : '') + '</div>';
    if (it.i) h += '<div class="bd-read-intro">' + formatCrux(it.i) + '</div>';
    if (it.i2) h += '<div class="bd-read-intro">' + esc(it.i2) + '</div>';
    if (it.c) h += '<div class="bd-read-cit">' + esc(it.c) + '</div>';
    if (it.from && !it._hideFrom) {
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

  function normByzCit(s) {
    return String(s || '')
      .trim()
      .replace(/^Pericope\s+\d+\s*\((.+)\)\.?\s*$/, '$1')
      .replace(/--|—/g, '–')
      .replace(/\s+/g, ' ')
      .replace(/[. ]+$/, '')
      .toLowerCase();
  }

  function formatExpandedParas(txt, withDropcap) {
    const paras = String(txt || '').split(/\n+/).map((p) => p.trim()).filter(Boolean);
    if (!paras.length) return '';
    return paras.map((p, idx) => {
      if (withDropcap && idx === 0) {
        const m = /^([“"«'(]?[A-ZÀ-ỸĂÂĐÊÔƠƯ])([\s\S]*)$/.exec(p);
        if (m) {
          const ch = m[1];
          if (ch.length === 1) {
            return '<span class="dropcap">' + esc(ch) + '</span>' + esc(m[2]);
          }
          return esc(ch[0]) + '<span class="dropcap">' + esc(ch.slice(1)) + '</span>' + esc(m[2]);
        }
      }
      return esc(p);
    }).join('\n');
  }

  function formatByzHymnTitleAndCit(rawTitle) {
    let t = String(rawTitle || '').trim();
    t = t.replace(/^Lời nguyện\s+/i, '');
    let cit = '';
    const pm = /\s*\((Cung\s+[^)]+)\)\s*$/i.exec(t);
    if (pm) {
      cit = pm[1].trim() + '.';
      t = t.slice(0, pm.index).trim();
    }
    return { h: t, c: cit };
  }

  function normByzSubjectKey(kindChar, rawTitle) {
    let s = normSearch(rawTitle || '')
      .replace(/^loi nguyen\s+/g, '')
      .replace(/^(troparion|kontakion|apolytikion)\s*[—–:-]*\s*/g, '')
      .replace(/\(cung [^)]+\)/g, '')
      .replace(/thay cho kinh cherubim/g, '')
      .replace(/duc chua giesu|duc chua jesu|chua giesu|chua jesu/g, 'chua')
      .replace(/le chua giang sinh|le sinh nhut duc chua giang sinh|le giang sinh|le sinh nhut chúa|le sinh nhut/g, 'giang sinh')
      .replace(/le dang minh|le dang duc chua|le duc chua dang minh/g, 'dang chua')
      .replace(/danien|daniel/g, 'danien')
      .replace(/thieu nien|nguoi tre/g, 'tre')
      .replace(/\b(ong|ba|cac|thanh|tien tri|dong trinh|tu dao|vinh hien|trong|dem|thanh le)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 4)
      .join(' ');
    return (kindChar || '') + '|' + s;
  }

  function cleanByzSynTitle(rawTitle) {
    return String(rawTitle || '')
      .replace(/^Ngày\s+\d+\s+Tháng\s+[^—–-]+\s*[—–-]\s*/i, '')
      .trim();
  }

  function cleanByzHomTitle(rawTitle) {
    let t = String(rawTitle || '')
      .replace(/^Bài giảng Khai tâm Đêm Phục Sinh của /i, '')
      .replace(/^Bài giảng\s+/i, '')
      .replace(/Théo-phý-lắc-tô/g, 'Thêôphylactô')
      .replace(/\s*[—–-]\s*[^—–-]+$/, '')
      .trim();
    return t || String(rawTitle || '');
  }

  function pushHymnSlot(dhKey, seenHids, seenSubjs, tropOut, kondOut) {
    if (!EXPANDED || !EXPANDED.dh || !dhKey) return;
    const slot = EXPANDED.dh[dhKey];
    if (!slot) return;
    const pushList = (ids, out, kChar) => {
      (ids || []).forEach((hid) => {
        if (seenHids.has(hid)) return;
        const h = EXPANDED.h && EXPANDED.h[hid];
        if (!h || !h.x) return;
        const subj = normByzSubjectKey(h.k || kChar, h.h);
        if (seenSubjs && seenSubjs.has(subj)) return;
        seenHids.add(hid);
        if (seenSubjs && subj.length > 3) seenSubjs.add(subj);
        const tc = formatByzHymnTitleAndCit(h.h);
        out.push({
          h: tc.h,
          c: tc.c,
          x: formatExpandedParas(h.x, false),
        });
      });
    };
    pushList(slot.troparia || slot.t, tropOut, 't');
    pushList(slot.kontakia || slot.k, kondOut, 'k');
  }

  function collectByzPlanHymns(plan) {
    if (!EXPANDED) return [];
    const seen = new Set();
    const seenSubj = new Set();
    const trops = [];
    const konds = [];
    if (plan.diff >= -70 && plan.diff <= -1) {
      pushHymnSlot('dbp:' + plan.diff, seen, seenSubj, trops, konds);
    } else if (plan.diff >= 0 && plan.diff <= 56) {
      pushHymnSlot('dap:' + plan.diff, seen, seenSubj, trops, konds);
    }
    if (plan.wd === 0 && plan.glas && !plan.isLordGreatFeast) {
      pushHymnSlot('sun_glas:' + plan.glas, seen, seenSubj, trops, konds);
    }
    if (!(plan.isHolyWeekWeekday || (plan.diff >= 0 && plan.diff <= 6))) {
      pushHymnSlot('jul:' + plan.mmdd, seen, seenSubj, trops, konds);
    }
    return [...trops, ...konds];
  }

  function collectByzPlanSynaxarion(plan) {
    if (!EXPANDED) return [];
    const out = [];
    const seenTitles = new Set();
    const movIds = [...(plan.triodionIds || [])];
    if (plan.pentId) movIds.push(plan.pentId);
    movIds.forEach((did) => {
      const syn = EXPANDED.sm && EXPANDED.sm[did];
      if (syn && syn.x && !seenTitles.has(syn.h)) {
        seenTitles.add(syn.h);
        out.push({ h: cleanByzSynTitle(syn.h), x: formatExpandedParas(syn.x, true) });
      }
    });
    const fs = EXPANDED.sf && EXPANDED.sf[plan.mmdd];
    if (fs && fs.x && !seenTitles.has(fs.h)) {
      out.push({ h: cleanByzSynTitle(fs.h), x: formatExpandedParas(fs.x, true) });
    }
    return out;
  }

  function collectByzPlanHomilies(plan, shownReadings, activeDays) {
    if (!EXPANDED || !EXPANDED.m) return [];
    const out = [];
    const seen = new Set();
    const addHom = (hid, citLabel) => {
      if (!hid || seen.has(hid)) return;
      const hm = EXPANDED.m[hid];
      if (!hm || !hm.x) return;
      seen.add(hid);
      const isPaschaCat = hid === 'hom_pascha_zlatoust';
      out.push({
        h: isPaschaCat ? 'Bài giảng Khai tâm Đêm Phục Sinh' : cleanByzHomTitle(hm.h),
        c: isPaschaCat ? 'Thánh Juong Kim Khẩu.' : (citLabel ? 'Về ' + citLabel.replace(/\.$/, '') + '.' : ''),
        x: formatExpandedParas(hm.x, true),
      });
    };

    if (plan.diff === 0) {
      addHom('hom_pascha_zlatoust', 'Đêm Phục Sinh');
    }

    (shownReadings || []).forEach((it) => {
      const nc = normByzCit(it.c);
      const hid = EXPANDED.cm && EXPANDED.cm[nc];
      if (hid) addHom(hid, it.c);
    });

    (activeDays || []).filter(Boolean).forEach((d) => {
      const lst = EXPANDED.dm && EXPANDED.dm[d.id];
      (lst || []).forEach((entry) => addHom(entry.id, entry.c));
    });

    return out;
  }

  function buildByzSingleExpandedSections(day) {
    if (!EXPANDED) return [];
    const did = day.id || '';
    const secs = [];

    // 1. Lời nguyện (nếu tra cứu từ Mục lục)
    const seenH = new Set();
    const seenS = new Set();
    const trops = [];
    const konds = [];
    let dhKey = null;
    if (/^m(\d\d)_d(\d\d)_/.test(did)) {
      const m = /^m(\d\d)_d(\d\d)_/.exec(did);
      if (m[2] !== '00') dhKey = 'jul:' + m[1] + '-' + m[2];
    } else if (did === 'p2_001') {
      dhKey = 'dap:0';
    } else if (INDEX && INDEX.cal) {
      for (const [off, ids] of Object.entries(INDEX.cal.triodion || {})) {
        if ((ids || []).includes(did)) { dhKey = 'dbp:' + off; break; }
      }
      if (!dhKey) {
        const pi = (INDEX.cal.pentecostarion || []).indexOf(did);
        if (pi >= 0) dhKey = 'dap:' + pi;
      }
    }
    if (!dhKey && /^com_COM_/.test(did)) {
      const comSuffix = did.replace(/^com_/, '');
      const comMap = {
        COM_CROSS: 'commune_hrsv', COM_THEOTOKOS: 'commune_hrB', COM_ANGELS: 'commune_hran',
        COM_FORERUNNER: 'commune_hrIn', COM_APOSTLES: 'commune_hrap', COM_HIERARCHS: 'commune_hrsN',
        COM_MARTYRS: 'commune_hrvs', COM_VENERABLE: 'commune_hrGd',
      };
      if (comMap[comSuffix]) dhKey = 'id:' + comMap[comSuffix];
    }
    if (!dhKey && did === 'p7_005') dhKey = 'id:votiva_saturday_requiem';
    if (dhKey) pushHymnSlot(dhKey, seenH, seenS, trops, konds);
    const allHymns = [...trops, ...konds];
    if (allHymns.length) secs.push({ title: 'Lời nguyện', items: allHymns });

    // 2. Hạnh Các Thánh
    const synItems = [];
    if (EXPANDED.sm && EXPANDED.sm[did]) {
      const sm = EXPANDED.sm[did];
      synItems.push({ h: cleanByzSynTitle(sm.h), x: formatExpandedParas(sm.x, true) });
    }
    if (/^m(\d\d)_d(\d\d)_/.test(did)) {
      const m = /^m(\d\d)_d(\d\d)_/.exec(did);
      const fs = m[2] !== '00' && EXPANDED.sf && EXPANDED.sf[m[1] + '-' + m[2]];
      if (fs && fs.x) synItems.push({ h: cleanByzSynTitle(fs.h), x: formatExpandedParas(fs.x, true) });
    }
    if (synItems.length) secs.push({ title: 'Hạnh Các Thánh', items: synItems });

    // 3. Giáo phụ
    const homItems = [];
    const seenHom = new Set();
    const pushSingleHom = (hid, c) => {
      if (!hid || seenHom.has(hid)) return;
      const hm = EXPANDED.m && EXPANDED.m[hid];
      if (!hm || !hm.x) return;
      seenHom.add(hid);
      const isPaschaCat = hid === 'hom_pascha_zlatoust';
      homItems.push({
        h: isPaschaCat ? 'Bài giảng Khai tâm Đêm Phục Sinh' : cleanByzHomTitle(hm.h),
        c: isPaschaCat ? 'Thánh Juong Kim Khẩu.' : (c ? 'Về ' + c.replace(/\.$/, '') + '.' : ''),
        x: formatExpandedParas(hm.x, true),
      });
    };
    ((EXPANDED.dm && EXPANDED.dm[did]) || []).forEach((e) => pushSingleHom(e.id, e.c));
    (day.it || []).forEach((it) => {
      if ('x' in it && it.c && EXPANDED.cm) {
        const hid = EXPANDED.cm[normByzCit(it.c)];
        if (hid) pushSingleHom(hid, it.c);
      }
    });
    if (homItems.length) secs.push({ title: 'Giáo phụ', items: homItems });

    return secs;
  }

  function renderByzDayBody(day) {
    let scripHtml = '';
    if (day.k) {
      scripHtml += '<details class="bd-commem-fold"><summary>Cũng kính nhớ trong ngày…</summary><div class="bd-commem">' + day.k + '</div></details>';
    }
    (day.it || []).forEach((it) => {
      if ('x' in it) {
        scripHtml += renderReadingHtml(it);
      } else if (it.com) {
        scripHtml += renderXrefBox('Bài đọc', it.com.t, it.com.l, '', '');
      } else if (it.ref) {
        scripHtml += renderXrefBox(it.ref.h, it.ref.c, it.ref.l, it.ref.l, it.ref.h);
      } else if (it.n) {
        scripHtml += '<p class="bd-note">' + esc(it.n) + '</p>';
      }
    });

    const expSecs = buildByzSingleExpandedSections(day);
    if (!expSecs.length) return scripHtml;

    const secs = [];
    expSecs.filter((s) => s.title === 'Lời nguyện' || s.title === 'Hạnh Các Thánh').forEach((s) => secs.push(s));
    if (scripHtml) secs.push({ title: 'Bài đọc Kinh Thánh', rawHtml: scripHtml });
    expSecs.filter((s) => s.title === 'Giáo phụ').forEach((s) => secs.push(s));

    let jumpHtml = '<div class="bd-jumpbar">';
    jumpHtml += '<button type="button" class="bd-btn bd-btn-sm active" data-hour-filter="all">Tất cả</button>';
    secs.forEach((sec, idx) => {
      const hid = 'byz-s-' + day.id + '-' + idx;
      jumpHtml += '<button type="button" class="bd-btn bd-btn-sm" data-hour-filter="' + esc(hid) + '">' + esc(sec.title) + '</button>';
    });
    jumpHtml += '</div>';

    let bodyHtml = '';
    secs.forEach((sec, idx) => {
      const hid = 'byz-s-' + day.id + '-' + idx;
      bodyHtml += '<section class="bd-hour" id="' + esc(hid) + '">';
      bodyHtml += '<div class="bd-hour-head">' + esc(sec.title) + '</div>';
      if (sec.rawHtml) bodyHtml += sec.rawHtml;
      else (sec.items || []).forEach((it) => { bodyHtml += renderReadingHtml(it); });
      bodyHtml += '</section>';
    });
    return jumpHtml + bodyHtml;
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

  const AUDIO_BASE_DEFAULT = 'https://blablapro.github.io/webdockinhtruyenthong-audio/';
  const AUDIO_PARAM = new URLSearchParams(window.location.search).get('audioBase');
  const AUDIO_BASE = (AUDIO_PARAM && (/^https:\/\/blablapro\.github\.io\/|^http:\/\/127\.0\.0\.1:\d+\//.test(AUDIO_PARAM)))
    ? (AUDIO_PARAM.endsWith('/') ? AUDIO_PARAM : AUDIO_PARAM + '/')
    : AUDIO_BASE_DEFAULT;
  let AUDIO_MANIFEST = null;

  // SHA-256 đồng bộ thuần JS (giống hệt hashlib.sha256[:12] trong Python, chạy cả HTTP lẫn HTTPS/iOS)
  const SHA256_K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
  ];
  function sha256Hex12(str) {
    const bytes = new TextEncoder().encode(String(str || ''));
    const bitLen = bytes.length * 8;
    const padLen = ((bytes.length + 8) >> 6) * 64 + 64;
    const buf = new Uint8Array(padLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(padLen - 4, bitLen >>> 0, false);
    const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const W = new Uint32Array(64);
    for (let off = 0; off < padLen; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const x = W[i - 2], y = W[i - 15];
        const s1 = ((x >>> 17) | (x << 15)) ^ ((x >>> 19) | (x << 13)) ^ (x >>> 10);
        const s0 = ((y >>> 7) | (y << 25)) ^ ((y >>> 18) | (y << 14)) ^ (y >>> 3);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + SHA256_K[i] + W[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return ((H[0] >>> 0).toString(16).padStart(8, '0') + (H[1] >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
  }

  function normTtsHashKey(raw) {
    return String(raw || '')
      .normalize('NFC')
      .replace(/[✠✝*℣℟]/g, ' ')
      .replace(/—|–/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function extractElRawHashText(el) {
    if (!el) return '';
    const clone = el.cloneNode(true);
    clone.querySelectorAll('sup.ayat, .bd-read-from, .bd-src-tag').forEach((n) => n.remove());
    return normTtsHashKey(clone.textContent || '');
  }

  // ---------------- Trình đọc văn bản (TTS + Audio Hoài My — bên Rôma) ----------------
  const ROMA_PRAYER_LAY_CHA =
    'Lạy Cha chúng tôi ở trên trời, chúng tôi nguyện danh Cha cả sáng, nước Cha trị đến, vâng ý Cha dưới đất bằng trên trời vậy. ' +
    'Xin Cha cho chúng tôi rầy hằng ngày dùng đủ; và tha nợ chúng tôi, như chúng tôi cũng tha kẻ có nợ chúng tôi, lại chớ để chúng tôi sa chước cám dỗ, bèn chữa chúng tôi cho khỏi sự dữ. A-men.';
  const ROMA_PRAYER_KINH_MUNG =
    'Kính mừng Maria đầy ơn phúc, Đức Chúa Trời ở cùng Bà, Bà có phúc lạ hơn mọi người nữ, và Giê-su Con lòng Bà gồm phúc lạ. ' +
    'Thánh Maria Đức Mẹ Chúa Trời, cầu cho chúng tôi là kẻ có tội, khi nay và trong giờ lâm tử. A-men.';
  const ROMA_PRAYER_SANG_DANH =
    'Sáng danh Đức Chúa Cha, và Đức Chúa Con, và Đức Chúa Thánh Thần. ' +
    'Như đã có trước vô cùng, và bây giờ, và hằng có, và đời đời chẳng cùng. A-men.';
  const ROMA_THREE_PRAYERS = ROMA_PRAYER_LAY_CHA + ' ' + ROMA_PRAYER_KINH_MUNG + ' ' + ROMA_PRAYER_SANG_DANH;

  const ROMAN_ORD_VI = {
    I: 'thứ nhất', II: 'thứ hai', III: 'thứ ba', IV: 'thứ tư',
    V: 'thứ năm', VI: 'thứ sáu', VII: 'thứ bảy', VIII: 'thứ tám',
    IX: 'thứ chín', X: 'thứ mười', XI: 'thứ mười một', XII: 'thứ mười hai',
  };

  function cleanTtsText(raw) {
    let s = String(raw || '')
      .replace(/[✠✝*]/g, ' ')
      .replace(/[℣℟]\.\s*/g, '')
      .replace(/—|–/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
    // Chuyển số La Mã trong tiêu đề bài đọc / phiên canh / tiên tri sang số thứ tự tiếng Việt
    s = s.replace(/\b(Bài đọc|Bài tiên tri|Phiên canh thứ)\s+(XII|XI|IX|VIII|VII|VI|IV|III|II|I|V|X)\b/g, (_, prefix, rom) => {
      const ord = ROMAN_ORD_VI[rom] || rom;
      if (prefix.endsWith('thứ')) return 'Phiên canh ' + ord;
      return prefix + ' ' + ord;
    });
    // Chuẩn phát âm từ điển mở rộng (tải từ manifest.json) hoặc danh sách mặc định
    if (AUDIO_MANIFEST && AUDIO_MANIFEST.dict) {
      if (!AUDIO_MANIFEST._dictRules) {
        AUDIO_MANIFEST._dictRules = Object.entries(AUDIO_MANIFEST.dict)
          .sort((a, b) => b[0].length - a[0].length)
          .map(([k, v]) => {
            const escK = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return [new RegExp('(?:^|(?<=[^\\p{L}]))' + escK + '(?:$|(?=[^\\p{L}]))', k === 'Amen' ? 'gu' : 'giu'), v];
          });
      }
      AUDIO_MANIFEST._dictRules.forEach(([re, sub]) => { s = s.replace(re, sub); });
    } else {
      s = s
        .replace(/\bJêsu\b/gi, 'Giê-su')
        .replace(/\bJêrusalem\b/gi, 'Giê-ru-sa-lem')
        .replace(/\bJacobê\b/gi, 'Gia-cô-bê')
        .replace(/\bJoanne\b/gi, 'Giô-an-nê')
        .replace(/\bJuong\b/gi, 'Du-ông')
        .replace(/\bKirixitô\b/gi, 'Ki-ri-xi-tô')
        .replace(/\bKhirixitô\b/gi, 'Ki-ri-xi-tô')
        .replace(/\bÊvan\b/gi, 'Ê-van')
        .replace(/\bRoma\b/gi, 'Rô-ma')
        .replace(/\bMissa\b/gi, 'Mi-xa')
        .replace(/\bAmen\b/g, 'A-men');
    }
    return s;
  }

  function extractElSpeechText(el) {
    if (!el) return '';
    const clone = el.cloneNode(true);
    clone.querySelectorAll('sup.ayat, .bd-read-from, .bd-src-tag').forEach((n) => n.remove());
    return cleanTtsText(clone.textContent || '');
  }

  function splitSpeechSentences(text, maxLen) {
    const cap = maxLen || 170;
    const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return [];
    const rawParts = cleaned.split(/(?<=[.!?;:])\s+/);
    const out = [];
    rawParts.forEach((part) => {
      let p = part.trim();
      if (!p) return;
      while (p.length > cap) {
        let cut = p.lastIndexOf(',', cap);
        if (cut < 45) cut = p.lastIndexOf(' ', cap);
        if (cut < 25) cut = cap;
        out.push(p.slice(0, cut + 1).trim());
        p = p.slice(cut + 1).trim();
      }
      if (p) out.push(p);
    });
    return out;
  }

  function buildRomaSpeechBlocks(viewer) {
    const blocks = [];
    const man = AUDIO_MANIFEST;
    const mBase = (man && man.base) ? (AUDIO_BASE || man.base) : AUDIO_BASE;

    const pushAudioOrTts = (tracks, kindDir, rawForHash, fallbackTtsText) => {
      const k = normTtsHashKey(rawForHash);
      if (man && k) {
        const h12 = sha256Hex12(k);
        const dict = kindDir === 'cues' ? man.cues : man.r;
        if (dict && dict[h12]) {
          tracks.push({ kind: 'audio', url: mBase + kindDir + '/' + h12 + '.mp3' });
          return true;
        }
      }
      splitSpeechSentences(fallbackTtsText || cleanTtsText(rawForHash), 175).forEach((s) => {
        tracks.push({ kind: 'tts', text: s });
      });
      return false;
    };

    const pushCommon = (tracks, cname, fallbackText) => {
      if (man && man.common && man.common[cname]) {
        tracks.push({ kind: 'audio', url: mBase + 'common/' + cname + '.mp3' });
        return;
      }
      splitSpeechSentences(fallbackText, 175).forEach((s) => tracks.push({ kind: 'tts', text: s }));
    };

    const pushCue = (tracks, rawCue) => {
      const k = normTtsHashKey(rawCue);
      if (!k) return;
      if (man && man.cues) {
        const h1 = sha256Hex12(k);
        if (man.cues[h1]) {
          tracks.push({ kind: 'audio', url: mBase + 'cues/' + h1 + '.mp3' });
          return;
        }
        const stripped = normTtsHashKey(k.replace(/\s*\([^)]+\)\s*$/, '').replace(/\s*\(hoặc[^)]+\)/g, ''));
        const h2 = stripped ? sha256Hex12(stripped) : '';
        if (h2 && man.cues[h2]) {
          tracks.push({ kind: 'audio', url: mBase + 'cues/' + h2 + '.mp3' });
          return;
        }
      }
      splitSpeechSentences(cleanTtsText(rawCue) + '.', 175).forEach((s) => tracks.push({ kind: 'tts', text: s }));
    };

    const pushBlockTracks = (label, tracks, el) => {
      if (tracks.length) blocks.push({ label, chunks: tracks, el: el || null });
    };

    const cards = Array.from(viewer.querySelectorAll('.bd-day-card'));
    if (!cards.length) return blocks;

    cards.forEach((card) => {
      const dayTitleEl = card.querySelector('.bd-day-title');
      if (dayTitleEl) {
        const trk = [];
        pushCue(trk, dayTitleEl.textContent);
        pushBlockTracks('Ngày lễ', trk, dayTitleEl);
      }

      const hourSections = Array.from(card.querySelectorAll('.bd-hour')).filter((sec) => !sec.hidden);
      const containers = hourSections.length ? hourSections : [card];

      containers.forEach((sec) => {
        let hourName = '';
        let rawHourName = '';
        const headEl = sec.classList.contains('bd-hour') ? sec.querySelector('.bd-hour-head') : null;
        if (headEl) {
          rawHourName = headEl.textContent.trim();
          hourName = cleanTtsText(rawHourName);
          const trk = [];
          pushCue(trk, rawHourName);
          pushBlockTracks(hourName, trk, headEl);
        }
        const isMissa = /mi-xa|missa/i.test(hourName);

        const nodes = [];
        const walk = (root) => {
          Array.from(root.children).forEach((ch) => {
            if (ch.hidden) return;
            if (ch.classList.contains('bd-hour-head') || ch.classList.contains('bd-jumpbar') ||
                ch.classList.contains('bd-day-title') || ch.classList.contains('bd-day-meta') ||
                ch.classList.contains('bd-day-tag') || ch.classList.contains('bd-xref-head')) {
              return;
            }
            if (ch.classList.contains('bd-xref-box')) {
              const body = ch.querySelector('.bd-xref-body');
              if (body) walk(body);
              return;
            }
            if (ch.classList.contains('bd-nocturn') || ch.classList.contains('bd-subhead') || ch.classList.contains('bd-reading')) {
              nodes.push(ch);
              return;
            }
            walk(ch);
          });
        };
        walk(sec);

        const units = [];
        nodes.forEach((node) => {
          if (node.classList.contains('bd-nocturn') || node.classList.contains('bd-subhead')) {
            units.push({ type: 'marker', el: node, rawText: node.textContent.trim(), text: cleanTtsText(node.textContent) });
            return;
          }
          const rHeadEl = node.querySelector('.bd-read-head');
          const rawRHead = rHeadEl ? rHeadEl.textContent.trim() : '';
          const rHead = rHeadEl ? cleanTtsText(rawRHead) : '';
          if (!rHead && units.length && units[units.length - 1].type === 'reading') {
            units[units.length - 1].els.push(node);
          } else {
            units.push({ type: 'reading', head: rHead, rawHead: rawRHead, els: [node] });
          }
        });

        units.forEach((u) => {
          if (u.type === 'marker') {
            const trk = [];
            pushCue(trk, u.rawText);
            pushBlockTracks((hourName ? hourName + ' · ' : '') + u.text, trk, u.el);
            return;
          }
          const headLower = (u.head || '').toLowerCase();
          const isOratio = headLower.includes('lời nguyện') || headLower.includes('alia oratio') || headLower === 'kính nhớ';
          const hashParts = [];
          const speechParts = [];
          let commemRawTitle = '';
          let hasIntroSpeech = false;

          u.els.forEach((el, idx) => {
            const i2Els = Array.from(el.querySelectorAll('.bd-read-intro'));
            const citEl = el.querySelector('.bd-read-cit');
            const paraEls = Array.from(el.querySelectorAll('p.bd-para'));

            if (isOratio) {
              paraEls.forEach((p, pIdx) => {
                const rawPt = extractElRawHashText(p);
                const spPt = extractElSpeechText(p);
                if (!rawPt) return;
                if (headLower === 'kính nhớ' && idx === 0 && pIdx === 0) {
                  commemRawTitle = rawPt;
                  return;
                }
                hashParts.push(rawPt);
                speechParts.push(spPt);
              });
              return;
            }

            i2Els.forEach((ie) => {
              const rawIt = extractElRawHashText(ie);
              const spIt = cleanTtsText(ie.textContent);
              if (rawIt) {
                hashParts.push(rawIt);
                speechParts.push(spIt);
                hasIntroSpeech = true;
              }
            });
            if (citEl) {
              const rawCt = extractElRawHashText(citEl);
              const spCt = cleanTtsText(citEl.textContent);
              if (rawCt && !/\d+\s*,\s*\d+/.test(spCt)) {
                hashParts.push(rawCt);
                speechParts.push(spCt + '.');
              }
            }
            paraEls.forEach((p) => {
              const rawPt = extractElRawHashText(p);
              const spPt = extractElSpeechText(p);
              if (rawPt) {
                hashParts.push(rawPt);
                speechParts.push(spPt);
              }
            });
          });

          const rawHash = normTtsHashKey(hashParts.join(' '));
          const rawSpeech = speechParts.join(' ').replace(/\s+/g, ' ').trim();
          if (!rawHash && !commemRawTitle) return;

          const lbl = [hourName, u.head || (hasIntroSpeech ? 'Bài đọc' : '')].filter(Boolean).join(' · ');
          const trk = [];

          if (isOratio) {
            if (headLower === 'kính nhớ') {
              pushCommon(trk, 'kinh_nho', 'Kính nhớ.');
              if (commemRawTitle) pushCue(trk, commemRawTitle.replace(/[. ]+$/, ''));
            }
            pushCommon(trk, 'chung_ta_cau_nguyen', 'Chúng ta hãy cầu nguyện.');
            if (rawHash) {
              pushAudioOrTts(trk, 'r', rawHash, rawSpeech);
            }
            if (!/\ba-?men[.!]?\s*$/i.test(rawHash)) {
              pushCommon(trk, 'amen', 'A-men.');
            }
            pushBlockTracks(lbl, trk, u.els[0]);
          } else {
            if (u.rawHead) pushCue(trk, u.rawHead);
            pushAudioOrTts(trk, 'r', rawHash, rawSpeech);

            const isGospel = isMissa && (headLower.includes('phúc âm') || headLower.includes('chịu nạn'));
            const isEpistleOrMissaLesson = isMissa && !isGospel && (
              headLower.includes('bài thư') || headLower.includes('bài đọc') || headLower.includes('bài tiên tri')
            );
            if (isGospel) {
              pushCommon(trk, 'end_ev', 'Lạy Đức Chúa Ki-ri-xi-tô, ngợi khen Chúa.');
            } else if (isEpistleOrMissaLesson) {
              pushCommon(trk, 'end_ep', 'Cám đội ơn Chúa.');
            } else {
              pushCommon(trk, 'end_so', 'Song phần Người, Lạy Chúa, xin thương xót chúng tôi cùng. Cám đội ơn Chúa.');
            }
            pushCommon(trk, 'prayers_3', ROMA_THREE_PRAYERS);
            pushBlockTracks(lbl, trk, u.els[0]);
          }
        });
      });
    });

    return blocks;
  }

  const ttsAudioEl = (typeof Audio !== 'undefined' && RITE === 'roma') ? new Audio() : null;
  if (ttsAudioEl) ttsAudioEl.preload = 'auto';

  const ttsState = {
    blocks: [],
    blockIdx: 0,
    chunkIdx: 0,
    playing: false,
    paused: false,
    runId: 0,
    consecErrs: 0,
    consecFastEnds: 0,
    triedDefaultVoice: false,
    activeEl: null,
    activeUtterance: null,
  };

  function clearTtsHighlight() {
    if (ttsState.activeEl) {
      ttsState.activeEl.classList.remove('bd-tts-speaking');
      ttsState.activeEl = null;
    }
  }

  function highlightTtsEl(el) {
    if (ttsState.activeEl === el) return;
    clearTtsHighlight();
    if (el) {
      el.classList.add('bd-tts-speaking');
      ttsState.activeEl = el;
      const rect = el.getBoundingClientRect();
      if (rect.top < 70 || rect.bottom > window.innerHeight - 60) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  function updateTtsUi() {
    if (RITE !== 'roma') return;
    const playBtn = $('bd-tts-play');
    const bar = $('bd-tts-bar');
    const pauseBtn = $('bd-tts-pause');
    const status = $('bd-tts-status');
    const prevBtn = $('bd-tts-prev');
    const nextBtn = $('bd-tts-next');
    if (!playBtn || !bar) return;

    if (!ttsState.playing) {
      playBtn.classList.remove('active');
      playBtn.textContent = 'Đọc toàn bộ';
      bar.hidden = true;
      return;
    }
    playBtn.classList.add('active');
    playBtn.textContent = ttsState.paused ? 'Tiếp tục đọc' : 'Đang đọc…';
    bar.hidden = false;
    if (pauseBtn) pauseBtn.textContent = ttsState.paused ? 'Tiếp tục' : 'Tạm dừng';
    if (prevBtn) prevBtn.disabled = ttsState.blockIdx <= 0;
    if (nextBtn) nextBtn.disabled = ttsState.blockIdx >= ttsState.blocks.length - 1;
    const blk = ttsState.blocks[ttsState.blockIdx];
    if (status) {
      status.textContent = blk
        ? ('Đang đọc (' + (ttsState.blockIdx + 1) + '/' + ttsState.blocks.length + '): ' + blk.label)
        : '';
    }
  }

  function safeCancelSynth() {
    if (!('speechSynthesis' in window)) return false;
    const s = window.speechSynthesis;
    if (s.speaking || s.pending || s.paused) {
      try { s.cancel(); } catch (_) {}
      return true;
    }
    return false;
  }

  function stopTts() {
    ttsState.runId++;
    ttsState.playing = false;
    ttsState.paused = false;
    ttsState.activeUtterance = null;
    if (ttsAudioEl) {
      try {
        ttsAudioEl.onended = null;
        ttsAudioEl.onerror = null;
        ttsAudioEl.pause();
        ttsAudioEl.removeAttribute('src');
        ttsAudioEl.load();
      } catch (_) {}
    }
    safeCancelSynth();
    clearTtsHighlight();
    updateTtsUi();
  }

  function isViVoice(v) {
    return !!(v && (/^vi([-_]|$)/i.test(v.lang || '') || /viet/i.test(v.name || '')));
  }

  function pickViVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const sel = $('bd-tts-voice');
    if (sel && sel.value) {
      const match = voices.find((v) => v.voiceURI === sel.value || v.name === sel.value);
      if (match) return match;
    }
    const viVoices = voices.filter(isViVoice);
    if (!viVoices.length) return null;
    // Ưu tiên giọng nội bộ (localService) trên điện thoại để không bị lỗi mạng/im tiếng
    return viVoices.find((v) => v.localService) || viVoices[0];
  }

  function populateTtsVoices() {
    if (RITE !== 'roma' || !('speechSynthesis' in window)) return;
    const sel = $('bd-tts-voice');
    if (!sel) return;
    const voices = (window.speechSynthesis.getVoices() || []).filter(isViVoice);
    if (voices.length <= 1) {
      sel.hidden = true;
      return;
    }
    const prev = sel.value;
    sel.innerHTML = '';
    voices.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.voiceURI || v.name;
      opt.textContent = v.name.replace(/^Microsoft\s+/, '').replace(/\s*-\s*Vietnamese.*/i, '');
      sel.appendChild(opt);
    });
    if (prev && voices.some((v) => (v.voiceURI || v.name) === prev)) sel.value = prev;
    sel.hidden = false;
  }

  function haltTtsWithNotice(msg) {
    ttsState.paused = true;
    ttsState.activeUtterance = null;
    if (ttsAudioEl) {
      try { ttsAudioEl.pause(); } catch (_) {}
    }
    safeCancelSynth();
    if (ttsState.blocks.length) {
      ttsState.blockIdx = 0;
      ttsState.chunkIdx = 0;
      highlightTtsEl(ttsState.blocks[0].el);
    }
    updateTtsUi();
    const st = $('bd-tts-status');
    if (st) st.textContent = msg;
  }

  function advanceSpeechChunk(myRunId) {
    if (!ttsState.playing || myRunId !== ttsState.runId) return;
    const blk = ttsState.blocks[ttsState.blockIdx];
    if (!blk) {
      stopTts();
      return;
    }
    ttsState.chunkIdx++;
    if (ttsState.chunkIdx >= blk.chunks.length) {
      ttsState.blockIdx++;
      ttsState.chunkIdx = 0;
    }
    speakCurrentChunk(myRunId);
  }

  function speakCurrentChunk(myRunId) {
    if (!ttsState.playing || myRunId !== ttsState.runId) return;
    const blk = ttsState.blocks[ttsState.blockIdx];
    if (!blk) {
      stopTts();
      return;
    }
    highlightTtsEl(blk.el);
    updateTtsUi();

    const item = blk.chunks[ttsState.chunkIdx];
    if (!item) {
      advanceSpeechChunk(myRunId);
      return;
    }

    const rateEl = $('bd-tts-rate');
    const rate = rateEl ? parseFloat(rateEl.value) || 1.0 : 1.0;

    if (item.kind === 'audio' && ttsAudioEl) {
      safeCancelSynth();
      ttsAudioEl.onended = () => advanceSpeechChunk(myRunId);
      ttsAudioEl.onerror = () => {
        if (myRunId !== ttsState.runId || !ttsState.playing) return;
        advanceSpeechChunk(myRunId);
      };
      ttsAudioEl.src = item.url;
      ttsAudioEl.playbackRate = rate;
      const playPromise = ttsAudioEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (myRunId !== ttsState.runId || !ttsState.playing) return;
          if (err && err.name === 'AbortError') return;
          advanceSpeechChunk(myRunId);
        });
      }
      return;
    }

    if (ttsAudioEl && !ttsAudioEl.paused) {
      try { ttsAudioEl.pause(); } catch (_) {}
    }
    const text = item.text || String(item);
    const utt = new SpeechSynthesisUtterance(text);
    const v = ttsState.triedDefaultVoice ? null : pickViVoice();
    if (v) utt.voice = v;
    utt.lang = (v && v.lang) || 'vi-VN';
    utt.rate = rate;
    const startedAt = (window.performance ? performance.now() : Date.now());

    utt.onend = () => {
      if (myRunId !== ttsState.runId || !ttsState.playing) return;
      const elapsed = (window.performance ? performance.now() : Date.now()) - startedAt;
      ttsState.consecErrs = 0;
      if (text.length >= 10 && elapsed < 65) {
        ttsState.consecFastEnds = (ttsState.consecFastEnds || 0) + 1;
        if (v && !ttsState.triedDefaultVoice) {
          ttsState.triedDefaultVoice = true;
          speakCurrentChunk(myRunId);
          return;
        }
        if (ttsState.consecFastEnds >= 2) {
          haltTtsWithNotice('Chưa có tệp âm thanh cho ngày này và trình duyệt chưa phát được giọng đọc tự động.');
          return;
        }
      } else {
        ttsState.consecFastEnds = 0;
      }
      advanceSpeechChunk(myRunId);
    };
    utt.onerror = (ev) => {
      if (myRunId !== ttsState.runId || !ttsState.playing) return;
      const errCode = ev && ev.error ? ev.error : '';
      if (errCode === 'canceled' || errCode === 'interrupted' || ttsState.paused) return;
      ttsState.consecErrs = (ttsState.consecErrs || 0) + 1;
      if (v && !ttsState.triedDefaultVoice) {
        ttsState.triedDefaultVoice = true;
        speakCurrentChunk(myRunId);
        return;
      }
      if (ttsState.consecErrs >= 2) {
        haltTtsWithNotice(
          'Chưa có tệp âm thanh cho ngày này và trình duyệt chưa phát được giọng đọc tự động' +
          (errCode ? ' (' + errCode + ')' : '') + '.'
        );
        return;
      }
      advanceSpeechChunk(myRunId);
    };

    ttsState.activeUtterance = utt;
    window.speechSynthesis.speak(utt);
  }

  function jumpTtsTo(targetBlock, targetChunk) {
    const myRunId = ++ttsState.runId;
    if (ttsAudioEl) {
      try { ttsAudioEl.pause(); } catch (_) {}
    }
    const canceled = safeCancelSynth();
    ttsState.paused = false;
    ttsState.consecErrs = 0;
    ttsState.consecFastEnds = 0;
    ttsState.blockIdx = Math.max(0, Math.min(targetBlock, ttsState.blocks.length - 1));
    ttsState.chunkIdx = targetChunk || 0;
    if (canceled) {
      setTimeout(() => speakCurrentChunk(myRunId), 60);
    } else {
      speakCurrentChunk(myRunId);
    }
  }

  function pauseOrResumeTts() {
    if (!ttsState.playing) return;
    const blk = ttsState.blocks[ttsState.blockIdx];
    const curItem = blk && blk.chunks[ttsState.chunkIdx];
    if (ttsState.paused) {
      ttsState.paused = false;
      ttsState.consecErrs = 0;
      ttsState.consecFastEnds = 0;
      if (curItem && curItem.kind === 'audio' && ttsAudioEl && ttsAudioEl.src) {
        updateTtsUi();
        const rateEl = $('bd-tts-rate');
        ttsAudioEl.playbackRate = rateEl ? parseFloat(rateEl.value) || 1.0 : 1.0;
        ttsAudioEl.play().catch(() => {});
        return;
      }
      const myRunId = ++ttsState.runId;
      speakCurrentChunk(myRunId);
    } else {
      ttsState.paused = true;
      if (curItem && curItem.kind === 'audio' && ttsAudioEl) {
        try { ttsAudioEl.pause(); } catch (_) {}
        updateTtsUi();
        return;
      }
      ttsState.runId++;
      ttsState.activeUtterance = null;
      safeCancelSynth();
      updateTtsUi();
    }
  }

  function startRomaTts(fromBlockIdx) {
    if (!('speechSynthesis' in window)) {
      alert('Trình duyệt của bạn chưa hỗ trợ đọc văn bản tự động (Web Speech API).');
      return;
    }
    const viewer = $('bd-viewer');
    const blocks = buildRomaSpeechBlocks(viewer);
    if (!blocks.length) return;
    const wasActive = ttsState.playing;
    const canceled = safeCancelSynth();
    ttsState.runId++;
    ttsState.blocks = blocks;
    ttsState.blockIdx = Math.max(0, Math.min(fromBlockIdx || 0, blocks.length - 1));
    ttsState.chunkIdx = 0;
    ttsState.consecErrs = 0;
    ttsState.consecFastEnds = 0;
    ttsState.triedDefaultVoice = false;
    ttsState.playing = true;
    ttsState.paused = false;
    const myRunId = ttsState.runId;
    if (wasActive && canceled) {
      setTimeout(() => speakCurrentChunk(myRunId), 60);
    } else {
      speakCurrentChunk(myRunId);
    }
  }

  function initRomaTts() {
    if (RITE !== 'roma') return;
    const playBtn = $('bd-tts-play');
    if (!playBtn) return;

    populateTtsVoices();
    if ('speechSynthesis' in window && typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
      window.speechSynthesis.onvoiceschanged = populateTtsVoices;
    }

    playBtn.addEventListener('click', () => {
      if (!ttsState.playing) {
        startRomaTts(0);
      } else {
        pauseOrResumeTts();
      }
    });

    $('bd-tts-pause').addEventListener('click', pauseOrResumeTts);

    $('bd-tts-prev').addEventListener('click', () => {
      if (!ttsState.playing || ttsState.blockIdx <= 0) return;
      jumpTtsTo(ttsState.blockIdx - 1, 0);
    });

    $('bd-tts-next').addEventListener('click', () => {
      if (!ttsState.playing || ttsState.blockIdx >= ttsState.blocks.length - 1) return;
      jumpTtsTo(ttsState.blockIdx + 1, 0);
    });

    $('bd-tts-stop').addEventListener('click', stopTts);

    $('bd-tts-rate').addEventListener('change', () => {
      if (!ttsState.playing) return;
      const blk = ttsState.blocks[ttsState.blockIdx];
      const curItem = blk && blk.chunks[ttsState.chunkIdx];
      if (curItem && curItem.kind === 'audio' && ttsAudioEl) {
        const rateEl = $('bd-tts-rate');
        ttsAudioEl.playbackRate = rateEl ? parseFloat(rateEl.value) || 1.0 : 1.0;
        return;
      }
      jumpTtsTo(ttsState.blockIdx, ttsState.chunkIdx);
    });

    $('bd-tts-voice').addEventListener('change', () => {
      if (!ttsState.playing) return;
      ttsState.triedDefaultVoice = false;
      jumpTtsTo(ttsState.blockIdx, ttsState.chunkIdx);
    });

    window.addEventListener('beforeunload', stopTts);
  }

  // ---------------- Điều khiển giao diện ----------------
  async function showSingleDay(dayId, badge, scrollToViewer, fallbackMassDayId, martDayId) {
    if (RITE === 'roma') stopTts();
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
    if (RITE === 'roma') stopTts();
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
      const plan = computeByzPlan(date, INDEX.cal, byzCal);
      const calName = byzCal === 'greco' ? 'Lịch Grêcô' : 'Lịch Russô (chậm 13 ngày)';
      infoBox.textContent =
        fmtViDate(date) + ' · ' + calName +
        ' · Lịch Các Thánh: ' + plan.fixedDate.getDate() + '/' + (plan.fixedDate.getMonth() + 1) +
        ' · Phục Sinh: ' + plan.pascha.getDate() + '/' + (plan.pascha.getMonth() + 1) + '/' + plan.pascha.getFullYear();

      const rawRefs = [];
      const addRaw = (id, tag, onlyRole) => {
        if (id && !rawRefs.some((x) => x.id === id && (x.onlyRole || '') === (onlyRole || ''))) {
          rawRefs.push({ id, tag, onlyRole: onlyRole || '' });
        }
      };
      plan.triodionIds.forEach((id) => addRaw(id, 'Triodion'));
      addRaw(plan.pentId, 'Pentecostarion');
      addRaw(plan.specialFixedId, 'Lễ Di động');
      addRaw(plan.royalHoursId, 'Giờ Vương Giả');
      addRaw(plan.eothinaId, 'Evang Kinh Sáng');
      if (plan.apId && plan.apId === plan.evId) {
        addRaw(plan.apId, 'Bài đọc Chu kỳ');
      } else {
        addRaw(plan.apId, 'Tông Đồ Thư', 'ap');
        addRaw(plan.evId, 'Evang Chu kỳ', 'ev');
      }
      plan.fixedMenaionIds.forEach((id) => addRaw(id, 'Menaion'));

      pillsBox.innerHTML = '';
      pillsBox.hidden = rawRefs.length === 0;
      const combBtn = document.createElement('button');
      combBtn.type = 'button';
      combBtn.className = 'bd-btn bd-btn-sm active';
      combBtn.textContent = 'Phụng vụ hôm nay';
      combBtn.hidden = true;
      combBtn.addEventListener('click', () => {
        combBtn.hidden = true;
        renderByzCombinedToday(plan, rawRefs, combBtn);
      });
      pillsBox.appendChild(combBtn);

      if (rawRefs.length) {
        const fold = document.createElement('details');
        fold.className = 'bd-comp-fold';
        const sum = document.createElement('summary');
        sum.textContent = 'Xem riêng từng phần theo Typikon (' + rawRefs.length + ')';
        fold.appendChild(sum);
        const innerPills = document.createElement('div');
        innerPills.className = 'bd-pills bd-pills-inner';
        rawRefs.forEach((sl) => {
          const meta = dayLookup.get(sl.id);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'bd-btn bd-btn-sm';
          const rawSub = meta ? meta.t.replace(/^Ngày \d+ Tháng [^—]+—\s*/, '') : '';
          const fullLbl = sl.tag + (rawSub ? ': ' + rawSub : '');
          btn.title = fullLbl;
          btn.textContent = fullLbl.length > 34 ? fullLbl.slice(0, 33) + '…' : fullLbl;
          btn.addEventListener('click', () => {
            combBtn.hidden = false;
            combBtn.textContent = '‹ Về Phụng vụ hôm nay';
            renderByzSlots([sl], '', sl.id, btn);
          });
          innerPills.appendChild(btn);
        });
        fold.appendChild(innerPills);
        pillsBox.appendChild(fold);
      }

      await renderByzCombinedToday(plan, rawRefs, combBtn);
    }
  }

  async function renderByzCombinedToday(plan, rawRefs, activeBtn) {
    const pillsBox = $('bd-today-pills');
    pillsBox.querySelectorAll('.bd-btn').forEach((b) => b.classList.remove('active'));
    if (activeBtn) {
      activeBtn.classList.add('active');
      activeBtn.hidden = true;
    }

    const viewer = $('bd-viewer');
    if (!rawRefs.length) {
      viewer.innerHTML = '<p class="bd-empty">Không có mục bài đọc cho ngày này.</p>';
      return;
    }
    viewer.innerHTML = '<p class="bd-empty">Đang nạp bài đọc…</p>';
    try {
      const loaded = new Map();
      const entries = await Promise.all(rawRefs.map((sl) => fetchJson('d/' + encodeURIComponent(sl.id) + '.json').then((d) => [sl.id, d])));
      entries.forEach(([id, d]) => loaded.set(id, d));

      const comb = buildCombinedByzDay(plan, loaded);
      let html = '';

      html += '<article class="bd-day-card">';
      html += '<h2 class="bd-day-title">' + esc(comb.title) + '</h2>';
      if (comb.rank) html += '<p class="bd-day-meta">' + esc(comb.rank) + '</p>';
      if (comb.commem) {
        html += '<details class="bd-commem-fold"><summary>Cũng kính nhớ trong ngày…</summary><div class="bd-commem">' + comb.commem + '</div></details>';
      }

      if (comb.hours.length > 1) {
        html += '<div class="bd-jumpbar">';
        html += '<button type="button" class="bd-btn bd-btn-sm active" data-hour-filter="all">Tất cả</button>';
        comb.hours.forEach((hr, idx) => {
          const hid = 'byz-hr-' + idx;
          html += '<button type="button" class="bd-btn bd-btn-sm" data-hour-filter="' + esc(hid) + '">' + esc(hr.title) + '</button>';
        });
        html += '</div>';
      }

      comb.hours.forEach((hr, idx) => {
        const hid = 'byz-hr-' + idx;
        html += '<section class="bd-hour" id="' + esc(hid) + '">';
        html += '<div class="bd-hour-head">' + esc(hr.title) + '</div>';
        hr.items.forEach((it) => {
          if ('x' in it) html += renderReadingHtml(it);
          else if (it.com) html += renderXrefBox('Bài đọc', it.com.t, it.com.l, '', '');
          else if (it.ref) html += renderXrefBox(it.ref.h, it.ref.c, it.ref.l, it.ref.l, it.ref.h);
          else if (it.n) html += '<p class="bd-note">' + esc(it.n) + '</p>';
        });
        html += '</section>';
      });

      html += '</article>';
      viewer.innerHTML = html;
      await autoResolveXrefs(viewer, new Set(), 0);
    } catch (err) {
      viewer.innerHTML = '<p class="bd-empty" style="color:#A52A2A">Không tải được bài đọc: ' + esc(err.message) + '</p>';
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
      const days = await Promise.all(
        slots.map((sl) =>
          fetchJson('d/' + encodeURIComponent(sl.id) + '.json').then((d) => {
            if (!sl.onlyRole) return { d, tag: sl.tag };
            const filtered = (d.it || []).filter((it) => it.s === sl.onlyRole);
            const roleNote = sl.onlyRole === 'ap'
              ? 'Chỉ trích phần Tông Đồ Thư theo Bước Nhảy Luca.'
              : 'Chỉ trích phần Evang theo Bước Nhảy Luca.';
            return {
              d: Object.assign({}, d, { it: filtered.length ? filtered : d.it, r: (d.r ? d.r + ' · ' : '') + roleNote }),
              tag: sl.tag,
            };
          })
        )
      );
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
      if (RITE === 'roma') stopTts();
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
    initRomaTts();

    if (RITE === 'byz') {
      const gBtn = $('bd-cal-greco');
      const rBtn = $('bd-cal-russo');
      const syncCalButtons = (m) => {
        gBtn.classList.toggle('active', m === 'greco');
        rBtn.classList.toggle('active', m === 'russo');
      };
      syncCalButtons(byzCal);
      const setCal = (m) => {
        byzCal = m;
        syncCalButtons(m);
        renderToday();
      };
      gBtn.addEventListener('click', () => setCal('greco'));
      rBtn.addEventListener('click', () => setCal('russo'));
    }

    try {
      const [idxData, expData, audMan] = await Promise.all([
        fetchJson('index.json'),
        RITE === 'byz' ? fetchJson('expanded.json').catch(() => null) : Promise.resolve(null),
        RITE === 'roma' ? fetch(AUDIO_BASE + 'manifest.json', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null),
      ]);
      INDEX = idxData;
      EXPANDED = expData;
      AUDIO_MANIFEST = audMan;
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
