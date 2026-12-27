import type {
  AnimeDetail,
  CatalogAnimeItem,
  CatalogSection,
  EpisodeDetail,
  EpisodeSummary,
  HomeAnimeItem,
  ScheduleAnimeItem,
  ScheduleDayGroup,
  StreamServer,
} from '../types/anime';

const OPLOVERZ_ORIGIN = 'https://oploverz.here';
const SAMEHADAKU_ORIGIN = 'https://samehadaku.casa';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36';

interface CapacitorHttpResponse {
  status: number;
  data: unknown;
}

interface CapacitorHttpPlugin {
  request?: (opts: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    data?: unknown;
    responseType?: 'text' | 'json';
    connectTimeout?: number;
    readTimeout?: number;
  }) => Promise<CapacitorHttpResponse>;
}

function getNativeHttp(): CapacitorHttpPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {CapacitorHttp?: CapacitorHttpPlugin};
    };
  }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.CapacitorHttp ?? null;
}

export function isNativeAnimeSupported(): boolean {
  return Boolean(getNativeHttp()?.request);
}

const memCache = new Map<string, {data: unknown; expiresAt: number}>();

function getCached<T>(key: string): T | null {
  const hit = memCache.get(key);
  if (!hit || Date.now() > hit.expiresAt) return null;
  return hit.data as T;
}

function setCached(key: string, data: unknown, ttlMs: number): void {
  memCache.set(key, {data, expiresAt: Date.now() + ttlMs});
}

