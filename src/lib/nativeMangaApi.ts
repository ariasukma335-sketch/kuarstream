import type {
  MangaChapterDetail,
  MangaDetail,
  MangaHomeData,
  MangaListItem,
  MangaSortOption,
  MangaTypeFilter,
} from '../types/manga';

const KOMIKU_ORIGIN = 'https://komiku.to';
const KOMIKU_API_ORIGIN = 'https://komiku.to/api';
const MANGADEX_API = 'https://api.mangadex.org';

interface CapacitorHttpResponse {
  status: number;
  data: unknown;
}

interface CapacitorHttpPlugin {
  request?: (opts: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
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

export function isNativeMangaSupported(): boolean {
  return Boolean(getNativeHttp()?.request);
}

async function nativeFetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const http = getNativeHttp();
  if (!http?.request) {
    throw new Error('CapacitorHttp tidak tersedia');
  }
  const res = await http.request({
    url,
    method: 'GET',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36',
      Accept: 'application/json',
      Referer: `${KOMIKU_ORIGIN}/`,
      ...headers,
    },
    responseType: 'json',
    connectTimeout: 12000,
    readTimeout: 12000,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
  if (typeof res.data === 'string') {
    return JSON.parse(res.data) as T;
  }
  return (res.data ?? {}) as T;
}

function canonicalTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/["'“”‘’\[\]()]/g, ' ')
    .replace(/[^a-z0-9]+/g, '');
}

function decodeSvelteDevalue(data: unknown): Record<string, unknown> {
  if (!Array.isArray(data)) {
    return (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  }
  const cache = new Map<number, unknown>();
  const hydrate = (index: unknown): unknown => {
    if (typeof index !== 'number' || index < 0 || index >= data.length) {
      if (index === -1) return undefined;
      return index;
    }
    if (cache.has(index)) return cache.get(index);
    const val = data[index];
    if (val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) {
      if (typeof val[0] === 'string' && (val[0] === 'Date' || val[0] === 'URL')) return val[1];
      const arr: unknown[] = [];
      cache.set(index, arr);
      for (const item of val) arr.push(typeof item === 'number' ? hydrate(item) : item);
      return arr;
    }
    const obj: Record<string, unknown> = {};
    cache.set(index, obj);
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      obj[k] = typeof v === 'number' ? hydrate(v) : v;
    }
    return obj;
  };
  return (hydrate(0) || {}) as Record<string, unknown>;
}

function extractKomikuThumb(thumb: unknown): string {
  if (!thumb || typeof thumb !== 'object') return '';
  const variants = (thumb as {variants?: Record<string, string>}).variants;
  if (!variants || typeof variants !== 'object') return '';
  const vals = Object.values(variants).filter((v): v is string => typeof v === 'string' && v.length > 0);
  return vals[0] || '';
}

function mapKomikuToItem(raw: Record<string, unknown>): MangaListItem | null {
  const slug = String(raw.slug || '').trim();
  const title = String(raw.title || '').trim();
  if (!slug || !title) return null;
  const cover = extractKomikuThumb(raw.thumbnail);
  const typeObj = raw.type as {name?: string} | null | undefined;
  const genres = Array.isArray(raw.genres)
    ? (raw.genres as Array<{name?: string}>).map((g) => g?.name).filter((n): n is string => Boolean(n))
    : [];
  const latestObj = raw.latest_chapter as {number?: number | string; slug?: string; published_at?: string} | null | undefined;
  const chNum = latestObj?.number;
  const rawSyn = typeof raw.synopsis === 'string' ? raw.synopsis : '';
  return {
    slug,
    title,
    cover,
    type: typeObj?.name || 'Manga',
    genre: genres[0],
    latestChapter: chNum !== undefined && chNum !== null ? `Ch. ${chNum}` : undefined,
    latestChapterSlug: latestObj?.slug ? `kt:${slug}:${latestObj.slug}` : undefined,
    updatedAt: latestObj?.published_at
      ? new Date(latestObj.published_at).toLocaleDateString('id-ID')
      : undefined,
    synopsis: rawSyn ? rawSyn.replace(/\s+/g, ' ').trim().slice(0, 180) : undefined,
    source: 'komiku',
  };
}

async function searchMangaDexNative(query: string, limit = 14): Promise<MangaListItem[]> {
  try {
    const json = await nativeFetchJson<{
      data?: Array<{
        id: string;
        attributes?: {
          title?: Record<string, string>;
          description?: Record<string, string>;
          originalLanguage?: string;
          lastChapter?: string | null;
          tags?: Array<{attributes?: {name?: Record<string, string>}}>;
        };
        relationships?: Array<{type: string; attributes?: {fileName?: string}}>;
      }>;
    }>(
      `${MANGADEX_API}/manga?title=${encodeURIComponent(query)}&limit=${limit}&includes[]=cover_art&order[followedCount]=desc&contentRating[]=safe&contentRating[]=suggestive`,
      {Referer: ''},
    );
    const out: MangaListItem[] = [];
    for (const m of json.data || []) {
      const titles = m.attributes?.title || {};
      const title =
        titles.en || titles['ja-ro'] || titles['ko-ro'] || titles['zh-ro'] || Object.values(titles)[0] || '';
      if (!title) continue;
      const coverRel = m.relationships?.find((r) => r.type === 'cover_art');
      const fileName = coverRel?.attributes?.fileName;
      const lang = m.attributes?.originalLanguage;
      const type = lang === 'ko' ? 'Manhwa' : lang === 'zh' || lang === 'zh-hk' ? 'Manhua' : 'Manga';
      const descMap = m.attributes?.description || {};
      const desc = descMap.id || descMap.en || Object.values(descMap)[0] || '';
      out.push({
        slug: `md:${m.id}`,
        title,
        cover: fileName ? `https://uploads.mangadex.org/covers/${m.id}/${fileName}.512.jpg` : '',
        type,
        genre: m.attributes?.tags?.[0]?.attributes?.name?.en,
        latestChapter: m.attributes?.lastChapter ? `Ch. ${m.attributes.lastChapter}` : undefined,
        synopsis: desc ? desc.replace(/\s+/g, ' ').slice(0, 180) : undefined,
        source: 'mangadex',
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function nativeFetchMangaHome(): Promise<MangaHomeData> {
  const [hotJson, latestJson, manhwaJson, manhuaJson, mangaJson] = await Promise.all([
    nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
      `${KOMIKU_API_ORIGIN}/comics?page=1&per_page=14&sort=popular`,
    ).catch(() => ({items: []})),
    nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
      `${KOMIKU_API_ORIGIN}/comics?page=1&per_page=14&sort=latest`,
    ).catch(() => ({items: []})),
    nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
      `${KOMIKU_API_ORIGIN}/comics?page=1&per_page=14&sort=popular&tipe=manhwa`,
    ).catch(() => ({items: []})),
    nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
      `${KOMIKU_API_ORIGIN}/comics?page=1&per_page=14&sort=popular&tipe=manhua`,
    ).catch(() => ({items: []})),
    nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
      `${KOMIKU_API_ORIGIN}/comics?page=2&per_page=14&sort=popular&tipe=manga`,
    ).catch(() => ({items: []})),
  ]);
  const mapList = (arr?: Array<Record<string, unknown>>) =>
    (arr || []).map(mapKomikuToItem).filter((i): i is MangaListItem => Boolean(i));
  const hot = mapList(hotJson.items);
  const latest = mapList(latestJson.items);
  const rec = mapList(mangaJson.items);
  return {
    hot,
    latest,
    recommended: rec.length > 0 ? rec : hot.slice(0, 10),
    popularManhwa: mapList(manhwaJson.items),
    popularManhua: mapList(manhuaJson.items),
  };
}

export async function nativeFetchMangaList(params: {
  type?: MangaTypeFilter;
  sort?: MangaSortOption;
  page?: number;
}): Promise<{data: MangaListItem[]; page: number; hasMore: boolean}> {
  const rawType = (params.type || 'all').toLowerCase();
  const rawSort = (params.sort || 'popular').toLowerCase();
  const page = Math.max(1, Math.min(200, params.page || 1));
  const typeParam =
    rawType === 'manga' || rawType === 'manhwa' || rawType === 'manhua' ? `&tipe=${rawType}` : '';
  const sortParam = rawSort === 'latest' ? 'latest' : 'popular';
  const json = await nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
    `${KOMIKU_API_ORIGIN}/comics?page=${page}&per_page=18&sort=${sortParam}${typeParam}`,
  );
  const items = (json.items || [])
    .map(mapKomikuToItem)
    .filter((i): i is MangaListItem => Boolean(i));
  return {data: items, page, hasMore: items.length >= 12};
}

export async function nativeFetchMangaByGenre(
  genre: string,
  page = 1,
): Promise<{data: MangaListItem[]; page: number; hasMore: boolean}> {
  const safeGenre = genre.toLowerCase().replace(/[^a-z0-9-]/g, '');
  const json = await nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
    `${KOMIKU_API_ORIGIN}/comics?page=${page}&per_page=18&genre=${encodeURIComponent(safeGenre)}`,
  );
  const items = (json.items || [])
    .map(mapKomikuToItem)
    .filter((i): i is MangaListItem => Boolean(i));
  return {data: items, page, hasMore: items.length >= 12};
}

