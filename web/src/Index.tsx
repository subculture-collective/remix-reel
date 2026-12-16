import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { clock, CONTEST_URL, contestOpen, filmPath, frameURL, LENGTHS, LICENSES, listFilms, narrowed, OPEN_YEAR, PAST_YEARS, SORTS, strip, usualSort, viewPath, type Catalog, type Film, type View } from './films';
import { go, Link } from './Link';

const hideBroken = (event: { currentTarget: HTMLImageElement }) => { event.currentTarget.hidden = true; };

function Row({ film, showYear }: { film: Film; showYear: boolean }) {
  return <li className="film">
    <div className="film-label">
      <h2><Link href={filmPath(film.id)}>{film.title}</Link></h2>
      <p>{film.creator || 'Maker not named'}</p>
      <p className="runtime">{clock(film.runtime)}{showYear && `, ${film.year} contest`}</p>
      {film.award && <p className="award">{film.award}</p>}
    </div>
    <div className="strip" style={{ '--frames': Math.min(7, film.frames.at.length) || 7 } as CSSProperties}>
      {strip(film.frames.at).map(at => <Link key={at} className="frame" href={filmPath(film.id, at)} aria-label={`Play ${film.title} from ${clock(at)}`}>
        <img src={frameURL(film.frames, at)} alt="" loading="lazy" decoding="async" onError={hideBroken} />
        <span aria-hidden="true">{clock(at)}</span>
      </Link>)}
      {!film.frames.at.length && <p>No preview frames yet.</p>}
    </div>
  </li>;
}

