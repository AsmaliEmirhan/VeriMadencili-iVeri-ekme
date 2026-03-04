'use client';

/**
 * app/page.tsx — Ana sayfa (Derin Veri Çekme)
 */

import React, { useState, useRef } from 'react';
import DataTable from '@/components/DataTable';

type ApiResponse = {
  columns: string[];
  rows: Record<string, unknown>[];
};

type ProgressState = {
  stage: string;
  details?: string;
  current?: number;
  total?: number;
};

export default function Home() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ApiResponse | null>(null);
  const [progress, setProgress] = useState<ProgressState | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  const handleFetch = async () => {
    if (!url.trim()) {
      setError('Lütfen bir listeleme URL\'si girin.');
      return;
    }

    // Reset state
    setLoading(true);
    setError(null);
    setData(null);
    setProgress({ stage: 'Başlatılıyor', details: 'Sunucuya bağlanılıyor...' });

    abortControllerRef.current = new AbortController();

    try {
      const res = await fetch('/api/deep-scrape', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: url.trim() }),
        signal: abortControllerRef.current.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Sunucu hatası: ${res.statusText}`);
      }

      // Stream okuma
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // NDJSON, satır satır okuma
        const lines = buffer.split('\n');
        buffer = lines.pop() || ''; // Son satır yarım kalmış olabilir, buffer'da tut

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);

            if (parsed.type === 'progress') {
              setProgress(parsed.data);
            } else if (parsed.type === 'result') {
              setData(parsed.data);
              setProgress({ stage: 'Tamamlandı', details: 'Veriler hazır.' });
            } else if (parsed.type === 'error') {
              setError(parsed.data);
            }
          } catch (e) {
            console.warn('JSON Parse Hatası:', e, line);
          }
        }
      }

    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        setError('İşlem iptal edildi.');
      } else {
        setError(err instanceof Error ? err.message : 'Bir hata oluştu.');
      }
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  };

  const cancelFetch = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-slate-200">
      {/* Dynamic Background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-600/10 rounded-full blur-[120px]" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-purple-600/10 rounded-full blur-[120px]" />
      </div>

      <div className="relative z-10 px-6 py-12 max-w-6xl mx-auto flex flex-col min-h-screen">

        {/* Header */}
        <header className="text-center mb-16 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs text-blue-300 backdrop-blur-md">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-400"></span>
            </span>
            Deep Scraper Engine
          </div>
          <h1 className="text-5xl md:text-6xl font-extrabold tracking-tight">
            Akıllı <span className="bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">Ürün Çıkarıcı</span>
          </h1>
          <p className="text-slate-400 max-w-2xl mx-auto text-lg">
            Listeleme url&apos;sini girin, gerisini yapay zeka destekli heuristik motorumuz halletsin. İç sayfalara otomatik girer, özellikleri süzer ve tablo yapar.
          </p>
        </header>

        {/* Main Content Area */}
        <div className="flex-1 w-full max-w-3xl mx-auto">

          {/* Input Area */}
          <div className="bg-white/5 border border-white/10 p-2 rounded-2xl flex items-center shadow-2xl backdrop-blur-xl transition-all focus-within:border-blue-500/50 focus-within:ring-4 focus-within:ring-blue-500/10 mb-8">
            <input
              type="url"
              placeholder="Listeleme sayfasının linkini yapıştırın... (Örn: sahibinden.com/kategori...)"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !loading && handleFetch()}
              disabled={loading}
              className="flex-1 bg-transparent px-6 py-4 text-white placeholder-slate-500 focus:outline-none text-lg disabled:opacity-50"
            />
            {loading ? (
              <button
                onClick={cancelFetch}
                className="bg-red-500/20 text-red-400 hover:bg-red-500/30 px-8 py-4 rounded-xl font-bold transition-all flex items-center gap-2 border border-red-500/30"
              >
                İptal Et
              </button>
            ) : (
              <button
                onClick={handleFetch}
                className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white shadow-lg shadow-blue-500/25 px-8 py-4 rounded-xl font-bold transition-all flex items-center gap-2 transform active:scale-95"
              >
                Taramaya Başla
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
              </button>
            )}
          </div>

          {/* Error State */}
          {error && (
            <div className="mb-8 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-200 flex items-start gap-3 backdrop-blur-sm animate-in fade-in slide-in-from-top-2">
              <svg className="w-6 h-6 shrink-0 text-red-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              <div>
                <h3 className="font-semibold text-red-400 mb-1">Bir sorun oluştu</h3>
                <p className="text-sm opacity-90">{error}</p>
              </div>
            </div>
          )}

          {/* Progress State */}
          {loading && progress && (
            <div className="mb-8 p-6 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-300">
              <div className="flex justify-between items-end mb-4">
                <div>
                  <h3 className="text-xl font-bold text-white mb-1 flex items-center gap-3">
                    <svg className="animate-spin w-5 h-5 text-blue-400" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
                      <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" className="opacity-75" />
                    </svg>
                    {progress.stage}
                  </h3>
                  <p className="text-slate-400 text-sm">{progress.details}</p>
                </div>
                {progress.total && progress.total > 0 && (
                  <div className="text-right">
                    <span className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400">
                      {progress.current}
                    </span>
                    <span className="text-slate-500 font-medium"> / {progress.total}</span>
                  </div>
                )}
              </div>

              {/* Progress Bar */}
              {progress.total && progress.total > 0 && typeof progress.current === 'number' && (
                <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-300 ease-out"
                    style={{ width: `${Math.min(100, (progress.current / progress.total) * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}

        </div>

        {/* Results Area (Full Width) */}
        {!loading && data && data.rows.length > 0 && (
          <div className="mt-8 pt-8 border-t border-white/10 animate-in fade-in slide-in-from-bottom-4">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-2xl font-bold text-white flex items-center gap-3">
                  <div className="w-3 h-3 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.5)]"></div>
                  İşlem Tamamlandı
                </h2>
                <p className="text-slate-400 mt-1">
                  Toplam {data.rows.length} ürün ve {data.columns.length} özellik (sütun) bulundu.
                </p>
              </div>
              <button
                onClick={() => setData(null)}
                className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 transition-colors text-sm font-medium border border-white/10"
              >
                Sonuçları Kapat
              </button>
            </div>
            <div className="bg-white rounded-xl shadow-2xl overflow-hidden">
              {/* Kullanıcı verilerini göstermek için varolan bileşen kullanılıyor */}
              <DataTable columns={data.columns} rows={data.rows} meta={{ totalRows: data.rows.length, totalCols: data.columns.length, detectedMode: 'deep-scrape' }} />
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