export async function nativeSearchManga(query: string): Promise<MangaListItem[]> {
  const q = query.trim().slice(0, 80);
  if (!q) return [];
  const [komikuJson, mdItems] = await Promise.all([
    nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
      `${KOMIKU_API_ORIGIN}/search?q=${encodeURIComponent(q)}`,
    ).catch(() => ({items: []})),
    searchMangaDexNative(q, 14),
  ]);
  const komikuItems = (komikuJson.items || [])
    .map(mapKomikuToItem)
    .filter((i): i is MangaListItem => Boolean(i));
  const seenKeys = new Set(komikuItems.map((i) => canonicalTitleKey(i.title)));
  const merged = [...komikuItems];
  for (const m of mdItems) {
    const key = canonicalTitleKey(m.title);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    merged.push(m);
  }
  return merged;
}

async function fetchKomikuDetailJson(targetSlug: string): Promise<MangaDetail> {
  const [meta, chJson] = await Promise.all([
    nativeFetchJson<{comic?: Record<string, unknown>}>(`${KOMIKU_API_ORIGIN}/comics/${targetSlug}`),
    nativeFetchJson<{chapters?: Array<Record<string, unknown>>}>(
      `${KOMIKU_API_ORIGIN}/comics/${targetSlug}/chapters`,
    ).catch(() => ({chapters: []})),
  ]);
  const comic = meta.comic;
  if (!comic) throw new Error('Manga tidak ditemukan');
  const resolvedSlug = String(comic.slug || targetSlug);
  const rawChs = Array.isArray(chJson.chapters) ? chJson.chapters : [];
  const chapters: MangaDetail['chapters'] = rawChs
    .map((c) => {
      const cSlug = String(c.slug || '').trim();
      if (!cSlug) return null;
      const num = c.number !== undefined && c.number !== null ? String(c.number) : cSlug;
      const pub = typeof c.published_at === 'string' ? c.published_at : '';
      return {
        slug: `kt:${resolvedSlug}:${cSlug}`,
        title: `Chapter ${num}`,
        chapter: num,
        date: pub ? new Date(pub).toLocaleDateString('id-ID') : '',
        lang: 'ID',
      };
    })
    .filter((c): c is MangaDetail['chapters'][number] => Boolean(c))
    .sort((a, b) => {
      const na = Number.parseFloat(a.chapter);
      const nb = Number.parseFloat(b.chapter);
      if (Number.isFinite(na) && Number.isFinite(nb)) return nb - na;
      return b.chapter.localeCompare(a.chapter);
    });
  const typeObj = comic.type as {name?: string} | null | undefined;
  const statusObj = comic.status as {name?: string} | null | undefined;
  const creatorObj = comic.creator as {name?: string} | null | undefined;
  const altTitles = Array.isArray(comic.alt_titles) ? (comic.alt_titles as string[]) : [];
  const genres = Array.isArray(comic.genres)
    ? (comic.genres as Array<{name?: string}>).map((g) => g?.name).filter((n): n is string => Boolean(n))
    : [];
  const summaryObj = comic.summary as {overview?: string} | null | undefined;
  return {
    slug: resolvedSlug,
    title: String(comic.title || resolvedSlug),
    altTitle: altTitles[0],
    cover: extractKomikuThumb(comic.thumbnail),
    type: typeObj?.name || 'Manga',
    status: statusObj?.name || 'Ongoing',
    author: creatorObj?.name,
    genres,
    synopsis:
      (typeof comic.synopsis === 'string' && comic.synopsis.trim()) ||
      summaryObj?.overview ||
      'Belum ada sinopsis.',
    chapters,
    source: 'komiku',
  };
}

