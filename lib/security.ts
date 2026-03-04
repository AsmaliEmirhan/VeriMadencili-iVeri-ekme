/**
 * security.ts — SSRF önlemleri ve URL doğrulama
 * Dahili IP adreslerine, localhost'a ve özel alt ağlara yapılan istekleri engeller.
 */

import { Resolver } from 'dns';
import { promisify } from 'util';

// Basit in-memory rate limiter
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 20;        // 1 dakikada maksimum istek
const RATE_WINDOW_MS = 60_000;

export function checkRateLimit(clientIp: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(clientIp);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(clientIp, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= RATE_LIMIT) {
    const retryAfterSeconds = Math.ceil((entry.resetAt - now) / 1000);
    return { allowed: false, retryAfterSeconds };
  }

  entry.count++;
  return { allowed: true, retryAfterSeconds: 0 };
}



/**
 * Bir IPv4 adresinin özel/dahili bir adreste olup olmadığını kontrol eder
 */
function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(isNaN)) return false;

  const [a, b] = parts;

  // 127.x.x.x — loopback
  if (a === 127) return true;
  // 10.x.x.x
  if (a === 10) return true;
  // 172.16.x.x – 172.31.x.x
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.168.x.x
  if (a === 192 && b === 168) return true;
  // 169.254.x.x — link-local
  if (a === 169 && b === 254) return true;
  // 0.0.0.0
  if (a === 0) return true;
  // 100.64.x.x – 100.127.x.x (CGNAT)
  if (a === 100 && b >= 64 && b <= 127) return true;

  return false;
}

/**
 * Bir IPv6 adresinin özel/dahili olup olmadığını kontrol eder
 */
function isPrivateIPv6(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/\[|\]/g, '');
  // Loopback ::1
  if (lower === '::1' || lower === '0:0:0:0:0:0:0:1') return true;
  // Unspecified ::
  if (lower === '::' || lower === '0:0:0:0:0:0:0:0') return true;
  // Link-local fe80::/10
  if (lower.startsWith('fe80:')) return true;
  // Unique local fc00::/7
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;

  return false;
}

/**
 * Bir IP adresinin (IPv4 veya IPv6) özel/dahili olup olmadığını kontrol eder
 */
function isPrivateIP(ip: string): boolean {
  return isPrivateIPv4(ip) || isPrivateIPv6(ip);
}

/**
 * URL'yi doğrular ve SSRF güvenlik kontrollerini uygular
 */
export async function validateUrl(urlString: string): Promise<{ valid: boolean; error?: string }> {
  let url: URL;

  try {
    url = new URL(urlString);
  } catch {
    return { valid: false, error: 'Geçersiz URL formatı. Lütfen http:// veya https:// ile başlayan bir URL girin.' };
  }

  // Sadece http ve https protokollerine izin ver
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { valid: false, error: 'Sadece HTTP ve HTTPS protokolleri desteklenmektedir.' };
  }

  const hostname = url.hostname.toLowerCase();

  // Doğrudan IP adresi olup olmadığını kontrol et
  if (isPrivateIP(hostname)) {
    return { valid: false, error: 'Dahili IP adreslerine erişim güvenlik nedeniyle engellenmiştir.' };
  }

  // localhost veya benzeri hostname kontrolü
  const blockedHostnames = ['localhost', 'local', 'localdomain', 'internal'];
  if (blockedHostnames.includes(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return { valid: false, error: 'Dahili hostname\'lere erişim güvenlik nedeniyle engellenmiştir.' };
  }

  // DNS çözümlemesi yaparak IP adresini kontrol et
  try {
    const resolver = new Resolver();
    const lookup = promisify(resolver.resolve4.bind(resolver));
    const addresses = await lookup(hostname);

    for (const addr of addresses) {
      if (isPrivateIP(addr)) {
        return { valid: false, error: 'URL\'nin çözümlendiği IP adresi dahili bir ağa işaret etmektedir. Erişim engellendi.' };
      }
    }
  } catch {
    // IPv6 deneyebiliriz (isteğe bağlı)
    // DNS hatası olursa bloklama: domain bulunamıyor anlamına gelebilir
    // Ancak bazen geçerli bir domain olabilir, devam edelim
  }

  return { valid: true };
}

export const MAX_RESPONSE_SIZE = 5 * 1024 * 1024; // 5 MB
