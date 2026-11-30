import { useLocation } from 'react-router';

import {
  CHANGELOG_URL,
  DOCS_URL,
  GITHUB_REPO_URL,
  LATEST_RELEASE_URL,
  X_URL,
} from '../../lib/links';
import { BrandMark } from './brand-mark';

export function SiteHeader() {
  const pathname = useLocation().pathname.replace(/\/+$/, '') || '/';
  const isHome = pathname === '/';
  const onFeatures = pathname === '/features';
  const onInstall = pathname === '/install';

  return (
    <header>
      <div className="wrap nav">
        <a className="brand" href={isHome ? '#' : '/'} aria-label="Wrangl home">
          <BrandMark />
          Wrangl
        </a>
        <nav className="nav-links" aria-label="Main">
          <a href="/features/" aria-current={onFeatures ? 'page' : undefined}>
            Features
          </a>
          <a href="/install/" aria-current={onInstall ? 'page' : undefined}>
            Install
          </a>
          <a href={CHANGELOG_URL}>Changelog</a>
          <a href={DOCS_URL}>Docs</a>
        </nav>
        <div className="nav-cta">
          <a className="nav-icon" href={GITHUB_REPO_URL}>
            <span
              className="brand-mark"
              aria-hidden="true"
              style={{ ['--icon' as string]: 'url(/logos/github.svg)' }}
            />
            <span className="sr-only">Wrangl on GitHub</span>
          </a>
          <a className="nav-icon" href={X_URL}>
            <span
              className="brand-mark"
              aria-hidden="true"
              style={{ ['--icon' as string]: 'url(/logos/x.svg)' }}
            />
            <span className="sr-only">Wrangl on X</span>
          </a>
          <a className="btn btn-primary btn-sm" href={onInstall ? LATEST_RELEASE_URL : '/install/'}>
            Download
          </a>
        </div>
      </div>
    </header>
  );
}
