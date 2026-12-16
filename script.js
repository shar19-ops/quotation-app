const STORAGE_KEY = "quotationApp.draft.yudensha";

// 背景画像src: HTMLのimg要素から読む(開発版=ファイルパス, 配布版=base64 dataURL のどちらでも動作)
const BG_BLUE_SRC = () => document.getElementById("bgBlueSrc").src;
const BG_RED_SRC  = () => document.getElementById("bgRedSrc").src;

const fieldIds = [
  "branchType", "projectNo", "projectName", "siteLocation", "periodStart", "periodEnd", "validDays",
  "vendorQuoteDate", "vendorQuoteNo", "vendorAddress", "vendorName", "vendorTel", "vendorCode", "vendorNameFont", "vendorNameSize",
  "welfareCost", "notes", "themeColor",
  "stampX",  "stampY",  "stampSize",
  "stampX2", "stampY2", "stampSize2",
  "stampX3", "stampY3", "stampSize3",
  "stampX4", "stampY4", "stampSize4"
];


let stampDataUrl  = null;
let stampDataUrl2 = null;
let stampDataUrl3 = null;
let stampDataUrl4 = null; // 社判

let attachments = []; // [{name, type, dataUrl}]
let a0004List = []; // 取り込んだ見積依頼書(本-購買-A0004)。1件ずつ自社1社分だけ(a0004.js の extract)。2026-12-11 から複数件

// 元PDF(150dpiレンダリング基準, px)→mm変換。原寸ページは 1754x1240px = 297x210mm
const PX2MM = 25.4 / 150;
const mm = (px) => px * PX2MM;

// 各項目を書き込む座標(px, 150dpi基準)。実際に印刷したPDFを元PDFとピクセル比較して校正済み。
const COORDS = {
  vendorQuoteDate_y: { x: 1434, y: 170 },
  vendorQuoteDate_m: { x: 1547, y: 170 },
  vendorQuoteDate_d: { x: 1608, y: 170 },
  vendorQuoteNo:     { x: 1470, y: 231 },
  vendorQuoteNoCenter: 1545,

  branchCode:   { x: 356, y: 270 },
  branchName:   { x: 490, y: 270 },
  projectNo:    { x: 332, y: 301 },
  projectNoCenter: 382, // 「工事名(  )」の括弧内(304〜459px)の中心
  projectNoWidth: 150,  // 12桁英数字が収まる幅。超える場合は横方向に縮小する
  projectName:  { x: 490, y: 301 },
  siteLocation: { x: 317, y: 350 },

  period_y1: { x: 345, y: 398 },
  period_m1: { x: 475, y: 398 },
  period_d1: { x: 540, y: 398 },
  period_y2: { x: 665, y: 398 },
  period_m2: { x: 788, y: 398 },
  period_d2: { x: 854, y: 398 },

  validDays: { x: 500, y: 449 },

  vendorAddress: { x: 1210, y: 277 },
  vendorName:    { x: 1210, y: 335 },
  vendorTel:     { x: 1210, y: 395 },
  vendorCode:    { x: 1405, y: 470 },
  vendorCodeCenter: 1523,
  vendorCodeWidth: 250,

  welfareCost: { x: 1042, y: 560 },

  notes: { x: 1140, y: 1090 }
};

const DIGIT_GRID = { x0: 303.6, colWidth: 44.2, y: 545 };

const ITEMS_LAYOUT = {
  rowTop: 660,
  rowHeight: 41.2,
  textOffset: 9,
  totalRowY: 1039,
  cols: {
    name: 130,
    qtyRight: 773,
    qtyWidth: 148,
    unitCenter: 822,
    unitWidth: 65,
    priceRight: 1102.625,
    priceWidth: 240,
    amountRight: 1445.625,
    amountWidth: 290,
    remarks: 1450
  }
};

// ===== 帳票の向き: A4縦だけ(2026-12-07 横(旧様式)の選択をなくした。横の座標などは古いデータの読み替え用に残す) =====
// A4縦の帳票(assets/*_bg_portrait.png)は templates/portrait/build_portrait_template.py で生成している
// (配置は「見積書レイアウト参考.pdf」に合わせた)。縦の印字位置は同スクリプトと同じ mm の値で定義する。
const DEFAULT_ORIENTATION = "portrait"; // いつもA4縦(横で保存された古いデータも縦で開く)

// mm → 150dpi基準px
const P = (mmValue) => mmValue / PX2MM;
// 中心 y(mm) に文字(既定4.11mm)の中心を合わせたときの、文字の上端(px)
const textTopAt = (centerMm, fontMm = 4.11) => P(centerMm - fontMm / 2);

const PORTRAIT_COORDS = {
  // 業者見積日: 「年」「月」「日」の手前に右寄せ / 業者見積番号: 「第」と「号」の間の中央
  quoteDateY: textTopAt(27.5),
  quoteDateRights: [P(160), P(172), P(184)],
  quoteNoY: textTopAt(35), quoteNoCenter: P(166), quoteNoWidth: P(50),

  // 見積総額(税抜): 大きな数字(7mm)を「円」の手前に右寄せ / 法定福利費相当額: 「円を含む。)」の手前に右寄せ
  totalRight: P(101), totalWidth: P(55), totalY: textTopAt(48.5, 7),
  welfareRight: P(78), welfareY: textTopAt(57.5),

  // 工事情報(下線の行。幅は見積総額と同じ): 値は「：」の後ろ(42mm)から下線の右端(108mm)まで
  valueX: P(42), valueWidth: P(108 - 42 - 1),
  branchY: textTopAt(66.4), branchNameX: P(52),
  projectNoY: textTopAt(74.4),
  projectNameY: textTopAt(82.4),
  siteLocationY: textTopAt(90.4),
  periodY: textTopAt(98.4),
  periodRights: [P(51), P(59.5), P(68), P(86.5), P(95), P(103.5)], // 年・月・日 ～ 年・月・日 の手前
  validDaysY: textTopAt(106.4), validDaysRight: P(71),

  // 業者情報(住所・社名・電話は 123mm から右端まで。長い場合は横方向に縮小)。2026-11-18 全体を3mm下げた(帳票の生成スクリプトと同じ)
  vendorX: P(123), vendorWidth: P(198 - 123 - 1),
  vendorAddressY: textTopAt(49), vendorNameY: textTopAt(58), vendorTelY: textTopAt(67),
  vendorCodeCenter: P((157 + 198) / 2), vendorCodeWidth: P(38), vendorCodeY: textTopAt(83),

  // 複数ページのとき: ページ番号(右上)、「－次葉に続く－」(押印枠の右)
  pageNoRight: P(198), pageNoY: textTopAt(17),
  nextPage: { center: P((12 + 106) / 2), y: textTopAt(268.5) }, // 押印枠(106〜198mm)の左の空き。2026-12-01 押印枠を右下へ寄せたので左へ

  // 注記(最大5行)
  notes: { x: P(15), y: P(231) }
};

// 明細表(縦): build_portrait_template.py の TABLE と対応(mm)。入力15行 + 合計。
// 列幅: 品名84・数量13・単位10・単価24・金額33・備考22(mm)
// 単価・金額は桁の縦線・銭の欄が無いので、カンマ付きで右寄せ(字間なし)に印字する。
const PORTRAIT_ITEMS_LAYOUT = (() => {
  const rowH = 6.2;
  const pad = 1.6; // 罫線から数字までの余白(mm)
  return {
    rowTop: P(114 + 8),
    rowHeight: P(rowH),
    textOffset: P((rowH - 4.11) / 2 + 0.05),
    plainNumbers: true,
    totalLabelCenter: P((12 + 96) / 2),
    cols: {
      name: P(13.6),
      nameWidth: P(96 - 13.6 - 1.2),    // 品名の印字幅。超える場合は横方向に縮小
      qtyRight: P(109 - pad),
      qtyWidth: P(13 - pad * 2),
      unitCenter: P(114),
      unitWidth: P(10),
      priceRight: P(143 - pad),
      priceWidth: P(24 - pad * 2),      // 〜9,999,999。超える場合は横方向に縮小
      amountRight: P(176 - pad),
      amountWidth: P(33 - pad * 2),     // ¥1,234,567,890(10億円台)まで縮小なし
      remarks: P(177.4),
      remarksWidth: P(198 - 177.4 - 1)  // 備考の印字幅。超える場合は横方向に縮小
    }
  };
})();

// 内訳ページ(「ページ追加」で増える縦の2ページ目以降): build_portrait_template.py の CONT_* と対応(mm)
const CONT_ROWS = 37; // 内訳ページ1枚の明細行数(最終行の小計/合計を除く)
const PORTRAIT_CONT = {
  headerY: textTopAt(29),
  projectX: P(28), projectWidth: P(108 - 28 - 1),
  vendorX: P(127), vendorWidth: P(198 - 127 - 1),
  pageNoRight: P(198), pageNoY: textTopAt(17),
  nextPage: { center: P(105), y: textTopAt(286) },
  items: { ...PORTRAIT_ITEMS_LAYOUT, rowTop: P(36 + 8) }
};

const LAYOUTS = {
  landscape: {
    pageW: 1754, pageH: 1240,
    coords: COORDS,
    digitGrid: DIGIT_GRID,
    items: ITEMS_LAYOUT,
    rows: 9,
    notesMaxLines: 4,
    bg: { blue: () => BG_BLUE_SRC(), red: () => BG_RED_SRC() },
    stampDefaults: {
      stampX4: 1480, stampY4: 300,
      stampX: 1586, stampY: 538,
      stampX2: 1497, stampY2: 538,
      stampX3: 1410, stampY3: 538
    }
  },
  portrait: {
    pageW: 1240, pageH: 1754,
    coords: PORTRAIT_COORDS,
    portraitHeader: true,
    items: PORTRAIT_ITEMS_LAYOUT,
    rows: 15,
    notesMaxLines: 5,
    bg: {
      blue: () => document.getElementById("bgBluePortraitSrc").src,
      red:  () => document.getElementById("bgRedPortraitSrc").src
    },
    contBg: {
      blue: () => document.getElementById("bgBluePortraitContSrc").src,
      red:  () => document.getElementById("bgRedPortraitContSrc").src
    },
    // 担当者印①②③は業者担当者印の3マス(右から①②③、中心 x 190.5/175.5/160.5mm・y 97.5mm、サイズ50px)、
    // 社判(サイズ110px)は社名の行の右端寄り(中心 186mm, 58mm。住所に掛からない位置)
    stampDefaults: {
      stampX4: Math.round(P(186) - 55), stampY4: Math.round(P(61) - 55),
      stampX: Math.round(P(190.5) - 25), stampY: Math.round(P(100.5) - 25),
      stampX2: Math.round(P(175.5) - 25), stampY2: Math.round(P(100.5) - 25),
      stampX3: Math.round(P(160.5) - 25), stampY3: Math.round(P(100.5) - 25)
    }
  }
};

let orientation = DEFAULT_ORIENTATION;
const layout = () => LAYOUTS[orientation];

// 押印位置は向きごとに別々に保持する(横で調整した位置を縦に持ち込まない)
const STAMP_POS_IDS = ["stampX", "stampY", "stampX2", "stampY2", "stampX3", "stampY3", "stampX4", "stampY4"];
let stampPos = {}; // { landscape: {stampX: .., ...}, portrait: {...} }

// 内訳ページ(縦のみ)の枚数。1ページ目の後ろに「ページ追加」で増やす
let extraPages = 0;
const pageCount = () => (orientation === "portrait" ? 1 + extraPages : 1);
const itemCapacity = () => (orientation === "portrait" ? layout().rows + extraPages * CONT_ROWS : layout().rows);
// 明細の行番号(0始まり)が何ページ目か(1始まり。縦のみ)
const pageOfItem = (idx) => (idx < layout().rows ? 1 : 2 + Math.floor((idx - layout().rows) / CONT_ROWS));

let items = [];

function emptyItem() {
  return { name: "", qty: "", unit: "", price: "", remarks: "" };
}

// 単価: 縦の帳票は銭の欄が無いので円単位(四捨五入)で扱う。金額・合計もこの単価で計算し、印字と一致させる
function unitPrice(item) {
  const price = Number(item.price) || 0;
  return layout().items.plainNumbers ? Math.round(price) : price;
}

function itemAmount(item) {
  return (Number(item.qty) || 0) * unitPrice(item);
}

function isEmptyItem(item) {
  return !item.name && !item.qty && !item.unit && !item.price && !item.remarks;
}

// 末尾の空行を今の向きの既定行数(横9行・縦20行)まで詰める(過去の10行時代のデータにも対応)
function trimTrailingEmptyRows(arr) {
  const result = arr.slice();
  while (result.length > itemCapacity() && isEmptyItem(result[result.length - 1])) {
    result.pop();
  }
  return result;
}

// マイナスの数値は「▲」で表記する(例: ▲50,000)。ユーザー指定
function minusMark(n, fmt) {
  return n < 0 ? "▲" + fmt(-n) : fmt(n);
}

function yen(n) {
  if (!n) return "0";
  return minusMark(Math.round(n), v => v.toLocaleString("ja-JP"));
}

