/**
 * Global Shipping Container Number Validator (ISO 6346), Carrier Prefix Identifier
 * & Destination Demurrage / Detention (D&D) Tiered Fee Calculator.
 * 100% client-side, global standard, zero backend cost.
 */

export interface CarrierInfo {
  name: string;
  zhName: string;
  type: 'carrier' | 'leasing';
  alliance?: string;
  trackUrl: (containerNo: string) => string;
  /** false when the link opens the tracking page without the number filled in. */
  prefills: boolean;
}

export interface ContainerCheckResult {
  raw: string;
  normalized: string;
  ownerCode: string;
  categoryCode: string;
  serial: string;
  providedCheckDigit: number | null;
  expectedCheckDigit: number | null;
  isValidFormat: boolean;
  isValidCheckDigit: boolean;
  /** Why the format is invalid: 'category' = 4th letter is not U, J or Z; 'missing-digit' = only 10 characters. */
  formatIssue?: 'category' | 'missing-digit' | 'length';
  correctedNumber: string;
  carrier: CarrierInfo | null;
  genericTrackUrl: string;
}

export interface TierRate {
  /** Number of chargeable days in this tier (null = unlimited / remaining days) */
  days: number | null;
  ratePerDay: number;
}

export interface TierBreakdownRow {
  tierIndex: number;
  labelEn: string;
  labelZh: string;
  chargeableDays: number;
  ratePerDay: number;
  subtotal: number;
}

export interface DdFeeResult {
  totalCalendarDays: number;
  freeDays: number;
  chargeableDays: number;
  /** '' when there are no free days. */
  lastFreeDay: string;
  tiers: TierBreakdownRow[];
  perContainerTotal: number;
  grandTotal: number;
}

/** ISO 6346 character-to-numeric mapping (multiples of 11 are skipped: 11, 22, 33). */
const ISO6346_CHAR_VALUE: Record<string, number> = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20, K: 21,
  L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29, S: 30, T: 31, U: 32,
  V: 34, W: 35, X: 36, Y: 37, Z: 38,
};

/** Compute the ISO 6346 check digit for a 10-character prefix (4 letters + 6 digits). */
export function computeIso6346CheckDigit(prefix10: string): number | null {
  const clean = prefix10.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z]{4}\d{6}$/.test(clean)) return null;

  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = clean[i];
    const val = i < 4 ? ISO6346_CHAR_VALUE[ch] : Number(ch);
    if (typeof val !== 'number' || Number.isNaN(val)) return null;
    sum += val * Math.pow(2, i);
  }
  const rem = sum % 11;
  return rem === 10 ? 0 : rem;
}

const q = (c: string) => encodeURIComponent(c);
const LESSOR: CarrierInfo = {
  name: 'Container leasing company (owner, not the carrier)',
  zhName: '租箱公司的箱子（箱主不是承运船公司）',
  type: 'leasing',
  trackUrl: (c) => `https://www.track-trace.com/container?number=${q(c)}`,
  prefills: true,
};

/**
 * Owner prefixes (BIC codes) we are confident about. The owner of a box is not always the
 * carrier on the B/L: lines use leased boxes and their partners' boxes, so the UI always says
 * "owner" and points to the B/L. Anything else links to the BIC register lookup.
 */
