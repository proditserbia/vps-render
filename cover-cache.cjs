'use strict';
const { createHash, randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { setTimeout: sleep } = require('node:timers/promises');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const { RenderInternals } = require('@remotion/renderer');
const { bucket } = require('./src/dooh-storage.json');
const { profile, optimize } = require('./cover-optimize.cjs');
const limit = 100 * 1024 * 1024;
const supported = new Set([
  'emp-v1',
  'us-dooh-la-test-v1',
  'us-dooh-ny-test-v1',
  'us-dooh-mega-test-v1',
]);

function isUpload(url) {
  return (
    url.origin === 'https://firebasestorage.googleapis.com' &&
    !url.username &&
    !url.password &&
    url.pathname.startsWith('/v0/b/' + bucket + '/o/') &&
    decodeURIComponent(url.pathname.split('/o/')[1]).startsWith('assets/dooh/')
  );
}

// Read the cropped YouTube lettering area once per EMP image, before any
// text protection is drawn. Do not decode high-resolution photos per frame.
async function empLogoTone(file, { x, y, zoom }, vertical) {
  const {data,info} = await require('sharp')(file)
    .autoOrient().resize(384,384,{fit:'inside',withoutEnlargement:true})
    .ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const {width:w,height:h} = info;
  const [vw,vh,left,top,right,bottom] = vertical
    ? [1080,1920,253,379,500,457] : [1920,1080,1440,185,1720,273];
  const scale = Math.max(vw/w,vh/h)*zoom;
  let dark = 0, bright = 0, total = 0;
  for (let j=0;j<10;j++) for (let i=0;i<24;i++) {
    const u=left+(right-left)*(i+.5)/24, v=top+(bottom-top)*(j+.5)/10;
    const sx=Math.min(w-1,Math.max(0,Math.floor(w*x+(u-x*vw)/scale)));
    const sy=Math.min(h-1,Math.max(0,Math.floor(h*y+(v-y*vh)/scale)));
    const k=4*(sy*w+sx);
    if (data[k+3]<192) continue;
    const luma=.2126*data[k]+.7152*data[k+1]+.0722*data[k+2];
    if (luma<115) dark++;
    if (luma>155) bright++;
    total++;
  }
  if (total<120) return undefined;
  // Keep the chosen theme for midtones. A mixed background needs the
  // protective dark backing and white lettering when hair crosses the logo.
  if (dark/total>=.35) return 'white';
  return bright/total>=.65 ? 'black' : undefined;
}

async function validate(file, signal) {
  const handle = await fsp.open(file);
  const head = Buffer.alloc(32);
  try {
    await handle.read(head);
  } finally {
    await handle.close();
  }
  const hex = head.toString('hex');
  const type = hex.startsWith('ffd8ff')
    ? 'jpeg'
    : hex.startsWith('89504e470d0a1a0a')
      ? 'png'
      : hex.startsWith('47494638')
        ? 'gif'
        : head.toString('ascii', 8, 12) === 'WEBP'
          ? 'webp'
          : head.toString('ascii', 4, 12).match(/^ftypavi[fs]$/)
            ? 'avif'
            : hex.startsWith('424d')
              ? 'bmp'
              : null;
  if (!type) throw Error('Invalid or unsupported image header');
  // The bundled Remotion binary lacks the WebP/BMP decoders and MOV demuxer.
  const external = ['webp', 'bmp', 'avif'].includes(type);
  const binary = external
    ? 'ffmpeg'
    : RenderInternals.getExecutablePath({
        type: 'ffmpeg',
        indent: false,
        logLevel: 'error',
        binariesDirectory: null,
      });
  try {
    await exec(
      binary,
      [
        '-v',
        'error',
        '-xerror',
        '-protocol_whitelist',
        'file',
        '-threads',
        '1',
        '-f',
        type === 'avif' ? 'mov' : 'image2pipe',
        ...(type === 'avif' ? [] : ['-c:v', type === 'jpeg' ? 'mjpeg' : type]),
        '-i',
        file,
        '-map',
        '0:v:0',
        '-frames:v',
        '1',
        '-threads',
        '1',
        '-c:v',
        'rawvideo',
        '-f',
        'null',
        '-',
      ],
      { signal, timeout: 30000, windowsHide: true },
    );
  } catch (e) {
    signal.throwIfAborted();
    throw Error(
      e.code === 'ENOENT'
        ? 'Missing ffmpeg for ' + type
        : 'Image validation failed (' +
            type +
            '): ' +
            String(e.stderr || e.message)
              .split('\n')[0]
              .slice(0, 180),
    );
  }
  return 'image/' + type;
}

async function download(url, file, signal, report) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    signal.throwIfAborted();
    let permanent = false;
    try {
      const timeout = AbortSignal.timeout(45000);
      const response = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.any([signal, timeout]),
      });
      if (response.status !== 200 || Number(response.headers.get('content-length')) > limit) {
        await response.body?.cancel();
        permanent = ![408, 429].includes(response.status) && response.status < 500;
        throw Error(response.status === 200 ? 'Image exceeds 100 MiB' : 'HTTP ' + response.status);
      }
      let bytes = 0;
      await pipeline(
        response.body,
        async function* (chunks) {
          for await (const chunk of chunks) {
            bytes += chunk.length;
            if (bytes > limit) {
              permanent = true;
              throw Error('Image exceeds 100 MiB');
            }
            yield chunk;
          }
        },
        fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }),
        { signal },
      );
      const type = await validate(file, signal);
      return { file, type, bytes };
    } catch (error) {
      await fsp.rm(file, { force: true });
      signal.throwIfAborted();
      const reason = String(error.cause?.code || error.message)
        .replace(/https?:\/\/\S+/g, '[url]')
        .slice(0, 240);
      report({ event: 'preflight-error', attempt, reason });
      if (permanent || attempt === 3) throw Error(reason);
      await sleep(400 * attempt, null, { signal });
    }
  }
}

