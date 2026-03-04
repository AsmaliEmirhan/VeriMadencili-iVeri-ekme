/**
 * lib/diagnose.ts — Akıllı hata teşhisi ve Türkçe açıklamalar
 *
 * Neden veri çekilemediğini anlar ve kullanıcıya ne yapması gerektiğini söyler.
 */

export type Diagnosis = {
    /** Kullanıcıya gösterilecek ana hata mesajı */
    message: string;
    /** Ne yapılması gerektiğine dair ipucu */
    hint: string;
    /** 🤖 JS Sayfa moduna geçmesi öneriliyor mu? */
    suggestBrowser: boolean;
};

// ─── HTML İçerik Analizi ──────────────────────────────────────────────────────

/** Sayfanın içinde JavaScript framework/SPA işareti içeren kelimeler */
const JS_FRAMEWORK_HINTS = [
    '__NEXT_DATA__',          // Next.js
    'window.__NUXT__',        // Nuxt.js
    '__REACT_DEVTOOLS',       // React
    '__vue',                  // Vue.js
    'ng-version=',            // Angular
    'data-reactroot',         // React SSR
    '_app.js',                // Next.js chunk
    'chunk.js',               // Webpack bundle
    'nuxtjs',                 // Nuxt
    'gatsby',                 // Gatsby
    'ember',                  // Ember.js
    '__remix_context__',      // Remix
];

/** Anti-bot / Cloudflare engeli işaretleri */
const ANTIBOT_HINTS = [
    'Cloudflare',
    'cf-browser-verification',
    'cf_challenge',
    'challenge-platform',
    'Just a moment',          // Cloudflare bekleme sayfası
    'DDoS protection',
    'Access denied',
    'Bot detection',
    'captcha',
    'CAPTCHA',
    'Please enable JavaScript',
    'JavaScript and cookies',
    'Checking your browser',
];

/** Login/auth duvarı işaretleri */
const AUTH_HINTS = [
    'giriş yap',
    'oturum aç',
    'login',
    'sign in',
    'üye ol',
    'register',
    'password',
    'şifre',
    'paywall',
    'subscription required',
    'abonelik',
    'premium',
];

/** Sephora, Trendyol, Hepsiburada gibi bilinen e-ticaret siteleri */
const KNOWN_JS_SITES: Record<string, string> = {
    'sephora.com': 'Sephora React/SPA tabanlı bir site kullanıyor',
    'trendyol.com': 'Trendyol ürün listesi JavaScript ile yükleniyor',
    'hepsiburada.com': 'Hepsiburada React ile çalışıyor',
    'n11.com': 'N11 içerikleri JavaScript ile render ediliyor',
    'amazon.com': 'Amazon ürün verileri dinamik olarak yükleniyor',
    'amazon.com.tr': 'Amazon ürün verileri dinamik olarak yükleniyor',
    'gittigidiyor.com': 'GittiGidiyor sayfaları JavaScript ile oluşturuluyor',
    'ciceksepeti.com': 'Çiçeksepeti ürün listesi dinamik yükleniyor',
    'instagram.com': 'Instagram giriş gerektiriyor ve API tabanlı çalışıyor',
    'twitter.com': 'Twitter/X giriş ve JavaScript gerektiriyor',
    'x.com': 'X (Twitter) giriş ve JavaScript gerektiriyor',
    'facebook.com': 'Facebook giriş gerektiriyor',
    'linkedin.com': 'LinkedIn giriş gerektiriyor',
};

/**
 * HTML içeriğini analiz ederek neden tablo bulunamadığını açıklar.
 */
export function diagnoseHTML(html: string, url: string): Diagnosis {
    const lower = html.toLowerCase();
    const hostname = tryGetHostname(url);

    // 1. Bilinen site kontrolü
    for (const [domain, reason] of Object.entries(KNOWN_JS_SITES)) {
        if (hostname.includes(domain)) {
            return {
                message: `Bu site JavaScript (SPA) tabanlıdır — kaynak HTML'de ürün verisi bulunmuyor.`,
                hint: `${reason}. 🤖 JS Sayfa modunu kullanarak sayfayı headless tarayıcıda render etmeyi deneyin.`,
                suggestBrowser: true,
            };
        }
    }

    // 2. Anti-bot / Cloudflare engeli
    for (const sign of ANTIBOT_HINTS) {
        if (html.includes(sign) || lower.includes(sign.toLowerCase())) {
            return {
                message: `Site bot engeli veya doğrulama sayfası döndürdü (${sign} tespit edildi).`,
                hint: `Bu site otomatik veri çekmeyi engelliyor. 🤖 JS Sayfa modu ile bir kez daha deneyin — Cloudflare bypass için zaman tanır. Yine de başarısız olursa site kesin engel uyguluyor demektir.`,
                suggestBrowser: true,
            };
        }
    }

    // 3. JavaScript framework / SPA tespiti
    for (const sign of JS_FRAMEWORK_HINTS) {
        if (html.includes(sign)) {
            return {
                message: `Sayfada HTML tablo yok — içerikler JavaScript ile yükleniyor.`,
                hint: `Sitenin kaynak kodunda "${sign}" işareti bulundu; bu sitenin React/Vue/Next.js gibi bir JavaScript framework kullandığı anlamına gelir. 🤖 JS Sayfa modunu seçerek headless tarayıcı ile deneyin.`,
                suggestBrowser: true,
            };
        }
    }

    // 4. Login/Auth duvarı tespiti
    for (const sign of AUTH_HINTS) {
        if (lower.includes(sign)) {
            return {
                message: `Sayfaya erişmek için giriş yapılması gerekiyor.`,
                hint: `Site içeriği parolayla veya üyelikle korumalı. Bu tür sayfalardan otomatik veri çekmek mümkün değildir.`,
                suggestBrowser: false,
            };
        }
    }

    // 5. Sayfa boş veya çok kısa
    if (html.trim().length < 500) {
        return {
            message: `Sunucu boş veya çok kısa bir yanıt döndürdü.`,
            hint: `URL doğru mu? Sayfayı tarayıcınızda açıp içerik göründüğünü doğrulayın.`,
            suggestBrowser: false,
        };
    }

    // 6. Genel "tablo yok" durumu
    const hasScript = html.includes('<script');
    return {
        message: `Bu sayfada veri tablosu bulunamadı.`,
        hint: hasScript
            ? `Sayfa ${hasScript ? 'JavaScript içeriyor; veriler dinamik yükleniyor olabilir. 🤖 JS Sayfa modunu deneyin.' : 'herhangi bir <table> etiketi içermiyor. Veri farklı bir formattaki sayfada olabilir.'}`
            : `Sayfada <table> etiketi bulunamadı. Verinin CSV/JSON formatında sunulduğu alternatif bir URL var mı?`,
        suggestBrowser: hasScript,
    };
}

