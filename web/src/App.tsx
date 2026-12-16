import { useEffect, useRef, useState } from 'react';
import { loadFilms, parseRoute, type Film } from './films';
import FilmPage from './FilmPage';
import Index from './Index';
import { Link } from './Link';

const currentRoute = () => parseRoute(location.pathname, location.search);

export default function App() {
  const [films, setFilms] = useState<Film[]>();
  const [error, setError] = useState('');
  const [route, setRoute] = useState(currentRoute);
  const [query, setQuery] = useState('');
  const listScroll = useRef(0);
  const shown = useRef(route.film);

  useEffect(() => {
    const controller = new AbortController();
    loadFilms(controller.signal).then(setFilms).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'The films could not be loaded.');
    });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const changed = () => {
      if (!shown.current) listScroll.current = scrollY;
      const next = currentRoute();
      shown.current = next.film;
      setRoute(next);
    };
    window.addEventListener('popstate', changed);
    return () => window.removeEventListener('popstate', changed);
  }, []);
  // Opening a film starts at its top; going back returns to the same place in the list.
  useEffect(() => { scrollTo(0, route.film ? 0 : listScroll.current); }, [route.film]);

  const film = films?.find(candidate => candidate.id === route.film);
  useEffect(() => { document.title = film ? `${film.title} | Remix Reel` : 'Remix Reel'; }, [film]);

  if (error) return <main className="notice"><h1>Remix Reel</h1><p role="alert">{error}</p><button onClick={() => location.reload()}>Try again</button></main>;
  if (!films) return <main className="notice"><h1>Remix Reel</h1><p role="status">Loading the films…</p></main>;
  if (!route.film) return <Index films={films} query={query} onQuery={setQuery} />;
  if (!film) return <main className="notice"><h1>Film not found</h1><p>It may have been removed by its maker.</p><p><Link href="/">See all films</Link></p></main>;
  return <FilmPage films={films} film={film} at={route.at} reel={route.reel} />;
}
