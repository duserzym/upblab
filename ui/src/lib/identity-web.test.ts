import { afterEach, expect, it, vi } from 'vitest';
vi.mock('./platform', () => ({ isDesktop: false, desktopAuth: {}, logInfo: vi.fn(), logWarn: vi.fn() }));
const { identity } = await import('./identity.svelte');
const { connectivity } = await import('./connectivity.svelte');
afterEach(() => { connectivity.reset(); vi.unstubAllGlobals(); });
it.each([
  { name: 'binary original', bytes: new Uint8Array([0, 255, 128, 10]), range: 'bytes 0-3/4' },
  { name: 'resumed subarray', bytes: new Uint8Array([99, 0, 255, 128, 77]).subarray(1, 4), range: 'bytes 1-3/4' },
  { name: 'empty original', bytes: new Uint8Array(), range: undefined },
])('sends exact $name bytes through the web upload transport', async ({ bytes, range }) => {
  const { oversight } = await import('./oversight.svelte'); oversight.reset();
  identity.target = { server: 'https://upload.invalid', key: 'upload' };
  identity.state = { signedIn: true, account: { username: 'synthetic' }, offline: false };
  vi.stubGlobal('sessionStorage', { getItem: () => 'synthetic-token' });
  const sent = vi.fn(), open = vi.fn(), headers = new Map<string, string>();
  class UploadXHR {
    upload = { onprogress: null };
    onprogress = null;
    onerror = null;
    onabort = null;
    onload: (() => void) | null = null;
    status = 201;
    responseText = '{"blob_id":"synthetic-blob"}';
    open = open;
    setRequestHeader(name: string, value: string) { headers.set(name, value); }
    send(body: unknown) {
      // Blob uploads are opaque (null postDataBuffer) in WebKit interception.
      expect(body).toBeInstanceOf(ArrayBuffer);
      sent(Array.from(new Uint8Array(body as ArrayBuffer)));
      this.onload?.();
    }
  }
  vi.stubGlobal('XMLHttpRequest', UploadXHR);
  const upload = '00000000-0000-0000-0000-000000000001';
  expect(await identity.uploadChunk(upload, bytes, range)).toEqual({ status: 201, body: { blob_id: 'synthetic-blob' } });
  expect(sent).toHaveBeenCalledExactlyOnceWith(Array.from(bytes));
  expect(open).toHaveBeenCalledExactlyOnceWith('PUT', `https://upload.invalid/v1/tims/reduction/uploads/${upload}/bytes`);
  expect(headers.get('Content-Type')).toBe('application/octet-stream');
  expect(headers.get('Authorization')).toBe('Bearer synthetic-token');
  expect(headers.get('Content-Range')).toBe(range);
});
it('shares the web token with the embedded Images viewer on a copy, while Studio handoff remains available', async () => {
  const offlineCopy = 'offline copy as of 2026-11-17 21:49 UTC, read-only';
  vi.stubGlobal('sessionStorage', { getItem: () => 'invented-token' });
  const fetch = vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/v1/auth/handoff') ? { code: 'studio-code' } : { username: 'invented' }), {
    status: 200, headers: { 'X-UPbDB-Offline-Copy': offlineCopy },
  }));
  vi.stubGlobal('fetch', fetch);
  await identity.restore({ server: 'https://copy.invalid', key: 'copy' });
  expect(connectivity.offlineCopy).toBe(offlineCopy);
  expect(identity.frameToken('images')).toBe('invented-token');
  expect(identity.frameToken('grainatlas')).toBe('invented-token');
  expect(identity.frameToken('sessions')).toBe('invented-token');
  expect(await identity.handoff()).toBe('studio-code');
  fetch.mockImplementationOnce(async () => new Response('{}', { status: 200 }));
  await identity.get('/v1/mounts');
  expect(connectivity.offlineCopy).toBeNull();
  expect(identity.frameToken('images')).toBe('invented-token');
  identity.state = { signedIn: false, account: null, offline: false };
  expect(identity.frameToken('images')).toBeNull();
});
it('uses only the viewer token, scopes every read, preserves the caller profile and rejects stale responses', async () => {
  const { oversight } = await import('./oversight.svelte');
  vi.stubGlobal('sessionStorage', { getItem: () => 'viewer-token' });
  const fetch = vi.fn(async () => new Response(JSON.stringify({ username: 'viewer', can_view_as: true }), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  await identity.restore({ server: 'https://scope.invalid', key: 'scope' });
  oversight.select({ username: 'cedar', name: 'Cedar Analyst' });
  fetch.mockResolvedValueOnce(new Response(JSON.stringify({ username: 'cedar', can_view_as: false }), { status: 200 }));
  await identity.get('/v1/accounts/me'); expect(identity.account?.username).toBe('viewer'); expect(identity.account?.can_view_as).toBe(true);
  expect(fetch).toHaveBeenLastCalledWith('https://scope.invalid/v1/accounts/me?as=cedar', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer viewer-token' }) }));
  let finish!: (response: Response) => void;
  fetch.mockImplementationOnce(() => new Promise(resolve => finish = resolve)); const pending = identity.get('/v1/sessions?limit=500');
  oversight.select(null); finish(new Response('[]')); await expect(pending).rejects.toThrow('view changed');
});
it('revalidates per-scope ETags and clears caches and all write paths on view-as changes', async () => {
  const { oversight } = await import('./oversight.svelte'); oversight.reset();
  vi.stubGlobal('sessionStorage', { getItem: () => 'viewer-token' });
  const fetch = vi.fn<(url: string, init: { headers: Record<string, string> }) => Promise<Response>>(async () => new Response('[]', { headers: { ETag: 'invented-tag' } })); vi.stubGlobal('fetch', fetch);
  identity.target = { server: 'https://etag.invalid', key: 'etag' }; identity.state = { signedIn: true, account: { username: 'viewer' }, offline: false };
  await identity.get('/v1/samples?limit=500'); fetch.mockResolvedValueOnce(new Response(null, { status: 304 }));
  expect((await identity.get('/v1/samples?limit=500')).body).toEqual([]);
  expect(fetch.mock.calls[1][1]?.headers).toMatchObject({ 'If-None-Match': 'invented-tag' });
  oversight.select({ username: 'cedar', name: 'Cedar' });
  const before = fetch.mock.calls.length;
  await expect(identity.write('/v1/samples/demo', 'PATCH', {})).rejects.toThrow('read-only'); await expect(identity.handoff()).rejects.toThrow('read-only'); expect(fetch).toHaveBeenCalledTimes(before);
  await identity.get('/v1/samples?limit=500'); expect(fetch.mock.calls.at(-1)?.[1]?.headers).not.toHaveProperty('If-None-Match');
  oversight.reset();
});
it('keeps directory pages fresh for 60 seconds, then revalidates their ETag and cursor', async () => {
  const { RecordList } = await import('./records.svelte');
  const { oversight } = await import('./oversight.svelte'); oversight.reset();
  vi.stubGlobal('sessionStorage', { getItem: () => 'viewer-token' });
  identity.target = { server: 'https://directory.invalid', key: 'directory' };
  identity.state = { signedIn: true, account: { username: 'viewer' }, offline: false };
  const fetch = vi.fn().mockResolvedValueOnce(new Response('[{"id":"cedar"}]', {
    headers: { ETag: 'directory-tag', 'X-Next-Cursor': 'opaque/next' },
  })).mockResolvedValueOnce(new Response(null, { status: 304 }));
  vi.stubGlobal('fetch', fetch); vi.useFakeTimers();
  try {
    const list = new RecordList('/v1/accounts', false, { view_as: 'true' });
    await list.load(); await list.load();
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000); await list.load();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][0]).toBe('https://directory.invalid/v1/accounts?limit=500&view_as=true');
    expect(fetch.mock.calls[1][1].headers).toMatchObject({ 'If-None-Match': 'directory-tag', Authorization: 'Bearer viewer-token' });
    expect(list.rows).toEqual([{ id: 'cedar' }]); expect(list.cursor).toBe('opaque/next');
  } finally { vi.useRealTimers(); }
});
it('resends exactly the rejected write with the header and an unchanged body after confirmation', async () => {
  const { oversight } = await import('./oversight.svelte'); oversight.reset();
  vi.stubGlobal('sessionStorage', { getItem: () => 'viewer-token' });
  identity.target = { server: 'https://write.invalid', key: 'write' }; identity.state = { signedIn: true, account: { username: 'viewer' }, offline: false };
  const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ code: 'oversight_confirm', owner: 'Cedar', detail: 'Confirm Cedar change' }), { status: 403 })).mockResolvedValueOnce(new Response('{}'));
  vi.stubGlobal('fetch', fetch);
  const body = { description: 'Invented note' }, options = { idempotencyKey: 'synthetic-key' }; const write = identity.write('/v1/samples/demo', 'PATCH', body, options);
  await vi.waitFor(() => expect(oversight.pending?.owner).toBe('Cedar')); body.description = 'Changed after request'; options.idempotencyKey = 'changed-key'; oversight.confirm(true); await write;
  expect(fetch.mock.calls.map(([path]) => path)).toEqual(['https://write.invalid/v1/samples/demo', 'https://write.invalid/v1/samples/demo']);
  expect(fetch.mock.calls.map(([, init]) => init.body)).toEqual([JSON.stringify({ description: 'Invented note' }), JSON.stringify({ description: 'Invented note' })]);
  expect(fetch.mock.calls[0][1].headers).not.toHaveProperty('X-UPbDB-Oversight'); expect(fetch.mock.calls[1][1].headers['X-UPbDB-Oversight']).toBe('on-behalf');
  expect(fetch.mock.calls.map(([, init]) => init.headers['Idempotency-Key'])).toEqual(['synthetic-key', 'synthetic-key']);
});
it('allows a progressing transfer longer than 30 seconds and reports non-JSON excerpts', async () => {
  const { oversight } = await import('./oversight.svelte'); oversight.reset();
  identity.target = { server: 'https://progress.invalid', key: 'progress' };
  vi.stubGlobal('sessionStorage', { getItem: () => 'viewer-token' });
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(new ReadableStream<Uint8Array>({ start(controller) { stream = controller; } }));
  const fetch = vi.fn().mockResolvedValueOnce(response).mockResolvedValueOnce(new Response('<html>Invented gateway error</html>', { status: 502 }));
  vi.stubGlobal('fetch', fetch); vi.useFakeTimers();
  try {
    const read = identity.get('/v1/sessions?limit=500');
    await vi.advanceTimersByTimeAsync(0);
    const encoder = new TextEncoder(); stream.enqueue(encoder.encode('['));
    await vi.advanceTimersByTimeAsync(20_000); stream.enqueue(encoder.encode('{"id":"invented"}'));
    await vi.advanceTimersByTimeAsync(20_000); stream.enqueue(encoder.encode(']')); stream.close();
    expect((await read).body).toEqual([{ id: 'invented' }]);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(false);
    await expect(identity.get('/v1/mounts')).rejects.toThrow('Server returned 502: <html>Invented gateway error</html>');
  } finally { vi.useRealTimers(); }
});
it.each([404, 405, 503, 200])('preserves HTTP %i on non-JSON read errors', async status => {
  const { ApiReadError } = await import('./server-error');
  identity.target = { server: 'https://legacy.invalid', key: 'legacy' };
  vi.stubGlobal('sessionStorage', { getItem: () => 'invented-token' });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Invented legacy reply</html>', { status })));
  const failure = await identity.get('/v1/fractions?limit=500&mount=synthetic').catch(error => error);
  expect(failure).toBeInstanceOf(ApiReadError);
  expect(failure).toMatchObject({ status, body: null, message: `Server returned ${status}: <html>Invented legacy reply</html>` });
});
it('sends optional idempotency headers, validates before fetching, and preserves structured write errors and Retry-After', async () => {
  const { oversight, WriteError } = await import('./oversight.svelte'); oversight.reset();
  identity.target = { server: 'https://synthetic.invalid', key: 'synthetic' };
  identity.state = { signedIn: true, account: { username: 'synthetic' }, offline: false };
  vi.stubGlobal('sessionStorage', { getItem: () => 'synthetic-token' });
  const fetch = vi.fn().mockResolvedValueOnce(new Response('{}')).mockResolvedValueOnce(new Response('{}')).mockResolvedValueOnce(new Response(JSON.stringify({ code: 'idempotency_in_progress', detail: 'Synthetic write still running.' }), { status: 409, headers: { 'Retry-After': '2' } }));
  vi.stubGlobal('fetch', fetch);
  await identity.write('/v1/fractions/f', 'PATCH', { notes: 'Synthetic' });
  await identity.write('/v1/fractions/f', 'PATCH', {}, { idempotencyKey: 'synthetic-key' });
  expect(fetch.mock.calls[0][1].headers).not.toHaveProperty('Idempotency-Key'); expect(fetch.mock.calls[1][1].headers['Idempotency-Key']).toBe('synthetic-key');
  for (const key of ['', 'a b', 'a\t', 'a\n', 'é', 'x'.repeat(256)]) await expect(identity.write('/v1/fractions/f', 'PATCH', {}, { idempotencyKey: key })).rejects.toThrow('Idempotency-Key');
  expect(fetch).toHaveBeenCalledTimes(2);
  const error = await identity.write('/v1/fractions/f', 'PATCH', {}, { idempotencyKey: 'synthetic-key' }).catch(e => e);
  expect(error).toBeInstanceOf(WriteError); expect(error).toMatchObject({ status: 409, code: 'idempotency_in_progress', detail: 'Synthetic write still running.', retryAfter: '2' });
});