async function nativeFetchText(
  url: string,
  referer?: string,
  options?: {method?: string; data?: string; contentType?: string},
): Promise<string> {
  const http = getNativeHttp();
  if (!http?.request) {
    throw new Error('CapacitorHttp tidak tersedia');
  }
  const headers: Record<string, string> = {
    'User-Agent': UA,
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
  };
  if (referer) headers.Referer = referer;
  if (options?.contentType) headers['Content-Type'] = options.contentType;

  const res = await http.request({
    url,
    method: options?.method || 'GET',
    headers,
    ...(options?.data !== undefined ? {data: options.data} : {}),
    responseType: 'text',
    connectTimeout: 12000,
    readTimeout: 12000,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
  return typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#038;/g, '&')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;|&#8217;/g, "'")
    .replace(/&#8216;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8211;|&#8212;/g, '-')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSlugFromHref(href: string): string {
  return href.replace(/\/+$/, '').split('/').pop() || '';
}

function cleanSeriesName(raw: string): string {
  return raw
    .replace(/\s+Episode\s+\d+.*$/i, '')
    .replace(/\s+Subtitle Indonesia.*$/i, '')
    .trim();
}

function deriveAnimeSlugFromEpisodeSlug(epSlug: string): string {
  return epSlug
    .replace(/-episode-\d+.*$/i, '')
    .replace(/-subtitle-indonesia.*$/i, '')
    .replace(/-end$/i, '')
    .replace(/season-(\d+)/i, 's$1')
    .trim();
}

function decodeBase64Safe(raw: string): string {
  try {
    return atob(raw.trim());
  } catch {
    return raw;
  }
}

function parseOploverzCard(block: string): HomeAnimeItem | null {
  const hrefMatch = block.match(/<a[^>]+href="(https?:\/\/[^"]+)"[^>]*title="([^"]+)"/i);
  if (!hrefMatch) return null;
  const href = hrefMatch[1].trim();
  const title = decodeHtmlEntities(hrefMatch[2]);
  if (!href || !title) return null;

  const imgMatch = block.match(/<img[^>]+(?:data-src|src)="([^"]+)"/i);
  const poster = imgMatch ? imgMatch[1].trim() : '';
  const epxMatch = block.match(/<span class="epx">([^<]+)<\/span>/i);
  const episode = epxMatch ? decodeHtmlEntities(epxMatch[1]) : '';
  const typeMatch = block.match(/<div class="typez[^"]*">([^<]+)<\/div>/i);
  const type = typeMatch ? decodeHtmlEntities(typeMatch[1]) : 'TV';
  const statusMatch =
    block.match(/<b>Status:<\/b>\s*([^<]+)<\/li>/i) ||
    block.match(/<div class="status[^"]*">([^<]+)<\/div>/i);
  const status = statusMatch ? decodeHtmlEntities(statusMatch[1]) : 'Ongoing';
  const relMatch = block.match(/<b>Released on:<\/b>\s*([^<]+)<\/li>/i);
  const releaseTime = relMatch ? decodeHtmlEntities(relMatch[1]) : '';
  const seriesHrefMatch = block.match(/<a[^>]+href="(https?:\/\/[^"]+\/anime\/([^"/]+)\/?)"/i);
  const episodeSlug = extractSlugFromHref(href);
  const seriesName = cleanSeriesName(title);
  const slug = seriesHrefMatch
    ? seriesHrefMatch[2].trim()
    : deriveAnimeSlugFromEpisodeSlug(episodeSlug);

  return {
    title,
    seriesName,
    slug,
    episodeSlug,
    href,
    poster,
    type,
    episode,
    status,
    releaseTime,
  };
}

function parseOploverzCatalogCards(html: string): CatalogAnimeItem[] {
  const items: CatalogAnimeItem[] = [];
  const seen = new Set<string>();
  const bsBlocks = html.match(/<article[^>]*class="bs"[^>]*>[\s\S]*?<\/article>/gi) || [];
  for (const block of bsBlocks) {
    const card = parseOploverzCard(block);
    if (!card || !card.slug || seen.has(card.slug)) continue;
    seen.add(card.slug);
    items.push({
      title: card.seriesName || card.title,
      slug: card.slug,
      href: card.href,
      poster: card.poster,
      type: card.type,
      status: card.status,
    });
  }
  return items;
}

export async function nativeFetchHomeFeed(): Promise<{
  popularToday: HomeAnimeItem[];
  latestRelease: HomeAnimeItem[];
}> {
  const cacheKey = 'native:anime:home';
  const fresh = getCached<{popularToday: HomeAnimeItem[]; latestRelease: HomeAnimeItem[]}>(cacheKey);
  if (fresh) return fresh;

  // Primary: Oploverz direct
  try {
    const html = await nativeFetchText(`${OPLOVERZ_ORIGIN}/`, OPLOVERZ_ORIGIN);
    const popularToday: HomeAnimeItem[] = [];
    const seenPopular = new Set<string>();
    const bsBlocks = html.match(/<article[^>]*class="bs"[^>]*>[\s\S]*?<\/article>/gi) || [];
    for (const block of bsBlocks) {
      const card = parseOploverzCard(block);
      if (!card) continue;
      const key = card.slug || card.episodeSlug;
      if (!key || seenPopular.has(key)) continue;
      seenPopular.add(key);
      popularToday.push(card);
      if (popularToday.length >= 12) break;
    }

    const latestRelease: HomeAnimeItem[] = [];
    const seenLatest = new Set<string>();
    const s6Blocks = html.match(/<article[^>]*class="stylesix"[^>]*>[\s\S]*?<\/article>/gi) || [];
    for (const block of s6Blocks) {
      const card = parseOploverzCard(block);
      if (!card) continue;
      const key = card.episodeSlug || card.slug;
      if (!key || seenLatest.has(key)) continue;
      seenLatest.add(key);
      latestRelease.push(card);
    }

    if (popularToday.length > 0 || latestRelease.length > 0) {
      const result = {popularToday, latestRelease};
      setCached(cacheKey, result, 4 * 60 * 1000);
      return result;
    }
  } catch {
    // Fall through to Samehadaku direct
  }

  // Secondary: Samehadaku direct
  const html = await nativeFetchText(`${SAMEHADAKU_ORIGIN}/anime-terbaru/`, SAMEHADAKU_ORIGIN);
  const items: HomeAnimeItem[] = [];
  const seen = new Set<string>();
  const re =
    /<li[^>]*itemscope[\s\S]*?<a href="(https?:\/\/[^"]+\/([^"/]+)\/?)"[^>]*title="([^"]+)"[\s\S]*?<img[^>]+src="([^"]+)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const href = m[1].trim();
    const rawEpSlug = m[2].trim();
    const title = decodeHtmlEntities(m[3]);
    const poster = m[4].trim();
    if (!rawEpSlug || !title || seen.has(rawEpSlug)) continue;
    seen.add(rawEpSlug);
    const epMatch = title.match(/Episode\s+\d+/i);
    items.push({
      title,
      seriesName: cleanSeriesName(title),
      slug: `sh--${deriveAnimeSlugFromEpisodeSlug(rawEpSlug)}`,
      episodeSlug: `sh--${rawEpSlug}`,
      href,
      poster,
      type: 'TV',
      episode: epMatch ? epMatch[0] : '',
      status: 'Ongoing',
    });
    if (items.length >= 24) break;
  }

  if (items.length === 0) {
    throw new Error('Tidak dapat terhubung ke sumber anime saat ini.');
  }
  const result = {popularToday: items.slice(0, 10), latestRelease: items};
  setCached(cacheKey, result, 4 * 60 * 1000);
  return result;
}

export async function nativeFetchSchedule(): Promise<ScheduleDayGroup[]> {
  const cacheKey = 'native:anime:schedule';
  const fresh = getCached<ScheduleDayGroup[]>(cacheKey);
  if (fresh) return fresh;

  const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const html = await nativeFetchText(`${SAMEHADAKU_ORIGIN}/jadwal-rilis/`, SAMEHADAKU_ORIGIN);
  const scheduleList: ScheduleDayGroup[] = [];

  for (let i = 0; i < DAY_ORDER.length; i++) {
    const day = DAY_ORDER[i];
    const startRe = new RegExp(`x-show="activeDay === '${day.toLowerCase()}'"`, 'i');
    const m = startRe.exec(html);
    if (!m) continue;
    const startIdx = m.index;
    const nextIdx =
      i + 1 < DAY_ORDER.length
        ? html.search(new RegExp(`x-show="activeDay === '${DAY_ORDER[i + 1].toLowerCase()}'"`, 'i'))
        : html.indexOf('</main>', startIdx);
    const chunk = html.slice(startIdx, nextIdx > startIdx ? nextIdx : startIdx + 35000);
    const posts = Array.from(
      chunk.matchAll(
        /<a href="(https?:\/\/[^"]*samehadaku\.[^/"]+\/anime\/([^"/]+)\/?)" title="([^"]+)"[\s\S]*?<img[^>]+src="([^"]+)"[\s\S]*?<div class="type [^"]*">([^<]+)<\/div>/gi,
      ),
    );
    const seen = new Set<string>();
    const animeList: ScheduleAnimeItem[] = [];
    for (const p of posts) {
      const rawSlug = p[2].trim();
      const title = decodeHtmlEntities(p[3]);
      const poster = p[4].trim();
      const type = decodeHtmlEntities(p[5]) || 'TV';
      if (!rawSlug || !title || seen.has(rawSlug)) continue;
      seen.add(rawSlug);
      animeList.push({
        title,
        slug: `sh--${rawSlug}`,
        href: `${SAMEHADAKU_ORIGIN}/anime/${rawSlug}/`,
        poster,
        day,
        status: 'Ongoing',
        episode: '',
        type,
      });
    }
    if (animeList.length > 0) {
      scheduleList.push({day, animeList});
    }
  }

  if (scheduleList.length > 0) {
    setCached(cacheKey, scheduleList, 10 * 60 * 1000);
  }
  return scheduleList;
}

export async function nativeFetchCatalog(): Promise<{
  total: number;
  letters: string[];
  sections: CatalogSection[];
}> {
  const cacheKey = 'native:anime:catalog';
  const fresh = getCached<{total: number; letters: string[]; sections: CatalogSection[]}>(cacheKey);
  if (fresh) return fresh;

  const html = await nativeFetchText(`${OPLOVERZ_ORIGIN}/anime/list-mode/`, OPLOVERZ_ORIGIN);
  const re = /<a[^>]+href="(https?:\/\/[^"]+\/anime\/(?!list-mode\/?)([^"/]+)\/?)"[^>]*>([^<]+)<\/a>/gi;
  const byLetter = new Map<string, CatalogAnimeItem[]>();
  const seen = new Set<string>();
  let total = 0;

  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const href = m[1].trim();
    const slug = m[2].trim();
    const title = decodeHtmlEntities(m[3]);
    if (!slug || !title || title.length < 2 || seen.has(slug)) continue;
    seen.add(slug);
    const firstChar = title.charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(firstChar) ? firstChar : '#';
    if (!byLetter.has(letter)) byLetter.set(letter, []);
    byLetter.get(letter)!.push({title, slug, href});
    total += 1;
  }

  const letters = Array.from(byLetter.keys()).sort((a, b) => {
    if (a === '#') return 1;
    if (b === '#') return -1;
    return a.localeCompare(b);
  });
  const sections: CatalogSection[] = letters.map((letter) => ({
    letter,
    animeList: (byLetter.get(letter) || []).sort((a, b) => a.title.localeCompare(b.title)),
  }));

  const result = {total, letters, sections};
  if (total > 0) {
    setCached(cacheKey, result, 15 * 60 * 1000);
  }
  return result;
}

export async function nativeSearchAnime(query: string): Promise<CatalogAnimeItem[]> {
  const clean = query.trim();
  if (!clean) return [];

  try {
    const html = await nativeFetchText(
      `${OPLOVERZ_ORIGIN}/?s=${encodeURIComponent(clean)}`,
      OPLOVERZ_ORIGIN,
    );
    const cards = parseOploverzCatalogCards(html);
    if (cards.length > 0) return cards;
  } catch {
    // Fallback to Samehadaku
  }

  const html = await nativeFetchText(
    `${SAMEHADAKU_ORIGIN}/?s=${encodeURIComponent(clean)}`,
    SAMEHADAKU_ORIGIN,
  );
  const items: CatalogAnimeItem[] = [];
  const seen = new Set<string>();
  const re =
    /<a href="(https?:\/\/[^"]*samehadaku\.[^/"]+\/anime\/([^"/]+)\/?)"[^>]*title="([^"]+)"[\s\S]*?<img[^>]+src="([^"]+)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const rawSlug = m[2].trim();
    const title = decodeHtmlEntities(m[3]);
    const poster = m[4].trim();
    if (!rawSlug || !title || seen.has(rawSlug)) continue;
    seen.add(rawSlug);
    items.push({
      title,
      slug: `sh--${rawSlug}`,
      href: m[1].trim(),
      poster,
      type: 'TV',
      status: 'Ongoing',
    });
  }
  return items;
}

