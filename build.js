#!/usr/bin/env node
/**
 * PChome 1212 年終盛典 EDM 產生器
 *
 * 用法：
 *   node build.js              → 產生今天的 EDM
 *   node build.js 2026-12-05   → 產生指定日期的 EDM
 *
 * 輸出：dist/edm-YYYYMMDD.html（可直接貼進電子豹的 HTML 編輯器）
 *
 * 資料來源（皆為 24h 活動頁本身讀取的公開資料）：
 *   1. 活動版位資料  https://shopping.pchome.com.tw/cdn/activity/campaign/<活動代碼>/data
 *   2. 商品 API      https://ecapi-cdn.pchome.com.tw/ecshop/prodapi/v2/prod   （目前未用到，版位資料已含價格）
 */

const fs = require('fs');
const path = require('path');

/* ------------------------------------------------------------------ */
/* 設定：換檔期時通常只需要改這一段                                      */
/* ------------------------------------------------------------------ */
const CONFIG = {
  campaignId: 'C743215141', // 1212 年終盛典
  campaignUrl: 'https://24h.pchome.com.tw/activity/1212',
  heroImage: 'https://24h.pchome.com.tw/sites/assets/share-images/festival/2026-12-1212.jpg',
  logoImage: 'https://static.newsleopard.com/40289dd39f422f18019f59a22fef10c2/2026-10-07-06-45-MB5bw51U',
  // 活動頁版位對應到 EDM 區塊。
  // 內容版位的編號每天會換（例如每日主題 12/01 是 B105、12/04 變 B108），
  // 但前面的「標題版位」編號固定，所以這裡填標題版位，程式會取緊接在它後面的內容版位。
  blocks: {
    nav: '144', // 分類選單（3C、電競…）——這個本身就是內容，直接讀
    daily: '98', // 檔期預告98 → 每日主題日（12/01 谷歌超品日…）
    superDeal: '41', // 超級攻略41 → 超級優惠橫幅（P幣/Hami/銀行）
    todayBanner: '219', // 超品品類219 → 今日主打大圖
    coupons: '230', // 折價券AD230 → 天天夜殺券等券圖
    bonus: '86', // 加碼必看86 → 天天加碼 / P 幣加碼
    godCoupons: ['716', '727'], // 必搶神券(上)716、(下)727 → 文字券
    heroProducts: '749', // 耶誕首選749 → 大卡商品
    gridProducts: '738', // 尾牙早販738 → 三欄商品
    gridProducts2: '760', // 團圓送禮760 → 三欄商品
  },
  titles: {
    heroProducts: '耶誕首選',
    gridProducts: '尾牙早販',
    gridProducts2: '團圓送禮',
  },
  navCount: 6,
  heroProductCount: 2,
  gridProductCount: 6,
};

/* 1212 配色 */
const C = {
  page: '#ffffff',
  bg: '#0b1222', // 深藏青
  panel: '#121b30',
  panel2: '#18223a',
  line: '#2b3654',
  gold: '#e6c27a',
  goldLight: '#f7e4b5',
  goldDark: '#a87b3c',
  wine: '#9e0f1e',
  wineDark: '#6e0a15',
  red: '#c8102e',
  text: '#ffffff',
  muted: '#aab3c8',
  ink: '#1c1c1c',
};
const GOLD_GRAD = `linear-gradient(180deg,${C.goldLight} 0%,${C.gold} 55%,${C.goldDark} 100%)`;
const WINE_GRAD = `linear-gradient(180deg,#c21a2c 0%,${C.wine} 60%,${C.wineDark} 100%)`;

