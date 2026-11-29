import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOWNLOAD_URLS, LATEST_RELEASE_URL } from './links';

const releaseWorkflow = readFileSync(
  join(import.meta.dir, '../../../.github/workflows/release.yml'),
  'utf8',
);

describe('download links', () => {
  test('every link starts the newest release download', () => {
    for (const url of Object.values(DOWNLOAD_URLS)) {
      expect(url.startsWith(`${LATEST_RELEASE_URL}/download/`)).toBe(true);
    }
  });

  test('every file name is uploaded by the release workflow', () => {
    for (const url of Object.values(DOWNLOAD_URLS)) {
      const name = url.split('/').pop() ?? '';
      expect(releaseWorkflow).toContain(`name=${name} `);
    }
  });
});