export async function nativeFetchAnimeByGenre(genre: string): Promise<CatalogAnimeItem[]> {
  const slug = genre.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) return [];
  try {
    const html = await nativeFetchText(`${OPLOVERZ_ORIGIN}/genres/${slug}/`, OPLOVERZ_ORIGIN);
    const cards = parseOploverzCatalogCards(html);
    if (cards.length > 0) return cards;
  } catch {
    // Fallback to Samehadaku
  }
  return nativeSearchAnime(genre);
}

async function fetchOploverzDetailNative(rawSlug: string): Promise<AnimeDetail | null> {
  const html = await nativeFetchText(
    `${OPLOVERZ_ORIGIN}/anime/${encodeURIComponent(rawSlug)}/`,
    OPLOVERZ_ORIGIN,
  );
  const titleMatch = html.match(/<h1[^>]*class="entry-title"[^>]*>([^<]+)<\/h1>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';
  if (!title) return null;

  const imgMatch = html.match(/<div class="thumb"[^>]*>[\s\S]*?<img[^>]+(?:data-src|src)="([^"]+)"/i);
  const poster = imgMatch ? imgMatch[1].trim() : '';

  const synMatch = html.match(/class="entry-content"[^>]*>([\s\S]*?)<\/div>/i);
  const paragraphList = synMatch
    ? Array.from(synMatch[1].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi))
        .map((p) => decodeHtmlEntities(p[1]))
        .filter(Boolean)
    : [];
  if (paragraphList.length === 0 && synMatch) {
    const plain = decodeHtmlEntities(synMatch[1]);
    if (plain) paragraphList.push(plain);
  }

  const info: Record<string, string> = {};
  for (const m of html.matchAll(/<span><b>([^<]+)<\/b>\s*([^<]*)<\/span>/gi)) {
    info[decodeHtmlEntities(m[1]).replace(/:$/, '').toLowerCase()] = decodeHtmlEntities(m[2]);
  }

  const genres = Array.from(html.matchAll(/rel="tag">([^<]+)<\/a>/gi))
    .map((m) => decodeHtmlEntities(m[1]))
    .filter((g) => g && !/^studio /i.test(g));

  const ratingMatch = html.match(/Rating\s*([0-9.]+)/i);
  const episodeList: EpisodeSummary[] = [];
  const seenEp = new Set<string>();
  for (const m of html.matchAll(/<li[^>]*data-index="\d+"[^>]*>([\s\S]*?)<\/li>/gi)) {
    const block = m[1];
    const linkMatch = block.match(/href="(https?:\/\/[^"]+)"/i);
    if (!linkMatch) continue;
    const href = linkMatch[1].trim();
    const epSlug = extractSlugFromHref(href);
    if (!epSlug || seenEp.has(epSlug)) continue;
    seenEp.add(epSlug);
    const numMatch = block.match(/class="epl-num">([^<]+)<\/div>/i);
    const ttlMatch = block.match(/class="epl-title">([^<]+)<\/div>/i);
    const dateMatch = block.match(/class="epl-date">([^<]+)<\/div>/i);
    episodeList.push({
      episode: numMatch ? decodeHtmlEntities(numMatch[1]) : epSlug,
      title: ttlMatch ? decodeHtmlEntities(ttlMatch[1]) : title,
      date: dateMatch ? decodeHtmlEntities(dateMatch[1]) : '',
      href,
    });
  }

  if (episodeList.length === 0) return null;
  return {
    title,
    poster,
    status: info.status || 'Ongoing',
    studio: info.studio || '',
    duration: info.duration || '',
    season: info.season || '',
    type: info.type || 'TV',
    rating: ratingMatch ? ratingMatch[1] : '',
    releasedOn: info.released || '',
    synopsis: {paragraphList},
    genres,
    episodeList,
  };
}

