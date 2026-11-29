// Where this site is served. wrangl.dev is not bought yet, so canonicals, social
// cards, robots.txt and the sitemap all point at the Pages URL. Change it here only.
export const SITE_URL = 'https://wrangl-landing.pages.dev';
export const GITHUB_REPO_URL = 'https://github.com/wrangl-dev/wrangl';
export const X_HANDLE = '@usewrangl';
export const X_URL = `https://x.com/${X_HANDLE.slice(1)}`;
export const LATEST_RELEASE_URL = `${GITHUB_REPO_URL}/releases/latest`;
// Each release also carries the installers under these fixed names (see release.yml),
// so /releases/latest/download/<name> always starts the newest one.
const LATEST_DOWNLOAD_URL = `${LATEST_RELEASE_URL}/download`;
export const DOWNLOAD_URLS = {
  macArm: `${LATEST_DOWNLOAD_URL}/Wrangl_aarch64.dmg`,
  macIntel: `${LATEST_DOWNLOAD_URL}/Wrangl_x64.dmg`,
  windows: `${LATEST_DOWNLOAD_URL}/Wrangl_x64-setup.exe`,
  linux: `${LATEST_DOWNLOAD_URL}/Wrangl_amd64.AppImage`,
} as const;
// The docs live on their own Pages project.
export const DOCS_URL = 'https://wrangl-docs.pages.dev/docs/';
export const CHANGELOG_URL = `${DOCS_URL}changelog`;
export const REPORT_BUG_URL = `${DOCS_URL}troubleshooting/report-a-problem`;
export const ISSUES_URL = `${GITHUB_REPO_URL}/issues`;
export const PULLS_URL = `${GITHUB_REPO_URL}/pulls`;
export const CONTRIBUTING_URL = `${GITHUB_REPO_URL}/blob/main/CONTRIBUTING.md`;
export const LICENSE_URL = `${GITHUB_REPO_URL}/blob/main/LICENSE`;
const RAW_SCRIPTS_URL = 'https://raw.githubusercontent.com/wrangl-dev/wrangl/main/scripts';
export const INSTALL_SH_URL = `${RAW_SCRIPTS_URL}/install.sh`;
export const INSTALL_PS1_URL = `${RAW_SCRIPTS_URL}/install.ps1`;
