import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type { Tx } from '@/db/transactions';
import { toCSV } from './csv';
import { writeCacheFile } from './files';

// How long the browser keeps the export's address after the download starts. Revoking it in the same
// tick as the click can cancel the download (Safari, older Firefox), so it is let go a little later.
const REVOKE_AFTER_MS = 60_000;

/** Starts a browser download of `contents` (web only). */
export function downloadInBrowser(contents: string, fileName: string, type: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  // Firefox only follows a click on a link that is in the page.
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
  }
}

export async function shareCSV(txs: Tx[], fileName: string): Promise<void> {
  const csv = toCSV(txs);
  if (Platform.OS === 'web') {
    downloadInBrowser(csv, fileName, 'text/csv;charset=utf-8');
    return;
  }
  const uri = writeCacheFile(fileName, csv);
  await Sharing.shareAsync(uri, { mimeType: 'text/csv', dialogTitle: 'Export transactions', UTI: 'public.comma-separated-values-text' });
}