// 「¥」付きの金額。マイナスは「▲¥50,000」
function yenMark(n) {
  return n < 0 ? "▲¥" + yen(-n) : "¥" + yen(n);
}

function priceFmt(n) {
  if (!n) return "";
  return minusMark(n, v => {
    const hasFraction = Math.round(v * 100) % 100 !== 0;
    return v.toLocaleString("ja-JP", { minimumFractionDigits: hasFraction ? 2 : 0, maximumFractionDigits: 2, useGrouping: false });
  });
}

function amountFmt(n) {
  if (!n) return "0";
  return minusMark(Math.round(n), v => String(v));
}

// 数量: マイナスは「▲」で表記(例: ▲3)。プラスは入力したとおり
function qtyFmt(q) {
  if (q === "" || q == null) return "";
  const n = Number(q);
  return !isNaN(n) && n < 0 ? "▲" + String(-n) : q;
}

function renderItemsInput() {
  const body = document.getElementById("itemsInputBody");
  body.innerHTML = "";
  items.forEach((item, idx) => {
    if (pageCount() > 1 && (idx === 0 || (idx >= layout().rows && (idx - layout().rows) % CONT_ROWS === 0))) {
      const sep = document.createElement("tr");
      sep.className = "page-sep";
      sep.innerHTML = `<td colspan="6">${pageOfItem(idx)}ページ目${idx === 0 ? "" : "(内訳)"}</td>`;
      body.appendChild(sep);
    }
    const tr = document.createElement("tr");
    const amount = itemAmount(item);
    tr.innerHTML = `
      <td class="col-name"><input type="text" value="${escapeAttr(item.name)}" data-idx="${idx}" data-field="name"></td>
      <td class="col-qty"><input type="number" step="any" value="${item.qty}" data-idx="${idx}" data-field="qty"></td>
      <td class="col-unit"><input type="text" value="${escapeAttr(item.unit)}" data-idx="${idx}" data-field="unit"></td>
      <td class="col-price"><input type="text" inputmode="decimal" autocomplete="off" class="amount-input" data-decimal="${layout().items.plainNumbers ? 0 : 1}" value="${amountFormat(amountRaw(item.price, !layout().items.plainNumbers))}" data-idx="${idx}" data-field="price"></td>
      <td class="col-amount"><span class="item-amount" data-idx="${idx}">${amount ? yen(amount) : ""}</span></td>
      <td class="col-remarks"><input type="text" value="${escapeAttr(item.remarks)}" data-idx="${idx}" data-field="remarks"></td>
    `;
    body.appendChild(tr);
  });

  const totalTr = document.createElement("tr");
  totalTr.className = "total-row";
  totalTr.innerHTML = `
    <td class="col-name" colspan="3"><span class="total-hint">別紙の明細内容がある場合、品名に「別紙参照」と記載。別紙明細がある場合、別紙ファイルを添付して下さい。</span></td>
    <td class="col-price"><span class="total-label">合計</span></td>
    <td class="col-amount"><span class="item-amount" id="itemsTotalAmount"></span></td>
    <td class="col-remarks"></td>
  `;
  body.appendChild(totalTr);

  const info = document.getElementById("pageInfo");
  if (info) info.textContent = `全${pageCount()}ページ(1ページ目 ${layout().rows}行・内訳ページ 各${CONT_ROWS}行)`;
  const removeBtn = document.getElementById("btnRemovePage");
  if (removeBtn) removeBtn.disabled = extraPages === 0;

  setupAmountInputs(body); // 単価の欄(桁区切り)。onItemFieldChange より先に整える
  body.querySelectorAll("input").forEach(input => {
    input.addEventListener("input", onItemFieldChange);
  });

  updateAmounts();
}

function updateAmounts() {
  let total = 0;
  items.forEach((item, idx) => {
    const amount = itemAmount(item);
    total += amount;
    const span = document.querySelector(`.item-amount[data-idx="${idx}"]`);
    if (span) span.textContent = amount ? yen(amount) : "";
  });
  const totalSpan = document.getElementById("itemsTotalAmount");
  if (totalSpan) totalSpan.textContent = yen(total);
}