it('announces a fresh authentication when the same signed-in account renews its token', async () => {
  const { oversight } = await import('./oversight.svelte'); oversight.reset();
  vi.stubGlobal('sessionStorage', { getItem: () => 'old-invented-token', setItem: vi.fn() });
  identity.target = { server: 'https://renew.invalid', key: 'renew' };
  identity.state = { signedIn: true, account: { id: 'invented', username: 'invented' }, offline: false };
  const fetch = vi.fn(async () => new Response(JSON.stringify({ token: 'new-invented-token', account: { id: 'invented', username: 'invented' } }), { status: 200 })); vi.stubGlobal('fetch', fetch);
  const before = identity.authentication;
  expect(await identity.login('invented', 'invented-password')).toBe(true);
  expect(identity.authentication).toBe(before + 1);
});

it('conditionally revalidates Review dependencies and accepts a new content revision at the same image version', async () => {
  const { oversight } = await import('./oversight.svelte'); oversight.reset();
  vi.stubGlobal('sessionStorage', { getItem: () => 'synthetic-review-token' });
  identity.target = { server: 'https://review-revalidation.invalid', key: 'review-revalidation' };
  identity.state = { signedIn: true, account: { username: 'synthetic' }, offline: false };
  let revision = 41;
  const fixtures: Record<string, () => unknown> = {
    '/v1/sessions/synthetic/results?run=chosen': () => ({ rows: Array.from({ length: 5000 }, (_, i) => ({ acquisition_id: `synthetic-${i}` })) }),
    '/v1/sessions/synthetic/reductions': () => [],
    '/v1/sessions/synthetic': () => ({ id: 'synthetic' }),
    '/v1/mounts/synthetic': () => ({ id: 'synthetic', grain_count: 5000 }),
    '/v1/mounts/synthetic/atlas': () => ({ current: { project_id: 'synthetic', version: 4 } }),
    '/v1/atlas/projects/synthetic': () => ({ mount_id: 'synthetic', revision, atlas_version: 4 }),
    '/v1/mounts/synthetic/elements': () => ({ revision, grains: [{ id: 'synthetic', polygon_um: [[revision, 0], [1, 1], [2, 0]] }], spots: [{ id: 'synthetic', grain_id: `synthetic-${revision}` }] }),
  };
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const path = url.replace(identity.target!.server, '');
    const tag = path.includes('/elements') || path.includes('/projects/') ? `synthetic-content-${revision}` : 'synthetic-stable';
    if (new Headers(init.headers).get('If-None-Match') === tag) return new Response(null, { status: 304 });
    return Response.json(fixtures[path](), { headers: { ETag: tag } });
  });
  vi.stubGlobal('fetch', fetch);
  const paths = Object.keys(fixtures);
  const first = await Promise.all(paths.map(path => identity.get(path)));
  const unchanged = await Promise.all(paths.map(path => identity.get(path)));
  expect(unchanged).toEqual(first);
  expect(fetch.mock.calls.slice(paths.length).every(([, init]) => new Headers(init.headers).has('If-None-Match'))).toBe(true);
  revision = 42;
  const changed = await Promise.all(paths.map(path => identity.get(path)));
  expect(changed[5].body).toEqual({ mount_id: 'synthetic', revision: 42, atlas_version: 4 });
  expect(changed[6].body).toMatchObject({ revision: 42, spots: [{ grain_id: 'synthetic-42' }] });
  expect(changed[0].body).toBe(first[0].body);
  expect(fetch).toHaveBeenCalledTimes(paths.length * 3);
});
it('revalidates bounded read-only POSTs per selection and supports View as without a write', async () => {
  const { oversight } = await import('./oversight.svelte');
  vi.stubGlobal('sessionStorage', { getItem: () => 'invented-read-token' });
  const fetch = vi.fn(async () => new Response(JSON.stringify({username:'reader'}),{status:200}));vi.stubGlobal('fetch',fetch);
  await identity.restore({server:'https://read-post.invalid',key:'read-post'});
  const path='/v1/tims/reduction/date-revisions/details';
  fetch.mockResolvedValueOnce(new Response('{"items":[{"id":"a"}]}',{status:200,headers:{ETag:'"a"'}}));
  expect((await identity.readPost<{items:unknown[]}>(path,{ids:['a']})).body.items).toHaveLength(1);
  fetch.mockResolvedValueOnce(new Response(null,{status:304}));
  expect((await identity.readPost<{items:unknown[]}>(path,{ids:['a']})).body.items).toHaveLength(1);
  expect(fetch).toHaveBeenLastCalledWith('https://read-post.invalid'+path,expect.objectContaining({method:'POST',headers:expect.objectContaining({'If-None-Match':'"a"'})}));
  oversight.select({username:'cedar',name:'Cedar'});
  fetch.mockResolvedValueOnce(new Response('{"items":[]}',{status:200}));await identity.readPost(path,{ids:['b']});
  expect(fetch).toHaveBeenLastCalledWith('https://read-post.invalid'+path+'?as=cedar',expect.objectContaining({method:'POST',body:'{"ids":["b"]}'}));
  await expect(identity.readPost('/v1/fractions' as typeof path,{ids:['b']})).rejects.toThrow('Invalid bulk');
  oversight.select(null);
});