async function fetchSamehadakuDetailNative(rawSlug: string): Promise<AnimeDetail | null> {
  const html = await nativeFetchText(
    `${SAMEHADAKU_ORIGIN}/anime/${encodeURIComponent(rawSlug)}/`,
    SAMEHADAKU_ORIGIN,
  );
  const titleMatch =
    html.match(/<h1[^>]*class="entry-title"[^>]*>([\s\S]*?)<\/h1>/i) ||
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+Subtitle Indonesia.*$/i, '') : '';
  if (!title) return null;

  const imgMatch =
    html.match(/<div class="thumb"[^>]*>[\s\S]*?<img[^>]+src="([^"]+)"/i) ||
    html.match(/property="og:image"\s+content="([^"]+)"/i);
  const poster = imgMatch ? imgMatch[1].trim() : '';

  const synMatch = html.match(/<div class="entry-content[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const paragraphList = synMatch
    ? Array.from(synMatch[1].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi))
        .map((p) => decodeHtmlEntities(p[1]))
        .filter(Boolean)
    : [];

  const genres = Array.from(html.matchAll(/href="[^"]*\/genre\/[^"]+"[^>]*>([^<]+)<\/a>/gi))
    .map((m) => decodeHtmlEntities(m[1]))
    .filter(Boolean);

  const ratingMatch = html.match(/itemprop="ratingValue"[^>]*>([0-9.]+)</i);
  const episodeList: EpisodeSummary[] = [];
  const seen = new Set<string>();
  const epMatches = html.matchAll(
    /<div class="epsright">[\s\S]*?<a href="(https?:\/\/[^"]+\/([^"/]+)\/?)"[^>]*>([^<]+)<\/a>[\s\S]*?<div class="epsleft">[\s\S]*?<a[^>]*>([^<]+)<\/a>[\s\S]*?<span class="date">([^<]*)<\/span>/gi,
  );
  for (const m of epMatches) {
    const rawEpSlug = m[2].trim();
    if (!rawEpSlug || seen.has(rawEpSlug)) continue;
    seen.add(rawEpSlug);
    episodeList.push({
      episode: decodeHtmlEntities(m[3]),
      title: decodeHtmlEntities(m[4]),
      date: decodeHtmlEntities(m[5]),
      href: `sh--${rawEpSlug}`,
    });
  }

  if (episodeList.length === 0) {
    const altMatches = html.matchAll(
      /<a href="(https?:\/\/[^"]*samehadaku\.[^/"]+\/([^"/]*episode-[^"/]+)\/?)"[^>]*>([^<]+)<\/a>/gi,
    );
    for (const m of altMatches) {
      const rawEpSlug = m[2].trim();
      if (!rawEpSlug || seen.has(rawEpSlug)) continue;
      seen.add(rawEpSlug);
      const epNum = (rawEpSlug.match(/episode-(\d+)/i) || [])[1] || '';
      episodeList.push({
        episode: epNum || 'Ep',
        title: decodeHtmlEntities(m[3]),
        date: '',
        href: `sh--${rawEpSlug}`,
      });
    }
  }

  if (episodeList.length === 0) return null;
  return {
    title,
    poster,
    status: 'Ongoing',
    type: 'TV',
    rating: ratingMatch ? ratingMatch[1] : '',
    synopsis: {paragraphList},
    genres: Array.from(new Set(genres)),
    episodeList,
  };
}

