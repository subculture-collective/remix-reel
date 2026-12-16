import { catalogRequest, catalogURL, representationPath, representationURL, type CatalogItem, type CatalogPage, type RepresentationTransport } from '@subcult/archive-viewer/catalog';

export const COLLECTION = 'public-domain-film-contest';
export const CONTEST_URL = 'https://blog.archive.org/2026/11/10/2027-public-domain-film-contest/';
// 11:59 pm Pacific on January 7, 2027.
const DEADLINE = Date.parse('2027-01-08T08:00:00Z');

export type Frame = { at: number; url: string };
export type Source = { id: string; title?: string; year?: string };
export type Facts = { title: string; creator: string; description: string; runtime: number; frames: Frame[]; poster: number | null; license: string; sources: Source[] };
export type Film = Facts & { id: string; date: string; item: CatalogItem };

/** The engine decides which films are listed, and in what order; the synced facts describe them. */
export function mergeFilms(items: CatalogItem[], facts: Record<string, Facts>): Film[] {
  return items.flatMap(item => Object.hasOwn(facts, item.id) ? [{ ...facts[item.id], id: item.id, date: item.date, item }] : []);
}

export async function loadFilms(signal: AbortSignal): Promise<Film[]> {
  const page = (number: number) => catalogRequest<CatalogPage>(catalogURL({ collection: COLLECTION, media: 'video', query: '', page: number }), signal);
  const [{ films }, first] = await Promise.all([catalogRequest<{ films: Record<string, Facts> }>('/data/films.json', signal), page(1)]);
  const items = [...first.items];
  for (let number = 2; items.length < first.total; number++) {
    const next = await page(number);
    if (!next.items.length) break;
    items.push(...next.items);
  }
  return mergeFilms(items, films);
}

export async function resolveVideo(film: Film, signal: AbortSignal): Promise<string> {
  const path = representationPath(film.item, film.item.representations[0]);
  return representationURL(await catalogRequest<RepresentationTransport>(`${path}/resolve?collection=${COLLECTION}`, signal), 'play');
}

export function searchFilms(films: Film[], query: string): Film[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return films.filter(film => {
    const text = [film.title, film.creator, film.description, ...film.sources.map(source => source.title || source.id)].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
}

export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Up to `count` frames spread evenly across the film. */
export function strip(frames: Frame[], count = 7): Frame[] {
  if (frames.length <= count) return frames;
  return Array.from({ length: count }, (_, i) => frames[Math.round(i * (frames.length - 1) / (count - 1))]);
}

export function licenseName(url: string): string {
  if (!url) return '';
  if (url.includes('/publicdomain/zero/')) return 'CC0, no rights reserved';
  if (url.includes('/publicdomain/mark/')) return 'Public Domain Mark';
  const match = /creativecommons\.org\/licenses\/([a-z-]+)\/([\d.]+)/.exec(url);
  return match ? `Creative Commons ${match[1].toUpperCase()} ${match[2]}` : 'See license';
}

export function contestOpen(now: number): boolean { return now < DEADLINE; }
export function itemURL(id: string): string { return `https://archive.org/details/${encodeURIComponent(id)}`; }

export type Route = { film?: string; at: number; reel: boolean };
export function parseRoute(pathname: string, search: string): Route {
  const match = /^\/film\/([A-Za-z0-9][A-Za-z0-9_.-]*)\/?$/.exec(pathname);
  const params = new URLSearchParams(search);
  const at = Number(params.get('t'));
  return { film: match?.[1], at: Number.isFinite(at) && at > 0 ? at : 0, reel: params.has('reel') };
}
export function filmPath(id: string, at = 0, reel = false): string {
  const query = [at ? `t=${at}` : '', reel ? 'reel' : ''].filter(Boolean).join('&');
  return `/film/${id}${query && `?${query}`}`;
}
