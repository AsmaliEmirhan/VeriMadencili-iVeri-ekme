import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export function exportToCSV(columns: string[], rows: Record<string, unknown>[]): string {
    return Papa.unparse({
        fields: columns,
        data: rows,
    });
}

export function exportToTSV(columns: string[], rows: Record<string, unknown>[]): string {
    return Papa.unparse({
        fields: columns,
        data: rows,
    }, { delimiter: '\t' });
}

export function exportToXLSX(columns: string[], rows: Record<string, unknown>[]): ArrayBuffer {
    const ws = XLSX.utils.json_to_sheet(rows, { header: columns });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Veri');
    return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}
