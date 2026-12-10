// Turns entries into the CSV export. Pure, so it can be unit-tested (__tests__/csv.test.ts).
import type { Tx } from '@/db/transactions';
import { currencyDigits } from './money';

const COLUMNS = ['date', 'type', 'amount', 'needs', 'wants', 'currency', 'category', 'merchant', 'note', 'source'] as const;

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

function cell(v: string | number | null): string {
  let s = v === null ? '' : String(v);
  // Merchants can come off a scanned receipt, so a text like =HYPERLINK(…) isn't always the person's own.
  // Spreadsheet apps run it as a formula even inside quotes; a leading ' makes it plain text.
  if (FORMULA_START.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Excel reads a CSV without a byte-order mark as the computer's old code page, so "Café" opens as "CafÃ©"
// and "€" as "â‚¬". The mark tells it the file is UTF-8; Numbers and Google Sheets skip it.
const BOM = '\uFEFF';

/** Plain figure in the currency's own decimals: "12.50" for USD, "1500" for JPY (no grouping, no symbol). */
function amount(cents: number, currency: string): string {
  return (cents / 100).toFixed(currencyDigits(currency));
}

export function toCSV(txs: Tx[]): string {
  const rows = txs.map((t) =>
    [
      t.occurred_on,
      t.type,
      amount(t.amount_cents, t.currency),
      amount(t.need_cents, t.currency),
      amount(t.want_cents, t.currency),
      t.currency,
      t.category.replace(/^custom:/, ''),
      t.merchant,
      t.note,
      t.source,
    ]
      .map(cell)
      .join(','),
  );
  return BOM + [COLUMNS.join(','), ...rows].join('\n');
}
