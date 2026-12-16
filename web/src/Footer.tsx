import { OPEN_YEAR } from './films';

const STUDIO: [string, string][] = [['SUBCULT', 'https://subcult.tv'], ['Our other projects', 'https://subcult.tv/products'], ['Contact', 'https://subcult.tv/contact'], ['Support SUBCULT', 'https://subcult.tv/support']];
const SOCIALS: [string, string][] = [['Instagram', 'https://www.instagram.com/subcult.tv/'], ['Bluesky', 'https://bsky.app/profile/subcult.tv'], ['X', 'https://x.com/subcult_tv']];

const Links = ({ name, links }: { name: string; links: [string, string][] }) => <nav aria-label={name}>
  <h2>{name}</h2>
  <ul>{links.map(([label, url]) => <li key={url}><a href={url}>{label}</a></li>)}</ul>
</nav>;

/** The wordmark, with the grease-pencil ring round the X. */
export const Wordmark = () => <>Remi<span className="ringed">x</span> Reel</>;

/** The one place the site asks for money. It must say where the money goes. */
export function Support() {
  return <section className="support">
    <h2>Remix Reel is made by SUBCULT</h2>
    <p>We’re a small studio, and we pay for the server and the time. If you’d like to help with that, support goes to SUBCULT. It doesn’t go to the filmmakers, the contest or the Internet Archive, and it doesn’t affect which films are here.</p>
    <a className="button" href="https://subcult.tv/support">Support SUBCULT</a>
  </section>;
}

export default function Footer() {
  return <footer>
    <div>
      <p>An independent showcase, not run or endorsed by the Internet Archive. Films stream from archive.org and belong to their makers.</p>
      <p>A film leaves this site when its maker removes it from archive.org, or removes its contest tag. Years before {OPEN_YEAR} list the entries archive.org collected.</p>
    </div>
    <Links name="Made by SUBCULT" links={STUDIO} />
    <Links name="Follow SUBCULT" links={SOCIALS} />
  </footer>;
}
