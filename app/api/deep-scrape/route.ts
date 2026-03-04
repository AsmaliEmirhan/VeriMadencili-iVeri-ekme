import { NextRequest } from 'next/server';
import { runDeepScrape } from '@/lib/deepScraper';

// Vercel'da 60 sn timeout'u bir miktar engelleyebilir, ama yerelde next dev ile sorunsuz çalışır.
// Stream ile chunk gönderiyoruz.
export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { url } = body;

        if (!url || typeof url !== 'string' || !url.startsWith('http')) {
            return new Response(JSON.stringify({ error: 'Geçersiz veya eksik URL' }), {
                status: 400,
                headers: { 'Content-Type': 'application/json' },
            });
        }

        const encoder = new TextEncoder();
        const stream = new ReadableStream({
            async start(controller) {
                const send = (data: unknown) => {
                    try {
                        controller.enqueue(encoder.encode(JSON.stringify(data) + '\n'));
                    } catch {
                        // Kapalıysa veya hata verdiyse sessizce geç
                    }
                };

                try {
                    const result = await runDeepScrape({
                        url,
                        onProgress: (progress) => {
                            send({ type: 'progress', data: progress });
                        }
                    });

                    send({ type: 'result', data: result });
                } catch (err: unknown) {
                    console.error('Scrape Error:', err);
                    send({ type: 'error', data: err instanceof Error ? err.message : 'Bilinmeyen Hata' });
                } finally {
                    try {
                        controller.close();
                    } catch { }
                }
            }
        });

        return new Response(stream, {
            headers: {
                'Content-Type': 'application/x-ndjson',
                'Cache-Control': 'no-cache, no-transform',
                'Connection': 'keep-alive'
            }
        });
    } catch (err: unknown) {
        return new Response(JSON.stringify({ error: 'Sunucu Hatası: ' + (err instanceof Error ? err.message : String(err)) }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
        });
    }
}