// Share downloads between workers. An aborted job releases only its own lease.
function createCoverCache({
  dir = path.join(__dirname, 'var', 'cover-cache'),
  allow = isUpload,
  ttl = 30 * 60 * 1000,
  maxBytes = 1024 * 1024 * 1024,
} = {}) {
  const entries = new Map();
  const prefix = process.pid + '-' + randomUUID() + '-';
  async function sweep() {
    const now = Date.now();
    let total = 0;
    const idle = [];
    for (const [key, e] of entries) {
      total += e.size;
      if (!e.refs) idle.push([key, e]);
    }
    for (const [key, e] of idle.sort((a, b) => a[1].last - b[1].last)) {
      if (e.refs || entries.get(key) !== e) continue;
      if (now - e.last < ttl && total <= maxBytes) break;
      entries.delete(key);
      total -= e.size;
      await fsp.rm(e.file, { force: true });
    }
    // Remove orphaned files from previous processes, never those of a live worker.
    for (const name of await fsp.readdir(dir).catch((e) => {
      if (e.code === 'ENOENT') return [];
      throw e;
    })) {
      const match = /^(\d+)-[a-f0-9-]{36}-[a-f0-9-]{36}\.cover$/.exec(name);
      if (!match || name.startsWith(prefix)) continue;
      try {
        process.kill(Number(match[1]), 0);
        continue;
      } catch (e) {
        if (e.code !== 'ESRCH') continue;
      }
      await fsp.rm(path.join(dir, name), { force: true });
    }
  }
  const cleanup = () => sweep().catch((e) => console.error('[cover-cache] cleanup', e.code));
  const timer = setInterval(cleanup, 60000);
  timer.unref();
  async function prepare(composition, input, signal, log) {
    const variant = input.outputVariant || '';
    const noop = { props: input, release() {} };
    if (!supported.has(composition) || (composition === 'emp-v1' && variant.startsWith('banner')))
      return noop;
    const props = structuredClone(input);
    const routes = new Map(),
      leases = new Map();
    let server;
    function release() {
      if (server) {
        server.close();
        server.closeAllConnections();
        server = null;
      }
      for (const [key, e] of leases) {
        e.last = Date.now();
        if (--e.refs === 0 && !e.size && !e.skipped) {
          if (entries.get(key) === e) entries.delete(key);
          e.controller.abort();
          void e.promise.then(() => fsp.rm(e.file, { force: true })).catch(() => {});
        }
      }
      leases.clear();
      void cleanup();
    }
    async function acquire(key, build) {
      signal.throwIfAborted();
      let e = entries.get(key);
      const hit = !!e;
      if (!e) {
        const file = path.join(dir, prefix + randomUUID() + '.cover');
        const controller = new AbortController();
        e = { refs: 0, size: 0, file, controller };
        entries.set(key, e);
        e.promise = build(file, controller.signal)
          .then((result) => {
            if (!result) {
              e.skipped = true;
              if (entries.get(key) === e) entries.delete(key);
              return null;
            }
            e.size = result.bytes;
            return result;
          })
          .catch((err) => {
            if (entries.get(key) === e) entries.delete(key);
            throw err;
          });
      }
      if (leases.get(key) !== e) {
        leases.set(key, e);
        e.refs++;
      }
      let abort;
      try {
        const result = await Promise.race([
          e.promise,
          new Promise((_, reject) => {
            abort = () => reject(signal.reason);
            signal.addEventListener('abort', abort, { once: true });
          }),
        ]);
        return { result, hit };
      } finally {
        signal.removeEventListener('abort', abort);
      }
    }
    async function stage(slot, label) {
      const field = typeof slot?.value === 'string' ? 'value' : 'uri';
      const raw = slot?.[field];
      if (typeof raw !== 'string' || !/^https?:/i.test(raw)) return;
      const url = new URL(raw);
      if (!allow(url)) throw Error('Unapproved cover source: ' + label);
      const key = createHash('sha256').update(raw).digest('hex');
      const asset = key.slice(0, 16);
      const report = (data) => log.info('[cover-cache]', JSON.stringify({ label, asset, ...data }));
      signal.throwIfAborted();
      try {
        const { result, hit } = await acquire(key, (file, sig) => download(url, file, sig, report));
        report({ event: hit ? 'reuse' : 'validated', bytes: result.bytes, type: result.type });
        const route = '/' + randomUUID() + '/' + label + '-' + asset;
        let served = result;
        const settings = profile(composition, props, slot, label);
        if (settings) {
          const derivedKey = key + JSON.stringify(settings);
          try {
            const derived = await acquire(derivedKey, (file, sig) =>
              optimize(result, file, settings, sig),
            );
            if (derived.result) {
              served = derived.result;
              report({
                event: derived.hit ? 'optimized-reuse' : 'optimized',
                original: served.geometry.slice(0, 2),
                size: [served.width, served.height],
                zoom: settings.zoom,
              });
            }
          } catch (error) {
            signal.throwIfAborted();
            report({ event: 'optimization-fallback', reason: error.code || error.name });
          }
        }
        if (composition === 'emp-v1' && settings) {
          try {
            const tone = await empLogoTone(result.file, settings, variant.startsWith('social'));
            if (tone) slot._empLogo = tone;
          } catch {
            signal.throwIfAborted();
            report({event:'logo-contrast-fallback'});
          }
        }
        routes.set(route, served);
        const geometry = served.geometry ? '#region=' + served.geometry.join(',') : '';
        slot[field] = 'http://127.0.0.1:' + server.address().port + route + geometry;
      } catch (err) {
        signal.throwIfAborted();
        throw Error('Cover ' + label + ' [' + asset + ']: ' + err.message);
      }
    }
    try {
      await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
      // Each job has its own private, unguessable, read-only routes.
      server = createServer((req, res) => {
        const item = routes.get(req.url);
        if (!item || !['GET', 'HEAD'].includes(req.method)) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, {
          'Content-Type': item.type,
          'Content-Length': item.bytes,
          'Cache-Control': 'private, max-age=3600, immutable',
          'Access-Control-Allow-Origin': '*',
          'X-Content-Type-Options': 'nosniff',
        });
        if (req.method === 'HEAD') res.end();
        else pipeline(fs.createReadStream(item.file), res).catch(() => res.destroy());
      });
      await new Promise((resolve, reject) =>
        server.once('error', reject).listen(0, '127.0.0.1', resolve),
      );
      if (composition === 'emp-v1' && variant.startsWith('social-') && props.featuredArtistImageSocial) {
        await stage(props.featuredArtistImageSocial, 'featuredArtistImageSocial');
      } else if (Array.isArray(props.coverArt?.value) && props.coverArt.value.length) {
        if (props.coverArt.value.length > 6) throw Error('Too many covers');
        for (const [i, c] of props.coverArt.value.entries()) {
          if ((variant === 'static' || variant === 'static-insitu') && i > 0 && c.startMs > 1000)
            continue;
          if (variant.endsWith('-10') && c.startMs >= 10010) continue;
          await stage(c, 'cover-' + (i + 1));
        }
      } else await stage(props.featuredArtistImage, 'featuredArtistImage');
      signal.throwIfAborted();
      return { props, release };
    } catch (err) {
      release();
      throw err;
    }
  }
  return { prepare, sweep, stop: () => clearInterval(timer) };
}
module.exports = { createCoverCache };