export async function nativeFetchMangaDetail(slug: string): Promise<MangaDetail> {
  if (slug.startsWith('md:')) {
    const mdId = slug.slice(3).replace(/[^a-z0-9-]/gi, '');
    const [metaJson, idFeedJson, enFeedJson] = await Promise.all([
      nativeFetchJson<{
        data?: {
          id: string;
          attributes?: {
            title?: Record<string, string>;
            altTitles?: Array<Record<string, string>>;
            description?: Record<string, string>;
            status?: string;
            originalLanguage?: string;
            tags?: Array<{attributes?: {name?: Record<string, string>}}>;
          };
          relationships?: Array<{type: string; attributes?: {fileName?: string; name?: string}}>;
        };
      }>(`${MANGADEX_API}/manga/${mdId}?includes[]=cover_art&includes[]=author`, {Referer: ''}),
      nativeFetchJson<{
        data?: Array<{
          id: string;
          attributes?: {chapter?: string; title?: string; publishAt?: string; translatedLanguage?: string};
        }>;
      }>(
        `${MANGADEX_API}/manga/${mdId}/feed?limit=500&translatedLanguage[]=id&order[chapter]=desc&includeEmptyPages=0`,
        {Referer: ''},
      ).catch(() => ({data: []})),
      nativeFetchJson<{
        data?: Array<{
          id: string;
          attributes?: {chapter?: string; title?: string; publishAt?: string; translatedLanguage?: string};
        }>;
      }>(
        `${MANGADEX_API}/manga/${mdId}/feed?limit=500&translatedLanguage[]=en&order[chapter]=desc&includeEmptyPages=0`,
        {Referer: ''},
      ).catch(() => ({data: []})),
    ]);
    const m = metaJson.data;
    if (!m) throw new Error('Manga tidak ditemukan');

    const chapterMap = new Map<string, MangaDetail['chapters'][number]>();
    for (const ch of [...(idFeedJson.data || []), ...(enFeedJson.data || [])]) {
      const num = ch.attributes?.chapter || '?';
      const lang = ch.attributes?.translatedLanguage || 'en';
      if (chapterMap.has(num)) continue;
      chapterMap.set(num, {
        slug: `mdch:${ch.id}`,
        title: ch.attributes?.title ? `Chapter ${num} · ${ch.attributes.title}` : `Chapter ${num}`,
        chapter: num,
        date: ch.attributes?.publishAt ? new Date(ch.attributes.publishAt).toLocaleDateString('id-ID') : '',
        lang: lang.toUpperCase(),
      });
    }
    const chapters = [...chapterMap.values()].sort((a, b) => {
      const na = Number.parseFloat(a.chapter);
      const nb = Number.parseFloat(b.chapter);
      if (Number.isFinite(na) && Number.isFinite(nb)) return nb - na;
      return b.chapter.localeCompare(a.chapter);
    });
    const titles = m.attributes?.title || {};
    const title =
      titles.en || titles['ja-ro'] || titles['ko-ro'] || titles['zh-ro'] || Object.values(titles)[0] || 'Manga';
    const coverRel = m.relationships?.find((r) => r.type === 'cover_art');
    const authorRel = m.relationships?.find((r) => r.type === 'author');
    const langOrig = m.attributes?.originalLanguage;
    const type = langOrig === 'ko' ? 'Manhwa' : langOrig === 'zh' || langOrig === 'zh-hk' ? 'Manhua' : 'Manga';
    const descMap = m.attributes?.description || {};
    return {
      slug,
      title,
      altTitle: m.attributes?.altTitles?.[0] ? Object.values(m.attributes.altTitles[0])[0] : undefined,
      cover: coverRel?.attributes?.fileName
        ? `https://uploads.mangadex.org/covers/${m.id}/${coverRel.attributes.fileName}.512.jpg`
        : '',
      type,
      status: m.attributes?.status || 'Ongoing',
      author: authorRel?.attributes?.name,
      genres: (m.attributes?.tags || [])
        .map((t) => t.attributes?.name?.en)
        .filter((g): g is string => Boolean(g))
        .slice(0, 12),
      synopsis: descMap.id || descMap.en || Object.values(descMap)[0] || 'Belum ada sinopsis.',
      chapters,
      source: 'mangadex',
    };
  }

  const cleanSlug = slug.replace(/[^a-z0-9-]/gi, '');
  try {
    return await fetchKomikuDetailJson(cleanSlug);
  } catch {
    const searchQ = cleanSlug.replace(/-id$/i, '').replace(/-/g, ' ').trim();
    const sr = await nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
      `${KOMIKU_API_ORIGIN}/search?q=${encodeURIComponent(searchQ)}`,
    );
    const firstSlug = String(sr.items?.[0]?.slug || '').trim();
    if (firstSlug && firstSlug !== cleanSlug) {
      return fetchKomikuDetailJson(firstSlug);
    }
    throw new Error('Komik tidak ditemukan di sumber');
  }
}