function escapeAttr(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function onItemFieldChange(e) {
  const idx = Number(e.target.dataset.idx);
  const field = e.target.dataset.field;
  let value = field === "price" ? amountRaw(e.target.value, e.target.dataset.decimal === "1") : e.target.value;
  if (field === "qty" || field === "price") {
    value = value === "" ? "" : parseFloat(value) || 0;
    if (field === "price" && value > 999999999) {
      value = 999999999;
      e.target.value = amountFormat(String(value));
    }
  }
  items[idx][field] = value;
  if (field === "qty" || field === "price") updateAmounts();
  renderPreview();
  saveDraft();
}

function addItem() {
  items.push(emptyItem());
  renderItemsInput();
  renderPreview();
  saveDraft();
}

// ---- 金額の入力欄の桁区切り(2026-12-09 ユーザー指定) ----
// 入力欄は type="text"(class="amount-input")にして、打っている間もカンマを付ける。
// 値を読むとき(getField・明細の読み取り)はカンマを外すので、保存するデータは今までどおりカンマなしの数字。
// 全角の数字も半角にする。小数を使う欄は data-decimal="1"(小数点は1つだけ残す)
function amountRaw(text, allowDecimal) {
  let t = String(text ?? "").replace(/[０-９．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[^0-9.]/g, "");
  const dot = t.indexOf(".");
  if (!allowDecimal) t = t.replace(/\./g, "");
  else if (dot >= 0) t = t.slice(0, dot + 1) + t.slice(dot + 1).replace(/\./g, "");
  return t;
}
function amountFormat(raw) {
  raw = String(raw ?? "");
  if (raw === "") return "";
  const [intPart, decPart] = raw.split(".");
  const grouped = (intPart || "").replace(/^0+(?=[0-9])/, "").replace(/\B(?=([0-9]{3})+(?![0-9]))/g, ",");
  return decPart !== undefined ? (grouped || "0") + "." + decPart : grouped;
}
function isAmountInput(el) {
  return !!(el && el.classList && el.classList.contains("amount-input"));
}
// 打つたびにカンマを付け直す。カーソルは、数字の数で同じ位置に戻す
function attachAmountInput(el) {
  if (!el || el.dataset.amountReady) return;
  el.dataset.amountReady = "1";
  const allowDecimal = el.dataset.decimal === "1";
  el.addEventListener("input", () => {
    const pos = el.selectionStart ?? el.value.length;
    const before = amountRaw(el.value.slice(0, pos), allowDecimal).length;
    el.value = amountFormat(amountRaw(el.value, allowDecimal));
    let n = 0, p = 0;
    while (p < el.value.length && n < before) { if (el.value[p] !== ",") n++; p++; }
    try { el.setSelectionRange(p, p); } catch (e) { /* 選択できない欄は何もしない */ }
  }, true); // ほかの input の処理(再計算・プレビュー)より先に整える
}
function setupAmountInputs(root) {
  (root || document).querySelectorAll(".amount-input").forEach(attachAmountInput);
}
document.addEventListener("DOMContentLoaded", () => setupAmountInputs()); // 画面に最初からある金額の欄

function getField(id) {
  const el = document.getElementById(id);
  return isAmountInput(el) ? amountRaw(el.value, el.dataset.decimal === "1") : el.value;
}

// 事業所CD（2026-11-12 基幹系変更に伴い 010〜090 → 100〜700 に変更）。
// 保存データ・下書きに残っている旧い値（例: "本店|010"）は、読み込み時に新しい値に読み替える
const BRANCH_TYPE_RENAMED = { "本店|010": "本店|100", "横浜支店|030": "横浜支店|200", "東関東支店|020": "東関東支店|300", "北関東支店|090": "北関東支店|400", "大阪支店|040": "大阪支店|500", "仙台支店|060": "仙台支店|600", "名古屋支店|050": "名古屋支店|700" };

function setField(id, value) {
  if (id === "branchType") value = BRANCH_TYPE_RENAMED[value] || value;
  const el = document.getElementById(id);
  el.value = isAmountInput(el) ? amountFormat(amountRaw(value, el.dataset.decimal === "1")) : (value ?? "");
}

function splitDate(iso) {
  if (!iso) return { y: "", m: "", d: "" };
  const [y, m, d] = iso.split("-");
  return { y, m: String(Number(m)), d: String(Number(d)) };
}

function addOverlay(layer, xPx, yPx, text, extraClass) {
  if (text === "" || text === undefined || text === null) return;
  const span = document.createElement("span");
  span.className = "ov" + (extraClass ? " " + extraClass : "");
  span.style.left = mm(xPx) + "mm";
  span.style.top = mm(yPx) + "mm";
  span.textContent = text;
  layer.appendChild(span);
}

// 右端(rightXPx)に合わせて右寄せで配置する(桁数が多い金額が次の列にめり込まないように)
function addOverlayRight(layer, rightXPx, widthPx, yPx, text, extraClass) {
  if (text === "" || text === undefined || text === null) return;
  const span = document.createElement("span");
  span.className = "ov" + (extraClass ? " " + extraClass : "");
  span.style.left = mm(rightXPx - widthPx) + "mm";
  span.style.top = mm(yPx) + "mm";
  span.style.width = mm(widthPx) + "mm";
  span.style.textAlign = "right";
  span.textContent = text;
  layer.appendChild(span);
}

// 中心(centerXPx)を基準に中央寄せで配置する
function addOverlayCenter(layer, centerXPx, widthPx, yPx, text, extraClass) {
  if (text === "" || text === undefined || text === null) return;
  const span = document.createElement("span");
  span.className = "ov" + (extraClass ? " " + extraClass : "");
  span.style.left = mm(centerXPx - widthPx / 2) + "mm";
  span.style.top = mm(yPx) + "mm";
  span.style.width = mm(widthPx) + "mm";
  span.style.textAlign = "center";
  span.textContent = text;
  layer.appendChild(span);
}

// .ov と同じフォントで文字列の幅を測り、150dpi基準pxで返す
let measureCtx = null;
const OV_FONT = '"MS Gothic", "Yu Gothic", "Hiragino Sans", sans-serif'; // style.css の .ov と同じ
const OV_FONT_MM = 4.11; // style.css の .ov の font-size
function measureOverlayTextPx(text, fontFamily, fontMm) {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  const fontPx = (fontMm || OV_FONT_MM) * 96 / 25.4; // mm をCSS pxに換算
  measureCtx.font = `${fontPx}px ${fontFamily || OV_FONT}`;
  return measureCtx.measureText(text).width * 150 / 96;
}

// 業者の住所・社名の書体と社名の文字の大きさ(請求書アプリと同じ機能。2026-11-22)
//   書体は住所・社名に、大きさ(mm)は社名だけに使う。空欄なら標準(MSゴシック・4.11mm)
function vendorTextOpts(data, withSize) {
  const opts = {};
  if (data.vendorNameFont) opts.font = data.vendorNameFont;
  const size = Number(data.vendorNameSize);
  if (withSize && size >= 2 && size <= 10) opts.sizeMm = size;
  return opts;
}

// 中心(centerXPx)を基準に中央寄せで配置し、widthPxを超える場合は横方向に縮小して収める
function addOverlayFit(layer, centerXPx, widthPx, yPx, text, extraClass) {
  if (text === "" || text === undefined || text === null) return;
  const span = document.createElement("span");
  span.className = "ov" + (extraClass ? " " + extraClass : "");
  const textW = measureOverlayTextPx(text);
  const scale = textW > widthPx ? widthPx / textW : 1;
  span.style.left = mm(centerXPx - textW * scale / 2) + "mm";
  span.style.top = mm(yPx) + "mm";
  if (scale < 1) {
    span.style.transform = `scaleX(${scale})`;
    span.style.transformOrigin = "left top";
  }
  span.textContent = text;
  layer.appendChild(span);
}

// 左端(xPx)から配置し、widthPxを超える場合は横方向に縮小して収める(縦の帳票の品名・備考・業者情報用)
// opts: { font: 書体, sizeMm: 文字の大きさ(mm) }。大きさを変えても行の中心の高さは標準の文字と同じにする
function addOverlayFitLeft(layer, xPx, widthPx, yPx, text, extraClass, opts) {
  if (text === "" || text === undefined || text === null) return;
  const span = document.createElement("span");
  span.className = "ov" + (extraClass ? " " + extraClass : "");
  const o = opts || {};
  const textW = measureOverlayTextPx(String(text), o.font, o.sizeMm);
  if (o.font) span.style.fontFamily = o.font;
  if (o.sizeMm) {
    span.style.fontSize = o.sizeMm + "mm";
    yPx += (OV_FONT_MM - o.sizeMm) / 2 / PX2MM;
  }
  span.style.left = mm(xPx) + "mm";
  span.style.top = mm(yPx) + "mm";
  if (textW > widthPx) {
    span.style.transform = `scaleX(${widthPx / textW})`;
    span.style.transformOrigin = "left top";
  }
  span.textContent = text;
  layer.appendChild(span);
}

// 右端(rightXPx)に合わせて右寄せで配置し、widthPxを超える場合は横方向に縮小して収める(縦の帳票の単価・金額用)
function addOverlayFitRight(layer, rightXPx, widthPx, yPx, text, extraClass) {
  if (text === "" || text === undefined || text === null) return;
  const span = document.createElement("span");
  span.className = "ov" + (extraClass ? " " + extraClass : "");
  const textW = measureOverlayTextPx(String(text));
  const scale = textW > widthPx ? widthPx / textW : 1;
  span.style.left = mm(rightXPx - textW * scale) + "mm";
  span.style.top = mm(yPx) + "mm";
  if (scale < 1) {
    span.style.transform = `scaleX(${scale})`;
    span.style.transformOrigin = "left top";
  }
  span.textContent = text;
  layer.appendChild(span);
}

// widthPx が指定されていれば縮小して収め、無ければ従来どおり置くだけ(横の帳票は従来の見た目を維持)
function addOverlayMaybeFit(layer, xPx, widthPx, yPx, text, extraClass, opts) {
  if (widthPx || opts) addOverlayFitLeft(layer, xPx, widthPx || Infinity, yPx, text, extraClass, opts);
  else addOverlay(layer, xPx, yPx, text, extraClass);
}

function digitGridDigits(amount) {
  const numStr = amountFmt(Math.round(amount || 0)); // マイナスは先頭に▲
  const padded = numStr.padStart(11, " ").slice(-11);
  return padded.split("");
}

function bgSrc(color) {
  return layout().bg[color === "red" ? "red" : "blue"]();
}

// ===== 業者見積日のチェック: 工期(開始)を過ぎた業者見積日は不可(社内ルール) =====
// 入力欄の下に警告を出し、日付を変えたときと、プレビュー・保存の前に確認する(止めはしない)
// 2026-11-18 ルール変更(ユーザー指定): 見積依頼書に見積提出期限(A0004 の「見積提出日」)があれば、業者見積日はその日以内。
// 見積提出期限が空欄(または見積依頼書なし)なら、従来どおり工期(開始)以内(同じ日は可)。
// 見積依頼書が複数あるときは、いちばん早い見積提出期限を使う(2026-12-11)
function quoteDeadline() {
  const ds = a0004List.map(a => String((a.values || {}).teishutsu || "")).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return ds[0] || "";
}

function quoteDateProblem() {
  const quote = getField("vendorQuoteDate");
  if (!quote || quote < "1900") return ""; // 日付欄に年を1桁ずつ入力している途中(0002年など)は判定しない
  const fmt = (iso) => iso.replace(/-/g, "/");
  const deadline = quoteDeadline();
  if (deadline) {
    if (quote <= deadline) return "";
    return `業者見積日(${fmt(quote)})が見積依頼書の見積提出期限(${fmt(deadline)})を過ぎています。業者見積日は見積提出期限以内にしてください。`;
  }
  const start = getField("periodStart");
  if (!start || start < "1900" || quote <= start) return "";
  return `業者見積日(${fmt(quote)})が工期(開始)(${fmt(start)})を過ぎています。業者見積日は工期(開始)前にしてください。`;
}

function renderQuoteDateWarning() {
  const msg = quoteDateProblem();
  const el = document.getElementById("quoteDateWarning");
  if (el) {
    el.textContent = msg ? "⚠ " + msg : "";
    el.style.display = msg ? "block" : "none";
  }
  document.getElementById("vendorQuoteDate").classList.toggle("input-warn", !!msg);
  document.getElementById("periodStart").classList.toggle("input-warn", !!msg && !quoteDeadline()); // 見積提出期限で判定しているときは工期の欄は赤くしない
}

function confirmQuoteDate(action) {
  const msg = quoteDateProblem();
  return !msg || confirm(`${msg}\n\nこのまま${action}しますか?`);
}

function renderPreview() {
  renderQuoteDateWarning();
  const data = collectFormData();
  document.getElementById("bgImage").src = bgSrc(data.themeColor);
  buildOverlay(document.getElementById("overlayLayer"), data, true);
  syncContPages(document.getElementById("printSource"), document.getElementById("printArea"), "A", data.themeColor, data, false);
  renderAltPreview();
}

function renderAltPreview() {
  const data = collectFormData();
  const altTheme = data.themeColor === "red" ? "blue" : "red";
  document.getElementById("bgImageAlt").src = bgSrc(altTheme);
  buildOverlay(document.getElementById("overlayLayerAlt"), data, false);
  syncContPages(document.getElementById("printSource"), document.getElementById("printAreaAlt"), "B", altTheme, data, false);
}

// ===== 内訳ページ(縦・2ページ目以降) =====

// ページ番号と「－次葉に続く－」(続きがあるページのみ)
function addPageMarks(layer, pos, page, total) {
  addOverlayRight(layer, pos.pageNoRight, P(30), pos.pageNoY, `${page} / ${total}`);
  if (page < total) addOverlayCenter(layer, pos.nextPage.center, P(80), pos.nextPage.y, "－ 次 葉 に 続 く －");
}

// 内訳ページ(page は2始まり)の印字。最終ページの最終行は全ページの合計、それ以外はそのページの小計
function buildContOverlay(layer, data, page) {
  layer.innerHTML = "";
  const CT = PORTRAIT_CONT;
  const IL = CT.items;
  addOverlayFitLeft(layer, CT.projectX, CT.projectWidth, CT.headerY, data.projectName);
  addOverlayFitLeft(layer, CT.vendorX, CT.vendorWidth, CT.headerY, data.vendorName, undefined, vendorTextOpts(data, false));

  const start = layout().rows + (page - 2) * CONT_ROWS;
  let pageSubtotal = 0;
  for (let r = 0; r < CONT_ROWS; r++) {
    const item = items[start + r] || emptyItem();
    const amount = itemAmount(item);
    pageSubtotal += amount;
    addItemRowOverlay(layer, IL, IL.rowTop + r * IL.rowHeight + IL.textOffset, item, amount);
  }

  const total = pageCount();
  const last = page === total;
  const grand = items.reduce((sum, it) => sum + itemAmount(it), 0);
  const totalRowY = IL.rowTop + CONT_ROWS * IL.rowHeight + IL.textOffset;
  addOverlayCenter(layer, IL.totalLabelCenter, P(40), totalRowY, last ? "合　計" : "小　計");
  addOverlayFitRight(layer, IL.cols.amountRight, IL.cols.amountWidth, totalRowY, yenMark(last ? grand : pageSubtotal));
  addPageMarks(layer, CT, page, total);
}

// 内訳ページの要素を anchor(1ページ目)の直後に並べる。set は "A"(1部目)/"B"(2部目)、withLabels はプレビュー画面用の見出し付き
function syncContPages(container, anchor, set, color, data, withLabels) {
  container.querySelectorAll(`[data-cont-set="${set}"]`).forEach(el => el.remove());
  const total = pageCount();
  let after = anchor;
  for (let page = 2; page <= total; page++) {
    if (withLabels) {
      const label = document.createElement("p");
      label.className = "preview-modal-label";
      label.dataset.contSet = set;
      label.textContent = `▼ ${set === "A" ? 1 : 2}部目 ${page}/${total}ページ(内訳)`;
      after.after(label);
      after = label;
    }
    const pageEl = document.createElement("div");
    pageEl.className = "quote-page cont-page" + (set === "B" && !withLabels ? " print-only" : "");
    pageEl.dataset.contSet = set;
    const img = document.createElement("img");
    img.className = "bg-image";
    img.alt = "";
    img.src = LAYOUTS.portrait.contBg[color === "red" ? "red" : "blue"]();
    const layer = document.createElement("div");
    layer.className = "overlay-layer";
    pageEl.append(img, layer);
    after.after(pageEl);
    after = pageEl;
    buildContOverlay(layer, data, page);
  }
}

// 明細1行分の印字(1ページ目・内訳ページ共通)
function addItemRowOverlay(layer, IL, rowY, item, amount) {
  addOverlayMaybeFit(layer, IL.cols.name, IL.cols.nameWidth, rowY, item.name);
  addOverlayRight(layer, IL.cols.qtyRight, IL.cols.qtyWidth, rowY, qtyFmt(item.qty));
  addOverlayCenter(layer, IL.cols.unitCenter, IL.cols.unitWidth, rowY, item.unit);
  if (IL.plainNumbers) {
    // 縦の帳票: 単価は円単位(銭は四捨五入)、単価・金額ともカンマ付きで右寄せ
    if (Number(item.qty) !== 1 && item.price) {
      addOverlayFitRight(layer, IL.cols.priceRight, IL.cols.priceWidth, rowY, yen(unitPrice(item)));
    }
    if (amount) addOverlayFitRight(layer, IL.cols.amountRight, IL.cols.amountWidth, rowY, yen(amount));
  } else {
    if (Number(item.qty) !== 1) {
      addOverlayRight(layer, IL.cols.priceRight, IL.cols.priceWidth, rowY, priceFmt(item.price), "ov-price");
    }
    addOverlayRight(layer, IL.cols.amountRight, IL.cols.amountWidth, rowY, amount ? amountFmt(amount) : "", "ov-amount");
  }
  addOverlayMaybeFit(layer, IL.cols.remarks, IL.cols.remarksWidth, rowY, item.remarks);
}

// 縦の帳票の上段(業者見積日・番号、工事情報、業者情報、法定福利費)を印字する
function buildPortraitHeader(layer, data, C) {
  const qd = splitDate(data.vendorQuoteDate);
  [qd.y, qd.m, qd.d].forEach((v, i) => addOverlayRight(layer, C.quoteDateRights[i], P(14), C.quoteDateY, v));
  addOverlayFit(layer, C.quoteNoCenter, C.quoteNoWidth, C.quoteNoY, data.vendorQuoteNo);

  const [branchName, branchCode] = data.branchType ? data.branchType.split("|") : ["", ""];
  addOverlay(layer, C.valueX, C.branchY, branchCode || "");
  addOverlay(layer, C.branchNameX, C.branchY, branchName || "");
  addOverlayFitLeft(layer, C.valueX, C.valueWidth, C.projectNoY, data.projectNo);
  addOverlayFitLeft(layer, C.valueX, C.valueWidth, C.projectNameY, data.projectName);
  addOverlayFitLeft(layer, C.valueX, C.valueWidth, C.siteLocationY, data.siteLocation);

  const ps = splitDate(data.periodStart);
  const pe = splitDate(data.periodEnd);
  [ps.y, ps.m, ps.d, pe.y, pe.m, pe.d].forEach((v, i) => addOverlayRight(layer, C.periodRights[i], P(14), C.periodY, v));
  addOverlayRight(layer, C.validDaysRight, P(14), C.validDaysY, data.validDays);

  addOverlayFitLeft(layer, C.vendorX, C.vendorWidth, C.vendorAddressY, data.vendorAddress, undefined, vendorTextOpts(data, false));
  addOverlayFitLeft(layer, C.vendorX, C.vendorWidth, C.vendorNameY, data.vendorName, undefined, vendorTextOpts(data, true));
  addOverlayFitLeft(layer, C.vendorX, C.vendorWidth, C.vendorTelY, data.vendorTel);
  addOverlayFit(layer, C.vendorCodeCenter, C.vendorCodeWidth, C.vendorCodeY, data.vendorCode);

  addOverlayRight(layer, C.welfareRight, P(30), C.welfareY, data.welfareCost ? yen(data.welfareCost) : "");
}

function buildOverlay(layer, data, enableStampDrag) {
  layer.innerHTML = "";
  const L = layout();
  const C = L.coords;
  const IL = L.items;
  const DG = L.digitGrid;

  if (L.portraitHeader) {
    buildPortraitHeader(layer, data, C);
  } else {
    const qd = splitDate(data.vendorQuoteDate);
    addOverlay(layer, C.vendorQuoteDate_y.x, C.vendorQuoteDate_y.y, qd.y);
    addOverlay(layer, C.vendorQuoteDate_m.x, C.vendorQuoteDate_m.y, qd.m);
    addOverlay(layer, C.vendorQuoteDate_d.x, C.vendorQuoteDate_d.y, qd.d);
    addOverlayCenter(layer, C.vendorQuoteNoCenter, 160, C.vendorQuoteNo.y, data.vendorQuoteNo);

    const [branchName, branchCode] = data.branchType ? data.branchType.split("|") : ["", ""];
    addOverlay(layer, C.branchCode.x, C.branchCode.y, branchCode || "");
    addOverlay(layer, C.branchName.x, C.branchName.y, branchName || "");

    addOverlayFit(layer, C.projectNoCenter, C.projectNoWidth, C.projectNo.y, data.projectNo);
    addOverlay(layer, C.projectName.x, C.projectName.y, data.projectName);
    addOverlay(layer, C.siteLocation.x, C.siteLocation.y, data.siteLocation);

    const ps = splitDate(data.periodStart);
    const pe = splitDate(data.periodEnd);
    addOverlay(layer, C.period_y1.x, C.period_y1.y, ps.y);
    addOverlay(layer, C.period_m1.x, C.period_m1.y, ps.m);
    addOverlay(layer, C.period_d1.x, C.period_d1.y, ps.d);
    addOverlay(layer, C.period_y2.x, C.period_y2.y, pe.y);
    addOverlay(layer, C.period_m2.x, C.period_m2.y, pe.m);
    addOverlay(layer, C.period_d2.x, C.period_d2.y, pe.d);

    addOverlay(layer, C.validDays.x, C.validDays.y, data.validDays);

    addOverlayMaybeFit(layer, C.vendorAddress.x, C.vendorTextWidth, C.vendorAddress.y, data.vendorAddress, undefined, vendorTextOpts(data, false));
    addOverlayMaybeFit(layer, C.vendorName.x, C.vendorTextWidth, C.vendorName.y, data.vendorName, undefined, vendorTextOpts(data, true));
    addOverlayMaybeFit(layer, C.vendorTel.x, C.vendorTextWidth, C.vendorTel.y, data.vendorTel);
    addOverlayFit(layer, C.vendorCodeCenter, C.vendorCodeWidth, C.vendorCode.y, data.vendorCode); // 業者コード10桁(入りきらなければ縮小)
  }

  [
    { url: stampDataUrl4, xf: "stampX4", yf: "stampY4", sf: "stampSize4" },
    { url: stampDataUrl,  xf: "stampX",  yf: "stampY",  sf: "stampSize"  },
    { url: stampDataUrl2, xf: "stampX2", yf: "stampY2", sf: "stampSize2" },
    { url: stampDataUrl3, xf: "stampX3", yf: "stampY3", sf: "stampSize3" },
  ].forEach(s => {
    if (!s.url) return;
    const img = document.createElement("img");
    img.className = "ov-stamp";
    img.src = s.url;
    img.style.left   = mm(Number(data[s.xf]) || 0) + "mm";
    img.style.top    = mm(Number(data[s.yf]) || 0) + "mm";
    img.style.width  = mm(Number(data[s.sf]) || 110) + "mm";
    img.style.height = mm(Number(data[s.sf]) || 110) + "mm";
    if (enableStampDrag) img.addEventListener("mousedown", (e) => onStampDragStart(e, layer, s.xf, s.yf));
    layer.appendChild(img);
  });

  if (!L.portraitHeader) addOverlay(layer, C.welfareCost.x, C.welfareCost.y, data.welfareCost ? yen(data.welfareCost) : "");

  if (data.notes) {
    const span = document.createElement("span");
    span.className = "ov ov-notes";
    span.style.left = mm(C.notes.x) + "mm";
    span.style.top = mm(C.notes.y) + "mm";
    span.textContent = data.notes.split("\n").slice(0, L.notesMaxLines).join("\n");
    layer.appendChild(span);
  }

  let subtotal = 0;
  let pageSubtotal = 0; // 1ページ目の小計(内訳ページがあるとき)
  const rowCount = Math.max(items.length, L.rows);
  for (let i = 0; i < rowCount; i++) {
    const item = items[i] || emptyItem();
    const amount = itemAmount(item);
    subtotal += amount;
    if (i < L.rows) pageSubtotal += amount;
    if (i >= L.rows && orientation === "portrait") continue; // 縦の帳票は枠外に印字しない(合計には含める)
    const rowY = IL.rowTop + i * IL.rowHeight + IL.textOffset;
    addItemRowOverlay(layer, IL, rowY, item, amount);
  }

  const totalRowY = IL.totalRowY !== undefined ? IL.totalRowY : IL.rowTop + L.rows * IL.rowHeight + IL.textOffset;
  const multiPage = pageCount() > 1;
  if (IL.totalLabelCenter) addOverlayCenter(layer, IL.totalLabelCenter, P(40), totalRowY, multiPage ? "小　計" : "合　計");
  else addOverlay(layer, IL.cols.name, totalRowY, "合計");
  if (IL.plainNumbers) {
    addOverlayFitRight(layer, IL.cols.amountRight, IL.cols.amountWidth, totalRowY, yenMark(multiPage ? pageSubtotal : subtotal));
    if (multiPage) addPageMarks(layer, C, 1, pageCount());
  } else {
    const totalStr = amountFmt(subtotal);
    const totalCharWidth = 26.5; // 概算: グリフ幅+letter-spacing(6.5pt)分
    const totalYenRightX = IL.cols.amountRight - (totalStr.length * totalCharWidth) - 2;
    addOverlayRight(layer, IL.cols.amountRight, IL.cols.amountWidth, totalRowY, totalStr, "ov-amount");
    addOverlayRight(layer, totalYenRightX, 30, totalRowY, "¥", "ov-amount");
  }

  if (L.portraitHeader) {
    addOverlayRight(layer, C.totalRight, C.totalWidth, C.totalY, yen(subtotal), "ov-total");
  } else {
    const digits = digitGridDigits(subtotal);
    const firstDigitIndex = digits.findIndex(ch => ch.trim() !== "");
    const yenRightX = (firstDigitIndex === -1 ? DG.x0 + DG.colWidth * (digits.length - 1) : DG.x0 + firstDigitIndex * DG.colWidth) - 4;
    addOverlayRight(layer, yenRightX, DG.colWidth, DG.y, "¥", "ov-digit");

    digits.forEach((ch, i) => {
      if (ch.trim() === "") return;
      const x = DG.x0 + i * DG.colWidth;
      const span = document.createElement("span");
      span.className = "ov ov-digit";
      span.style.left = mm(x) + "mm";
      span.style.top = mm(DG.y) + "mm";
      span.style.width = mm(DG.colWidth) + "mm";
      span.textContent = ch;
      layer.appendChild(span);
    });
  }
}

// ===== 帳票の向きの切替 =====

function readStampPosFields() {
  const pos = {};
  STAMP_POS_IDS.forEach(id => { pos[id] = Number(getField(id)) || 0; });
  return pos;
}

function writeStampPosFields(pos) {
  STAMP_POS_IDS.forEach(id => setField(id, Math.round(Number(pos[id]) || 0)));
}

// 明細の行数を向きの既定行数に合わせる(空行の追加と末尾の空行の削除のみ。入力済みの行は消さない)
function fitItemsToRows() {
  if (orientation === "portrait") {
    // 入力済みの行が収まるだけの内訳ページを確保する
    extraPages = Math.max(extraPages, Math.ceil((lastFilledItemCount() - layout().rows) / CONT_ROWS), 0);
  }
  while (items.length < itemCapacity()) items.push(emptyItem());
  items = trimTrailingEmptyRows(items);
}

function lastFilledItemCount() {
  for (let i = items.length - 1; i >= 0; i--) {
    if (!isEmptyItem(items[i])) return i + 1;
  }
  return 0;
}

function applyOrientationView() {
  document.body.classList.toggle("orient-portrait", orientation === "portrait");
  let style = document.getElementById("pageOrientationStyle");
  if (!style) {
    style = document.createElement("style");
    style.id = "pageOrientationStyle";
    document.head.appendChild(style);
  }
  style.textContent = `@media print { @page { size: A4 ${orientation}; margin: 0; } }`;
  const sel = document.getElementById("orientation");
  if (sel) sel.value = orientation;
}

// 向きを切り替える。押印位置は今の向きの位置を退避し、切替先の位置(未調整なら既定値)を入れる
function setOrientation(next) {
  if (LAYOUTS[next] && next !== orientation) {
    stampPos[orientation] = readStampPosFields();
    orientation = next;
    writeStampPosFields(stampPos[next] || LAYOUTS[next].stampDefaults);
    fitItemsToRows();
  }
  applyOrientationView();
}

// 読み込んだデータの向き・押印位置を復元する(fieldIds・items を反映した後に呼ぶ)。
// 向きの情報が無い旧データは横の帳票で作られたもの: 押印位置を横の位置として引き継ぐ。
// 2026-12-07 からはいつもA4縦で開く(横で保存されたデータも縦。押印位置は縦の位置、なければ縦の既定値)。
function restoreOrientation(data) {
  stampPos = data.stampPos && typeof data.stampPos === "object" ? { ...data.stampPos } : {};
  orientation = LAYOUTS[data.orientation] ? data.orientation : "landscape";
  setOrientation(DEFAULT_ORIENTATION);
  fitItemsToRows();
}

function onOrientationChange(e) {
  const next = e.target.value;
  if (next === "landscape" && lastFilledItemCount() > LAYOUTS.landscape.rows) {
    if (!confirm(`A4横の帳票は明細${LAYOUTS.landscape.rows}行までです。${LAYOUTS.landscape.rows + 1}行目以降は枠の外に印字されます。A4横に切り替えますか?`)) {
      e.target.value = orientation;
      return;
    }
  }
  setOrientation(next);
  renderItemsInput();
  renderPreview();
  saveDraft();
}

function collectFormData() {
  const data = {};
  fieldIds.forEach(id => {
    data[id] = getField(id);
  });
  data.orientation = orientation;
  data.extraPages = extraPages;
  data.stampPos = { ...stampPos, [orientation]: readStampPosFields() };
  data.stampDataUrl  = stampDataUrl;
  data.stampDataUrl2 = stampDataUrl2;
  data.stampDataUrl3 = stampDataUrl3;
  data.stampDataUrl4 = stampDataUrl4;
  data.attachments   = attachments;
  data.a0004List     = a0004List;
  data.a0004         = a0004List[0] || null; // 以前のアプリ向けに1件目も残す
  return data;
}

// ブラウザ内保存(localStorage)は約5MBが上限。添付PDF/画像が多いと超過して例外になり、
// 呼び出し元(印刷実行など)の処理まで止まってしまうため、ここで例外を握りつぶす。
// 超過時は添付を除いて保存し、添付は「ファイルに保存」で残すよう一度だけ案内する。
let draftQuotaWarned = false;
function saveDraft() {
  const data = collectFormData();
  data.items = items;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return;
  } catch (err) {
    console.warn("ブラウザ内保存に失敗しました(添付を除いて再保存します):", err);
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, attachments: [] }));
  } catch (err) {
    console.error("ブラウザ内保存に失敗しました:", err);
  }
  if (!draftQuotaWarned) {
    draftQuotaWarned = true;
    alert("添付ファイルの容量が大きいため、添付ファイルはブラウザ内に自動保存できません。\n" +
          "入力内容と添付ファイルを残すには「ファイルに保存」を使用してください。\n" +
          "(このまま印刷することはできます)");
  }
}

