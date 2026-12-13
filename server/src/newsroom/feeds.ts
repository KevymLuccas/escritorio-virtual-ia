// Leitura real de feeds RSS/Atom para o agente pesquisador.
export interface FeedItem {
  title: string;
  link: string;
  source: string;
  description: string;
  imageUrl: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

const unCdata = (s: string): string => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const stripHtml = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? unCdata(m[1]).trim() : '';
}
function attr(xml: string, tagName: string, attrName: string): string {
  const m = xml.match(new RegExp(`<${tagName}\\b[^>]*\\s${attrName}=["']([^"']+)["']`, 'i'));
  return m ? decodeEntities(m[1]) : '';
}
const clean = (s: string): string => stripHtml(decodeEntities(stripHtml(decodeEntities(s))));

/** Parser simples de RSS 2.0 (<item>) com fallback para Atom (<entry>). */
export function parseRss(xml: string): FeedItem[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const channelTitle = clean(tag(xml.replace(/<item[\s>][\s\S]*$/i, ''), 'title'));
  const items: FeedItem[] = [];
  for (const b of blocks) {
    const title = clean(tag(b, 'title'));
    const link = decodeEntities(tag(b, 'link')) || attr(b, 'link', 'href');
    if (!title || !link) continue;
    const enclosure = b.match(/<enclosure\b[^>]*>/i)?.[0] ?? '';
    const enclosureIsImage = !/type=["'](?!image)/i.test(enclosure);
    const imageUrl = (enclosure && enclosureIsImage ? attr(enclosure, 'enclosure', 'url') : '')
      || attr(b, 'media:content', 'url') || attr(b, 'media:thumbnail', 'url');
    items.push({
      title,
      link: link.trim(),
      source: clean(tag(b, 'source')) || channelTitle,
      description: clean(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content')).slice(0, 800),
      imageUrl,
    });
  }
  return items;
}

export const topicFeedUrl = (topic: string): string =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;

export async function fetchFeed(url: string): Promise<FeedItem[]> {
  const host = (() => { try { return new URL(url).host; } catch { return url; } })();
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; NewsroomBot/1.0)', accept: 'application/rss+xml, application/xml, text/xml, */*' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (e: any) {
    throw new Error(`Não foi possível ler o feed de ${host} (${e?.cause?.code || e?.name || 'erro de rede'}).`);
  }
  if (!res.ok) throw new Error(`O feed de ${host} respondeu HTTP ${res.status}.`);
  return parseRss(await res.text());
}