it('revalidates every common-Pb page and lazy detail, retains offline snapshots, isolates account/server and clears on sign-out', async () => {
  const {oversight}=await import('./oversight.svelte');oversight.reset();
  const {compositionPage,compositionDetail}=await import('./common-pb-api');
  let token:string|null='invented-account-a';
  vi.stubGlobal('sessionStorage',{getItem:()=>token,removeItem:()=>{token=null;},setItem:(_k:string,v:string)=>{token=v;}});
  identity.target={server:'https://pb-cache.invalid',key:'pb-cache'};identity.state={signedIn:true,account:{id:'a',username:'a'},offline:false};
  const paths:string[]=[];
  const fetch=vi.fn(async(url:string,init:RequestInit)=>{paths.push(url);const headers=new Headers(init.headers);if(headers.has('If-None-Match'))return new Response(null,{status:304});const detail=url.endsWith('/invented-r');return Response.json(detail?{revision_id:'invented-r',history:[{revision_id:'earlier'}]}:[{revision_id:url.includes('after=')?'invented-next':'invented-r'}],{headers:{ETag:detail?'detail-tag':url.includes('after=')?'next-tag':'first-tag',...(!detail&&!url.includes('after=')?{'X-Next-Cursor':'next'}:{})}});});
  vi.stubGlobal('fetch',fetch);
  const first=await compositionPage('invented-s');expect(fetch).toHaveBeenCalledTimes(1);expect(paths.some(p=>p.endsWith('/invented-r'))).toBe(false);
  await compositionPage('invented-s',first.next!);await compositionDetail('invented-r');
  expect((await compositionPage('invented-s')).next).toBe('next');await compositionPage('invented-s','next');await compositionDetail('invented-r');
  expect(fetch.mock.calls.slice(3).map(([,init])=>new Headers(init.headers).get('If-None-Match'))).toEqual(['first-tag','next-tag','detail-tag']);
  fetch.mockRejectedValueOnce(new Error('Synthetic offline'));expect((await compositionPage('invented-s')).cached).toBe(true);
  fetch.mockResolvedValueOnce(new Response('Synthetic gateway unavailable',{status:503}));expect((await compositionDetail('invented-r')).cached).toBe(true);
  token='invented-account-b';identity.state={signedIn:true,account:{id:'b',username:'b'},offline:false};
  await compositionPage('invented-s');expect(new Headers(fetch.mock.calls.at(-1)![1].headers).has('If-None-Match')).toBe(false);
  identity.target={server:'https://another-pb-cache.invalid',key:'another-pb-cache'};await compositionPage('invented-s');expect(new Headers(fetch.mock.calls.at(-1)![1].headers).has('If-None-Match')).toBe(false);
  await identity.logout();token='invented-account-b';identity.state={signedIn:true,account:{id:'b',username:'b'},offline:false};await compositionPage('invented-s');expect(new Headers(fetch.mock.calls.at(-1)![1].headers).has('If-None-Match')).toBe(false);
});

