import { useEffect, useRef, useState } from 'react';
import { clock, filmPath, itemURL, licenseName, resolveVideo, type Film } from './films';
import { go, Link } from './Link';

function Notes({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 900;
  return <><h2>Maker’s notes</h2><div className="notes">{long && !open ? `${text.slice(0, text.lastIndexOf(' ', 700))}…` : text}</div>
    {long && <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show all notes'}</button>}</>;
}

export default function FilmPage({ films, film, at, reel }: { films: Film[]; film: Film; at: number; reel: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [source, setSource] = useState<{ id: string; url?: string; failed?: boolean }>({ id: '' });
  const position = films.indexOf(film);
  const next = films[position + 1];
  const previous = films[position - 1];
  const current = source.id === film.id ? source : undefined;

  useEffect(() => {
    const controller = new AbortController();
    resolveVideo(film, controller.signal).then(url => setSource({ id: film.id, url })).catch(() => {
      if (!controller.signal.aborted) setSource({ id: film.id, failed: true });
    });
    return () => controller.abort();
  }, [film]);
  // The element stays mounted between films, so full screen survives the reel moving on.
  useEffect(() => {
    const element = video.current;
    if (!element || !current?.url) return;
    const start = () => {
      element.currentTime = at;
      // Autoplay can be refused on a direct visit; the controls remain.
      void element.play().catch(() => undefined);
    };
    if (element.readyState >= HTMLMediaElement.HAVE_METADATA) start();
    else element.addEventListener('loadedmetadata', start, { once: true });
    return () => element.removeEventListener('loadedmetadata', start);
  }, [current?.url, at]);

  const poster = film.frames.find(frame => frame.at === film.poster)?.url;
  const license = licenseName(film.license);
  return <main className="screening">
    <nav aria-label="Site"><Link className="wordmark" href="/">Remix Reel</Link>
      {reel && <p>Playing all: film {position + 1} of {films.length}. <button onClick={() => go(filmPath(film.id), true)}>Stop after this one</button></p>}
    </nav>
    <div className="screen">
      <video ref={video} src={current?.url} poster={poster} controls playsInline preload="metadata" aria-label={film.title}
        onEnded={() => { if (reel && next) go(filmPath(next.id, 0, true)); }}
        onError={() => { if (current?.url) setSource({ id: film.id, failed: true }); }} />
      {current?.failed && <p role="alert">This film did not load. <a href={itemURL(film.id)}>Watch it on archive.org</a></p>}
    </div>
    {film.frames.length > 0 && <div className="jump" role="group" aria-label="Jump to a moment">
      {film.frames.map(frame => <button key={frame.at} className="frame" aria-label={`Play from ${clock(frame.at)}`} onClick={() => {
        const element = video.current;
        if (element && current?.url) { element.currentTime = frame.at; void element.play().catch(() => undefined); }
      }}><img src={frame.url} alt="" onError={event => { event.currentTarget.hidden = true; }} /><span aria-hidden="true">{clock(frame.at)}</span></button>)}
    </div>}
    <div className="details">
      <section>
        <h1>{film.title}</h1>
        <p className="maker">{film.creator || 'Maker not named'}</p>
        {film.description ? <Notes key={film.id} text={film.description} /> : <p>The maker left no notes.</p>}
      </section>
      <aside>
        <h2>Made from</h2>
        {film.sources.length ? <><ul className="sources">{film.sources.map(item => <li key={item.id}><a href={itemURL(item.id)}>{item.title || item.id}</a>{item.year && <span>{item.year}</span>}</li>)}</ul>
          <p className="aside-note">These are the archive.org items linked in the maker’s notes, with the dates on their records.</p></>
          : <p>The maker’s notes link no archive.org items.</p>}
        <dl>
          <div><dt>Runtime</dt><dd>{clock(film.runtime)}</dd></div>
          <div><dt>Uploaded</dt><dd>{new Date(`${film.date}T12:00:00Z`).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })}</dd></div>
          <div><dt>License</dt><dd>{license ? <a href={film.license}>{license}</a> : 'None stated'}</dd></div>
        </dl>
        <p><a href={itemURL(film.id)}>View this entry on archive.org</a></p>
      </aside>
    </div>
    <nav className="neighbors" aria-label="Other films">
      {previous && <Link href={filmPath(previous.id)}><span>Previous</span>{previous.title}</Link>}
      {next && <Link className="next" href={filmPath(next.id)}><span>Next</span>{next.title}</Link>}
    </nav>
  </main>;
}