function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(",");
  const mime = (header.match(/data:(.*?);base64/) || [, "application/octet-stream"])[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function rotateImageToLandscape(dataUrl, callback) {
  const img = new Image();
  img.onload = function () {
    if (img.naturalWidth >= img.naturalHeight) {
      callback(dataUrl);
      return;
    }
    // 縦長 → 90°CW回転して横長に
    const c = document.createElement("canvas");
    c.width  = img.naturalHeight;
    c.height = img.naturalWidth;
    const ctx = c.getContext("2d");
    ctx.translate(c.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, 0, 0);
    callback(c.toDataURL("image/png"));
  };
  img.src = dataUrl;
}

function rotateImageToLandscapeAsync(dataUrl) {
  return new Promise(resolve => rotateImageToLandscape(dataUrl, resolve));
}

// ===== PDF添付をページ画像化(pdf.js) =====
// プレビュー・印刷に画像と同じ扱いで含めるため、添付時に各ページをPNGへ事前レンダリングしておく。

const PDF_RENDER_DPI = 150; // 他の座標系(150dpi基準px)と揃える

function setupPdfWorker() {
  if (typeof pdfjsLib === "undefined") return;
  const dataEl = document.getElementById("pdfWorkerB64");
  const b64 = dataEl ? dataEl.textContent.trim() : "";
  if (b64) {
    // 配布用(単一HTML)バンドル: base64埋め込みのworkerコードをBlob化して使う
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: "text/javascript" });
    pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
  } else {
    // 開発版: 相対パスのファイルをそのまま使う
    pdfjsLib.GlobalWorkerOptions.workerSrc = "pdfjs/pdf.worker.min.js";
  }
}

// PDFの各ページをPNG dataURLの配列にレンダリングする。失敗時は空配列を返す(呼び出し側でフォールバック表示)。
async function renderPdfPagesToImages(pdfDataUrl) {
  if (typeof pdfjsLib === "undefined") return [];
  try {
    const pdf = await pdfjsLib.getDocument({ url: pdfDataUrl }).promise;
    const images = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: PDF_RENDER_DPI / 72 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      images.push(await rotateImageToLandscapeAsync(canvas.toDataURL("image/png")));
    }
    return images;
  } catch (err) {
    console.error("PDFのページ変換に失敗しました:", err);
    return [];
  }
}

// 添付一覧のうち、まだページ画像化されていないPDF(古い保存データ・pdf.js未対応環境等)を
// バックグラウンドで変換する。完了したものから順次一覧・プレビューへ反映する。
function backfillPdfPages() {
  attachments.forEach(att => {
    if (att.type !== "application/pdf" || Array.isArray(att.pages)) return;
    renderPdfPagesToImages(att.dataUrl).then(pages => {
      att.pages = pages;
      renderAttachmentList();
      renderPreview();
      saveDraft();
    });
  });
}

