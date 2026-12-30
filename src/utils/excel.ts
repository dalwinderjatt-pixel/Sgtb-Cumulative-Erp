import * as XLSX from 'xlsx';

export interface PrintPreviewOptions {
  title?: string;
  landscape?: boolean;
  suggestedFileName?: string;
}

let printPreviewHandler: ((options: PrintPreviewOptions) => void) | null = null;

export function registerPrintPreviewHandler(handler: ((options: PrintPreviewOptions) => void) | null): void {
  printPreviewHandler = handler;
}

export function openPrintPreview(options?: PrintPreviewOptions): void {
  if (printPreviewHandler) {
    printPreviewHandler(options || {});
    return;
  }
  exportPrintPdf(options);
}

export function exportRowsToExcel(rows: Array<Record<string, any>>, fileName: string, sheetName = 'Sheet1'): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  const cleanName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(workbook, cleanName);
}

export function exportMultiSheetExcel(
  sheets: Array<{ sheetName: string; rows: Array<Record<string, any>> }>,
  fileName: string
): void {
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  for (const s of sheets) {
    let safeName = String(s.sheetName || 'Sheet')
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet';
    let suffix = 2;
    const base = safeName;
    while (usedNames.has(safeName.toLowerCase())) {
      const tail = `_${suffix++}`;
      safeName = `${base.slice(0, 31 - tail.length)}${tail}`;
    }
    usedNames.add(safeName.toLowerCase());
    const worksheet = XLSX.utils.json_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, safeName);
  }
  const cleanName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(workbook, cleanName);
}

export async function parseExcelWorkbookBySheet(
  file: File
): Promise<Array<{ sheetName: string; rows: Array<Record<string, any>> }>> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const result: Array<{ sheetName: string; rows: Array<Record<string, any>> }> = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Array<Record<string, any>>;
    const rows = rawRows.filter((r) => Object.values(r).some((v) => String(v).trim() !== ''));
    if (rows.length > 0) {
      result.push({ sheetName, rows });
    }
  }

  return result;
}

export interface RawExcelSheet {
  sheetName: string;
  matrix: any[][];
  merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }>;
}

export async function parseExcelRawSheets(file: File): Promise<RawExcelSheet[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const result: RawExcelSheet[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as any[][];
    const hasContent = matrix.some((row) =>
      Array.isArray(row) && row.some((v) => String(v ?? '').trim() !== '')
    );
    if (hasContent) {
      result.push({
        sheetName,
        matrix,
        merges: (sheet['!merges'] as any[]) || [],
      });
    }
  }

  return result;
}

export async function parseExcelOrCsvFile(file: File): Promise<Array<Record<string, any>>> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const allRows: Array<Record<string, any>> = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Array<Record<string, any>>;
    for (const r of rows) {
      const hasContent = Object.values(r).some((v) => String(v).trim() !== '');
      if (hasContent) {
        allRows.push({
          ...r,
          _sheetName: sheetName,
        });
      }
    }
  }

  return allRows;
}

function applyDynamicPrintOrientation(landscape?: boolean) {
  const styleId = 'sgtb-dynamic-page-orientation';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@media print { @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 10mm; } }`;
}

export async function printDocument(options?: { landscape?: boolean; suggestedFileName?: string }): Promise<void> {
  applyDynamicPrintOrientation(options?.landscape);
  if (typeof window !== 'undefined' && window.erpApi?.printDocument) {
    await window.erpApi.printDocument(options);
    return;
  }
  const prevTitle = document.title;
  const cleanTitle = options?.suggestedFileName
    ? options.suggestedFileName.replace(/\.pdf$/i, '').trim()
    : '';
  if (cleanTitle) {
    document.title = cleanTitle;
    const restore = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    setTimeout(restore, 3000);
  }
  window.print();
}

export async function exportPrintPdf(options?: { landscape?: boolean; suggestedFileName?: string }): Promise<void> {
  if (typeof window !== 'undefined' && window.erpApi?.printToPdf) {
    await window.erpApi.printToPdf(options);
    return;
  }
  await printDocument(options);
}
