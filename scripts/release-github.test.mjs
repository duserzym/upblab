import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseDrafts } from './release-github.mjs';

test('draft cleanup finds only matching drafts across every release-list page', async () => {
  const paths = [];
  const drafts = await releaseDrafts('v1.2.3', async (path) => {
    paths.push(path);
    if (paths.length === 1) return Array.from({ length: 100 }, () => ({ draft: false, tag_name: 'v1.2.3' }));
    return [{ id: 1, draft: true, tag_name: 'v1.2.3' }, { id: 2, draft: true, tag_name: 'v0.0.1' }];
  });
  assert.deepEqual(paths, ['releases?per_page=100&page=1', 'releases?per_page=100&page=2']);
  assert.deepEqual(drafts.map((draft) => draft.id), [1]);
});
