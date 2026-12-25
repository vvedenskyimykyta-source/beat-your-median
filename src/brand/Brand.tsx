export const SITE = 'https://nickvvedenskyi.com/';
export const BUBBLE = 'M74.97 11.2455C116.203 11.2455 142.443 33.7365 142.443 67.4729C142.443 101.209 116.203 123.7 74.97 123.7C67.473 123.7 59.976 122.951 54.3532 121.451C41.2335 134.946 26.2395 142.443 13.1197 144.317C22.491 133.072 26.2395 121.826 25.4898 109.831C14.2443 99.3352 7.497 84.3412 7.497 67.4729C7.497 33.7365 33.7365 11.2455 74.97 11.2455Z';

const TOOLS = [
  { repo: 'napkin-unit-economics', url: 'https://calc.nickvvedenskyi.com', ask: 'When does a customer pay you back?' },
  { repo: 'beat-your-median', url: 'https://median.nickvvedenskyi.com', ask: 'Was it a good post?' },
  { repo: 'strategy-copilot', url: 'https://strategy.nickvvedenskyi.com', ask: 'Is it a strategy?' },
];

export function Logo() {
  return (
    <a className="logo" href={SITE} aria-label="Nick, to my site">
      <span aria-hidden="true">n<span className="i">ı<svg viewBox="0 0 150 150"><path d={BUBBLE} /></svg></span>ck</span>
    </a>
  );
}

export function Footer({ repo, children }: { repo: string; children: React.ReactNode }) {
  return (
    <footer className="foot">
      <div className="wrap">
        <Logo />
        <p>{children}</p>
        <div className="row">
          <a href={`https://github.com/vvedenskyimykyta-source/${repo}`}>Code on GitHub</a>
          <a href={SITE}>nickvvedenskyi.com</a>
        </div>
        <nav className="more" aria-label="My other tools">
          <span>My other tools</span>
          {TOOLS.filter((t) => t.repo !== repo).map((t) => <a key={t.repo} href={t.url}>{t.ask}</a>)}
        </nav>
      </div>
    </footer>
  );
}
