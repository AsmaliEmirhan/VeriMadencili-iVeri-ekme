/**
 * lib/browser.ts — Puppeteer ile JS render edilen sayfaları çek
 *
 * Sephora gibi SPA'larda içerik JS ile yüklenir.
 * Normal fetch → sadece kaynak HTML (ürün verisi yok).
 * Bu modül Puppeteer (headless Chromium) ile sayfayı tamamen render eder.
 */

import puppeteer, { type Page } from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

/** Gerçek bir tarayıcıyı taklit eden User-Agent */
const BROWSER_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

export type BrowserFetchOptions = {
    /** Hedef URL */
    url: string;
    /** Maksimum bekleme süresi (ms). Varsayılan 30000 */
    timeoutMs?: number;
    /**
     * Bekleme stratejisi:
     * - 'networkidle2' → ağ istekleri 2'ye düşünce dur (SPA'lar için ideal)
     * - 'domcontentloaded' → DOM hazır olunca dur (hızlı ama eksik olabilir)
     */
    waitUntil?: 'networkidle2' | 'domcontentloaded' | 'load';
};

/**
 * Verilen URL'yi headless Chromium ile açar, JS render eder,
 * tam DOM'un HTML'ini döndürür.
 */
export async function fetchRenderedHTML(opts: BrowserFetchOptions): Promise<string> {
    const { url, timeoutMs = 30000, waitUntil = 'networkidle2' } = opts;

    // @sparticuz/chromium → Next.js API route'larında çalışan hafif Chromium binary
    const executablePath = await chromium.executablePath();

    const browser = await puppeteer.launch({
        args: [
            ...chromium.args,
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--no-first-run',
            '--no-zygote',
        ],
        defaultViewport: { width: 1280, height: 900 },
        executablePath,
        headless: true,
    });

    try {
        const page = await browser.newPage();

        // Gerçek tarayıcı gibi davran
        await page.setUserAgent(BROWSER_UA);
        await page.setExtraHTTPHeaders({
            'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
        });

        // Görselleri ve fontları yükleme — veri için gerekli değil, hız için
        await page.setRequestInterception(true);
        page.on('request', (req) => {
            const type = req.resourceType();
            if (['image', 'font', 'media', 'stylesheet'].includes(type)) {
                req.abort();
            } else {
                req.continue();
            }
        });

        await page.goto(url, {
            waitUntil,
            timeout: timeoutMs,
        });

        // Sayfa yarısına kadar scroll et — lazy-load içeriği için
        await autoScroll(page);

        const html = await page.content();
        return html;
    } finally {
        await browser.close();
    }
}

/**
 * Sayfayı yavaşça aşağı scroll eder — lazy-loaded kartların yüklenmesi için.
 */
async function autoScroll(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await new Promise<void>((resolve) => {
            let totalHeight = 0;
            const distance = 500;
            const timer = setInterval(() => {
                window.scrollBy(0, distance);
                totalHeight += distance;
                // Sayfanın yarısına veya 5000px'e ulaşınca dur
                if (totalHeight >= Math.min(document.body.scrollHeight / 2, 5000)) {
                    clearInterval(timer);
                    resolve();
                }
            }, 200);
        });
    });
    // Scroll sonrası içerik yüklenmesi için kısa bekle
    await new Promise((r) => setTimeout(r, 1500));
}