export async function nativeFetchAnimeDetail(slug: string): Promise<{slug: string; details: AnimeDetail}> {
  const clean = slug.trim();
  const cacheKey = `native:anime:detail:${clean}`;
  const fresh = getCached<{slug: string; details: AnimeDetail}>(cacheKey);
  if (fresh) return fresh;

  if (clean.startsWith('sh--')) {
    const sh = await fetchSamehadakuDetailNative(clean.slice(4));
    if (sh) {
      const result = {slug: clean, details: sh};
      setCached(cacheKey, result, 10 * 60 * 1000);
      return result;
    }
    throw new Error('Detail anime tidak ditemukan.');
  }

  try {
    const op = await fetchOploverzDetailNative(clean);
    if (op) {
      const result = {slug: clean, details: op};
      setCached(cacheKey, result, 10 * 60 * 1000);
      return result;
    }
  } catch {
    // Try Samehadaku
  }

  const sh = await fetchSamehadakuDetailNative(clean);
  if (sh) {
    const result = {slug: `sh--${clean}`, details: sh};
    setCached(cacheKey, result, 10 * 60 * 1000);
    return result;
  }
  throw new Error('Detail anime tidak ditemukan.');
}

function parseIframeServersFromHtml(html: string): StreamServer[] {
  const servers: StreamServer[] = [];
  const seen = new Set<string>();
  const opts = Array.from(html.matchAll(/<option[^>]+value="([^"]+)"[^>]*>([^<]+)<\/option>/gi));

  for (let i = 0; i < opts.length; i++) {
    const rawVal = opts[i][1].trim();
    const label = decodeHtmlEntities(opts[i][2]) || `Server ${i + 1}`;
    if (!rawVal) continue;
    const decoded =
      !rawVal.startsWith('http') && !rawVal.startsWith('<') ? decodeBase64Safe(rawVal) : rawVal;
    const srcMatch = decoded.match(/src="([^"]+)"/i);
    const src = srcMatch ? srcMatch[1].trim() : decoded.startsWith('http') ? decoded : '';
    if (!src || seen.has(src) || src.includes('upbolt.to')) continue;
    seen.add(src);
    servers.push({
      id: `native-op-${i}`,
      label: label.replace(/google[- ]?v2/i, 'Blogger HD'),
      quality: 'HD',
      url: src,
      type: 'iframe',
    });
  }

  if (servers.length === 0) {
    const iframes = Array.from(html.matchAll(/<iframe[^>]+src="(https?:\/\/[^"]+)"/gi));
    for (let i = 0; i < iframes.length; i++) {
      const src = iframes[i][1].trim();
      if (!src || seen.has(src) || /facebook|google-analytics|doubleclick/i.test(src)) continue;
      seen.add(src);
      servers.push({
        id: `native-iframe-${i}`,
        label: `Server ${i + 1}`,
        quality: 'HD',
        url: src,
        type: 'iframe',
      });
    }
  }
  return servers;
}

