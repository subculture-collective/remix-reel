import { catalogRequest, representationURL, type RepresentationTransport } from '@subcult/archive-viewer/catalog';

export const COLLECTION = 'public-domain-film-contest';
export const OPEN_YEAR = 2027;
export const PAST_YEARS = [2026, 2025, 2024, 2023];
export const CONTEST_URL = 'https://blog.archive.org/2026/11/10/2027-public-domain-film-contest/';
// 11:59 pm Pacific on January 7, 2027.
const DEADLINE = Date.parse('2027-01-08T08:00:00Z');

export type Frames = { prefix: string; at: number[]; poster: number | null };
export type Film = {
  id: string; year: number; title: string; creator: string; description: string; date: string; runtime: number;
  frames: Frames; license: string; sources: string[]; award?: string; rank?: number;
};
export type Source = { title?: string; year?: string };
export type Catalog = { films: Film[]; sources: Record<string, Source>; winners: Record<string, string>; uses: Map<string, number> };
export type Facts = { films: Record<string, Omit<Film, 'id'>>; sources: Record<string, Source>; winners: Record<string, string> };

export function readCatalog(facts: Facts): Catalog {
  const films = Object.entries(facts.films).map(([id, film]) => ({ ...film, id }));
  const uses = new Map<string, number>();
  for (const film of films) for (const id of film.sources) uses.set(id, (uses.get(id) ?? 0) + 1);
  return { films, sources: facts.sources, winners: facts.winners, uses };
}

/** The sync writes this file from what the engine accepted. The engine still decides which videos resolve. */
export async function loadCatalog(signal: AbortSignal): Promise<Catalog> {
  return readCatalog(await catalogRequest<Facts>('/data/films.json', signal));
}

export async function resolveVideo(film: Film, signal: AbortSignal): Promise<string> {
  const path = `/api/catalog/v1/items/${encodeURIComponent(film.id)}/representations/film`;
  return representationURL(await catalogRequest<RepresentationTransport>(`${path}/resolve?collection=${COLLECTION}`, signal), 'play');
}

export const SORTS = { awards: 'Winners first', random: 'Random', newest: 'Newest', oldest: 'Oldest', title: 'Title', shortest: 'Shortest', longest: 'Longest' };
export const LENGTHS = { short: 'Under 2 minutes', medium: '2 to 3 minutes', long: '3 minutes and up' };
export const LICENSES = { public: 'Public domain or CC0', cc: 'Creative Commons', none: 'None stated' };
export type Sort = keyof typeof SORTS;

/** What the list shows. `year` is undefined for all years; `sort` is undefined for that list's usual order. */
export type View = { year?: number; query: string; sort?: Sort; length?: keyof typeof LENGTHS; license?: keyof typeof LICENSES; awards: boolean; source?: string };

export function usualSort(view: View, catalog: Catalog): Sort {
  if (view.year && catalog.winners[view.year]) return 'awards';
  // No entry in the undecided contest gets a better place than another.
  return view.year === OPEN_YEAR ? 'random' : 'newest';
}
export function narrowed(view: View): boolean {
  return Boolean(view.query.trim() || view.length || view.license || view.awards || view.source);
}

const lengthOf = (film: Film) => film.runtime < 120 ? 'short' : film.runtime < 180 ? 'medium' : 'long';
const licenseOf = (film: Film) => !film.license ? 'none' : film.license.includes('/publicdomain/') ? 'public' : 'cc';
const collator = new Intl.Collator('en', { numeric: true, ignorePunctuation: true });
const newest = (a: Film, b: Film) => b.date.localeCompare(a.date) || collator.compare(a.title, b.title);
// Drawn once per page load, so the order holds while someone filters, opens a film or plays the list.
const draws = new Map<string, number>();
const draw = ({ id }: Film) => {
  if (!draws.has(id)) draws.set(id, Math.random());
  return draws.get(id)!;
};
const ORDERS: Record<Sort, (a: Film, b: Film) => number> = {
  awards: (a, b) => a.rank === undefined || b.rank === undefined ? Number(b.rank !== undefined) - Number(a.rank !== undefined) || newest(a, b) : b.year - a.year || a.rank - b.rank,
  random: (a, b) => draw(a) - draw(b), newest, oldest: (a, b) => newest(b, a), title: (a, b) => collator.compare(a.title, b.title),
  shortest: (a, b) => a.runtime - b.runtime || newest(a, b), longest: (a, b) => b.runtime - a.runtime || newest(a, b),
};

export function listFilms(catalog: Catalog, view: View): Film[] {
  const words = view.query.toLowerCase().split(/\s+/).filter(Boolean);
  return catalog.films.filter(film => {
    if (view.year && film.year !== view.year) return false;
    if (view.awards && !film.award) return false;
    if (view.length && lengthOf(film) !== view.length) return false;
    if (view.license && licenseOf(film) !== view.license) return false;
    if (view.source && !film.sources.includes(view.source)) return false;
    if (!words.length) return true;
    const text = [film.title, film.creator, film.description, ...film.sources.map(id => catalog.sources[id]?.title || id)].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  }).sort(ORDERS[view.sort ?? usualSort(view, catalog)]);
}

export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
export function frameURL(frames: Frames, at: number): string {
  return `${frames.prefix}_${String(at).padStart(6, '0')}.jpg`;
}

/** Up to `count` frame times spread evenly across the film. */
export function strip(at: number[], count = 7): number[] {
  if (at.length <= count) return at;
  return Array.from({ length: count }, (_, i) => at[Math.round(i * (at.length - 1) / (count - 1))]);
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

export type Route = { film?: string; at: number; reel: boolean; view: View };

function pick<T extends object>(options: T, value: string | null): keyof T | undefined {
  return value && Object.hasOwn(options, value) ? value as keyof T : undefined;
}

export function parseRoute(pathname: string, search: string): Route {
  const params = new URLSearchParams(search);
  const at = Number(params.get('t'));
  const year = Number(/^\/(\d{4})\/?$/.exec(pathname)?.[1]);
  return {
    film: /^\/film\/([A-Za-z0-9][A-Za-z0-9_.-]*)\/?$/.exec(pathname)?.[1],
    at: Number.isFinite(at) && at > 0 ? at : 0, reel: params.has('reel'),
    view: {
      year: /^\/all\/?$/.test(pathname) ? undefined : PAST_YEARS.includes(year) ? year : OPEN_YEAR,
      query: params.get('q') ?? '', sort: pick(SORTS, params.get('sort')), length: pick(LENGTHS, params.get('length')),
      license: pick(LICENSES, params.get('license')), awards: params.has('awards'), source: params.get('source') || undefined,
    },
  };
}
export function viewPath(view: Partial<View>): string {
  const params = new URLSearchParams();
  if (view.query?.trim()) params.set('q', view.query);
  for (const key of ['sort', 'length', 'license', 'source'] as const) if (view[key]) params.set(key, view[key]);
  if (view.awards) params.set('awards', '1');
  return `/${view.year === OPEN_YEAR ? '' : view.year ?? 'all'}${params.size ? `?${params}` : ''}`;
}
export function filmPath(id: string, at = 0, reel = false): string {
  const query = [at ? `t=${at}` : '', reel ? 'reel' : ''].filter(Boolean).join('&');
  return `/film/${id}${query && `?${query}`}`;
}