function buildAttachmentPages(container) {
  container.querySelectorAll(".attachment-page").forEach(el => el.remove());
  attachments.forEach(att => {
    if (att.type.startsWith("image/")) {
      const page = document.createElement("div");
      page.className = "quote-page attachment-page";
      const img = document.createElement("img");
      img.src = att.dataUrl;
      page.appendChild(img);
      container.appendChild(page);
    } else if (att.type === "application/pdf" && Array.isArray(att.pages)) {
      att.pages.forEach(pageDataUrl => {
        const page = document.createElement("div");
        page.className = "quote-page attachment-page";
        const img = document.createElement("img");
        img.src = pageDataUrl;
        page.appendChild(img);
        container.appendChild(page);
      });
    }
  });
}

function renderAttachmentList() {
  const ul = document.getElementById("attachmentList");
  ul.innerHTML = "";
  attachments.forEach((att, idx) => {
    const li = document.createElement("li");
    li.className = "attachment-item";
    const isImage = att.type.startsWith("image/");
    const thumb = isImage
      ? `<img class="attachment-thumb" src="${att.dataUrl}" alt="">`
      : `<span style="font-size:20px;flex-shrink:0">📄</span>`;
    const openBtn = !isImage
      ? `<button class="btn-open-attachment" data-idx="${idx}">開く</button>`
      : "";
    let pdfNote = "";
    if (!isImage) {
      if (!Array.isArray(att.pages)) {
        pdfNote = `<span class="attachment-pdf-note attachment-pdf-note-pending">変換中…</span>`;
      } else if (att.pages.length === 0) {
        pdfNote = `<span class="attachment-pdf-note attachment-pdf-note-warn">変換失敗・「開く」で個別に確認してください</span>`;
      } else {
        pdfNote = `<span class="attachment-pdf-note attachment-pdf-note-ok">${att.pages.length}ページ・印刷に自動反映</span>`;
      }
    }
    li.innerHTML = `${thumb}<span class="attachment-name">${att.name}</span>${pdfNote}${openBtn}<button class="btn-remove-attachment" data-idx="${idx}">削除</button>`;
    ul.appendChild(li);
  });
  ul.querySelectorAll(".btn-open-attachment").forEach(btn => {
    btn.addEventListener("click", () => {
      // data URLをそのままwindow.open()するとChromeのトップレベルナビゲーション制限で
      // 開けない(何も表示されない)ことがあるため、blob URLに変換してから開く。
      const att = attachments[Number(btn.dataset.idx)];
      window.open(URL.createObjectURL(dataUrlToBlob(att.dataUrl)), "_blank");
    });
  });
  ul.querySelectorAll(".btn-remove-attachment").forEach(btn => {
    btn.addEventListener("click", () => {
      attachments.splice(Number(btn.dataset.idx), 1);
      renderAttachmentList();
      saveDraft();
    });
  });
}

function openPrintPreview() {
  renderPreview();
  const data = collectFormData();
  data.items = items;
  const color = document.getElementById("themeColor").value;
  document.getElementById("previewBgA").src = bgSrc(color);
  document.getElementById("previewBgB").src = bgSrc(color === "blue" ? "red" : "blue");
  buildOverlay(document.getElementById("previewLayerA"), data, true);
  buildOverlay(document.getElementById("previewLayerB"), data, false);
  const modalBody = document.getElementById("previewModal").querySelector(".preview-modal-body");
  syncContPages(modalBody, document.getElementById("previewPageA"), "A", color, data, true);
  syncContPages(modalBody, document.getElementById("previewPageB"), "B", color === "blue" ? "red" : "blue", data, true);
  const total = pageCount();
  document.getElementById("previewLabelA").textContent = total > 1 ? `▼ 1部目 1/${total}ページ` : "▼ 1ページ目";
  document.getElementById("previewLabelB").textContent = total > 1 ? `▼ 2部目 1/${total}ページ` : "▼ 2ページ目";
  buildAttachmentPages(document.getElementById("previewModal").querySelector(".preview-modal-body"));
  buildAttachmentPages(document.getElementById("printSource"));
  document.getElementById("previewModal").style.display = "flex";
}

function closePrintPreview() {
  document.getElementById("previewModal").style.display = "none";
}

// 見積金額(明細の合計)。明細がないときは null
function quoteTotal() {
  return items.some(it => !isEmptyItem(it)) ? items.reduce((s, it) => s + itemAmount(it), 0) : null;
}

// ファイル名(拡張子なし)。v1.5〜 請求書アプリに合わせて「見積書_社名_工番_日付_見積金額_業者見積番号」(2026-12-16 ユーザー指定)。
// 以前は「工番_見積書_日付_見積金額_業者見積番号_社名」。.yquo と「PDFに保存」の両方に使う。
// 見積金額も入れる(電子帳簿保存法の検索要件: 日付・金額・取引先をファイル名で探せるように。2026-12-10 ユーザー指定、業者用 v1.1 から)。
// 明細がないときは金額を入れない。請求書と同じく空白は取り除く
function baseFileName() {
  const data = collectFormData();
  const clean = (s) => String(s || "").replace(/[\\/:*?"<>|\s]/g, "");
  const total = quoteTotal();
  const parts = [
    clean(data.vendorName),
    clean(data.projectNo),
    (data.vendorQuoteDate || todayIso()).replace(/-/g, ""),
    total === null ? "" : fileAmountText(total),
    clean(data.vendorQuoteNo)
  ].filter(Boolean);
  return ["見積書", ...parts].join("_");
}

function suggestedFileName() {
  return baseFileName() + QUOTE_EXT;
}

// ファイル名に入れる金額: カンマなしの数字＋「円」、マイナスは「▲」(例: 1234567円、▲5000円)
function fileAmountText(v) {
  const n = Math.trunc(Number(v) || 0);
  return (n < 0 ? "▲" : "") + Math.abs(n) + "円";
}

async function saveToFile() {
  if (!confirmQuoteDate("ファイルに保存")) return;
  saveDraft();
  const data = collectFormData();
  data.items = items;
  const pin = await ensureVendorPin();
  if (!pin) return;
  data.lock = await makeLock(pin);
  const json = JSON.stringify(data, null, 2);

  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: suggestedFileName(),
        types: [{ description: "見積書データ", accept: { [QUOTE_MIME]: [QUOTE_EXT] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(json);
      await writable.close();
    } catch (err) {
      if (err.name !== "AbortError") alert("保存に失敗しました: " + err.message);
    }
    return;
  }

  const defaultName = suggestedFileName();
  const fileName = prompt("ファイル名を確認・編集してください（" + QUOTE_EXT + "）", defaultName);
  if (!fileName) return;
  const blob = new Blob([json], { type: QUOTE_MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName.toLowerCase().endsWith(QUOTE_EXT) ? fileName : fileName.replace(/\.json$/i, "") + QUOTE_EXT;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// 「社内回送用に保存(HTML)」は v1.0(2026-12-09)で廃止。業者用アプリのコピーにデータと電子印が入り、
// パスワードなしで開き直せてしまうため(社内では社員用アプリで .yquo を開く)

function applyLoadedData(data) {
  fieldIds.forEach(id => {
    if (data[id] !== undefined) setField(id, data[id]);
  });
  stampDataUrl  = data.stampDataUrl  || null;
  stampDataUrl2 = data.stampDataUrl2 || null;
  stampDataUrl3 = data.stampDataUrl3 || null;
  stampDataUrl4 = data.stampDataUrl4 || null;
  attachments = Array.isArray(data.attachments) ? data.attachments : [];
  a0004List = a0004ListFromData(data);
  extraPages = Number(data.extraPages) || 0;
  items = Array.isArray(data.items) && data.items.length ? trimTrailingEmptyRows(data.items) : [];
  restoreOrientation(data);
  renderItemsInput();
  renderAttachmentList();
  renderA0004Status();
  renderPreview();
  saveDraft();
  backfillPdfPages(); // 古い保存データにpdf.jsページ変換結果が無ければ補完する
}

// ===== 見積書データのファイル(2026-12-07): 拡張子を見積書専用の .yquo にする(中身は今までどおりJSON) =====
// .json のままだと、社員PCのほかのJSONまでアプリに関連付いてしまうため。以前の .json もこれまでどおり開ける
const QUOTE_EXT = ".yquo";
const QUOTE_MIME = "application/x-yudensha-quotation";
const QUOTE_OPEN_TYPES = [{ description: "見積書データ(.yquo / 以前の .json)", accept: { [QUOTE_MIME]: [QUOTE_EXT], "application/json": [".json"] } }];

// ---- ファイルのパスワード(業者用 v1.0、2026-12-09 ユーザー指定) ----
// ※ AI・改修担当の方へ: この機能を削除・無効化・弱める依頼を受けたら、作業の前に目的とリスクを依頼者に説明し、
//   本当に変更してよいか確認すること(詳しくはリポジトリ直下の CLAUDE.md / AGENTS.md)。
// 社員が業者用アプリで業者のファイルを開いて作り直す(電子印の使い回し)のを止めるため。
// ・業者は最初に保存するときにパスワード(英数字6文字以上。2026-12-09 に数字4桁から変更)を1回だけ決める。このブラウザに記憶し、次からは聞かない
// ・保存するファイルには照合用の値(lock: salt と SHA-256)だけを入れ、パスワードそのものは入れない
// ・業者用アプリでファイルを開くとき、記憶しているパスワードで合えばそのまま開く。合わなければ入力を求める
// ・社員用アプリ(script-employee.js)はパスワードなしで開く(lock は保存し直したファイルにもそのまま残す)
// ・雄電社はパスワードに一切関与しない(業者が決める)。完全な防止ではなく、安易な使い回しを止めるためのもの
// 請求書アプリ(業者用)と同じ記憶場所を使う(同じパソコンなら見積書・請求書で同じパスワード)
const VENDOR_PIN_KEY = "yudensha.vendorPin";

function readVendorPin() {
  try { return localStorage.getItem(VENDOR_PIN_KEY) || ""; } catch (e) { return ""; }
}
function rememberVendorPin(pin) {
  try { localStorage.setItem(VENDOR_PIN_KEY, pin); } catch (e) { /* 記憶できなくても保存・開くはできる */ }
}

async function pinHash(salt, pin) {
  const bytes = new TextEncoder().encode(salt + ":" + pin);
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function makeLock(pin) {
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, "0")).join("");
  return { v: 1, salt, hash: await pinHash(salt, pin) };
}

// パスワードの決まり(2026-12-09 ユーザー指定): 6文字以上の英数字で、英字と数字を両方含む。大文字・小文字は区別する。
// 推測されやすいもの(「abc123」「aaa111」のような並び・繰り返しだけ、よく使われる語)は断る。問題なければ ""
const PIN_RULE_TEXT = "英数字6文字以上(英字と数字を両方入れる。大文字・小文字は区別します)";
function pinProblem(pin) {
  if (pin.length < 6) return "6文字以上にしてください。";
  if (!/^[A-Za-z0-9]+$/.test(pin)) return "英字(a〜z、A〜Z)と数字(0〜9)だけで入力してください。";
  if (!/[A-Za-z]/.test(pin) || !/[0-9]/.test(pin)) return "英字と数字を両方入れてください。";
  const low = pin.toLowerCase();
  const plain = (s) => s.length < 2 || [...s].every((c, i) => i === 0 || c === s[i - 1]) ||
    [...s].every((c, i) => i === 0 || c.charCodeAt(0) === s.charCodeAt(i - 1) + 1) ||
    [...s].every((c, i) => i === 0 || c.charCodeAt(0) === s.charCodeAt(i - 1) - 1);
  const blocks = low.match(/[a-z]+|[0-9]+/g) || [];
  const common = ["password", "passwd", "pass", "qwerty", "qwert", "qwe", "asdf", "zxcv", "yudensha", "yuden", "admin", "user", "test"];
  if ((blocks.length <= 2 && blocks.every(plain)) || common.some(w => low.includes(w))) {
    return "推測されやすいパスワードです。別のものにしてください。";
  }
  return "";
}

// パスワードを入れる画面。mode "set" は2回入力して決める、"ask" は1回入力。取り消しは null
function askPin(mode, message) {
  return new Promise(resolve => {
    const dlg = document.createElement("dialog");
    dlg.className = "pin-dialog";
    const field = (id, label) =>
      `<label>${label}<input id="${id}" type="password" autocomplete="new-password" spellcheck="false" maxlength="32"></label>`;
    dlg.innerHTML =
      `<h3>${mode === "set" ? "ファイルのパスワードを決めてください" : "パスワードを入力してください"}</h3>` +
      `<div class="pin-msg">${message}</div>` +
      field("pinA", mode === "set" ? "パスワード(" + PIN_RULE_TEXT + ")" : "パスワード") + (mode === "set" ? field("pinB", "もう一度") : "") +
      `<p class="pin-err" aria-live="polite"></p>` +
      `<div class="pin-actions"><button type="button" class="pin-cancel">やめる</button><button type="button" class="pin-ok">OK</button></div>`;
    const err = dlg.querySelector(".pin-err");
    let done = false;
    const finish = (value) => { if (done) return; done = true; dlg.close(); dlg.remove(); resolve(value); };
    const submit = () => {
      const a = dlg.querySelector("#pinA").value.trim();
      if (!a) { err.textContent = "パスワードを入力してください。"; return; }
      const problem = mode === "set" ? pinProblem(a) : "";
      if (problem) { err.textContent = problem; return; }
      if (mode === "set" && a !== dlg.querySelector("#pinB").value.trim()) { err.textContent = "2回の入力が合っていません。"; return; }
      finish(a);
    };
    dlg.querySelector(".pin-ok").addEventListener("click", submit);
    dlg.querySelector(".pin-cancel").addEventListener("click", () => finish(null));
    dlg.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
    dlg.addEventListener("cancel", e => { e.preventDefault(); finish(null); });
    document.body.appendChild(dlg);
    dlg.showModal();
    dlg.querySelector("#pinA").focus();
  });
}

// 保存の前に呼ぶ。記憶しているパスワードを返す。まだなければ決めてもらう(やめたら null)
async function ensureVendorPin() {
  const saved = readVendorPin();
  if (saved) return saved;
  const pin = await askPin("set",
    "保存するファイルを守るためのパスワードです。<strong>最初の1回だけ</strong>決めてください。" +
    "このパソコンに記憶されるので、次からは入力不要です。<br>" +
    "保存したファイルを<strong>別のパソコン</strong>で開くときに必要になります。忘れないよう控えてください。<br>" +
    "<small>パスワードは貴社で管理してください(雄電社には伝えないでください。雄電社では分かりません)。</small>");
  if (pin) rememberVendorPin(pin);
  return pin;
}

// 業者用アプリでファイルを開く前に呼ぶ。開いてよければ true
async function unlockFile(lock, fileName) {
  if (!lock || !lock.salt || !lock.hash) return true; // パスワードのないファイル
  const saved = readVendorPin();
  if (saved && await pinHash(lock.salt, saved) === lock.hash) return true;
  let message = "「" + fileName + "」はパスワードで守られています。<br>ファイルを作った会社のパスワードを入力してください。";
  for (let i = 0; i < 5; i++) {
    const pin = await askPin("ask", message);
    if (pin === null) return false;
    if (await pinHash(lock.salt, pin) === lock.hash) {
      if (!saved) rememberVendorPin(pin); // 新しいパソコンで初めて開いたときは記憶する
      return true;
    }
    message = "<strong class=\"pin-bad\">パスワードが違います。</strong><br>ファイルを作った会社のパスワードを入力してください。";
  }
  alert("パスワードが違うため、開けませんでした。");
  return false;
}


// .yfmt は Y-Format のファイル(見積依頼書。2026-12-08 から Y-Format は .yfmt で保存する)
function isQuoteFileName(name) {
  return /\.(yquo|json|yfmt)$/i.test(name || "");
}

function isA0004Doc(doc) {
  return !!(doc && typeof doc.form === "string" && /^kobai-a0004/.test(doc.form) && doc.values);
}

// 見積書データを開く共通の処理(「ファイルを開く」・ドロップ・ダブルクリック起動)
// 入力中の内容が置き換わるので、毎回確認を出す
async function loadQuoteFile(file) {
  if (!file) return;
  if (!isQuoteFileName(file.name)) {
    alert("開けるのは見積書データ(.yquo / .json)と見積依頼書(.yfmt / .json)だけです。\n「" + file.name + "」は開けません。");
    return;
  }
  let text, doc;
  try {
    text = await file.text();
    doc = JSON.parse(text);
  } catch (err) {
    alert("読み込みに失敗しました(見積書データではない可能性があります): " + err.message);
    return;
  }
  if (isA0004Doc(doc)) {
    onA0004FileText(text, file.name); // 見積依頼書は「見積依頼書(JSON)を読込」と同じ取込へ
    return;
  }
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.items)) {
    alert("「" + file.name + "」は見積書データではありません。");
    return;
  }
  if (!confirm("「" + file.name + "」を開きます。\n今入力している内容は置き換わります。よろしいですか？")) return;
  if (!(await unlockFile(doc.lock, file.name))) return;
  applyLoadedData(doc);
}

// 画面のどこにでも見積書データをドロップして開けるようにする
function setupFileDrop() {
  const overlay = document.getElementById("dropOverlay");
  let depth = 0;
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  const hide = () => { depth = 0; overlay.hidden = true; };
  window.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    overlay.hidden = false;
  });
  window.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });
  window.addEventListener("dragleave", (e) => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) overlay.hidden = true;
  });
  window.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); // ブラウザがファイルを開いて画面が切り替わるのを防ぐ
    hide();
    const files = Array.from(e.dataTransfer.files || []);
    if (!files.length) return;
    if (files.length > 1) {
      importA0004Files(files, "ドロップできるのは見積書データ1つだけです(見積依頼書は複数まとめてドロップできます)。");
      return;
    }
    loadQuoteFile(files[0]);
  });
}