export async function nativeFetchMangaChapter(slug: string): Promise<MangaChapterDetail> {
  if (slug.startsWith('mdch:')) {
    const chId = slug.slice(5).replace(/[^a-z0-9-]/gi, '');
    const [metaJson, ah] = await Promise.all([
      nativeFetchJson<{
        data?: {
          attributes?: {chapter?: string; title?: string};
          relationships?: Array<{id: string; type: string; attributes?: {title?: Record<string, string>}}>;
        };
      }>(`${MANGADEX_API}/chapter/${chId}?includes[]=manga`, {Referer: ''}).catch(() => ({
        data: undefined,
      })),
      nativeFetchJson<{
        baseUrl?: string;
        chapter?: {hash?: string; data?: string[]; dataSaver?: string[]};
      }>(`${MANGADEX_API}/at-home/server/${chId}`, {Referer: ''}),
    ]);
    const baseUrl = ah.baseUrl || '';
    const hash = ah.chapter?.hash || '';
    const files =
      ah.chapter?.dataSaver && ah.chapter.dataSaver.length > 0
        ? {dir: 'data-saver', list: ah.chapter.dataSaver}
        : {dir: 'data', list: ah.chapter?.data || []};
    const pages = files.list.map((f) => {
      const direct = `${baseUrl}/${files.dir}/${hash}/${f}`;
      return {url: direct, directUrl: direct};
    });
    let title = 'Chapter';
    let mangaSlug = '';
    let mangaTitle = 'Manga';
    if (metaJson.data) {
      const chNum = metaJson.data.attributes?.chapter || '';
      const chT = metaJson.data.attributes?.title || '';
      title = chNum ? `Chapter ${chNum}${chT ? ` · ${chT}` : ''}` : chT || 'Chapter';
      const mRel = metaJson.data.relationships?.find((r) => r.type === 'manga');
      if (mRel) {
        mangaSlug = `md:${mRel.id}`;
        const titles = mRel.attributes?.title || {};
        mangaTitle = titles.en || titles['ja-ro'] || Object.values(titles)[0] || 'Manga';
      }
    }
    return {slug, title, mangaSlug, mangaTitle, pages, source: 'mangadex'};
  }

  let comicSlug = '';
  let chapterSlug = '';
  if (slug.startsWith('kt:')) {
    const parts = slug.split(':');
    comicSlug = (parts[1] || '').replace(/[^a-z0-9-]/gi, '');
    chapterSlug = (parts[2] || '').replace(/[^a-z0-9.-]/gi, '');
  } else {
    const legacyMatch = slug.match(/^(.+?)-(chapter-[\d.-]+)$/i);
    if (legacyMatch) {
      comicSlug = legacyMatch[1].replace(/-id$/i, '').replace(/[^a-z0-9-]/gi, '');
      chapterSlug = legacyMatch[2].replace(/[^a-z0-9.-]/gi, '');
    }
  }
  if (!comicSlug || !chapterSlug) {
    throw new Error('Chapter tidak ditemukan.');
  }

  const fetchKomikuChapterData = async (
    targetComic: string,
    targetChapter: string,
  ): Promise<MangaChapterDetail | null> => {
    const json = await nativeFetchJson<{nodes?: Array<{data?: unknown}>}>(
      `${KOMIKU_ORIGIN}/manga/${targetComic}/${targetChapter}/__data.json`,
    );
    const lastNode = Array.isArray(json.nodes) ? json.nodes[json.nodes.length - 1] : undefined;
    const decoded = decodeSvelteDevalue(lastNode?.data);
    const chObj = (decoded.chapter || {}) as Record<string, unknown>;
    const comicObj = (chObj.comic || {}) as Record<string, unknown>;
    const pagesWrap = (decoded.pages || {}) as {pages?: Array<{src?: string}>};
    const rawPages = Array.isArray(pagesWrap.pages) ? pagesWrap.pages : [];

    const pages: MangaChapterDetail['pages'] = [];
    const seenImg = new Set<string>();
    for (const p of rawPages) {
      const src = String(p?.src || '').trim();
      if (!src || seenImg.has(src)) continue;
      seenImg.add(src);
      pages.push({url: src, directUrl: src});
    }
    if (pages.length === 0) return null;

    const prevObj = chObj.prev as {slug?: string} | null | undefined;
    const nextObj = chObj.next as {slug?: string} | null | undefined;
    const resolvedComicSlug = String(comicObj.slug || targetComic);
    const chNum = chObj.number !== undefined && chObj.number !== null ? String(chObj.number) : targetChapter;

    return {
      slug: `kt:${resolvedComicSlug}:${targetChapter}`,
      title: `Chapter ${chNum}`,
      mangaSlug: resolvedComicSlug,
      mangaTitle: String(comicObj.title || resolvedComicSlug),
      prevSlug: prevObj?.slug ? `kt:${resolvedComicSlug}:${prevObj.slug}` : undefined,
      nextSlug: nextObj?.slug ? `kt:${resolvedComicSlug}:${nextObj.slug}` : undefined,
      pages,
      source: 'komiku',
    };
  };

  let data = await fetchKomikuChapterData(comicSlug, chapterSlug).catch(() => null);
  if (!data) {
    const searchQ = comicSlug.replace(/-id$/i, '').replace(/-/g, ' ').trim();
    if (searchQ) {
      const sr = await nativeFetchJson<{items?: Array<Record<string, unknown>>}>(
        `${KOMIKU_API_ORIGIN}/search?q=${encodeURIComponent(searchQ)}`,
      ).catch(() => ({items: []}));
      const altSlug = String(sr.items?.[0]?.slug || '').trim();
      if (altSlug && altSlug !== comicSlug) {
        data = await fetchKomikuChapterData(altSlug, chapterSlug).catch(() => null);
      }
    }
  }
  if (!data) {
    throw new Error('Halaman gambar chapter tidak tersedia.');
  }
  return data;
}