const CARRIER_DEFS: Array<{ prefixes: string[]; info: CarrierInfo }> = [
  { prefixes: ['MAEU', 'MSKU', 'MRKU', 'SUDU', 'HASU'], info: { name: 'Maersk', zhName: '马士基（含汉堡南美）', type: 'carrier', alliance: 'Gemini Cooperation', trackUrl: (c) => `https://www.maersk.com/tracking/${q(c)}`, prefills: true } },
  { prefixes: ['MSCU', 'MEDU'], info: { name: 'MSC', zhName: '地中海航运 (MSC)', type: 'carrier', trackUrl: (c) => `https://www.msc.com/en/track-a-shipment?trackingNumber=${q(c)}`, prefills: true } },
  { prefixes: ['CMAU', 'ECMU', 'APZU'], info: { name: 'CMA CGM (incl. APL)', zhName: '达飞（含美国总统轮船 APL）', type: 'carrier', alliance: 'Ocean Alliance', trackUrl: (c) => `https://www.cma-cgm.com/ebusiness/tracking/search?Reference=${q(c)}`, prefills: true } },
  { prefixes: ['CBHU', 'CCLU', 'CSNU'], info: { name: 'COSCO Shipping', zhName: '中远海运 (COSCO)', type: 'carrier', alliance: 'Ocean Alliance', trackUrl: (c) => `https://elines.coscoshipping.com/ebusiness/cargoTracking?trackingType=CONTAINER&number=${q(c)}`, prefills: true } },
  { prefixes: ['HLCU', 'HLXU', 'UASU'], info: { name: 'Hapag-Lloyd', zhName: '赫伯罗特 (Hapag-Lloyd)', type: 'carrier', alliance: 'Gemini Cooperation', trackUrl: () => 'https://www.hapag-lloyd.com/solutions/tracking/', prefills: false } },
  { prefixes: ['ONEU', 'NYKU', 'MOLU', 'KKFU'], info: { name: 'ONE (Ocean Network Express)', zhName: '海洋网联 (ONE)', type: 'carrier', alliance: 'Premier Alliance', trackUrl: (c) => `https://ecomm.one-line.com/one-ecom/manage-shipment/cargo-tracking?rnum=${q(c)}`, prefills: true } },
  { prefixes: ['EGHU', 'EMCU', 'EITU', 'EISU'], info: { name: 'Evergreen Line', zhName: '长荣海运 (Evergreen)', type: 'carrier', alliance: 'Ocean Alliance', trackUrl: () => 'https://ct.shipmentlink.com/servlet/TDB1_CargoTracking.do', prefills: false } },
  { prefixes: ['OOLU', 'OOCU'], info: { name: 'OOCL', zhName: '东方海外 (OOCL)', type: 'carrier', alliance: 'Ocean Alliance', trackUrl: (c) => `https://www.oocl.com/eng/ourservices/eservices/cargotracking/Pages/cargotracking.aspx?container=${q(c)}`, prefills: true } },
  { prefixes: ['ZIMU', 'ZCSU'], info: { name: 'ZIM', zhName: '以星航运 (ZIM)', type: 'carrier', trackUrl: (c) => `https://www.zim.com/tools/track-a-shipment?consnumber=${q(c)}`, prefills: true } },
  { prefixes: ['YMLU', 'YMMU'], info: { name: 'Yang Ming', zhName: '阳明海运 (Yang Ming)', type: 'carrier', alliance: 'Premier Alliance', trackUrl: (c) => `https://www.yangming.com/e-service/Track_Trace/track_trace_cargo_tracking.aspx?rdolType=CT&str=${q(c)}`, prefills: true } },
  { prefixes: ['HDMU'], info: { name: 'HMM', zhName: '现代商船 (HMM)', type: 'carrier', alliance: 'Premier Alliance', trackUrl: () => 'https://www.hmm21.com/cms/business/ebiz/trackTrace/trackTrace/index.jsp', prefills: false } },
  { prefixes: ['WHLU', 'WHSU'], info: { name: 'Wan Hai Lines', zhName: '万海航运 (Wan Hai)', type: 'carrier', trackUrl: (c) => `https://www.wanhai.com/views/cargo_track_v2/tracking_query.xhtml?file_num=${q(c)}`, prefills: true } },
  { prefixes: ['PCIU'], info: { name: 'PIL (Pacific International Lines)', zhName: '太平船务 (PIL)', type: 'carrier', trackUrl: () => 'https://www.pilship.com/', prefills: false } },
  { prefixes: ['TRHU', 'TCNU', 'TCLU', 'TTNU', 'TRLU', 'TGHU', 'TEMU', 'CAIU', 'CAXU', 'FSCU', 'GESU', 'SEGU', 'BEAU', 'BMOU'], info: LESSOR },
];

