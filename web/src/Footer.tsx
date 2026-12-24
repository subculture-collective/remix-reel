import { OPEN_YEAR } from './films';

const STUDIO: [string, string][] = [['SUBCULT', 'https://subcult.tv'], ['Our other projects', 'https://subcult.tv/products'], ['Contact', 'https://subcult.tv/contact'], ['Support us on Patreon', 'https://www.patreon.com/subcult']];
const SOCIALS: [string, string][] = [['Instagram', 'https://www.instagram.com/subcult.tv/'], ['Bluesky', 'https://bsky.app/profile/subcult.tv'], ['X', 'https://x.com/subcult_tv']];

const Links = ({ name, links }: { name: string; links: [string, string][] }) => <nav aria-label={name}>
  <h2>{name}</h2>
  <ul>{links.map(([label, url]) => <li key={url}><a href={url}>{label}</a></li>)}</ul>
</nav>;

/** The name with a grease-pencil ring round it. */
export const Wordmark = () => <span className="ringed">Remix Reel</span>;

/** The one place the site asks for money. It must say where each gift goes. */
export function Support() {
  return <section className="support">
    <div>
      <h2>Remix Reel is made by SUBCULT</h2>
      <p>We’re a small studio, and we pay for the server and the time. If you’d like to help with that, support goes to SUBCULT. It doesn’t go to the filmmakers, the contest or the Internet Archive, and it doesn’t affect which films are here.</p>
      <a className="button" href="https://www.patreon.com/subcult">Support SUBCULT on Patreon</a>
    </div>
    <div>
      <h2>The Internet Archive holds the films</h2>
      <p>It’s a nonprofit library that relies on donations, and every film here streams from it. If you enjoy them, please consider giving to the Internet Archive. Your money goes straight there, and SUBCULT gets none of it.</p>
      <a className="button" href="https://archive.org/donate/">Donate to the Internet Archive</a>
    </div>
  </section>;
}

export default function Footer() {
  return <footer>
    <div>
      <p>An independent showcase, not run or endorsed by the Internet Archive. Films stream from archive.org and belong to their makers.</p>
      <p>A film leaves this site when its maker removes it from archive.org, or removes its contest tag. Years before {OPEN_YEAR} list the entries archive.org collected.</p>
      <p>Each film keeps the license its maker chose. If none is shown, ask the maker before you reuse it. For a correction or removal, <a href="https://subcult.tv/contact">contact SUBCULT</a> with the film’s link.</p>
    </div>
    <Links name="Made by SUBCULT" links={STUDIO} />
    <Links name="Follow SUBCULT" links={SOCIALS} />
  </footer>;
}