async function fetchSamehadakuEpisodeNative(rawEpSlug: string): Promise<EpisodeDetail> {
  const html = await nativeFetchText(
    `${SAMEHADAKU_ORIGIN}/${encodeURIComponent(rawEpSlug)}/`,
    SAMEHADAKU_ORIGIN,
  );
  const titleMatch = html.match(/<h1[^>]*class="entry-title"[^>]*>([\s\S]*?)<\/h1>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : rawEpSlug.replace(/-/g, ' ');
  const epNum = (title.match(/Episode\s+0*(\d+)/i) || rawEpSlug.match(/episode-0*(\d+)/i) || [])[1] || '1';
  const seriesHrefMatch = html.match(/href="(https?:\/\/[^"]*samehadaku\.[^/"]+\/anime\/([^"/]+)\/?)"/i);
  const seriesSlug = seriesHrefMatch
    ? `sh--${seriesHrefMatch[2].trim()}`
    : `sh--${deriveAnimeSlugFromEpisodeSlug(rawEpSlug)}`;

  const servers: StreamServer[] = [];
  const seen = new Set<string>();
  const opts = Array.from(
    html.matchAll(/<div[^>]*class="east_player_option"[^>]*data-post="(\d+)"[^>]*data-nume="([^"]+)"[^>]*data-type="([^"]+)"[^>]*>([\s\S]*?)<\/div>/gi),
  );

  for (let i = 0; i < Math.min(opts.length, 6); i++) {
    const post = opts[i][1];
    const nume = opts[i][2];
    const type = opts[i][3];
    const label = decodeHtmlEntities(opts[i][4]) || `Server ${i + 1}`;
    try {
      const ajaxHtml = await nativeFetchText(
        `${SAMEHADAKU_ORIGIN}/wp-admin/admin-ajax.php`,
        `${SAMEHADAKU_ORIGIN}/${encodeURIComponent(rawEpSlug)}/`,
        {
          method: 'POST',
          contentType: 'application/x-www-form-urlencoded; charset=UTF-8',
          data: `action=player_ajax&post=${encodeURIComponent(post)}&nume=${encodeURIComponent(nume)}&type=${encodeURIComponent(type)}`,
        },
      );
      const srcMatch = ajaxHtml.match(/src="([^"]+)"/i);
      const src = srcMatch ? srcMatch[1].trim() : '';
      if (!src || seen.has(src)) continue;
      seen.add(src);
      servers.push({
        id: `sh-srv-${i}`,
        label,
        quality: 'HD',
        url: src.startsWith('//') ? `https:${src}` : src,
        type: 'iframe',
      });
    } catch {
      // skip failing server
    }
  }

  for (const s of parseIframeServersFromHtml(html)) {
    if (!seen.has(s.url)) {
      seen.add(s.url);
      servers.push(s);
    }
  }

  if (servers.length === 0) {
    throw new Error('Server streaming episode belum tersedia.');
  }

  return {
    title,
    episodeNumber: epNum,
    episodeSlug: `sh--${rawEpSlug}`,
    seriesName: cleanSeriesName(title),
    seriesSlug,
    streamingUrl: servers[0].url,
    releasedOn: 'Sub Indo',
    hasPrevEpisode: false,
    hasNextEpisode: false,
    servers,
    download: [],
  };
}