/** Official register of owner codes, for prefixes not in the list above. */
export const BIC_LOOKUP_URL = 'https://www.bic-code.org/bic-codes/';

const PREFIX_MAP = new Map<string, CarrierInfo>();
for (const entry of CARRIER_DEFS) {
  for (const p of entry.prefixes) {
    if (!PREFIX_MAP.has(p)) PREFIX_MAP.set(p, entry.info);
  }
}

export function identifyCarrier(prefix4: string): CarrierInfo | null {
  return PREFIX_MAP.get(prefix4.toUpperCase()) ?? null;
}

const empty = (raw: string, normalized: string, formatIssue: ContainerCheckResult['formatIssue']): ContainerCheckResult => ({
  raw,
  normalized,
  ownerCode: '',
  categoryCode: '',
  serial: '',
  providedCheckDigit: null,
  expectedCheckDigit: null,
  isValidFormat: false,
  isValidCheckDigit: false,
  formatIssue,
  correctedNumber: '',
  carrier: null,
  genericTrackUrl: `https://www.track-trace.com/container?number=${encodeURIComponent(normalized)}`,
});

/**
 * Validate a single container number against ISO 6346: 3-letter owner code, category
 * letter U (freight container), J (detachable equipment) or Z (trailer/chassis), 6-digit
 * serial and check digit. Spaces, hyphens and slashes are ignored (MSKU 907032-3).
 */
export function validateContainerNumber(raw: string): ContainerCheckResult {
  const normalized = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = /^([A-Z]{3})([A-Z])(\d{6})(\d)?$/.exec(normalized);
  if (!m) return empty(raw, normalized, 'length');
  const [, owner, category, serial, digit] = m;
  if (!/[UJZ]/.test(category)) return { ...empty(raw, normalized, 'category'), ownerCode: owner, categoryCode: category, serial };

  const prefix10 = `${owner}${category}${serial}`;
  const expected = computeIso6346CheckDigit(prefix10);
  const correctedNumber = expected !== null ? `${prefix10}${expected}` : normalized;
  const provided = digit === undefined ? null : Number(digit);
  return {
    raw,
    normalized,
    ownerCode: owner,
    categoryCode: category,
    serial,
    providedCheckDigit: provided,
    expectedCheckDigit: expected,
    isValidFormat: provided !== null,
    isValidCheckDigit: provided !== null && expected !== null && provided === expected,
    formatIssue: provided === null ? 'missing-digit' : undefined,
    correctedNumber,
    carrier: identifyCarrier(`${owner}${category}`),
    genericTrackUrl: `https://www.track-trace.com/container?number=${encodeURIComponent(correctedNumber)}`,
  };
}

/**
 * Extract and validate all container-like numbers from pasted B/L or packing list text.
 * Handles the usual ways the check digit is set apart: MSKU9070323, MSKU 907032-3,
 * MSKU 907032 3, MSKU907032/3.
 */
export function extractAndValidateContainers(text: string): ContainerCheckResult[] {
  const matches = text.toUpperCase().match(/\b[A-Z]{3}[UJZ][\s-]?\d{6}(?:[\s/-]?\d)?\b/g) ?? [];
  const seen = new Set<string>();
  const out: ContainerCheckResult[] = [];
  for (const m of matches) {
    const norm = m.replace(/[^A-Z0-9]/g, '');
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(validateContainerNumber(m));
  }
  return out;
}

function parseIsoDate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function formatIsoDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Count inclusive days between start and end, optionally excluding Saturdays/Sundays. */
export function countDays(startIso: string, endIso: string, excludeWeekends = false): number {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  if (!start || !end || end.getTime() < start.getTime()) return 0;

  if (!excludeWeekends) {
    return Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
  }

  let count = 0;
  const cur = new Date(start.getTime());
  while (cur.getTime() <= end.getTime()) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) count++;
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return count;
}