// ─── Ağ / Fetch Hata Teşhisi ──────────────────────────────────────────────────

/**
 * Ağ veya HTTP hatalarını analiz ederek Türkçe açıklar.
 */
export function diagnoseError(err: unknown, url: string, httpStatus?: number): Diagnosis {
    const hostname = tryGetHostname(url);

    // HTTP durum koduna göre
    if (httpStatus) {
        if (httpStatus === 403) {
            return {
                message: `Erişim engellendi (HTTP 403 Forbidden).`,
                hint: `${hostname} sitenize bot olarak tanındınız ve erişim engellendi. 🤖 JS Sayfa modu ile deneyin veya site sahibinin API erişimi sunup sunmadığını inceleyin.`,
                suggestBrowser: true,
            };
        }
        if (httpStatus === 401) {
            return {
                message: `Kimlik doğrulama gerekiyor (HTTP 401).`,
                hint: `Bu kaynak erişim için kullanıcı adı/şifre veya API anahtarı istiyor.`,
                suggestBrowser: false,
            };
        }
        if (httpStatus === 404) {
            return {
                message: `Sayfa bulunamadı (HTTP 404).`,
                hint: `URL yanlış veya sayfa kaldırılmış olabilir. URL'yi doğrulayın.`,
                suggestBrowser: false,
            };
        }
        if (httpStatus === 429) {
            return {
                message: `Çok fazla istek gönderildi (HTTP 429 Too Many Requests).`,
                hint: `Site hız sınırlaması uyguluyor. "Nazik Gecikme" seçeneğini açın ve biraz bekleyerek tekrar deneyin.`,
                suggestBrowser: false,
            };
        }
        if (httpStatus >= 500) {
            return {
                message: `Hedef sunucu hata döndürdü (HTTP ${httpStatus}).`,
                hint: `${hostname} sunucusu geçici olarak sorunlu olabilir. Birkaç dakika sonra tekrar deneyin.`,
                suggestBrowser: false,
            };
        }
        return {
            message: `Sunucu ${httpStatus} hatası döndürdü.`,
            hint: `Sayfayı tarayıcınızda açarak durumu kontrol edin.`,
            suggestBrowser: false,
        };
    }

    // JavaScript istisna hatalarına göre
    if (err instanceof Error) {
        if (err.name === 'AbortError' || err.message.includes('abort') || err.message.includes('timeout')) {
            return {
                message: `İstek zaman aşımına uğradı.`,
                hint: `Site yanıt vermiyor veya çok yavaş. "Gelişmiş Ayarlar"dan zaman aşımını artırın (örn. 30 sn). JS Sayfa modunda Puppeteer kendi timeout'unu kullanır.`,
                suggestBrowser: false,
            };
        }
        if (err.message.includes('ENOTFOUND') || err.message.includes('getaddrinfo')) {
            return {
                message: `Alan adı çözümlenemedi — sunucuya ulaşılamıyor.`,
                hint: `"${hostname}" adresi bulunamadı. URL'yi kontrol edin; alan adı yazım hatası olabilir.`,
                suggestBrowser: false,
            };
        }
        if (err.message.includes('ECONNREFUSED')) {
            return {
                message: `Bağlantı reddedildi.`,
                hint: `${hostname} adresindeki sunucu bağlantıyı reddetti. Site kapalı veya IP engeliyor olabilir.`,
                suggestBrowser: false,
            };
        }
        if (err.message.includes('certificate') || err.message.includes('SSL') || err.message.includes('TLS')) {
            return {
                message: `SSL/TLS sertifika hatası.`,
                hint: `Sitenin HTTPS sertifikası geçersiz veya süresi dolmuş. HTTP versiyonunu deneyin.`,
                suggestBrowser: false,
            };
        }
        if (err.message.includes('Bu sayfada HTML tablo bulunamadı')) {
            return {
                message: `Sayfada veri tablosu bulunamadı.`,
                hint: `Sayfa JavaScript ile render edilmiş olabilir. 🤖 JS Sayfa modunu deneyin.`,
                suggestBrowser: true,
            };
        }
    }

    return {
        message: `Veri alınırken bilinmeyen bir hata oluştu.`,
        hint: err instanceof Error ? err.message : String(err),
        suggestBrowser: false,
    };
}

// ─── Yardımcı ─────────────────────────────────────────────────────────────────

function tryGetHostname(url: string): string {
    try {
        return new URL(url).hostname;
    } catch {
        return url;
    }
}
