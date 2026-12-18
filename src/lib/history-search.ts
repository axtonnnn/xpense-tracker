// Which entries the History search and filter chips keep. Pure so it can be unit-tested.
import { formatFigure } from './money';

export type HistoryFilter = 'all' | 'expense' | 'income' | 'need' | 'want';

export type SearchableEntry = {
  type: 'expense' | 'income';
  amount_cents: number;
  need_cents: number;
  want_cents: number;
  currency: string;
  merchant: string | null;
  note: string | null;
};

/**
 * Text as it is compared: case, accents, curly or straight quotes, and the kind of minus or space don't
 * matter. Receipts print "Joe's" and "CAFE" while phone keyboards type "Joe’s" and "Café".
 */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'")
    .replace(/−/g, '-')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * True when an entry passes the filter and its shop, note, category or amount contains the query.
 * The amount is matched both as typed plainly ("1483.92" or "1483,92") and as the list shows it
 * ("−1,483.92", or "−1,200" for yen), so searching for a figure copied off the screen finds it.
 */
export function matchesEntry(tx: SearchableEntry, filter: HistoryFilter, query: string, categoryLabel: string): boolean {
  if (filter === 'expense' && tx.type !== 'expense') return false;
  if (filter === 'income' && tx.type !== 'income') return false;
  if (filter === 'need' && (tx.type !== 'expense' || tx.need_cents <= 0)) return false;
  if (filter === 'want' && (tx.type !== 'expense' || tx.want_cents <= 0)) return false;
  const q = fold(query).trim();
  if (!q) return true;
  const plain = (tx.amount_cents / 100).toFixed(2);
  const shown = formatFigure(tx.type === 'income' ? tx.amount_cents : -tx.amount_cents, tx.currency, { sign: true });
  const hay = fold(`${tx.merchant ?? ''} ${tx.note ?? ''} ${categoryLabel} ${plain} ${plain.replace('.', ',')} ${shown}`);
  return hay.includes(q);
}