function addDays(iso: string, n: number): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  d.setUTCDate(d.getUTCDate() + n);
  return formatIsoDate(d);
}

/**
 * Last Free Day (LFD): the start date is free day 1. With excludeWeekends, Saturdays and
 * Sundays are not counted as free days. Returns '' when there are no free days.
 */
export function computeLastFreeDay(startIso: string, freeDays: number, excludeWeekends = false): string {
  const start = parseIsoDate(startIso);
  const free = Math.max(0, Math.floor(freeDays));
  if (!start || free === 0) return '';

  const cur = new Date(start.getTime());
  if (!excludeWeekends) {
    cur.setUTCDate(cur.getUTCDate() + free - 1);
    return formatIsoDate(cur);
  }

  let counted = 0;
  while (counted < free) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      counted++;
      if (counted === free) break;
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return formatIsoDate(cur);
}

/**
 * Calculate tiered Demurrage or Detention fee.
 * Free time can be counted in working days (excludeWeekends), which is how many tariffs
 * define it; days after the Last Free Day are charged as calendar days unless
 * chargeWorkingDaysOnly is set, because most carriers charge every day once free time ends.
 */
export function calculateTieredDdFee(opts: {
  startDate: string;
  endDate: string;
  freeDays: number;
  containerCount: number;
  tiers: TierRate[];
  excludeWeekends?: boolean;
  chargeWorkingDaysOnly?: boolean;
}): DdFeeResult {
  const free = Math.max(0, Math.floor(opts.freeDays));
  const qty = Math.max(1, Math.floor(opts.containerCount));
  const totalCalendarDays = countDays(opts.startDate, opts.endDate, false);
  const lastFreeDay = computeLastFreeDay(opts.startDate, free, Boolean(opts.excludeWeekends));
  const firstChargeable = lastFreeDay ? addDays(lastFreeDay, 1) : opts.startDate;
  const chargeableDays = countDays(firstChargeable, opts.endDate, Boolean(opts.chargeWorkingDaysOnly));

  let remaining = chargeableDays;
  let dayCursor = 1;
  const tierRows: TierBreakdownRow[] = [];

  for (let i = 0; i < opts.tiers.length; i++) {
    const t = opts.tiers[i];
    const rate = Math.max(0, Number(t.ratePerDay) || 0);
    const isLast = i === opts.tiers.length - 1 || t.days === null;
    const cap = isLast ? remaining : Math.max(0, Math.floor(t.days ?? 0));
    const used = Math.min(remaining, cap);
    const startDay = dayCursor;
    const endDay = isLast ? null : dayCursor + cap - 1;

    tierRows.push({
      tierIndex: i + 1,
      labelEn: isLast ? `Tier ${i + 1} (Day ${startDay}+)` : `Tier ${i + 1} (Day ${startDay}–${endDay})`,
      labelZh: isLast ? `第 ${i + 1} 档（超期第 ${startDay} 天起）` : `第 ${i + 1} 档（超期第 ${startDay}–${endDay} 天）`,
      chargeableDays: used,
      ratePerDay: rate,
      subtotal: Number((used * rate * qty).toFixed(2)),
    });

    remaining = Math.max(0, remaining - used);
    if (!isLast) dayCursor += cap;
    if (isLast) break;
  }

  const grandTotal = Number(tierRows.reduce((s, r) => s + r.subtotal, 0).toFixed(2));
  const perContainerTotal = Number((grandTotal / qty).toFixed(2));

  return {
    totalCalendarDays,
    freeDays: free,
    chargeableDays,
    lastFreeDay,
    tiers: tierRows,
    perContainerTotal,
    grandTotal,
  };
}