it('shares run provenance for 60 seconds, revalidates its ETag and clears it on sign-out',async()=>{
 const {commonPbRun,clearCommonPbRunCache}=await import('./common-pb-api');clearCommonPbRunCache();
 const {oversight}=await import('./oversight.svelte');oversight.reset();
 let token:string|null='invented-run-account';
 vi.stubGlobal('sessionStorage',{getItem:()=>token,removeItem:()=>{token=null;}});
 identity.target={server:'https://pb-run-cache.invalid',key:'pb-run-cache'};identity.state={signedIn:true,account:{id:'invented-run-account',username:'invented-run-account'},offline:false};
 const fetch=vi.fn(async(_url:string,init:RequestInit)=>new Headers(init.headers).has('If-None-Match')?new Response(null,{status:304}):Response.json({parameter_document:{decision:{common_pb_method:'207'}}},{headers:{ETag:'invented-run-etag'}}));
 vi.stubGlobal('fetch',fetch);
 await commonPbRun('invented-web-run');await commonPbRun('invented-web-run');expect(fetch).toHaveBeenCalledTimes(1);
 await commonPbRun('invented-web-run',true);expect(fetch).toHaveBeenCalledTimes(2);
 expect(new Headers(fetch.mock.calls[1][1].headers).get('If-None-Match')).toBe('invented-run-etag');
 fetch.mockRejectedValueOnce(new Error('Synthetic offline'));expect((await commonPbRun('invented-web-run',true)).cached).toBe(true);
 await identity.logout();token='invented-run-account';identity.state={signedIn:true,account:{id:'invented-run-account',username:'invented-run-account'},offline:false};
 await commonPbRun('invented-web-run');expect(new Headers(fetch.mock.calls.at(-1)![1].headers).has('If-None-Match')).toBe(false);
});

