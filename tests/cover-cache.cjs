const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { createCoverCache } = require('../cover-cache.cjs');
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
test('cover preflight and cache', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-covers-'));
  const counts = {},
    logs = [];
  const split = await require('sharp')({
    create: {width:640,height:360,channels:3,background:'#FFFFFF'},
  }).composite([{input:{create:{width:320,height:360,channels:3,background:'#101010'}},left:0,top:0}]).png().toBuffer();
  const source = http.createServer((req, res) => {
    if (req.url.startsWith('/split')) return res.end(split);
    const name = req.url.split('?')[0];
    counts[name] = (counts[name] || 0) + 1;
    if (name === '/missing') {
      res.writeHead(404);
      return res.end();
    }
    if (name === '/redirect') {
      res.writeHead(302, { location: '/redirect-target' });
      return res.end();
    }
    if (name === '/large') {
      res.writeHead(200, { 'Content-Length': 110000000 });
      return res.end();
    }
    if (name === '/bad') return res.end(png.subarray(0, 18));
    if (name === '/busy' && counts[name] < 3) {
      res.writeHead(503);
      return res.end();
    }
    if (name === '/wait') return setTimeout(() => res.end(png), 300);
    res.end(png);
  });
  await new Promise((r) => source.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + source.address().port;
  const cache = createCoverCache({ dir, allow: (url) => url.origin === base, ttl: 10000 });
  const ctrl = new AbortController();
  const log = { info: (...a) => logs.push(a.join(' ')) };
  const input = (name) => ({
    featuredArtistImage: { type: 'image', uri: base + '/' + name + '?token=SECRET' },
    outputVariant: 'flat',
  });
  const run = (name, signal = ctrl.signal) =>
    cache.prepare('us-dooh-ny-test-v1', input(name), signal, log);
  const check = async (job) => {
    const res = await fetch(job.props.featuredArtistImage.uri);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), png);
  };
  t.after(async () => {
    cache.stop();
    source.close();
    source.closeAllConnections();
    await fs.rm(dir, { recursive: true, force: true });
  });
  await t.test('4 workers share one transfer, leased files stay readable', async () => {
    const jobs = await Promise.all(Array.from({ length: 4 }, () => run('ok')));
    try {
      assert.equal(counts['/ok'], 1);
      jobs[0].release();
      await cache.sweep();
      await check(jobs[1]);
      assert.equal(
        (await fetch(new URL('/unknown', jobs[1].props.featuredArtistImage.uri))).status,
        404,
      );
    } finally {
      jobs.forEach((j) => j.release());
    }
    const hit = await run('ok');
    hit.release();
    assert.equal(counts['/ok'], 1);
  });
  await t.test('recover after two HTTP 503s', async () => {
    const j = await run('busy');
    try {
      assert.equal(counts['/busy'], 3);
      await check(j);
    } finally {
      j.release();
    }
  });
  await t.test('abort one lease during a shared transfer', async () => {
    const c = new AbortController();
    const a = run('wait', c.signal),
      b = run('wait');
    setTimeout(() => c.abort(), 100);
    await assert.rejects(a, /abort/i);
    const j = await b;
    try {
      await check(j);
      assert.equal(counts['/wait'], 1);
    } finally {
      j.release();
    }
  });
  await t.test('reject corrupt, oversized, missing and redirected responses', async () => {
    await assert.rejects(run('bad'), /validation failed/);
    await assert.rejects(run('large'), /100 MiB/);
    await assert.rejects(run('missing'), /404/);
    await assert.rejects(run('redirect'), /Cover/);
    assert.equal(counts['/redirect-target'], undefined);
    assert.equal(counts['/missing'], 1);
    assert.equal(counts['/bad'], 3);
    assert.ok(!logs.join('').includes('SECRET'));
  });
  await t.test('banner bypass, six covers, source props preserved', async () => {
    const inputProps = { ...input('missing'), outputVariant: 'banner' };
    const j = await cache.prepare('emp-v1', inputProps, ctrl.signal, log);
    assert.equal(j.props, inputProps);
    const multi = {
      ...input('missing'),
      coverArt: {
        type: 'images',
        value: Array.from({ length: 6 }, (_, i) => ({
          uri: base + '/ok?token=SECRET',
          startMs: i * 1500,
        })),
      },
    };
    const copy = structuredClone(multi);
    const staged = await cache.prepare('us-dooh-mega-test-v1', multi, ctrl.signal, log);
    try {
      assert.deepEqual(multi, copy);
      for (const c of staged.props.coverArt.value) assert.ok(c.uri.includes('cover-'));
      assert.equal(counts['/ok'], 1);
    } finally {
      staged.release();
    }
  });
  await t.test('default origin restricted to project; expiry and size eviction', async () => {
    for (const opts of [{ ttl: 0 }, { maxBytes: 1 }]) {
      const small = createCoverCache({ dir, ...opts, allow: (u) => u.origin === base });
      const j = await small.prepare('emp-v1', input('evict'), ctrl.signal, log);
      await small.sweep();
      await check(j);
      j.release();
      small.stop();
      await new Promise((r) => setTimeout(r, 100));
      assert.equal((await fs.readdir(dir)).length, 3);
    }
    const restricted = createCoverCache({ dir });
    try {
      await assert.rejects(restricted.prepare('emp-v1', input('ok'), ctrl.signal, log), /Unapproved/);
    } finally {
      restricted.stop();
    }
  });
  await t.test('EMP logo samples the crop, respects social overrides and skips DOOH', async () => {
    const photo = {...input('split').featuredArtistImage};
    const run = async (id,props) => {
      const job=await cache.prepare(id,props,ctrl.signal,log);
      try { return job.props; } finally { job.release(); }
    };
    const base = {outputVariant:'landscape-15', featuredArtistImage:photo};
    assert.equal((await run('emp-v1',base)).featuredArtistImage._empLogo,'black');
    const social = await run('emp-v1',{...base,outputVariant:'social-10',
      featuredArtistImageSocial:{...photo,crops:{social:{x:0}}}});
    assert.equal(social.featuredArtistImageSocial._empLogo,'white');
    const multi=await run('emp-v1',{...base,coverArt:{type:'images',value:[
      {...photo,startMs:0,crop:{x:0,zoom:3}},{...photo,startMs:2000,crop:{x:1,zoom:3}},
    ]}});
    assert.deepEqual(multi.coverArt.value.map(c=>c._empLogo),['white','black']);
    assert.equal((await run('us-dooh-la-test-v1',{...base,outputVariant:'motion'})).featuredArtistImage._empLogo,undefined);
    assert.equal(photo._empLogo,undefined);
  });
});
