import { expect, test } from 'vitest';
import { clock, contestOpen, filmPath, frameURL, licenseName, listFilms, OPEN_YEAR, parseRoute, readCatalog, strip, usualSort, viewPath, type Facts, type View } from './films';

type Entry = Facts['films'][string];
const film = (over: Partial<Entry> = {}): Entry => ({ year: 2026, title: 'A Film', creator: 'Ana', description: '', date: '2026-01-01', runtime: 60, frames: { prefix: '', at: [], poster: null }, license: '', sources: [], ...over });
const catalog = readCatalog({
  sources: { king: { title: 'King of Jazz', year: '1930' } }, winners: { 2026: 'https://example.org' },
  films: {
    now: film({ year: 2027, title: 'Now', date: '2026-12-01', runtime: 200 }),
    late: film({ title: 'B late', date: '2026-01-09', license: 'https://creativecommons.org/licenses/by/4.0/' }),
    winner: film({ title: 'C winner', date: '2026-01-02', rank: 0, award: 'First place', runtime: 130, sources: ['king'] }),
    second: film({ title: 'D second', date: '2026-01-03', rank: 1, award: 'Second place', license: 'https://creativecommons.org/publicdomain/zero/1.0/' }),
    old: film({ year: 2025, title: 'A old', date: '2025-01-01', rank: 0, award: 'First place', sources: ['king'] }),
  },
});
const ids = (view: Partial<View>) => listFilms(catalog, { query: '', awards: false, ...view }).map(each => each.id);

test('a year with awards lists them first, other lists start with the newest', () => {
  expect(ids({ year: 2026 })).toEqual(['winner', 'second', 'late']);
  expect(ids({})).toEqual(['now', 'late', 'second', 'winner', 'old']);
  expect(ids({ sort: 'awards' })).toEqual(['winner', 'second', 'old', 'now', 'late']);
});
test('the open contest is shuffled until it has winners, and the order holds', () => {
  const open: View = { year: OPEN_YEAR, query: '', awards: false };
  expect(usualSort(open, catalog)).toBe('random');
  expect(usualSort(open, { ...catalog, winners: { [OPEN_YEAR]: 'https://example.org' } })).toBe('awards');
  expect(usualSort({ ...open, year: undefined }, catalog)).toBe('newest');
  const many = readCatalog({ sources: {}, winners: {}, films: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`f${i}`, film({ year: OPEN_YEAR, runtime: i % 2 ? 60 : 200 })])) });
  const order = listFilms(many, open);
  expect(order).not.toEqual(many.films);
  expect(listFilms(many, open)).toEqual(order);
  expect(listFilms(many, { ...open, length: 'short' })).toEqual(order.filter(each => each.runtime === 60));
});
test('sorting', () => {
  expect(ids({ sort: 'title' })).toEqual(['old', 'late', 'winner', 'second', 'now']);
  expect(ids({ sort: 'longest' }).slice(0, 2)).toEqual(['now', 'winner']);
  expect(ids({ sort: 'oldest' })[0]).toBe('old');
});
test('filters combine with each other and with search', () => {
  expect(ids({ length: 'medium' })).toEqual(['winner']);
  expect(ids({ length: 'long' })).toEqual(['now']);
  expect(ids({ license: 'public' })).toEqual(['second']);
  expect(ids({ license: 'cc' })).toEqual(['late']);
  expect(ids({ awards: true, license: 'none' })).toEqual(['winner', 'old']);
  expect(ids({ source: 'king', year: 2025 })).toEqual(['old']);
  expect(ids({ query: 'jazz KING' })).toEqual(['winner', 'old']);
  expect(ids({ query: 'jazz winner' })).toEqual(['winner']);
});
test('shared sources are counted', () => { expect(catalog.uses.get('king')).toBe(2); });
test('strip keeps the first and last frames', () => {
  const picked = strip(Array.from({ length: 16 }, (_, at) => at));
  expect([picked.length, picked[0], picked[6]]).toEqual([7, 0, 15]);
  expect(new Set(picked).size).toBe(7);
  expect(frameURL({ prefix: 'https://x/a', at: [], poster: null }, 90)).toBe('https://x/a_000090.jpg');
});
test('routes round-trip', () => {
  expect(parseRoute('/film/lv_0.x', '?t=90&reel')).toMatchObject({ film: 'lv_0.x', at: 90, reel: true });
  expect(filmPath('a', 90, true)).toBe('/film/a?t=90&reel');
  expect(parseRoute('/', '').view.year).toBe(OPEN_YEAR);
  expect(parseRoute('/1999', '').view.year).toBe(OPEN_YEAR);
  expect(parseRoute('/2025', '?sort=nonsense&length=toString').view).toMatchObject({ year: 2025, sort: undefined, length: undefined });
  const view: View = { year: undefined, query: 'a & b', sort: 'title', length: 'short', license: 'cc', awards: true, source: 'x.y' };
  const url = new URL(viewPath(view), 'https://x');
  expect(url.pathname).toBe('/all');
  expect(parseRoute(url.pathname, url.search).view).toEqual(view);
  expect(viewPath({ year: OPEN_YEAR })).toBe('/');
});
test('labels', () => {
  expect(clock(202)).toBe('3:22');
  expect(licenseName('https://creativecommons.org/licenses/by-nc/4.0/')).toBe('Creative Commons BY-NC 4.0');
  expect(licenseName('')).toBe('');
});
test('the contest closes after 11:59 pm Pacific on January 7', () => {
  expect(contestOpen(Date.parse('2027-01-07T23:59:30-08:00'))).toBe(true);
  expect(contestOpen(Date.parse('2027-01-08T00:00:00-08:00'))).toBe(false);
});