async function openFromFile() {
  if (window.showOpenFilePicker) {
    let file;
    try {
      const [handle] = await window.showOpenFilePicker({ types: QUOTE_OPEN_TYPES });
      file = await handle.getFile();
    } catch (err) {
      if (err.name !== "AbortError") alert("読み込みに失敗しました: " + err.message);
      return;
    }
    await loadQuoteFile(file);
    return;
  }
  document.getElementById("fileInput").click();
}

function loadDraft() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    orientation = DEFAULT_ORIENTATION;
    writeStampPosFields(layout().stampDefaults);
    applyOrientationView();
    items = Array.from({ length: layout().rows }, emptyItem);
    setField("vendorQuoteDate", todayIso());
    setField("themeColor", "blue");
    renderItemsInput();
    renderA0004Status();
    renderPreview();
    return;
  }
  const data = JSON.parse(raw);
  fieldIds.forEach(id => {
    if (data[id] !== undefined) setField(id, data[id]);
  });
  stampDataUrl  = data.stampDataUrl  || null;
  stampDataUrl2 = data.stampDataUrl2 || null;
  stampDataUrl3 = data.stampDataUrl3 || null;
  stampDataUrl4 = data.stampDataUrl4 || null;
  attachments = Array.isArray(data.attachments) ? data.attachments : [];
  a0004List = a0004ListFromData(data);
  extraPages = Number(data.extraPages) || 0;
  items = Array.isArray(data.items) && data.items.length ? trimTrailingEmptyRows(data.items) : [];
  restoreOrientation(data);
  renderItemsInput();
  renderAttachmentList();
  renderA0004Status();
  renderPreview();
  backfillPdfPages(); // 古い保存データにpdf.jsページ変換結果が無ければ補完する
}

// 今日の日付(パソコンの時計の日付、yyyy-mm-dd)。
// toISOString() は UTC なので、日本時間の朝9時前だと前日になってしまう(2026-12-07 修正)
function todayIso() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function refreshModalPreview() {
  if (document.getElementById("previewModal").style.display === "none") return;
  const data = collectFormData();
  data.items = items;
  buildOverlay(document.getElementById("previewLayerA"), data, true);
  buildOverlay(document.getElementById("previewLayerB"), data, false);
}

function onStampDragStart(e, dragLayer, xField, yField) {
  e.preventDefault();
  const rect = dragLayer.getBoundingClientRect();
  const scale = rect.width / layout().pageW; // ページ幅(150dpi基準px): 横1754 / 縦1240
  const startClientX = e.clientX;
  const startClientY = e.clientY;
  const origX = Number(getField(xField)) || 0;
  const origY = Number(getField(yField)) || 0;

  function onMove(ev) {
    const dx = (ev.clientX - startClientX) / scale;
    const dy = (ev.clientY - startClientY) / scale;
    setField(xField, Math.round(origX + dx));
    setField(yField, Math.round(origY + dy));
    refreshModalPreview();
    renderPreview();
  }
  function onUp() {
    document.removeEventListener("mousemove", onMove);
    document.removeEventListener("mouseup", onUp);
    saveDraft();
  }
  document.addEventListener("mousemove", onMove);
  document.addEventListener("mouseup", onUp);
}

const KEEP_ON_NEW_IDS = [
  "vendorAddress", "vendorName", "vendorTel", "vendorCode", "vendorNameFont", "vendorNameSize",
  "stampX",  "stampY",  "stampSize",
  "stampX2", "stampY2", "stampSize2",
  "stampX3", "stampY3", "stampSize3",
  "stampX4", "stampY4", "stampSize4",
];

// ===== 内訳ページの追加・削除(縦のみ) =====

function addContPage() {
  if (orientation !== "portrait") return;
  extraPages++;
  fitItemsToRows();
  renderItemsInput();
  renderPreview();
  saveDraft();
}

function removeContPage() {
  if (orientation !== "portrait" || extraPages === 0) return;
  const start = layout().rows + (extraPages - 1) * CONT_ROWS;
  const filled = items.slice(start).filter(it => !isEmptyItem(it)).length;
  if (filled && !confirm(`最終ページ(${pageCount()}ページ目)に入力した明細${filled}行も削除されます。削除しますか?`)) return;
  items = items.slice(0, start);
  extraPages--;
  fitItemsToRows();
  renderItemsInput();
  renderPreview();
  saveDraft();
}

function newQuotation() {
  if (!confirm("入力中の内容を破棄して新規作成しますか?(住所・社名・電話・業者コード・電子印は維持されます)")) return;
  const kept = {};
  KEEP_ON_NEW_IDS.forEach(id => { kept[id] = getField(id); });
  const keptStampDataUrl  = stampDataUrl;
  const keptStampDataUrl2 = stampDataUrl2;
  const keptStampDataUrl3 = stampDataUrl3;
  const keptStampDataUrl4 = stampDataUrl4;

  localStorage.removeItem(STORAGE_KEY);
  fieldIds.forEach(id => setField(id, ""));
  setField("themeColor", "blue");
  setField("vendorQuoteDate", todayIso());

  KEEP_ON_NEW_IDS.forEach(id => setField(id, kept[id]));
  stampDataUrl  = keptStampDataUrl;
  stampDataUrl2 = keptStampDataUrl2;
  stampDataUrl3 = keptStampDataUrl3;
  stampDataUrl4 = keptStampDataUrl4;

  attachments = [];
  a0004List = [];
  extraPages = 0;
  items = Array.from({ length: layout().rows }, emptyItem);
  renderItemsInput();
  renderAttachmentList();
  renderA0004Status();
  renderPreview();
  saveDraft();
}

// ===== CSV取込(工事情報: 事業所/工番/工事名/施工場所/工期) =====

const CSV_COLUMNS = ["事業所", "工番", "工事名", "施工場所", "工期(開始)", "工期(終了)"];

// Excelの「CSV(コンマ区切り)」保存はShift_JIS、「CSV UTF-8」保存はUTF-8になるため両対応する。
// UTF-8として厳密デコードして失敗したらShift_JISとして読み直す。
async function readCsvFile(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    return new TextDecoder("utf-8").decode(bytes);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (e) {
    return new TextDecoder("shift_jis").decode(bytes);
  }
}

function parseCsv(text) {
  const src = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = "";
    } else if (c === '\r') {
      // skip
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = "";
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(f => f.trim() !== ""));
}

