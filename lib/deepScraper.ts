import puppeteer, { type Page } from 'puppeteer';

export type ScrapeProgressCallback = (progress: { stage: string; current?: number; total?: number; details?: string }) => void;

interface DeepScraperOptions {
    url: string;
    onProgress: ScrapeProgressCallback;
}

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

export async function runDeepScrape({ url, onProgress }: DeepScraperOptions) {
    onProgress({ stage: 'Başlatılıyor', details: 'Tarayıcı ayağa kaldırılıyor...' });

    const browser = await puppeteer.launch({
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-gpu',
            '--no-first-run',
        ],
        defaultViewport: { width: 1280, height: 900 },
        headless: true,
    });

    try {
        const page = await browser.newPage();
        await page.setUserAgent(BROWSER_UA);
        await page.setExtraHTTPHeaders({ 'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8' });

        // Engelle kaynakları, hızı artır
        await page.setRequestInterception(true);
        page.on('request', (req: import('puppeteer').HTTPRequest) => {
            const type = req.resourceType();
            if (['image', 'font', 'media', 'stylesheet'].includes(type)) {
                req.abort();
            } else {
                req.continue();
            }
        });

        onProgress({ stage: 'Listeleme Sayfası', details: 'Listeleme sayfasına gidiliyor...' });
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

        // Basit bir heuristic ile sayfadaki linkleri topla.
        // Genellikle ürün linkleri, sayfada birden fazla kez tekrar eden, belli bir yola sahip linklerdir.
        onProgress({ stage: 'Link Taraması', details: 'Sayfadaki ürün linkleri aranıyor...' });

        // Scroll biraz
        await autoScroll(page);

        // Algoritmamız (Gelişmiş Düzey): 
        // 1. Linkleri topla
        // 2. Head, Nav, Footer, Aside içindeki linkleri yoksay
        // 3. Ürün linkleri genelde path'in sonunda veya içinde numaralar (ID) içerir veya "/ilan/", "/urun/" gibi paternleri vardır.
        const rawLinks = await page.evaluate(() => {
            // Gereksiz alanlardaki linkleri ayıkla
            const badSelectors = 'nav, footer, header, aside, .menu, .header, .footer, .sidebar';
            const badElements = Array.from(document.querySelectorAll(badSelectors));

            const anchors = Array.from(document.querySelectorAll('a[href]')) as HTMLAnchorElement[];

            return anchors
                .filter(a => {
                    // Kötü elementlerin içinde mi?
                    return !badElements.some(bad => bad.contains(a));
                })
                .map(a => a.href);
        });

        const baseUrl = new URL(url).origin;
        const validLinks = rawLinks
            .filter((href: string) => href.startsWith('http') && href.includes(baseUrl) && href !== url)
            .map((href: string) => href.split('#')[0].split('?')[0]); // hash ve query'leri temizle (temiz ürün linki için)

        const uniqueLinks = Array.from(new Set(validLinks));

        // URL Yapısını soyutla: (örn: /ilan/alfa-romeo-giulietta/1234567 -> /ilan/{slug}/{id})
        const getUrlPattern = (urlStr: string) => {
            try {
                const u = new URL(urlStr);
                return u.pathname.split('/').map(seg => {
                    if (!seg) return '';
                    if (/\d{4,}/.test(seg)) return '{id}'; // 4 rakamdan uzunsa muhtemelen ID'dir
                    if (seg.length > 15 && seg.includes('-')) return '{slug}'; // SEO title
                    return seg;
                }).join('/');
            } catch { return ''; }
        };

        const patternGroups: Record<string, string[]> = {};
        for (const link of uniqueLinks) {
            const pattern = getUrlPattern(link);
            if (!pattern || pattern.length < 3) continue; // Kısa/anlamsız path
            if (!patternGroups[pattern]) patternGroups[pattern] = [];
            patternGroups[pattern].push(link);
        }

        let bestPattern = '';
        let maxLinks = 0;
        for (const [pattern, links] of Object.entries(patternGroups)) {
            // İlan linkleri genellikle grup olarak çokludur ve spesifik bir id veya slug yapısına sahiptir
            const hasIdOrSlug = pattern.includes('{id}') || pattern.includes('{slug}');
            const score = links.length * (hasIdOrSlug ? 2 : 1);

            if (score > maxLinks && links.length > 3) {
                maxLinks = score;
                bestPattern = pattern;
            }
        }

        // Eğer id/slug şartını sağlayan pattern yoksa, en kalabalık grubu al
        if (!bestPattern) {
            maxLinks = 0;
            for (const [pattern, links] of Object.entries(patternGroups)) {
                // Ignore obvious useless patterns like root (/) or very high level
                if (pattern.length < 3) continue;
                if (links.length > maxLinks) {
                    maxLinks = links.length;
                    bestPattern = pattern;
                }
            }
        }

        let exactProductLinks = patternGroups[bestPattern] || [];

        // FALLBACK: Eğer hala bir şey bulamadıysak, en azından belli bir uzunluktaki ve "kötü" kelime içermeyen tüm linkleri ürün linki farzet.
        const badUrlKeywords = ['login', 'register', 'cart', 'sepet', 'iletisim', 'contact', 'about', 'hakkimizda', 'yardim', 'help', 'kategori', 'category', 'blog', 'haber', '.jpg', '.png'];

        if (exactProductLinks.length < 3) {
            exactProductLinks = uniqueLinks.filter(l => {
                if (l.length < baseUrl.length + 12) return false;
                const lower = l.toLowerCase();
                return !badUrlKeywords.some(b => lower.includes(b));
            });
        }

        if (exactProductLinks.length === 0) {
            throw new Error('İlan veya ürün linkleri bulunamadı. Lütfen ürünlerin listelendiği sayfanın linkini girdiğinizden emin olun.');
        }

        // Sadece 50 tane çekelim
        const linksToVisit = exactProductLinks.slice(0, 50);

        onProgress({ stage: 'Özellik Çekimi', current: 0, total: linksToVisit.length, details: `${linksToVisit.length} ilanın özellikleri çekilecek.` });

        const allProductsData: Record<string, string>[] = [];
        const allKeys = new Set<string>();

        for (let i = 0; i < linksToVisit.length; i++) {
            const productUrl = linksToVisit[i];
            onProgress({ stage: 'Özellik Çekimi', current: i + 1, total: linksToVisit.length, details: `Ürün inceleniyor: ${productUrl}` });

            try {
                const productPage = await browser.newPage();
                await productPage.setUserAgent(BROWSER_UA);
                await productPage.setRequestInterception(true);
                productPage.on('request', (req: import('puppeteer').HTTPRequest) => {
                    const type = req.resourceType();
                    if (['image', 'font', 'media', 'stylesheet'].includes(type) || req.url().includes('google-analytics')) {
                        req.abort();
                    } else {
                        req.continue();
                    }
                });

                await productPage.goto(productUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });

                // Ürün içinden özellikleri key-value olarak çek:
                // Yaklaşım: sayfadaki <li>, <tr>, <dl> ve iki çocuklu <div> taglarını tara
                const specs = await productPage.evaluate(() => {
                    const data: Record<string, string> = {};

                    const clean = (text: string | null | undefined) => {
                        if (!text) return '';
                        return text
                            .replace(/\n/g, ' ')
                            .replace(/\s+/g, ' ')
                            .replace(/^:/, '')
                            .replace(/:$/, '')
                            .trim();
                    };

                    const badKeyWords = ['sepete ekle', 'satın al', 'giriş yap', 'üye ol', 'iletişim', 'ara', 'mesaj at', 'paylaş', 'favorilere ekle', 'yazdır', 'şikayet et', 'tümü', 'hepsi'];

                    const isValidKey = (k: string) => {
                        if (!k || k.length < 2 || k.length > 40) return false; // Çok uzun veya çok kısaysa muhtemelen özellik başlığı değildir
                        const lower = k.toLowerCase();
                        if (badKeyWords.some(b => lower.includes(b))) return false;
                        if (/^[\d.,\s]+$/.test(k)) return false; // Sadece sayılardan ve noktalardan oluşuyorsa başlık olamaz
                        return true;
                    };

                    const add = (k: string, v: string) => {
                        k = clean(k);
                        v = clean(v);

                        // Heuristic: Eger key sadece rakamsa ve value kelimelerden oluşuyorsa, muhtemelen yer değiştirmişlerdir. (Örn: "1500" -> "Tıklanma")
                        if (/^[\d.,\s]+$/.test(k) && !/^[\d.,\s]+$/.test(v)) {
                            const temp = k;
                            k = v;
                            v = temp;
                        }

                        if (isValidKey(k) && v && v.length < 200 && !data[k] && k.toLowerCase() !== v.toLowerCase()) {
                            data[k] = v;
                        }
                    };

                    // 1. Tablolar (<tr>)
                    document.querySelectorAll('tr').forEach(tr => {
                        const ths = tr.querySelectorAll('th');
                        const tds = tr.querySelectorAll('td');
                        if (ths.length === 1 && tds.length === 1) {
                            add(ths[0].textContent, tds[0].textContent);
                        } else if (tds.length === 2) {
                            add(tds[0].textContent, tds[1].textContent);
                        } else if (tds.length > 1) {
                            // Arabam/Sahibinden genelde bir kolon başlık, yanındaki değer olur.
                            const first = tds[0].textContent?.trim() || '';
                            const second = tds[1].textContent?.trim() || '';
                            if (first) add(first, second);
                        }
                    });

                    // 2. Listeler (<li>) ve Divler (<div>) - Arabam.com vb. özellikleri buralarda tutar
                    const isFeatureNode = (el: Element) => {
                        const c = el.className || '';
                        if (typeof c !== 'string') return false;
                        const lower = c.toLowerCase();
                        return lower.includes('prop') || lower.includes('spec') || lower.includes('attr') ||
                            lower.includes('feature') || lower.includes('item') || lower.includes('row') ||
                            lower.includes('detail') || lower.includes('info');
                    };

                    document.querySelectorAll('li, div').forEach(el => {
                        if (el.tagName === 'DIV' && !isFeatureNode(el)) return;

                        // İçindeki gerçek çocuk elementleri (sadece metin olmayan, node olan) alalım
                        const children = Array.from(el.children).filter(e => e.textContent?.trim() !== '');

                        if (children.length === 2) {
                            add(children[0].textContent, children[1].textContent);
                        } else if (el.tagName === 'LI') {
                            const strong = el.querySelector('strong, b, span[class*="label"], div[class*="label"], span[class*="title"], span[class*="name"]');
                            if (strong && strong.textContent) {
                                const key = strong.textContent;
                                const val = el.textContent?.replace(key, '') || '';
                                add(key, val);
                            }
                        }
                    });

                    // 3. Tanım Listeleri (<dl>)
                    document.querySelectorAll('dl').forEach(dl => {
                        const dts = Array.from(dl.querySelectorAll('dt'));
                        const dds = Array.from(dl.querySelectorAll('dd'));
                        if (dts.length === dds.length) {
                            for (let i = 0; i < dts.length; i++) {
                                add(dts[i].textContent, dds[i].textContent);
                            }
                        }
                    });

                    // Fiyatlar özel olarak fiyat/price geçen elementlerde olabilir
                    const priceEls = Array.from(document.querySelectorAll('[class*="price" i], [class*="fiyat" i], [id*="price" i], [id*="fiyat" i]'));
                    let priceFound = false;

                    for (const el of priceEls) {
                        const text = el.textContent?.trim() || '';
                        if (text.match(/\d/) && text.length < 30) {
                            add('Fiyat', text);
                            priceFound = true;
                            break;
                        }
                    }

                    // Heuristic 2: Seçiciyle bulamazsak, "TL", "₺" gibi para birimi sembollerini içeren kısa, sadece sayısal formatta yazıları tararız.
                    if (!priceFound) {
                        const allTextElements = Array.from(document.querySelectorAll('h1, h2, h3, h4, div, span, p, strong, b'));
                        for (const el of allTextElements) {
                            const text = el.textContent?.trim() || '';
                            if ((text.includes('TL') || text.includes('₺')) && text.match(/\d/) && text.length < 30) {
                                // Sadece miktar şeklinde içerik barındırıyorsa, Fiyat olarak kabul et
                                if (/^[\d.,\s]+(TL|₺|EUR|USD|GBP)$/i.test(text) || /^(TL|₺|EUR|USD|GBP)[\d.,\s]+$/i.test(text)) {
                                    add('Fiyat', text);
                                    priceFound = true;
                                    break;
                                }
                            }
                        }
                    }

                    return data;
                });

                // URL'yi de ekleyelim
                specs['_URL'] = productUrl;

                // Başlık çekelim
                const title = await productPage.evaluate(() => document.title);
                specs['_Başlık'] = title;

                allProductsData.push(specs);
                Object.keys(specs).forEach(k => allKeys.add(k));

                await productPage.close();

            } catch (err: unknown) {
                console.warn(`Link okunamadı: ${productUrl}`, err);
            }
        }

        onProgress({ stage: 'Tamamlandı', details: 'Veriler tabloya aktarılıyor...' });

        // İstenilen sütun sırasına göre sabit kolonları oluştur
        const columns = [
            '_Başlık', '_URL', 'Fiyat', 'Kopyalandı', 'İlan Tarihi', 'Marka', 'Seri', 'Model', 'Yıl', 'Kilometre',
            'Vites Tipi', 'Yakıt Tipi', 'Kasa Tipi', 'Renk', 'Motor Hacmi', 'Motor Gücü', 'Çekiş',
            'Ort. Yakıt Tüketimi', 'Yakıt Deposu', 'Ağır Hasarlı', 'Boya-değişen', 'Kimden', 'Orjinal',
            'Lokal boyalı', 'Boyalı', 'Değişmiş', 'Belirtilmemiş', 'Üretim Yılı (İlk/Son)', 'Sınıfı',
            'Plaka Uyruğu', 'Şanzıman', 'Ortalama Kasko', 'Ortalama Trafik Sigortası', 'Motor ve Performans',
            'Silindir Sayısı', 'Tork', 'Maksimum Güç', 'Minimum Güç', 'Hızlanma (0-100)', 'Maksimum Hız',
            'Yakıt Tüketimi', 'Ortalama Yakıt Tüketimi', 'Şehir İçi Yakıt Tüketimi', 'Şehir Dışı Yakıt Tüketimi',
            'Boyut ve Kapasite', 'Uzunluk', 'Genişlik', 'Yükseklik', 'Ağırlık', 'Boş Ağırlığı', 'Koltuk Sayısı',
            'Bagaj Hacmi', 'Ön Lastik'
        ];

        // Veriyi standardize et
        const rows = allProductsData.map(prod => {
            const row: Record<string, string> = {};
            columns.forEach(col => {
                row[col] = prod[col] || '';
            });
            return row;
        });

        return { columns, rows };

    } finally {
        await browser.close();
    }
}

async function autoScroll(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await new Promise<void>((resolve) => {
            let totalHeight = 0;
            const distance = 500;
            const timer = setInterval(() => {
                window.scrollBy(0, distance);
                totalHeight += distance;
                if (totalHeight >= Math.min(document.body.scrollHeight, 10000)) {
                    clearInterval(timer);
                    resolve();
                }
            }, 100);
        });
    });
}