/** One past contest: its numeral and a strip with a frame from each of seven films. */
function PastYear({ catalog, year }: { catalog: Catalog; year: number }) {
  const films = listFilms(catalog, { year, query: '', awards: false });
  const first = films.find(film => film.rank === 0);
  if (!films.length) return null;
  return <li className="film past-year">
    <div className="film-label">
      <h3><Link href={`/${year}`}>{year}</Link></h3>
      <p>{films.length} films</p>
      {first && <p>First place: {first.title}{first.creator && `, ${first.creator}`}</p>}
    </div>
    <div className="strip" style={{ '--frames': 7 } as CSSProperties}>
      {films.filter(film => film.frames.poster !== null).slice(0, 7).map(film => <Link key={film.id} className="frame" href={filmPath(film.id)} aria-label={`Play ${film.title}`}>
        <img src={frameURL(film.frames, film.frames.poster!)} alt="" loading="lazy" decoding="async" onError={hideBroken} />
        <span aria-hidden="true">{film.title}</span>
      </Link>)}
    </div>
  </li>;
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T | ''; options: [T | '', string][]; onChange: (value: T | undefined) => void }) {
  return <label>{label}<select value={value} onChange={event => onChange((event.target.value || undefined) as T | undefined)}>
    {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
  </select></label>;
}
const entries = <T extends string>(options: Record<T, string>) => Object.entries(options) as [T, string][];

function Search({ query, onQuery }: { query: string; onQuery: (query: string) => void }) {
  const [text, setText] = useState(query);
  const sent = useRef(query);
  // Follow the address when it changes elsewhere, such as Back or Clear.
  useEffect(() => { if (query !== sent.current) { sent.current = query; setText(query); } }, [query]);
  useEffect(() => {
    if (text === sent.current) return;
    const timer = setTimeout(() => { sent.current = text; onQuery(text); }, 200);
    return () => clearTimeout(timer);
  }, [text, onQuery]);
  return <label className="search">Search<input type="search" value={text} placeholder="Title, maker or source film" onChange={event => setText(event.target.value)} /></label>;
}

export default function Index({ catalog, view }: { catalog: Catalog; view: View }) {
  const { year } = view;
  const found = listFilms(catalog, view);
  const all = listFilms(catalog, { year, query: '', awards: false });
  const narrow = narrowed(view);
  const elsewhere = narrow && year ? listFilms(catalog, { ...view, year: undefined }).length - found.length : 0;
  const hasAwards = all.some(film => film.award);
  const open = contestOpen(Date.now());
  const latest = useRef(view);
  useEffect(() => { latest.current = view; });
  const [change] = useState(() => (part: Partial<View>) => go(viewPath({ ...latest.current, ...part }), true));
  const [search] = useState(() => (query: string) => change({ query }));
  const clear = viewPath({ year, sort: view.sort });

  return <main className="table">
    <header>
      {year === OPEN_YEAR ? <h1>Remix Reel</h1> : <div><Link className="wordmark" href="/">Remix Reel</Link><h1>{year ?? 'All years'}</h1></div>}
      <div className="intro">
        {year === OPEN_YEAR ? <>
          <p>New short films cut from old ones, entered in the Internet Archive’s {OPEN_YEAR} Public Domain Film Contest. The contest asks for at least one source from 1931; everything else must be in the public domain too.</p>
          <p>{open ? 'Entries are open until January 7, 2027, 11:59 pm Pacific, and new films appear here as they come in. ' : 'Entries closed on January 7, 2027. '}<a href={CONTEST_URL}>{open ? 'Read the rules and enter' : 'About the contest'}</a></p>
        </> : <>
          <p>{year ? `Films entered in the Internet Archive’s ${year} public domain film contest.` : `Every film here from the Internet Archive’s public domain film contests, ${PAST_YEARS.at(-1)} to ${OPEN_YEAR}.`}</p>
          {year && catalog.winners[year] && <p><a href={catalog.winners[year]}>Read the {year} winners announcement</a></p>}
        </>}
      </div>
    </header>
    <nav className="years" aria-label="Contest years">
      {[OPEN_YEAR, ...PAST_YEARS].map(each => <Link key={each} href={viewPath({ year: each })} aria-current={each === year ? 'page' : undefined}>{each}</Link>)}
      <Link href="/all" aria-current={year ? undefined : 'page'}>All years</Link>
    </nav>
    <div className="tools">
      <Search query={view.query} onQuery={search} />
      <Choice label="Sort" value={view.sort ?? usualSort(view, catalog)} options={entries(SORTS).filter(([key]) => key !== 'awards' || hasAwards)}
        onChange={sort => change({ sort: sort === usualSort(view, catalog) ? undefined : sort })} />
      <Choice label="Length" value={view.length ?? ''} options={[['', 'Any'], ...entries(LENGTHS)]} onChange={length => change({ length })} />
      <Choice label="License" value={view.license ?? ''} options={[['', 'Any'], ...entries(LICENSES)]} onChange={license => change({ license })} />
      {hasAwards && <label className="check"><input type="checkbox" checked={view.awards} onChange={event => change({ awards: event.target.checked })} />Winners and finalists only</label>}
    </div>
    {view.source && <p className="source-filter">Films that link to “{catalog.sources[view.source]?.title || view.source}” in their notes. <Link href={viewPath({ ...view, source: undefined })}>Remove</Link></p>}
    <div className="result">
      {found.length > 0 && <button onClick={() => go(filmPath(found[0].id, 0, true))}>{narrow ? `Play ${found.length === 1 ? 'this film' : `these ${found.length}`}` : `Play all ${all.length} films`}</button>}
      <p role="status">{narrow ? `${found.length} of ${all.length} films.` : 'Pick a frame to start there.'}</p>
      {narrow && <Link href={clear}>Clear</Link>}
      {elsewhere > 0 && <Link href={viewPath({ ...view, year: undefined })}>{elsewhere} more in other years</Link>}
    </div>
    {found.length ? <ol className="films">{found.map(film => <Row key={film.id} film={film} showYear={!year} />)}</ol>
      : <p className="empty">{all.length ? 'No film matches. Try fewer words or clear the filters.' : 'No films have been added yet.'}</p>}
    {year === OPEN_YEAR && !narrow && <section className="past">
      <h2>Previous years</h2>
      <ol>{PAST_YEARS.map(each => <PastYear key={each} catalog={catalog} year={each} />)}</ol>
    </section>}
    <footer>
      <p>An independent showcase, not run or endorsed by the Internet Archive. Films stream from archive.org and belong to their makers. A film leaves this site when its maker removes it from archive.org, or removes its contest tag. Earlier years list the entries archive.org collected.</p>
      <p>Made by <a href="https://subcult.tv">SUBCULT</a>. <a href="https://subcult.tv/contact">Contact</a></p>
    </footer>
  </main>;
}