/** The day after a date, for starting detention the day after gate-out. */
export const nextDay = (iso: string) => addDays(iso, 1);

/** Generate a polite, ready-to-send English email requesting Free Time Extension from carrier/forwarder. */
export function buildFreeTimeExtensionEmail(opts: {
  containerNo: string;
  carrierName: string;
  containerType: string;
  extraDays: number;
  portName?: string;
}): string {
  const cNo = opts.containerNo.trim() || '[Container / B/L No.]';
  const carrier = opts.carrierName.trim() || 'Team';
  const port = opts.portName?.trim() ? ` at ${opts.portName.trim()}` : '';
  const days = Math.max(1, Math.floor(opts.extraDays || 7));

  return [
    `Subject: Free Time Extension Request – ${cNo} (${opts.containerType})`,
    '',
    `Dear ${carrier} Operations / Customer Service Team,`,
    '',
    `We are writing regarding shipment / container ${cNo} (${opts.containerType})${port ? `, arriving${port}` : ''}.`,
    `Due to [reason, e.g. a customs inspection or a delay at the receiving warehouse], we kindly request an extension of ${days} additional Demurrage & Detention free days (or a waiver of the charges, if applicable).`,
    '',
    `Please let us know if you can approve this extension and confirm the updated Last Free Day (LFD). We appreciate your continued support on our shipments.`,
    '',
    'Best regards,',
    '[Your Name / Company]',
    '[Phone / Reference]',
  ].join('\n');
}

export interface IsoSizeTypeDecoded {
  code: string;
  shortName: string;
  enDesc: string;
  zhDesc: string;
}

const ISO_LENGTH_MAP: Record<string, { en: string; zh: string; short: string }> = {
  '2': { en: '20ft', zh: '20尺', short: '20' },
  '4': { en: '40ft', zh: '40尺', short: '40' },
  L: { en: '45ft', zh: '45尺', short: '45' },
};

const ISO_HEIGHT_MAP: Record<string, { en: string; zh: string; isHq: boolean }> = {
  '2': { en: "8'6\" Standard", zh: '标准高 (8\'6")', isHq: false },
  '5': { en: "9'6\" High Cube", zh: '高柜 (9\'6" HQ)', isHq: true },
};

const ISO_TYPE_MAP: Record<string, { en: string; zh: string; suffix: string; hqSuffix?: string }> = {
  G: { en: 'General Purpose Dry', zh: '干货普柜', suffix: 'GP', hqSuffix: 'HQ' },
  R: { en: 'Refrigerated (Reefer)', zh: '冷藏柜', suffix: 'RF', hqSuffix: 'RH' },
  U: { en: 'Open Top', zh: '开顶柜', suffix: 'OT', hqSuffix: 'OT HQ' },
  P: { en: 'Flat Rack / Platform', zh: '框架柜', suffix: 'FR', hqSuffix: 'FR HQ' },
  T: { en: 'Tank Container (ISO Tank)', zh: '罐式集装箱', suffix: 'TK' },
  V: { en: 'Ventilated Dry', zh: '通风柜', suffix: 'VH' },
};

/** Decode standard 4-character ISO 6346 container size & type code (e.g. 22G1, 45G1, 45R1, 22U1). */
export function decodeIso6346SizeType(rawCode: string): IsoSizeTypeDecoded | null {
  const code = rawCode.trim().toUpperCase();
  if (!/^[24L][25][GRUPTV][0-9A-Z]$/.test(code)) return null;

  const len = ISO_LENGTH_MAP[code[0]];
  const h = ISO_HEIGHT_MAP[code[1]];
  const tp = ISO_TYPE_MAP[code[2]];
  if (!len || !h || !tp) return null;

  const shortName = `${len.short}${h.isHq && tp.hqSuffix ? tp.hqSuffix : tp.suffix}`;
  return {
    code,
    shortName,
    enDesc: `${len.en} ${h.en} · ${tp.en} (${shortName})`,
    zhDesc: `${len.zh} ${h.zh} · ${tp.zh}（简称 ${shortName}）`,
  };
}

