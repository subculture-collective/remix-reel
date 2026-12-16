import { useEffect, useRef, useState } from 'react';
import { listFilms, loadCatalog, OPEN_YEAR, parseRoute, type Catalog } from './films';
import FilmPage from './FilmPage';
import Index from './Index';
import { Link } from './Link';

const currentRoute = () => parseRoute(location.pathname, location.search);

export default function App() {
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState('');
  const [route, setRoute] = useState(currentRoute);
  // The last list on screen, with its scroll position. A film opened from it plays in that order.
  const [list, setList] = useState(route.film ? undefined : { view: route.view, path: location.pathname + location.search });
  const listScroll = useRef(0);
  const shown = useRef({ film: route.film, pathname: location.pathname });

  useEffect(() => {
    const controller = new AbortController();
    loadCatalog(controller.signal).then(setCatalog).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'The films could not be loaded.');
    });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const changed = () => {
      if (!shown.current.film) listScroll.current = scrollY;
      const next = currentRoute();
      shown.current = { film: next.film, pathname: location.pathname };
      setRoute(next);
      if (!next.film) setList({ view: next.view, path: location.pathname + location.search });
    };
    window.addEventListener('popstate', changed);
    return () => window.removeEventListener('popstate', changed);
  }, []);
  // A film or another year starts at its top; going back to the list a film was opened from keeps the place.
  const page = route.film ?? `/${route.view.year ?? 'all'}`;
  const before = useRef<{ page: string; list?: string }>({ page });
  useEffect(() => {
    const returning = !route.film && before.current.list === page;
    scrollTo(0, returning ? listScroll.current : 0);
    before.current = { page, list: route.film ? before.current.list : page };
  }, [page, route.film]);

  const film = catalog?.films.find(candidate => candidate.id === route.film);
  const heading = film ? film.title : route.film ? 'Film not found' : route.view.year === OPEN_YEAR ? '' : route.view.year ? `${route.view.year} contest` : 'All years';
  useEffect(() => { if (catalog) document.title = heading ? `${heading} | Remix Reel` : 'Remix Reel'; }, [catalog, heading]);

  // The contest year colors the table, so the page ground and the browser's own bar follow it.
  const year = route.film ? undefined : route.view.year ?? 'all';
  useEffect(() => {
    if (year) document.documentElement.dataset.year = String(year);
    else delete document.documentElement.dataset.year;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue(route.film ? '--dark' : '--table').trim());
  }, [year, route.film]);

  if (error) return <main className="notice"><h1>Remix Reel</h1><p role="alert">{error}</p><button onClick={() => location.reload()}>Try again</button></main>;
  if (!catalog) return <main className="notice"><h1>Remix Reel</h1><p role="status">Loading the films…</p></main>;
  if (!route.film) return <Index catalog={catalog} view={route.view} />;
  if (!film) return <main className="notice"><h1>Film not found</h1><p>It may have been removed by its maker.</p><p><Link href="/">See the films</Link></p></main>;
  const opened = list && listFilms(catalog, list.view);
  const fits = opened?.includes(film);
  return <FilmPage catalog={catalog} film={film} at={route.at} reel={route.reel}
    films={fits && opened ? opened : listFilms(catalog, { year: film.year, query: '', awards: false })} back={fits && list ? list.path : undefined} />;
}