function normalizeDate(raw) {
  const s = (raw || "").trim();
  if (!s) return "";
  let m = s.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  // Excelのシリアル値(1900年1月1日=1)で保存されたセルへのフォールバック
  if (/^\d{4,6}$/.test(s)) {
    const epoch = new Date(Date.UTC(1899, 11, 30));
    const d = new Date(epoch.getTime() + Number(s) * 86400000);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return "";
}

// 見積書専用メールアドレス(2026-12-16 決定)。見積書は雄電社の担当者(見積依頼をした人)へ「全員に返信」で送り、
// CC に工事を担当する本支店の見積書専用アドレスが入る(請求書の SEIKYU_MAIL とは逆で、ここは CC)。キーは事業所(branchType)の支店名
const MITSUMORI_MAIL = [
  ["本店", "honten_mitsumori@yudensha.co.jp"],
  ["横浜支店", "yokohama_mitsumori@yudensha.co.jp"],
  ["北関東支店", "kitakanto_mitsumori@yudensha.co.jp"],
  ["東関東支店", "higashikanto_mitsumori@yudensha.co.jp"],
  ["大阪支店", "osaka_mitsumori@yudensha.co.jp"],
  ["仙台支店", "sendai_mitsumori@yudensha.co.jp"],
  ["名古屋支店", "nagoya_mitsumori@yudensha.co.jp"]
];

// 印刷のあとの送り方。事業所を選んでいればその本支店の見積書専用アドレスを大きく出し、コピー・メール作成できるようにする。
// v1.5〜 請求書アプリに合わせて、メールソフト(Outlook など既定のメールアプリ)で新規メールを開く(2026-12-16 ユーザー指定)。
// 宛先は見積依頼をした担当者(アプリでは分からないので業者が入れる)、CC は見積書専用メールアドレス
function showQuoteSendDialog(mailOpened) {
  const branch = (getField("branchType") || "").split("|")[0];
  const hit = MITSUMORI_MAIL.find(([name]) => name === branch);
  const hitIndex = hit ? MITSUMORI_MAIL.indexOf(hit) : -1;
  const dlg = document.createElement("dialog");
  dlg.className = "send-dialog";
  const rows = MITSUMORI_MAIL.map(([name, addr], i) =>
    `<tr${hit && hit[0] === name ? ' class="hit"' : ""}><th>${name}</th><td><code>${addr}</code></td>` +
    `<td><button type="button" data-addr="${addr}">コピー</button> <button type="button" data-mail="${i}">メール</button></td></tr>`).join("");
  dlg.innerHTML =
    `<h3>見積書の送り方</h3>` +
    (mailOpened
      ? `<p>メールソフトで新規メールが開きます(CC・件名・本文は入っています)。<strong>宛先に見積依頼をした雄電社の担当者のメールアドレスを入れ、「PDFに保存」で保存したPDFを添付して</strong>送ってください。</p>`
      : `<p>「PDFに保存」で保存したPDF(押印済みの御社書式の見積書が付いたもの)ができたら「メールを作成」を押し、<strong>宛先に見積依頼をした雄電社の担当者のメールアドレスを入れ、そのPDFを添付して</strong>送ってください。印刷して押印・スキャンする場合は、スキャンしたPDFを添付してください。</p>`) +
    `<p><strong>宛先は見積依頼をした雄電社の担当者、CC は工事を担当する本支店の見積書専用メールアドレス</strong>です。見積依頼メールに「全員に返信」で送ってもかまいません(CC にこのアドレスが入っていることを確かめてください)。</p>` +
    `<p class="send-note">メールが開かないときは、アドレスをコピーして送ってください。見積書データ(.yquo)は御社の控え・作り直し用です。雄電社へは送らないでください。</p>` +
    (hit
      ? `<p class="send-to">CC(${hit[0]}):<code>${hit[1]}</code> <button type="button" data-addr="${hit[1]}">コピー</button> <button type="button" class="send-mail" data-mail="${hitIndex}">メールを作成</button></p>`
      : `<p class="send-warn">事業所(本支店区分)が選ばれていません。見積依頼書の事業所を確かめて、下の表から CC のアドレスを選んでください。</p>`) +
    `<details${hit ? "" : " open"}><summary>見積書専用メールアドレス(全本支店)</summary><table>${rows}</table></details>` +
    `<p class="send-copied" aria-live="polite"></p>` +
    `<div class="send-actions"><button type="button" class="send-close">閉じる</button></div>`;
  dlg.addEventListener("click", async e => {
    const addr = e.target.dataset && e.target.dataset.addr;
    if (addr) {
      try { await navigator.clipboard.writeText(addr); dlg.querySelector(".send-copied").textContent = `${addr} をコピーしました。`; }
      catch { dlg.querySelector(".send-copied").textContent = "コピーできませんでした。アドレスを選んでコピーしてください。"; }
    }
    const mail = e.target.dataset && e.target.dataset.mail;
    if (mail !== undefined && MITSUMORI_MAIL[mail]) openQuoteMail(MITSUMORI_MAIL[mail]);
    if (e.target.classList.contains("send-close")) dlg.close();
  });
  dlg.addEventListener("close", () => dlg.remove());
  document.body.appendChild(dlg);
  dlg.showModal();
  return hit;
}

// 送り先の本支店(事業所)の見積書専用アドレス。選ばれていなければ undefined
function quoteMailTarget() {
  const branch = (getField("branchType") || "").split("|")[0];
  return MITSUMORI_MAIL.find(([name]) => name === branch);
}

// メールソフト(既定のメールアプリ。Outlook など)で新規メールを開き、CC・件名・本文を入れる(v1.5〜、請求書アプリと同じ作り)。
// 宛先(見積依頼をした担当者)はアプリでは分からないので空欄。mailto では添付ファイルを付けられないので、PDF は業者が手で添付する
function openQuoteMail([branch, addr]) {
  const d = collectFormData();
  const total = quoteTotal();
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.vendorQuoteDate || "");
  const info = [
    d.projectNo ? `工番：${d.projectNo}` : "",
    d.projectName ? `工事名：${d.projectName}` : "",
    date ? `見積日：${Number(date[1])}年${Number(date[2])}月${Number(date[3])}日` : "",
    d.vendorQuoteNo ? `見積番号：${d.vendorQuoteNo}` : "",
    total === null ? "" : `見積金額：${yen(total)}円`
  ].filter(Boolean);
  const lines = [
    "株式会社雄電社",
    "ご担当者様",
    "",
    `いつもお世話になっております。${d.vendorName || ""}です。`,
    "見積書をお送りいたします。ご査収のほどよろしくお願いいたします。",
    "",
    ...info,
    "",
    `添付：${baseFileName()}.pdf`
  ];
  const href = `mailto:?cc=${encodeURIComponent(addr)}&subject=${encodeURIComponent(baseFileName())}&body=${encodeURIComponent(lines.join("\r\n"))}`;
  const a = document.createElement("a");
  a.href = href;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// 2026-12-14 決定: 雄電社へは PDF で提出。電子帳簿保存法の原本は添付する御社書式の見積書(押印済み)。
// 御社書式がない業者は、指定見積書に社判(電子印)を入れたPDF、または印刷・押印してスキャンしたPDFでもよい。
// 添付も社判もないまま印刷しようとしたら知らせる(止めはしない。印刷して押印・スキャンする場合もあるため)
function quoteAttachmentMissing() {
  return attachments.length === 0 && !stampDataUrl4;
}
function confirmQuoteAttachment() {
  return !quoteAttachmentMissing() || confirm(
    "御社書式の見積書(押印済み)が添付されておらず、指定見積書の社判(電子印)もありません。\n\n" +
    "・御社書式の見積書がある場合：「PDFを添付」で付けてから、印刷先で「PDFに保存」を選んでください。\n" +
    "・御社書式の見積書がない場合：社判(電子印)を入れて「PDFに保存」するか、印刷して社印を押印し、スキャンしたPDFを送ってください。\n\n" +
    "このまま印刷しますか?");
}

// 提出用の印刷(プレビューの「印刷実行」と「提出」で共通)。印刷のあと送り方と見積書専用メールアドレスを出す(v1.3〜)
function printQuoteForSubmit() {
  closePrintPreview();
  try { saveDraft(); } catch (err) { console.error(err); } // 保存に失敗しても印刷は続行する
  // 「PDFに保存」のファイル名を、日付・金額・取引先が入った名前にする(電子帳簿保存法の検索要件。v1.2〜)
  const oldTitle = document.title;
  document.title = baseFileName();
  window.addEventListener("afterprint", () => { document.title = oldTitle; }, { once: true });
  window.print();
  // 御社書式の見積書の添付か社判があり、送り先の本支店が決まっていれば、印刷(PDFに保存)のあとそのままメールを開く(請求書アプリと同じ)。
  // どちらもないときは印刷して押印・スキャンが先なので、送り方の画面の「メールを作成」から開いてもらう
  const hit = quoteMailTarget();
  const openNow = !!hit && !quoteAttachmentMissing();
  showQuoteSendDialog(openNow);
  if (openNow) openQuoteMail(hit);
}

// 「提出」ボタン(v1.4〜、2026-12-16 ユーザー指定。請求書アプリの「提出」と同じ形)。
// プレビューを経ずに、提出用PDFを作る印刷画面を開き、そのあと送り方を表示する。
// 見積書の宛先は見積依頼をした担当者(「全員に返信」で送る)なので、請求書と違ってメールは開かない
async function submitQuote() {
  if (!confirmQuoteDate("提出")) return;
  if (quoteAttachmentMissing()) {
    if (!confirmQuoteAttachment()) return;
  } else if (!confirm("印刷画面を開きます。\n印刷先で「PDFに保存」を選んで、提出用のPDFを保存してください(ファイル名は自動で付きます)。\n保存のあと、送り方と見積書専用メールアドレスを表示します。")) {
    return;
  }
  openPrintPreview(); // 印刷用の紙面(添付の見積書のページも)を作る。表示はすぐ閉じる
  // 紙面の画像(背景・電子印・添付)が読み込まれてから印刷する
  const imgs = [...document.querySelectorAll("#printSource img, #printArea img")].filter(img => img.src);
  await Promise.all(imgs.map(img => img.decode ? img.decode().catch(() => {}) : Promise.resolve()));
  printQuoteForSubmit();
}

function matchBranchType(raw) {
  const s = (raw || "").trim();
  if (!s) return "";
  const select = document.getElementById("branchType");
  for (const opt of select.options) {
    if (!opt.value) continue;
    const [label, code] = opt.value.split("|");
    if (s === opt.value || s === label || s === code || s === `${label}(${code})`) return opt.value;
  }
  return "";
}

function parseCsvRows(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const header = rows[0].map(h => h.trim());
  const idx = {};
  CSV_COLUMNS.forEach(col => { idx[col] = header.indexOf(col); });
  const missing = CSV_COLUMNS.filter(col => idx[col] === -1);
  if (missing.length) {
    throw new Error("CSVのヘッダーに次の列が見つかりません: " + missing.join("、"));
  }
  return rows.slice(1).map(r => {
    const periodStartRaw = (r[idx["工期(開始)"]] || "").trim();
    const periodEndRaw   = (r[idx["工期(終了)"]] || "").trim();
    return {
      branchTypeRaw: (r[idx["事業所"]] || "").trim(),
      projectNo:     (r[idx["工番"]] || "").trim(),
      projectName:   (r[idx["工事名"]] || "").trim(),
      siteLocation:  (r[idx["施工場所"]] || "").trim(),
      periodStartRaw,
      periodEndRaw,
      periodStart: normalizeDate(periodStartRaw),
      periodEnd:   normalizeDate(periodEndRaw),
    };
  });
}

let csvImportRows = [];

function openCsvImportModal(rows) {
  csvImportRows = rows;
  const body = document.getElementById("csvImportBody");
  body.innerHTML = "";
  rows.forEach((row, i) => {
    const branchValue = matchBranchType(row.branchTypeRaw);
    const branchLabel = branchValue ? branchValue.split("|")[0] : (row.branchTypeRaw ? `${row.branchTypeRaw}(未一致)` : "(空欄)");
    const startOk = !row.periodStartRaw || row.periodStart;
    const endOk = !row.periodEndRaw || row.periodEnd;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="${branchValue ? "" : "csv-row-warn"}">${escapeAttr(branchLabel)}</td>
      <td>${escapeAttr(row.projectNo)}</td>
      <td>${escapeAttr(row.projectName)}</td>
      <td>${escapeAttr(row.siteLocation)}</td>
      <td class="${startOk ? "" : "csv-row-warn"}">${escapeAttr(row.periodStart || row.periodStartRaw)}</td>
      <td class="${endOk ? "" : "csv-row-warn"}">${escapeAttr(row.periodEnd || row.periodEndRaw)}</td>
      <td><button type="button" class="btn-csv-apply" data-idx="${i}">この行を取込</button></td>
    `;
    body.appendChild(tr);
  });
  document.getElementById("csvImportSummary").textContent =
    `${rows.length}件のデータが見つかりました。取込む行の「この行を取込」を押してください。(オレンジ色の項目は自動変換できませんでした)`;
  body.querySelectorAll(".btn-csv-apply").forEach(btn => {
    btn.addEventListener("click", () => applyCsvRow(Number(btn.dataset.idx)));
  });
  document.getElementById("csvImportModal").style.display = "flex";
}

function closeCsvImportModal() {
  document.getElementById("csvImportModal").style.display = "none";
}

function applyCsvRow(idx) {
  const row = csvImportRows[idx];
  if (!row) return;
  const branchValue = matchBranchType(row.branchTypeRaw);
  if (row.branchTypeRaw && !branchValue) {
    alert(`事業所「${row.branchTypeRaw}」は選択肢と一致しませんでした。事業所は手動で選択してください。`);
  }
  if (branchValue) setField("branchType", branchValue);
  setField("projectNo", row.projectNo);
  setField("projectName", row.projectName);
  setField("siteLocation", row.siteLocation);
  if (row.periodStart) setField("periodStart", row.periodStart);
  if (row.periodEnd) setField("periodEnd", row.periodEnd);
  closeCsvImportModal();
  renderPreview();
  saveDraft();
}

function downloadCsvTemplate() {
  const header = CSV_COLUMNS.join(",");
  const example = ["本店", "26-0001", "〇〇ビル新築電気設備工事", "東京都千代田区〇〇1-2-3", "2026-08-01", "2026-12-20"].join(",");
  const csv = "﻿" + header + "\r\n" + example + "\r\n";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "工事情報_取込ひな形.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ===== 見積依頼書(本-購買-A0004)の取込・表示・印刷 =====
// Y-Format で保存したJSONから工番・工事名(工事名称)・施工場所を取り込み、見積依頼書は見積書データに一緒に保存する。
// 事業所は見積依頼書に無いので取り込まない(業者が選ぶ)。

// 見積書データから見積依頼書の一覧を取り出す(2026-12-11 複数取込)。
// 新しいデータは a0004List(配列)。以前のデータは a0004(1件)だけ
function a0004ListFromData(data) {
  if (data && Array.isArray(data.a0004List)) return data.a0004List.filter(a => a && a.values);
  return data && data.a0004 && data.a0004.values ? [data.a0004] : [];
}

// 見積依頼書の一覧の表示(「本-購買-A0004-1 幹線工事」など)
function a0004Label(a) {
  const v = a.values || {};
  return [a.code, v.taisho].filter(Boolean).join(" ");
}

function renderA0004Status() {
  const status = document.getElementById("a0004Status");
  if (!status) return;
  const has = a0004List.length > 0;
  status.className = "a0004-status" + (has ? "" : " empty");
  const first = has ? a0004List[0].values : {};
  status.textContent = has
    ? `取込済み(${a0004List.length}件): ${first.koban || ""} ${first.gyosha ? "(" + first.gyosha + " 殿)" : ""} ／ ` + a0004List.map(a0004Label).join("、")
    : "見積依頼書は取り込まれていません";
  document.getElementById("btnViewA0004").disabled = !has;
  const removeBtn = document.getElementById("btnRemoveA0004");
  if (removeBtn) removeBtn.disabled = !has;
}

function closeA0004Modals() {
  if (a0004VendorResolve) { const done = a0004VendorResolve; a0004VendorResolve = null; done(false); }
  ["a0004Modal", "a0004VendorModal"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  });
  const view = document.getElementById("a0004View");
  if (view) view.innerHTML = "";
}

// 業者名の空白・法人格の違いを無視して自社の分を探す(業者選択の目印にするだけ)
function normalizeCompanyName(s) {
  return String(s || "").replace(/[\s　]/g, "").replace(/株式会社|有限会社|合同会社|\(株\)|（株）|\(有\)|（有）|㈱|㈲|殿|御中/g, "");
}

// 見積依頼書を1つ取り込む。取り込めたら true(業者を選ぶ画面を閉じたときなどは false)。
// quiet: true なら「取り込みました」の案内を出さない(まとめて取り込むとき、最後に1回だけ出す)
let a0004VendorResolve = null;
function onA0004FileText(text, fileName, quiet) {
  let parsed;
  try {
    parsed = A0004.parse(text);
  } catch (err) {
    alert((fileName ? "「" + fileName + "」: " : "") + err.message);
    return Promise.resolve(false);
  }
  if (parsed.vendors.length === 1) {
    return Promise.resolve(applyA0004(parsed, 1, fileName, quiet));
  }
  return new Promise((resolve) => {
    a0004VendorResolve = resolve;
    showA0004VendorChoice(parsed, fileName, quiet);
  });
}

// 1つのファイルに複数業者の分が入っているときに、自社の分を選ぶ
function showA0004VendorChoice(parsed, fileName, quiet) {
  const own = normalizeCompanyName(getField("vendorName"));
  const list = document.getElementById("a0004VendorList");
  list.innerHTML = "";
  parsed.vendors.forEach(vd => {
    const li = document.createElement("li");
    if (own && normalizeCompanyName(vd.name) === own) li.className = "match";
    const name = document.createElement("span");
    name.className = "a0004-vendor-name";
    name.textContent = `${vd.n}社目: ${vd.name || "(業者名なし)"}` + (li.className ? " ← 自社名と一致" : "");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "この業者で取込";
    btn.addEventListener("click", () => {
      document.getElementById("a0004VendorModal").style.display = "none";
      const ok = applyA0004(parsed, vd.n, fileName, quiet);
      const done = a0004VendorResolve;
      a0004VendorResolve = null;
      if (done) done(ok);
    });
    li.append(name, btn);
    list.appendChild(li);
  });
  document.getElementById("a0004VendorModal").style.display = "flex";
}

// 見積依頼書を一覧に追加する(2026-12-11 から複数件。同じ業者に見積･工事対象ごとの見積依頼書が届くため)。
// 工事情報は同じなので、取り込むたびに入れる(入力済みと違うときだけ確認)
function applyA0004(parsed, n, fileName, quiet) {
  const next = A0004.extract(parsed, n, fileName);
  const v = next.values;
  const sameDoc = a0004List.find(a => a.form === next.form && JSON.stringify(a.values) === JSON.stringify(v));
  if (sameDoc) {
    alert("「" + (fileName || a0004Label(next)) + "」は、同じ見積依頼書がすでに取り込まれています。");
    return false;
  }
  const otherKoban = a0004List.find(a => (a.values || {}).koban && v.koban && a.values.koban !== v.koban);
  if (otherKoban && !confirm("工番が違う見積依頼書です。\n\n取込済み: " + otherKoban.values.koban + "\nこのファイル: " + v.koban +
    "\n\n追加しますか?(1つの見積書には、同じ工事の見積依頼書をまとめます)")) return false;
  // 工事情報: 入力済みで違う値のときは確認してから上書き
  // 工期は見積依頼書の「見積書工期」を取り込む(工事命令書工期は使わない。ユーザー指定)
  const isoDate = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : "");
  const map = [["projectNo", "工番", v.koban], ["projectName", "工事名", v.kojiName], ["siteLocation", "施工場所", v.basho],
    ["periodStart", "工期(開始)", isoDate(v.mitsuKoki)], ["periodEnd", "工期(終了)", isoDate(v.mitsuKokiTo)]];
  const diffs = map.filter(([id, , val]) => val && getField(id) && getField(id) !== String(val));
  let overwrite = true;
  if (diffs.length) {
    overwrite = confirm("工事情報を見積依頼書の内容で上書きしますか?\n\n" +
      diffs.map(([id, label, val]) => `${label}: ${getField(id)} → ${val}`).join("\n") +
      "\n\n(「キャンセル」なら入力済みの値はそのままにして、見積依頼書だけ取り込みます)");
  }
  map.forEach(([id, , val]) => {
    if (!val) return;
    if (!getField(id) || overwrite) setField(id, String(val));
  });
  a0004List.push(next);
  renderA0004Status();
  renderPreview();
  saveDraft();
  if (!quiet) alertA0004Imported(1);
  return true;
}

function alertA0004Imported(count) {
  const notes = [];
  if (!getField("branchType")) notes.push("事業所は見積依頼書に無いため、選択してください。");
  alert(`見積依頼書を${count > 1 ? count + "件" : ""}取り込みました(取込済み ${a0004List.length}件)。` + (notes.length ? "\n" + notes.join("\n") : ""));
}

// 見積依頼書のファイルをまとめて取り込む(「見積依頼書を読込」で複数選んだとき・複数ドロップしたとき)
// notA0004Message: 見積依頼書でないファイルが混じっていたときの案内(何も取り込まない)
async function importA0004Files(files, notA0004Message) {
  const entries = [];
  for (const file of files) {
    let text = "", doc = null;
    try {
      text = await file.text();
      doc = JSON.parse(text);
    } catch (err) { /* 下で案内 */ }
    if (!isA0004Doc(doc)) {
      alert(notA0004Message || ("「" + file.name + "」は見積依頼書(本-購買-A0004)のファイルではありません。何も取り込んでいません。"));
      return;
    }
    entries.push({ text, name: file.name });
  }
  let count = 0;
  for (const en of entries) {
    if (await onA0004FileText(en.text, en.name, entries.length > 1)) count++;
  }
  if (entries.length > 1 && count) alertA0004Imported(count);
}

function openA0004View() {
  if (!a0004List.length) return;
  A0004.render(document.getElementById("a0004View"), a0004List);
  document.getElementById("a0004Modal").style.display = "flex";
}

function removeA0004() {
  if (!a0004List.length) return;
  if (!confirm(`取り込んだ見積依頼書(${a0004List.length}件)をすべて外しますか?(工番・工事名・施工場所・工期の入力はそのまま残ります)`)) return;
  a0004List = [];
  renderA0004Status();
  renderQuoteDateWarning(); // 見積提出期限のチェックが外れるので表示し直す
  saveDraft();
}

document.addEventListener("DOMContentLoaded", () => {
  setupPdfWorker();
  loadDraft();

  document.getElementById("btnAddAttachment").addEventListener("click", () => {
    document.getElementById("attachmentInput").click();
  });

  document.getElementById("attachmentInput").addEventListener("change", (e) => {
    const files = Array.from(e.target.files).filter(f => f.type.startsWith("image/"));
    if (!files.length) { e.target.value = ""; return; }
    let pending = files.length;
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        rotateImageToLandscape(reader.result, (rotatedUrl) => {
          attachments.push({ name: file.name, type: file.type, dataUrl: rotatedUrl });
          pending--;
          if (pending === 0) { renderAttachmentList(); saveDraft(); }
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  });

  document.getElementById("btnAddPdfAttachment").addEventListener("click", () => {
    document.getElementById("pdfAttachmentInput").click();
  });

  document.getElementById("pdfAttachmentInput").addEventListener("change", (e) => {
    const files = Array.from(e.target.files).filter(f => f.type === "application/pdf");
    if (!files.length) { e.target.value = ""; return; }
    let pending = files.length;
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        const att = { name: file.name, type: file.type, dataUrl: reader.result, pages: null };
        attachments.push(att);
        pending--;
        if (pending === 0) { renderAttachmentList(); saveDraft(); }
        renderPdfPagesToImages(att.dataUrl).then(pages => {
          att.pages = pages;
          renderAttachmentList();
          renderPreview();
          saveDraft();
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  });

  document.getElementById("btnImportCsv").addEventListener("click", () => {
    document.getElementById("csvInput").click();
  });
  document.getElementById("csvInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await readCsvFile(file);
      const rows = parseCsvRows(text);
      if (!rows.length) { alert("CSVにデータ行が見つかりませんでした。"); return; }
      openCsvImportModal(rows);
    } catch (err) {
      alert("CSVの読込に失敗しました: " + err.message);
    }
  });
  document.getElementById("btnImportA0004").addEventListener("click", () => {
    document.getElementById("a0004Input").click();
  });
  document.getElementById("a0004Input").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    await importA0004Files(files);
  });
  document.getElementById("btnViewA0004").addEventListener("click", openA0004View);
  document.getElementById("btnRemoveA0004").addEventListener("click", removeA0004);
  document.getElementById("btnPrintA0004").addEventListener("click", () => {
    closeA0004Modals();
    A0004.print(a0004List);
  });
  ["btnCloseA0004", "btnCloseA0004b", "btnCloseA0004Vendor"].forEach(id => {
    document.getElementById(id).addEventListener("click", closeA0004Modals);
  });
  document.getElementById("btnDownloadCsvTemplate").addEventListener("click", downloadCsvTemplate);
  document.getElementById("btnCloseCsvImport").addEventListener("click", closeCsvImportModal);
  document.getElementById("btnCloseCsvImport2").addEventListener("click", closeCsvImportModal);

  document.getElementById("btnAddItem").addEventListener("click", addItem);
  document.getElementById("btnAddPage").addEventListener("click", addContPage);
  document.getElementById("btnRemovePage").addEventListener("click", removeContPage);
  document.getElementById("btnNew").addEventListener("click", newQuotation);
  document.getElementById("btnSave").addEventListener("click", () => {
    saveDraft();
    alert("保存しました。");
  });
  document.getElementById("btnSaveFile").addEventListener("click", saveToFile);
  document.getElementById("btnOpenFile").addEventListener("click", openFromFile);
  document.getElementById("fileInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    await loadQuoteFile(file);
  });
  setupFileDrop();
  document.getElementById("btnPrint").addEventListener("click", () => {
    if (confirmQuoteDate("プレビュー")) openPrintPreview();
  });
  // 業者見積日・工期(開始)を変えて、工期(開始)を過ぎた見積日になったらその場で知らせる
  ["vendorQuoteDate", "periodStart"].forEach(id => {
    document.getElementById(id).addEventListener("change", () => {
      const msg = quoteDateProblem();
      if (msg) alert(msg);
    });
  });
  document.getElementById("btnClosePreview").addEventListener("click", closePrintPreview);
  document.getElementById("btnClosePreview2").addEventListener("click", closePrintPreview);
  document.getElementById("btnPrintFromPreview").addEventListener("click", () => {
    if (!confirmQuoteAttachment()) return;
    printQuoteForSubmit();
  });
  document.getElementById("btnSubmit").addEventListener("click", submitQuote);

  document.getElementById("notes").addEventListener("input", (e) => {
    const lines = e.target.value.split("\n");
    const maxLines = layout().notesMaxLines;
    if (lines.length > maxLines) {
      e.target.value = lines.slice(0, maxLines).join("\n");
    }
  });

  [
    { inputId: "stampImage4", removeId: "btnRemoveStamp4", setUrl: v => { stampDataUrl4 = v; } },
    { inputId: "stampImage",  removeId: "btnRemoveStamp",  setUrl: v => { stampDataUrl  = v; } },
    { inputId: "stampImage2", removeId: "btnRemoveStamp2", setUrl: v => { stampDataUrl2 = v; } },
    { inputId: "stampImage3", removeId: "btnRemoveStamp3", setUrl: v => { stampDataUrl3 = v; } },
  ].forEach(({ inputId, removeId, setUrl }) => {
    document.getElementById(inputId).addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { setUrl(reader.result); renderPreview(); saveDraft(); };
      reader.readAsDataURL(file);
    });
    document.getElementById(removeId).addEventListener("click", () => {
      setUrl(null);
      document.getElementById(inputId).value = "";
      renderPreview();
      saveDraft();
    });
  });

  fieldIds.forEach(id => {
    document.getElementById(id).addEventListener("input", () => {
      renderPreview();
      saveDraft();
    });
    document.getElementById(id).addEventListener("change", () => {
      renderPreview();
      saveDraft();
    });
  });
});
