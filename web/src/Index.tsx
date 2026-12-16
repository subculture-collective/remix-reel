import { clock, CONTEST_URL, contestOpen, filmPath, searchFilms, strip, type Film } from './films';
import { go, Link } from './Link';

function Row({ film }: { film: Film }) {
  return <li className="film">
    <div className="film-label">
      <h2><Link href={filmPath(film.id)}>{film.title}</Link></h2>
      <p>{film.creator || 'Maker not named'}</p>
      <p className="runtime">{clock(film.runtime)}</p>
    </div>
    <div className="strip">
      {strip(film.frames).map(frame => <Link key={frame.at} className="frame" href={filmPath(film.id, frame.at)} aria-label={`Play ${film.title} from ${clock(frame.at)}`}>
        <img src={frame.url} alt="" loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }} />
        <span aria-hidden="true">{clock(frame.at)}</span>
      </Link>)}
      {!film.frames.length && <p>No preview frames yet.</p>}
    </div>
  </li>;
}

export default function Index({ films, query, onQuery }: { films: Film[]; query: string; onQuery: (query: string) => void }) {
  const found = searchFilms(films, query);
  const open = contestOpen(Date.now());
  return <main className="table">
    <header>
      <h1>Remix Reel</h1>
      <div className="intro">
        <p>New short films cut from old ones, entered in the Internet Archive’s 2027 Public Domain Film Contest. The contest asks for at least one source from 1931; everything else must be in the public domain too.</p>
        <p>{open ? 'Entries are open until January 7, 2027, 11:59 pm Pacific, and new films appear here as they come in. ' : 'Entries closed on January 7, 2027. '}<a href={CONTEST_URL}>{open ? 'Read the rules and enter' : 'About the contest'}</a></p>
      </div>
    </header>
    <div className="tools">
      <button disabled={!found.length} onClick={() => go(filmPath(found[0].id, 0, true))}>{query.trim() ? 'Play from the first match' : `Play all ${films.length} films`}</button>
      <label>Search <input type="search" value={query} placeholder="Title, maker or source film" onChange={event => onQuery(event.target.value)} /></label>
      <p role="status">{query.trim() ? `${found.length} of ${films.length} films` : 'Newest first. Pick a frame to start there.'}</p>
    </div>
    {found.length ? <ol className="films">{found.map(film => <Row key={film.id} film={film} />)}</ol>
      : <p className="empty">{films.length ? <>No film matches “{query}”. <button onClick={() => onQuery('')}>Clear the search</button></> : 'No films have been added yet.'}</p>}
    <footer>
      <p>An independent showcase, not run or endorsed by the Internet Archive. Films stream from archive.org and belong to their makers. A film leaves this site when its maker removes it, or its contest tag, on archive.org.</p>
    </footer>
  </main>;
}