it('revalidates sample search by private ETag, keeps cursor on 304, scopes view-as and aborts without reporting an outage', async () => {
  const { oversight } = await import('./oversight.svelte'); oversight.reset();
  vi.stubGlobal('sessionStorage', { getItem: () => 'invented-discovery-token' });
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response('[]', { status:200, headers:{ETag:'"samples-v1"','X-Next-Cursor':'opaque'} }));
  vi.stubGlobal('fetch', fetch);
  identity.target={server:'https://discovery.invalid',key:'discovery'};
  identity.state={signedIn:true,account:{username:'viewer',can_view_as:true},offline:false};
  const path='/v1/samples/search?q=cedar&limit=100';
  expect((await identity.get(path)).nextCursor).toBe('opaque');
  fetch.mockResolvedValueOnce(new Response(null,{status:304}));
  expect((await identity.get(path)).nextCursor).toBe('opaque');
  expect(fetch.mock.calls[1][1]).toMatchObject({headers:{'If-None-Match':'"samples-v1"',Authorization:'Bearer invented-discovery-token'}});
  oversight.select({username:'cedar',name:'Cedar'});
  await identity.get(path);
  expect(String(fetch.mock.calls[2][0])).toContain('as=cedar');
  expect(fetch.mock.calls[2][1]?.headers).not.toHaveProperty('If-None-Match');
  oversight.reset(); connectivity.reset();
  const controller=new AbortController();
  fetch.mockImplementationOnce((_url,init)=>new Promise<Response>((_resolve,reject)=>{init.signal?.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')));}));
  const pending=identity.get(path,{signal:controller.signal});controller.abort();
  await expect(pending).rejects.toThrow();expect(connectivity.state).toBe('unknown');
});