export async function nativeFetchEpisodeDetail(episodeSlug: string): Promise<EpisodeDetail> {
  const clean = episodeSlug.trim();
  if (clean.startsWith('sh--')) {
    return fetchSamehadakuEpisodeNative(clean.slice(4));
  }

  const html = await nativeFetchText(
    `${OPLOVERZ_ORIGIN}/${encodeURIComponent(clean)}/`,
    OPLOVERZ_ORIGIN,
  );
  const servers = parseIframeServersFromHtml(html);
  const titleMatch = html.match(/<h1[^>]*class="entry-title"[^>]*>([^<]+)<\/h1>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : clean.replace(/-/g, ' ');
  const epNum = (title.match(/Episode\s+0*(\d+)/i) || clean.match(/episode-0*(\d+)/i) || [])[1] || '1';
  const seriesHrefMatch =
    html.match(/<div class="detpost"[\s\S]*?<a[^>]+href="(https?:\/\/[^"]+\/anime\/([^"/]+)\/?)"/i) ||
    html.match(/href="(https?:\/\/[^"]+\/anime\/(?!list-mode\/?)([^"/]+)\/?)"/i);
  const seriesSlug = seriesHrefMatch
    ? seriesHrefMatch[2].trim()
    : deriveAnimeSlugFromEpisodeSlug(clean);
  const prevMatch = html.match(/<a[^>]+href="(https?:\/\/[^"]+)"[^>]*rel="prev"/i);
  const nextMatch = html.match(/<a[^>]+href="(https?:\/\/[^"]+)"[^>]*rel="next"/i);
  const prevEpisodeSlug = prevMatch ? extractSlugFromHref(prevMatch[1]) : '';
  const nextEpisodeSlug = nextMatch ? extractSlugFromHref(nextMatch[1]) : '';

  if (servers.length === 0) {
    throw new Error('Server streaming episode belum tersedia.');
  }

  return {
    title,
    episodeNumber: epNum,
    episodeSlug: clean,
    seriesName: cleanSeriesName(title),
    seriesSlug,
    streamingUrl: servers[0].url,
    releasedOn: 'Sub Indo',
    hasPrevEpisode: Boolean(prevEpisodeSlug),
    prevEpisodeSlug,
    hasNextEpisode: Boolean(nextEpisodeSlug),
    nextEpisodeSlug,
    servers,
    download: [],
  };
}