function csvCell(val: string): string {
  const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Export bulk validated container numbers and carrier links to UTF-8 BOM CSV. */
export function containersToCsv(items: ContainerCheckResult[]): string {
  const header = ['Input', 'Normalized', 'ISO 6346 Valid', 'Corrected Number', 'Carrier / Lessor', 'Tracking URL'];
  const rows = items.map((r) => [
    r.raw.trim(),
    r.normalized,
    r.isValidCheckDigit ? 'VALID' : 'INVALID',
    r.correctedNumber,
    r.carrier?.name ?? 'Unknown',
    r.carrier ? r.carrier.trackUrl(r.correctedNumber || r.normalized) : r.genericTrackUrl,
  ]);
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

/** Format a copy-ready Demurrage & Detention fee statement for clients or finance teams. */
export function formatDdStatement(opts: {
  lang: 'en' | 'zh';
  mode: 'combined' | 'separate';
  containerNo: string;
  containerType: string;
  qty: number;
  currency: string;
  combined?: DdFeeResult;
  demurrage?: DdFeeResult;
  detention?: DdFeeResult;
}): string {
  const isZh = opts.lang === 'zh';
  const lines: string[] = [
    isZh
      ? `【目的港滞港/滞箱费 (D&D) 核算明细】${opts.containerNo} (${opts.qty} × ${opts.containerType})`
      : `[Demurrage & Detention Fee Estimate] ${opts.containerNo} (${opts.qty} × ${opts.containerType})`,
  ];

  const appendBlock = (title: string, r: DdFeeResult) => {
    lines.push(
      isZh
        ? `- ${title}：LFD ${r.lastFreeDay || '无免费期'} | 总计 ${r.totalCalendarDays} 天（免用 ${r.freeDays} 天，超期 ${r.chargeableDays} 天）→ ${opts.currency} ${r.grandTotal.toLocaleString()}`
        : `- ${title}: LFD ${r.lastFreeDay || 'no free time'} | Total ${r.totalCalendarDays}d (${r.freeDays} free, ${r.chargeableDays} chargeable) -> ${opts.currency} ${r.grandTotal.toLocaleString()}`
    );
    for (const t of r.tiers) {
      if (t.chargeableDays > 0) {
        lines.push(
          `  · ${isZh ? t.labelZh : t.labelEn}: ${t.chargeableDays}d × ${opts.currency} ${t.ratePerDay} × ${opts.qty} = ${opts.currency} ${t.subtotal.toLocaleString()}`
        );
      }
    }
  };

  if (opts.mode === 'combined' && opts.combined) {
    appendBlock(isZh ? '合并 D&D' : 'Combined D&D', opts.combined);
    lines.push(
      isZh
        ? `合计估算罚金：${opts.currency} ${opts.combined.grandTotal.toLocaleString()}`
        : `Estimated Grand Total: ${opts.currency} ${opts.combined.grandTotal.toLocaleString()}`
    );
  } else if (opts.demurrage && opts.detention) {
    appendBlock(isZh ? '滞港费 (Demurrage)' : 'Demurrage', opts.demurrage);
    appendBlock(isZh ? '滞箱费 (Detention)' : 'Detention', opts.detention);
    const total = Number((opts.demurrage.grandTotal + opts.detention.grandTotal).toFixed(2));
    lines.push(
      isZh
        ? `合计估算罚金：${opts.currency} ${total.toLocaleString()}`
        : `Estimated Grand Total: ${opts.currency} ${total.toLocaleString()}`
    );
  }

  lines.push(
    isZh
      ? '注：以上按所填阶梯费率估算，最终金额以船公司正式账单为准。'
      : 'Note: Estimate based on entered tariff tiers; confirm final amount against official carrier invoice.'
  );
  return lines.join('\n');
}
