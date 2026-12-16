import { expect, test } from 'vitest';
import type { CatalogItem } from '@subcult/archive-viewer/catalog';
import { clock, contestOpen, filmPath, licenseName, mergeFilms, parseRoute, searchFilms, strip, type Facts } from './films';

const facts = (over: Partial<Facts> = {}): Facts => ({ title: 'A Film', creator: 'Ana', description: '', runtime: 60, frames: [], poster: null, license: '', sources: [], ...over });
const item = (id: string) => ({ id, title: 'old title', date: '2026-12-01' }) as CatalogItem;

test('only films both listed by the engine and synced are shown, in engine order', () => {
  const films = mergeFilms([item('b'), item('unsynced'), item('a')], { a: facts(), b: facts({ title: 'Corrected' }), withdrawn: facts() });
  expect(films.map(film => film.id)).toEqual(['b', 'a']);
  expect(films[0].title).toBe('Corrected');
});
test('search covers makers and the works a film was made from', () => {
  const films = mergeFilms([item('a'), item('b')], { a: facts({ sources: [{ id: 'x', title: 'King of Jazz' }] }), b: facts({ creator: 'Jazmín' }) });
  expect(searchFilms(films, 'jazz KING').map(film => film.id)).toEqual(['a']);
  expect(searchFilms(films, '  ')).toHaveLength(2);
});
test('strip keeps the first and last frames', () => {
  const frames = Array.from({ length: 16 }, (_, at) => ({ at, url: '' }));
  const picked = strip(frames).map(frame => frame.at);
  expect(picked).toHaveLength(7);
  expect([picked[0], picked[6]]).toEqual([0, 15]);
  expect(new Set(picked).size).toBe(7);
});
test('routes round-trip', () => {
  expect(parseRoute('/film/lv_0.x', '?t=90&reel')).toEqual({ film: 'lv_0.x', at: 90, reel: true });
  expect(filmPath('a', 90, true)).toBe('/film/a?t=90&reel');
  expect(filmPath('a')).toBe('/film/a');
  expect(parseRoute('/', '?t=-5')).toEqual({ film: undefined, at: 0, reel: false });
});
test('labels', () => {
  expect(clock(202)).toBe('3:22');
  expect(clock(60)).toBe('1:00');
  expect(licenseName('https://creativecommons.org/licenses/by-nc/4.0/')).toBe('Creative Commons BY-NC 4.0');
  expect(licenseName('')).toBe('');
});
test('the contest closes after 11:59 pm Pacific on January 7', () => {
  expect(contestOpen(Date.parse('2027-01-07T23:59:30-08:00'))).toBe(true);
  expect(contestOpen(Date.parse('2027-01-08T00:00:00-08:00'))).toBe(false);
});
