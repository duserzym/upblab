// GitHub REST reads shared by release planning and contributor attribution.
export async function github(path, { missing = false } = {}) {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${process.env.GH_TOKEN}`, 'X-GitHub-Api-Version': '2022-11-28' },
    signal: AbortSignal.timeout(60_000),
  });
  if (missing && response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

export async function releaseDrafts(tag, request = github) {
  const drafts = [];
  for (let page = 1; ; page++) {
    const batch = await request(`releases?per_page=100&page=${page}`);
    drafts.push(...batch.filter((release) => release.draft && release.tag_name === tag));
    if (batch.length < 100) return drafts;
  }
}
