# iso6346-container-tools

[![License: MIT](https://img.shields.io/badge/License-MIT-indigo.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-emerald.svg)]()
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)]()

Zero-dependency TypeScript / JavaScript library for **ISO 6346 shipping container number validation**, **4-character ISO size/type decoding**, **BIC owner-prefix lookup**, and **tiered destination Demurrage & Detention (D&D) fee calculation**.

> **Live Online Tool (Free, No Login):** Try all features interactively in your browser at **[SearchAI.trade — Container Number Validator & D&D Calculator](https://searchai.trade/tools/container-tracker-dd/)**

---

## Features

- **ISO 6346 Check Digit Validation & Auto-Correction**:
  - Implements the official Modulo-11 algorithm (skipping multiples of 11: `11`, `22`, `33`).
  - Handles real-world separators copied from Bills of Lading (`MSKU 907032-3`, `CSQU 305438 3`, `CSQU305438/3`).
  - Strictly validates the 4th category letter (`U` freight container, `J` detachable equipment, `Z` trailer/chassis).
  - Suggests the missing 11th check digit for 10-character inputs.
- **Bulk Extraction from B/L or Packing List Text**: Pulls and deduplicates all container numbers from messy pasted documents.
- **ISO 6346 4-Character Size/Type Decoder**: Decodes codes like `22G1` (`20GP`), `45G1` (`40HQ`), `45R1` (`40RH`), `22U1` (`20OT`).
- **BIC Owner Prefix Identifier**: Recognizes 13 major ocean carriers plus major container leasing companies (explicitly noting that the box owner is not always the operating carrier on the B/L, with fallback to the official BIC register).
- **Tiered Demurrage & Detention (D&D) Calculator**:
  - Calculates **Last Free Day (LFD)** with optional working-day free time (`excludeWeekends: true`) and calendar-day overtime (matching real carrier tariffs).
  - Handles `0` free days, multi-tier escalating daily rates, and multi-container totals.
  - Exports validated batch lists to UTF-8 BOM CSV and formats bilingual D&D statements or Free Time Extension emails.

---

## Quick Start

```ts
import {
  validateContainerNumber,
  extractAndValidateContainers,
  decodeIso6346SizeType,
  calculateTieredDdFee,
} from 'iso6346-container-tools';

// 1. Validate a single container number (separators ignored)
const check = validateContainerNumber('MSKU 907032-3');
console.log(check.isValidCheckDigit); // true
console.log(check.carrier?.name);     // "Maersk"

// 2. Catch a typo and get the corrected check digit
const bad = validateContainerNumber('CSQU3054389');
console.log(bad.isValidCheckDigit);   // false
console.log(bad.correctedNumber);     // "CSQU3054383"

// 3. Extract multiple containers from a B/L snippet
const batch = extractAndValidateContainers('CNTR: CSQU3054383, MSKU 907032-3, TRHU4512894');

// 4. Decode 4-character ISO size/type code
console.log(decodeIso6346SizeType('45G1'));
// { code: '45G1', shortName: '40HQ', enDesc: "40ft 9'6\" High Cube · General Purpose Dry (40HQ)", ... }

// 5. Calculate Last Free Day & 3-tier Demurrage / Detention fee
const dd = calculateTieredDdFee({
  startDate: '2026-12-01',
  endDate: '2026-12-16',
  freeDays: 7,
  containerCount: 2,
  tiers: [
    { days: 4, ratePerDay: 120 },
    { days: 5, ratePerDay: 185 },
    { days: null, ratePerDay: 260 },
  ],
});
console.log(dd.lastFreeDay);          // "2026-12-07"
console.log(dd.chargeableDays);       // 9
console.log(dd.grandTotal);           // 2810
```

---

## API Overview

| Function | Purpose |
| :--- | :--- |
| `computeIso6346CheckDigit(prefix10)` | Computes the Modulo-11 check digit for a 10-char prefix (`4 letters + 6 digits`). |
| `validateContainerNumber(raw)` | Validates format, category (`U/J/Z`), check digit, and identifies BIC owner/lessor. |
| `extractAndValidateContainers(text)` | Extracts and deduplicates all container numbers from free-form B/L text. |
| `decodeIso6346SizeType(code)` | Decodes ISO 6346 4-character size/type codes (`22G1`, `45G1`, `45R1`, etc.). |
| `identifyCarrier(prefix4)` | Looks up a 4-letter BIC prefix across 13 major carriers and major leasing companies. |
| `computeLastFreeDay(start, freeDays, excludeWeekends?)` | Computes the Last Free Day (LFD), returning `''` when `freeDays === 0`. |
| `calculateTieredDdFee(opts)` | Computes tiered D&D charges with calendar/working-day rules. |
| `containersToCsv(items)` | Exports batch validation results with formula-injection protection & UTF-8 BOM. |
| `formatDdStatement(opts)` | Formats a ready-to-share D&D breakdown statement (`en` / `zh`). |
| `buildFreeTimeExtensionEmail(opts)` | Generates a polite English email requesting additional D&D free days. |

---

## Development

```bash
pnpm install
pnpm test
pnpm build
```

---

## Related Free Trade & Logistics Tools

Built and maintained by **yusheng** at **[SearchAI.trade](https://searchai.trade/)** (100% browser-local, free, no signup):

- [Container Number Validator (ISO 6346) & D&D Calculator](https://searchai.trade/tools/container-tracker-dd/)
- [Multi-SKU CBM & Container Loading Calculator (20GP / 40GP / 40HQ)](https://searchai.trade/tools/cbm-calculator/)
- [3D Visual Container Load Plan Generator](https://searchai.trade/tools/container-load-plan/)
- [FOB / CIF / DDP Incoterms Price Calculator](https://searchai.trade/tools/incoterms-calculator/)
- [HS Code 2022 Lookup & Customs Clearance Guides](https://searchai.trade/tools/hs-code-finder/)

## License

MIT © 2026 yusheng ([SearchAI.trade](https://searchai.trade/))
