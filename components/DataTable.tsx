'use client';

/**
 * DataTable.tsx — Tablo önizleme bileşeni
 * Pagination, arama, sütun görünürlük seçimi ve indirme/kopyalama butonları içerir.
 */

import React, { useState, useMemo, useCallback } from 'react';
import { exportToCSV, exportToXLSX, exportToTSV } from '@/lib/export';

type Props = {
    columns: string[];
    rows: Record<string, unknown>[];
    meta: {
        totalRows: number;
        totalCols: number;
        detectedMode: string;
    };
};

const PAGE_SIZES = [25, 50, 100, 250];
const MAX_PREVIEW_ROWS = 1000;

const MODE_LABELS: Record<string, string> = {
    csv: 'CSV',
    json: 'JSON',
    excel: 'Excel',
    html: 'HTML Tablo',
};

export default function DataTable({ columns, rows, meta }: Props) {
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const [pageSize, setPageSize] = useState(50);
    const [visibleCols, setVisibleCols] = useState<Set<string>>(new Set(columns));
    const [colPickerOpen, setColPickerOpen] = useState(false);
    const [copyState, setCopyState] = useState<'idle' | 'copied'>('idle');

    // Önizleme için ilk 1000 satır
    const previewRows = useMemo(() => rows.slice(0, MAX_PREVIEW_ROWS), [rows]);

    // Arama filtresi
    const filteredRows = useMemo(() => {
        if (!search.trim()) return previewRows;
        const lower = search.toLowerCase();
        return previewRows.filter((row) =>
            columns.some((col) => String(row[col] ?? '').toLowerCase().includes(lower))
        );
    }, [previewRows, search, columns]);

    const totalPages = Math.ceil(filteredRows.length / pageSize);
    const pagedRows = filteredRows.slice(page * pageSize, (page + 1) * pageSize);

    // Sütun görünürlük değiştir
    const toggleCol = (col: string) => {
        setVisibleCols((prev) => {
            const next = new Set(prev);
            if (next.has(col)) {
                if (next.size > 1) next.delete(col); // En az 1 sütun görünür kalsın
            } else {
                next.add(col);
            }
            return next;
        });
    };

    const visibleColumns = columns.filter((c) => visibleCols.has(c));

    // ─── Download Handlers ────────────────────────────────────────────────────

    const downloadCSV = useCallback(() => {
        const csv = exportToCSV(columns, rows);
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        triggerDownload(blob, 'veri.csv');
    }, [columns, rows]);

    const downloadXLSX = useCallback(() => {
        const buffer = exportToXLSX(columns, rows);
        const blob = new Blob([buffer], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        triggerDownload(blob, 'veri.xlsx');
    }, [columns, rows]);

    const downloadJSON = useCallback(() => {
        const json = JSON.stringify(rows, null, 2);
        const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
        triggerDownload(blob, 'veri.json');
    }, [rows]);

    const copyTSV = useCallback(async () => {
        const tsv = exportToTSV(columns, rows.slice(0, MAX_PREVIEW_ROWS));
        await navigator.clipboard.writeText(tsv);
        setCopyState('copied');
        setTimeout(() => setCopyState('idle'), 2000);
    }, [columns, rows]);

    return (
        <div className="flex flex-col gap-4">
            {/* Meta Bilgisi */}
            <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-700">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
                        <path fillRule="evenodd" d="M4 5a2 2 0 012-2v1a1 1 0 001 1h6a1 1 0 001-1V3a2 2 0 012 2v6h-2V7H6v4H4V5zm0 8v2h12v-2H4z" clipRule="evenodd" />
                    </svg>
                    {meta.totalRows.toLocaleString('tr-TR')} satır
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-violet-100 text-violet-700">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M3 4a1 1 0 011-1h12a1 1 0 011 1v2H3V4zm0 4h14v8a1 1 0 01-1 1H4a1 1 0 01-1-1V8z" />
                    </svg>
                    {meta.totalCols} sütun
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                    {MODE_LABELS[meta.detectedMode] ?? meta.detectedMode}
                </span>
                {meta.totalRows > MAX_PREVIEW_ROWS && (
                    <span className="text-xs text-amber-600 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
                        ⚠ Önizleme ilk 1,000 satırla sınırlı — indirdiğinizde tüm {meta.totalRows.toLocaleString('tr-TR')} satır gelir
                    </span>
                )}
            </div>

            {/* Araç Çubuğu */}
            <div className="flex flex-wrap gap-2 items-center justify-between">
                {/* Arama */}
                <div className="relative">
                    <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <input
                        type="text"
                        placeholder="Tabloda ara…"
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                        className="pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white w-64"
                    />
                </div>

                <div className="flex flex-wrap gap-2 items-center">
                    {/* Sütun Seçici */}
                    <div className="relative">
                        <button
                            onClick={() => setColPickerOpen((v) => !v)}
                            className="flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 transition"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
                            </svg>
                            Sütunlar ({visibleCols.size}/{columns.length})
                        </button>
                        {colPickerOpen && (
                            <div className="absolute top-full mt-1 right-0 z-10 bg-white border border-slate-200 rounded-xl shadow-xl p-3 w-64 max-h-72 overflow-y-auto">
                                <div className="flex justify-between items-center mb-2">
                                    <span className="text-xs font-semibold text-slate-500">Sütun Görünürlüğü</span>
                                    <button onClick={() => setColPickerOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
                                </div>
                                <div className="flex gap-2 mb-2">
                                    <button onClick={() => setVisibleCols(new Set(columns))} className="text-xs text-indigo-600 hover:underline">Tümünü Seç</button>
                                    <span className="text-slate-300">|</span>
                                    <button onClick={() => setVisibleCols(new Set([columns[0]]))} className="text-xs text-slate-500 hover:underline">Temizle</button>
                                </div>
                                {columns.map((col) => (
                                    <label key={col} className="flex items-center gap-2 py-1 cursor-pointer hover:bg-slate-50 rounded px-1">
                                        <input
                                            type="checkbox"
                                            checked={visibleCols.has(col)}
                                            onChange={() => toggleCol(col)}
                                            className="accent-indigo-500"
                                        />
                                        <span className="text-sm truncate" title={col}>{col}</span>
                                    </label>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* İndirme Butonları */}
                    <button onClick={downloadCSV} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg transition font-medium shadow-sm">
                        ⬇ CSV
                    </button>
                    <button onClick={downloadXLSX} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition font-medium shadow-sm">
                        ⬇ Excel
                    </button>
                    <button onClick={downloadJSON} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition font-medium shadow-sm">
                        ⬇ JSON
                    </button>
                    <button onClick={copyTSV} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-slate-700 hover:bg-slate-800 text-white rounded-lg transition font-medium shadow-sm">
                        {copyState === 'copied' ? '✓ Kopyalandı!' : '📋 Kopyala'}
                    </button>
                </div>
            </div>

            {/* Tablo */}
            <div className="overflow-auto rounded-xl border border-slate-200 shadow-sm">
                <table className="min-w-full text-sm">
                    <thead>
                        <tr className="bg-gradient-to-r from-slate-700 to-slate-800 text-white">
                            <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-300 w-12">#</th>
                            {visibleColumns.map((col) => (
                                <th key={col} className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap max-w-xs truncate" title={col}>
                                    {col}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {pagedRows.length === 0 ? (
                            <tr>
                                <td colSpan={visibleColumns.length + 1} className="text-center py-12 text-slate-400">
                                    Arama sonucu bulunamadı.
                                </td>
                            </tr>
                        ) : (
                            pagedRows.map((row, rowIdx) => (
                                <tr key={rowIdx} className={rowIdx % 2 === 0 ? 'bg-white hover:bg-indigo-50' : 'bg-slate-50 hover:bg-indigo-50'} style={{ transition: 'background 0.1s' }}>
                                    <td className="px-3 py-2 text-xs text-slate-400 font-mono w-12 select-none">
                                        {page * pageSize + rowIdx + 1}
                                    </td>
                                    {visibleColumns.map((col) => (
                                        <td key={col} className="px-3 py-2 text-slate-700 max-w-xs">
                                            <div className="truncate" title={String(row[col] ?? '')}>
                                                {String(row[col] ?? '')}
                                            </div>
                                        </td>
                                    ))}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm text-slate-600">
                    <span>Sayfa başına:</span>
                    <select
                        value={pageSize}
                        onChange={(e) => { setPageSize(Number(e.target.value)); setPage(0); }}
                        className="border border-slate-200 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white"
                    >
                        {PAGE_SIZES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                        ))}
                    </select>
                    <span className="text-slate-400">
                        {filteredRows.length.toLocaleString('tr-TR')} sonuçtan {page * pageSize + 1}–{Math.min((page + 1) * pageSize, filteredRows.length)} gösteriliyor
                    </span>
                </div>

                <div className="flex items-center gap-1">
                    <button
                        onClick={() => setPage(0)}
                        disabled={page === 0}
                        className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition text-slate-600"
                    >
                        ««
                    </button>
                    <button
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                        disabled={page === 0}
                        className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition text-slate-600"
                    >
                        ‹
                    </button>
                    <span className="px-3 py-1.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg bg-white">
                        {page + 1} / {totalPages || 1}
                    </span>
                    <button
                        onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                        disabled={page >= totalPages - 1}
                        className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition text-slate-600"
                    >
                        ›
                    </button>
                    <button
                        onClick={() => setPage(totalPages - 1)}
                        disabled={page >= totalPages - 1}
                        className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition text-slate-600"
                    >
                        »»
                    </button>
                </div>
            </div>
        </div>
    );
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function triggerDownload(blob: Blob, filename: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(a.href);
    }, 100);
}