/* ------------------------------------------------------------------ */
/* 資料抓取與整理                                                        */
/* ------------------------------------------------------------------ */
async function fetchCampaign(id) {
  const url = `https://shopping.pchome.com.tw/cdn/activity/campaign/${id}/data?v=${Date.now()}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`活動資料讀取失敗 ${res.status}: ${url}`);
  const text = await res.text();
  // 檔案格式為 `var IndexBlock = [...]; var AutoReloadBlock = [...];`，只取 JSON，不執行
  const start = text.indexOf('[');
  const end = text.indexOf('];', start);
  if (start < 0 || end < 0) throw new Error('活動資料格式不符');
  return JSON.parse(text.slice(start, end + 1));
}

function parseTime(s) {
  if (!s) return null;
  const [d, t = '00:00:00'] = s.split(' ');
  return new Date(`${d.replace(/\//g, '-')}T${t}+08:00`);
}

/** 版位第一個節點記錄上架期間；回傳該版位在 when 時是否有效 */
function isActive(block, when) {
  const dur = block?.Nodes?.[0]?.ExtraData?.Duration;
  const s = parseTime(dur?.StartTime);
  const e = parseTime(dur?.EndTime);
  if (s && when < s) return false;
  if (e && when > e) return false;
  return true;
}

const clean = (v) => (v && v !== '-' ? String(v).trim() : '');

function imgUrl(src) {
  if (!src) return '';
  let u = src.startsWith('//') ? 'https:' + src : src;
  // 同活動頁的改寫規則：fs-[a-f].ecimg.tw/img/ → img.pchome.com.tw/fs/img/
  return u.replace(/^https:\/\/fs-[a-f]\.ecimg\.tw\/img\//, 'https://img.pchome.com.tw/fs/img/');
}

function linkUrl(u) {
  u = clean(u);
  if (!u || u === '#nolink') return CONFIG.campaignUrl;
  if (u.startsWith('#')) return CONFIG.campaignUrl + u;
  if (u.startsWith('?')) return CONFIG.campaignUrl + u;
  if (u.startsWith('//')) return 'https:' + u;
  if (u.startsWith('/')) return 'https://24h.pchome.com.tw' + u;
  return u;
}

function nodes(block) {
  return (block?.Nodes || []).slice(1); // 第 1 個節點是期間設定
}

function imageItems(block) {
  return nodes(block)
    .filter((n) => n.Img?.Src)
    .map((n) => {
      const t = clean(n.Link.Text);
      const cls = /\bcol-/.test(t) ? t : ''; // 活動頁用 bootstrap class 標示版面（col-12 整列 / col-6 半列）
      return { img: imgUrl(n.Img.Src), url: linkUrl(n.Link.Url), alt: cls ? '' : t || clean(n.Img.Title), cls };
    });
}

function productItems(block) {
  return nodes(block)
    .filter((n) => n.Img?.Src && clean(n.Link.Text))
    .map((n) => {
      const L = n.Link;
      return {
        name: clean(L.Text),
        price: Number(clean(L.Text1)) || null,
        tag: clean(L.Text2),
        orig: Number(clean(L.Text3)) || null,
        id: clean(L.Text4),
        url: linkUrl(L.Url),
        img: imgUrl(n.Img.Src),
      };
    });
}

/* ------------------------------------------------------------------ */
/* HTML 元件（表格排版 + inline style，相容各家信箱）                      */
/* ------------------------------------------------------------------ */
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n) => '$' + Number(n).toLocaleString('en-US');
const FONT = `'PingFang TC','Microsoft JhengHei','Noto Sans TC','Helvetica Neue',Arial,sans-serif`;

function sectionTitle(title, sub) {
  return `<div style="text-align:center;margin:0 0 14px 0">
<span style="display:inline-block;background-color:${C.wine};background-image:${WINE_GRAD};color:${C.goldLight};font-size:22px;font-weight:900;letter-spacing:3px;padding:8px 28px;border:2px solid ${C.gold};border-radius:30px">${esc(title)}</span>
${sub ? `<div style="color:${C.gold};font-size:11px;font-weight:700;letter-spacing:2px;margin-top:7px">${esc(sub)}</div>` : ''}
</div>`;
}

function row(inner, { bg = C.bg, pad = '18px 12px 10px 12px' } = {}) {
  return `<tr><td bgcolor="${bg}" style="background-color:${bg};padding:${pad}">${inner}</td></tr>\n`;
}

function bigCard(p) {
  const strike = p.orig && p.orig > p.price ? `<div style="color:#999999;font-size:12px;text-decoration:line-through">${money(p.orig)}</div>` : `<div style="font-size:12px">&nbsp;</div>`;
  return `<table border="0" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="background-color:#ffffff;border:3px solid ${C.gold};border-radius:10px;table-layout:fixed"><tr><td align="center" style="padding:12px">
${p.tag ? `<div style="display:inline-block;background-color:${C.wine};color:#ffffff;font-size:12px;font-weight:800;padding:3px 9px;border-radius:4px;margin-bottom:8px">${esc(p.tag)}</div>` : ''}
<a href="${esc(p.url)}" target="_blank"><img src="${esc(p.img)}" alt="${esc(p.name)}" width="200" style="display:block;margin:0 auto;width:200px;max-width:100%;height:auto;border:0"></a>
<div style="color:${C.ink};font-size:14px;font-weight:700;margin:8px 0 4px 0;height:38px;overflow:hidden;line-height:1.35">${esc(p.name)}</div>
${strike}
<div style="color:${C.red};font-size:26px;font-weight:900;line-height:1.1;margin-bottom:10px">${money(p.price)}</div>
<a href="${esc(p.url)}" target="_blank" style="display:block;background-color:${C.bg};color:${C.gold};font-size:15px;font-weight:900;text-decoration:none;padding:9px 0;border-radius:4px">立即搶購 &gt;</a>
</td></tr></table>`;
}

function smallCard(p) {
  const strike = p.orig && p.orig > p.price ? `<div style="color:#999999;font-size:11px;text-decoration:line-through">${money(p.orig)}</div>` : `<div style="font-size:11px">&nbsp;</div>`;
  return `<div class="grid-item" style="display:inline-block;width:33.33%;vertical-align:top;font-size:14px"><div style="padding:5px">
<table border="0" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="background-color:#ffffff;border:2px solid ${C.gold};border-radius:6px;text-align:center;table-layout:fixed"><tr><td style="padding:10px">
${p.tag ? `<div style="font-size:11px;font-weight:800;color:#ffffff;background-color:${C.wine};display:inline-block;padding:2px 6px;border-radius:3px;margin-bottom:6px;max-width:100%;white-space:nowrap;overflow:hidden">${esc(p.tag)}</div>` : ''}
<a href="${esc(p.url)}" target="_blank"><img src="${esc(p.img)}" alt="${esc(p.name)}" width="140" height="140" style="max-width:100%;height:auto;border:0"></a>
<div style="font-size:13px;color:${C.ink};margin:6px 0;height:34px;overflow:hidden;line-height:1.3">${esc(p.name)}</div>
<div style="color:${C.red};font-size:18px;font-weight:900">${money(p.price)}</div>
${strike}
<a href="${esc(p.url)}" target="_blank" style="display:block;background-color:${C.bg};color:${C.gold};font-size:13px;font-weight:800;text-decoration:none;padding:6px 0;border-radius:4px;margin-top:6px">去搶購</a>
</td></tr></table></div></div>`;
}

function productGrid(title, items, moreUrl) {
  if (!items.length) return '';
  const head = `<table border="0" width="100%" cellspacing="0" cellpadding="0"><tr>
<td align="left" style="font-size:20px;font-weight:900;color:${C.bg}"><span style="display:inline-block;background-color:${C.gold};background-image:${GOLD_GRAD};padding:5px 14px;border-left:6px solid ${C.wine}">${esc(title)}</span></td>
<td align="right" style="font-size:13px;font-weight:800"><a href="${esc(moreUrl)}" target="_blank" style="color:${C.gold};text-decoration:none">看更多 &gt;</a></td>
</tr></table>`;
  return (
    row(head, { bg: C.panel, pad: '24px 19px 10px 19px' }) +
    `<tr><td bgcolor="${C.panel}" align="center" style="background-color:${C.panel};padding:0 14px 8px 14px;text-align:center;font-size:0">${items.map(smallCard).join('')}</td></tr>\n`
  );
}

function imageGrid(items, cols = 2) {
  // 寬圖獨佔一列，其他兩兩一列（寬圖判斷：活動頁的 col-12 標記，沒有標記時看寬高比 > 2.2）
  const rows = [];
  let buf = [];
  for (const it of items) {
    if (it.wide) {
      if (buf.length) rows.push(buf), (buf = []);
      rows.push([it]);
    } else {
      buf.push(it);
      if (buf.length === cols) rows.push(buf), (buf = []);
    }
  }
  if (buf.length) rows.push(buf);
  return rows
    .map((r) => {
      const w = Math.floor(100 / r.length);
      const cells = r
        .map(
          (it) => `<td class="${r.length > 1 ? 'stack' : ''}" width="${w}%" valign="top" style="padding:5px"><a href="${esc(it.url)}" target="_blank" style="text-decoration:none;display:block"><img src="${esc(it.img)}" alt="${esc(it.alt)}" width="${r.length > 1 ? 270 : 556}" style="display:block;width:100%;height:auto;border:0;border-radius:6px"></a></td>`
        )
        .join('');
      return `<table border="0" width="100%" cellspacing="0" cellpadding="0"><tr>${cells}</tr></table>`;
    })
    .join('\n');
}

function couponTicket(c) {
  return `<table border="0" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 8px 0;border-collapse:separate"><tr>
<td width="88" align="center" bgcolor="${C.wine}" style="background-color:${C.wine};background-image:${WINE_GRAD};color:${C.goldLight};font-size:15px;font-weight:900;line-height:1.3;padding:12px 6px;border-radius:8px 0 0 8px;border-right:2px dashed ${C.gold}">${c.label}</td>
<td bgcolor="#ffffff" style="background-color:#ffffff;padding:10px 14px">
<div style="color:${C.ink};font-size:15px;font-weight:800;line-height:1.4">${esc(c.desc)}</div>
<div style="color:#888888;font-size:11px;margin-top:3px">券號 ${esc(c.code)}・限量用完為止</div>
</td>
<td width="74" align="center" bgcolor="#ffffff" style="background-color:#ffffff;padding:0 10px 0 0;border-radius:0 8px 8px 0"><a href="${esc(c.url)}" target="_blank" style="display:inline-block;background-color:${C.bg};color:${C.gold};font-size:13px;font-weight:900;text-decoration:none;padding:7px 10px;border-radius:4px;white-space:nowrap">領券</a></td>
</tr></table>`;
}

/* ------------------------------------------------------------------ */
/* 組裝                                                                */
/* ------------------------------------------------------------------ */
async function imageSize(url) {
  // 只讀前 64KB 判斷 PNG / JPEG 尺寸，用來決定寬圖要不要獨佔一列
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-65535' } });
    const b = Buffer.from(await res.arrayBuffer());
    if (b.slice(1, 4).toString() === 'PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) break;
      const m = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xc3) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  } catch (_) {}
  return null;
}

async function markWide(items) {
  await Promise.all(
    items.map(async (it) => {
      if (it.cls) {
        // 照活動頁手機版排法：col-12 佔整列、col-6 半列
        it.wide = /\bcol-12\b/.test(it.cls);
        return;
      }
      const s = await imageSize(it.img);
      it.wide = !!(s && s.w / s.h > 2.2);
    })
  );
  return items;
}

async function build(dateStr) {
  const when = dateStr ? new Date(`${dateStr}T12:00:00+08:00`) : new Date();
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(when); // 2026-12-01
  const [, mm, dd] = ymd.split('-');
  const md = `${mm}/${dd}`;

  const data = await fetchCampaign(CONFIG.campaignId);
  const byId = Object.fromEntries(data.map((b) => [b.BlockId, b]));
  const warnings = [];
  /** 由標題版位找到緊接在後面的內容版位 */
  const contentOf = (titleId) => {
    const i = data.findIndex((b) => b.BlockId === titleId);
    if (i < 0 || !data[i + 1]) {
      warnings.push(`找不到標題版位 B${titleId}，活動頁版面可能改了`);
      return null;
    }
    return data[i + 1];
  };
  const get = (titleId) => {
    const b = contentOf(titleId);
    if (!b) return null;
    if (!isActive(b, when)) {
      console.warn(`  · 版位 B${b.BlockId}（標題 B${titleId}）在 ${ymd} 不在上架期間，略過`);
      return null;
    }
    return b;
  };
  const B = CONFIG.blocks;

  // 每日主題
  const dailyNodes = nodes(contentOf(B.daily)).filter((n) => clean(n.Link.Text));
  const today = dailyNodes.find((n) => clean(n.Link.Text1) === md);
  const daily = today ? { offer: clean(today.Link.Text), theme: clean(today.Link.Text2), url: linkUrl(today.Link.Url) } : null;
  if (!daily) warnings.push(`B${B.daily} 找不到 ${md} 的每日主題`);

  // 分類選單
  const nav = nodes(byId[B.nav])
    .filter((n) => clean(n.Link.Text) && n.Link.Url)
    .slice(0, CONFIG.navCount)
    .map((n) => ({ text: clean(n.Link.Text), url: linkUrl(n.Link.Url) }));

  const superDeal = imageItems(get(B.superDeal))[0];
  const todayBanner = imageItems(get(B.todayBanner))[0];
  const promoImgs = await markWide([...imageItems(get(B.coupons)), ...imageItems(get(B.bonus))]);

  const godCoupons = B.godCoupons
    .flatMap((id) => nodes(get(id)))
    .filter((n) => clean(n.Link.Text))
    .map((n) => ({
      desc: clean(n.Link.Text),
      code: clean(n.Link.Text1),
      label: clean(n.Link.Text2).replace(/<br\s*\/?>/gi, '<br>') || '神券',
      url: CONFIG.campaignUrl + '#coupon',
    }));

  const heroProducts = productItems(get(B.heroProducts)).slice(0, CONFIG.heroProductCount);
  const grid1 = productItems(get(B.gridProducts)).slice(0, CONFIG.gridProductCount);
  const grid2 = productItems(get(B.gridProducts2)).slice(0, CONFIG.gridProductCount);

  const preheader = [
    daily && `${md} ${daily.theme} ${daily.offer}`,
    '1212年終盛典全場22折起',
    '領神券狂折1212',
    '指定滿$12送12%',
  ]
    .filter(Boolean)
    .join('｜');
  const subject = `【1212年終盛典】${daily ? `${md} ${daily.theme}｜${daily.offer}` : '領券狂折1212'}，全場22折起`;

  let rows = '';

  // 頁首 Logo
  rows += `<tr><td bgcolor="${C.wine}" align="center" style="background-color:${C.wine};background-image:${WINE_GRAD};padding:10px 20px;border-bottom:2px solid ${C.gold}"><a href="${CONFIG.campaignUrl}" target="_blank"><img src="${CONFIG.logoImage}" alt="PChome 24h購物" width="150" style="display:block;margin:0 auto;width:150px;height:auto;border:0"></a></td></tr>\n`;

  // 主視覺
  rows += `<tr><td style="padding:0;line-height:0;font-size:0" bgcolor="${C.bg}"><a href="${CONFIG.campaignUrl}" target="_blank"><img src="${CONFIG.heroImage}" alt="1212年終盛典 領券狂折1212" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0"></a></td></tr>\n`;

  // 今日主題標語
  if (daily) {
    rows += `<tr><td align="center" bgcolor="${C.wine}" style="background-color:${C.wine};background-image:${WINE_GRAD};padding:11px 16px;border-top:2px solid ${C.gold};border-bottom:2px solid ${C.gold}"><a href="${esc(daily.url)}" target="_blank" style="color:${C.goldLight};text-decoration:none;font-size:17px;font-weight:900;letter-spacing:1px">${esc(md)} ${esc(daily.theme)}｜${esc(daily.offer)} &gt;</a></td></tr>\n`;
  }

  // 分類快捷
  if (nav.length) {
    rows += row(
      nav
        .map(
          (n) =>
            `<a href="${esc(n.url)}" target="_blank" style="text-decoration:none"><span class="chip" style="display:inline-block;background-color:${C.panel2};color:${C.goldLight};border:1px solid ${C.gold};font-size:14px;font-weight:800;padding:6px 14px;margin:4px 3px;border-radius:20px">${esc(n.text)}</span></a>`
        )
        .join(''),
      { pad: '14px 12px 6px 12px' }
    ).replace('<td ', '<td align="center" ');
  }

  // 超級優惠橫幅
  if (superDeal) {
    rows += row(`<a href="${esc(superDeal.url)}" target="_blank"><img src="${esc(superDeal.img)}" alt="超級優惠 P幣加碼 Hami加碼 銀行回饋" width="576" style="display:block;width:100%;height:auto;border:0"></a>`, { pad: '8px 12px 6px 12px' });
  }

  // 今日主打
  if (todayBanner) {
    rows += row(sectionTitle('今日主打', `${md} ONE DAY ONLY`) + `<a href="${esc(todayBanner.url)}" target="_blank"><img src="${esc(todayBanner.img)}" alt="${esc(daily ? daily.theme : '今日主打')}" width="576" style="display:block;width:100%;height:auto;border:0;border-radius:8px"></a>`);
  }

  // 大卡商品
  if (heroProducts.length) {
    const cells = heroProducts.map((p) => `<td class="stack" width="50%" valign="top" style="padding:5px">${bigCard(p)}</td>`).join('');
    rows += row(
      sectionTitle(CONFIG.titles.heroProducts, `${md} 限定好價`) +
        `<table border="0" width="100%" cellspacing="0" cellpadding="0"><tr>${cells}</tr></table>
<div style="text-align:center;margin-top:8px"><a href="${CONFIG.campaignUrl}" target="_blank" style="color:${C.gold};font-size:14px;font-weight:800;text-decoration:none">看更多${esc(CONFIG.titles.heroProducts)} &gt;</a></div>`
    );
  }

  // 優惠總覽（券圖 + 加碼圖）
  if (promoImgs.length) {
    rows += row(sectionTitle('天天領券加碼', 'DAILY COUPONS & BONUS') + imageGrid(promoImgs), { bg: C.panel });
  }

  // 必搶神券
  if (godCoupons.length) {
    rows += row(sectionTitle('必搶神券', 'LIMITED COUPONS') + godCoupons.map(couponTicket).join(''), { bg: C.bg, pad: '22px 16px 12px 16px' });
  }

  // 三欄商品
  rows += productGrid(CONFIG.titles.gridProducts, grid1, CONFIG.campaignUrl);
  rows += productGrid(CONFIG.titles.gridProducts2, grid2, CONFIG.campaignUrl);

  // 主 CTA
  rows += `<tr><td align="center" bgcolor="${C.bg}" style="background-color:${C.bg};padding:24px 20px 32px 20px"><a href="${CONFIG.campaignUrl}" target="_blank" style="display:inline-block;background-color:${C.gold};background-image:${GOLD_GRAD};color:${C.bg};font-size:17px;font-weight:900;text-decoration:none;padding:14px 34px;border:2px solid ${C.goldLight};border-radius:40px">逛 1212年終盛典 全部優惠 &gt;</a></td></tr>\n`;

  // 頁尾
  rows += `<tr><td bgcolor="#f1f1f1" style="background-color:#f1f1f1;padding:20px;text-align:center;color:#777777;font-size:12px;line-height:1.5">
<p style="margin:0 0 5px 0">若您不希望收到此類電子郵件，請點擊 <a href="[[UNSUBSCRIBE]]" target="_blank" style="color:#777777">取消訂閱</a>。</p>
<p style="margin:0">© PChome 24h購物 All Rights Reserved.</p></td></tr>\n`;

  const html = `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${esc(subject)}</title>
<style>
  body{margin:0;padding:0}
  img{-ms-interpolation-mode:bicubic}
  @media only screen and (max-width:620px){
    .container{width:100%!important}
    .stack{display:block!important;width:100%!important;box-sizing:border-box}
    .grid-item{width:50%!important}
    .chip{font-size:13px!important;padding:5px 10px!important}
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:${C.page}">
<!-- 主旨建議：${esc(subject)} -->
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${C.page}">${esc(preheader)}${'&#8204;&nbsp;'.repeat(40)}</div>
<table border="0" width="100%" cellspacing="0" cellpadding="0" bgcolor="${C.page}" style="background-color:${C.page}"><tr><td align="center" style="padding:0 0 24px 0">
<table class="container" border="0" width="600" cellspacing="0" cellpadding="0" bgcolor="${C.bg}" style="background-color:${C.bg};font-family:${FONT}">
${rows}</table>
</td></tr></table>
</body>
</html>
`;

  const out = path.join(__dirname, 'dist', `edm-${ymd.replace(/-/g, '')}.html`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);

  console.log(`✔ 已產生 ${path.relative(process.cwd(), out)}`);
  console.log(`  主旨建議：${subject}`);
  console.log(`  預覽文字：${preheader}`);
  console.log(
    `  內容：今日主題 ${daily ? '✓' : '✗'}｜分類 ${nav.length}｜券圖/加碼 ${promoImgs.length}｜神券 ${godCoupons.length}｜大卡 ${heroProducts.length}｜${CONFIG.titles.gridProducts} ${grid1.length}｜${CONFIG.titles.gridProducts2} ${grid2.length}`
  );
  for (const w of warnings) console.warn('  ⚠ ' + w);
  writeIndex();
  return out;
}

/** 產生首頁 index.html，列出 dist/ 裡所有 EDM（給 GitHub Pages 用） */
function writeIndex() {
  const dir = path.join(__dirname, 'dist');
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^edm-\d{8}\.html$/.test(f))
    .sort()
    .reverse();
  const items = files
    .map((f) => {
      const d = f.slice(4, 12);
      const label = `${d.slice(0, 4)}/${d.slice(4, 6)}/${d.slice(6, 8)}`;
      const title = (fs.readFileSync(path.join(dir, f), 'utf8').match(/<title>([^<]*)<\/title>/) || [])[1] || '';
      return `<li><a href="dist/${f}"><span class="d">${label}</span><span class="t">${title}</span></a></li>`;
    })
    .join('\n');
  const html = `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>1212 EDM 列表</title>
<style>
  body{margin:0;background:${C.bg};color:${C.text};font-family:${FONT}}
  main{max-width:640px;margin:0 auto;padding:32px 16px}
  h1{margin:0 0 4px;font-size:24px;color:${C.goldLight}}
  p{margin:0 0 24px;color:${C.muted};font-size:14px}
  ul{list-style:none;margin:0;padding:0}
  li a{display:flex;gap:14px;align-items:baseline;padding:14px 16px;margin-bottom:10px;background:${C.panel};border:1px solid ${C.line};border-radius:10px;color:${C.text};text-decoration:none}
  li a:hover{border-color:${C.gold}}
  .d{color:${C.gold};font-weight:800;white-space:nowrap}
  .t{font-size:14px;line-height:1.4}
</style>
</head>
<body>
<main>
<h1>1212 年終盛典 EDM</h1>
<p>每日 EDM 預覽，點日期打開網頁版。</p>
<ul>
${items}
</ul>
</main>
</body>
</html>
`;
  fs.writeFileSync(path.join(__dirname, 'index.html'), html);
  console.log('✔ 已更新 index.html');
}

if (require.main === module) {
  build(process.argv[2]).catch((e) => {
    console.error('✘ ' + e.message);
    process.exit(1);
  });
}

module.exports = { build };
