'use strict';
const sharp = require('sharp');
const fs = require('node:fs/promises');

// Keep peak native memory bounded even when four workers start together.
let tail = Promise.resolve();
function profile(composition, props, slot, label) {
  const variant = props.outputVariant || '';
  const emp = composition === 'emp-v1';
  const social = variant.startsWith('social');
  const aspect = social ? 'social' : 'landscape';
  const base = props.featuredArtistImage;
  const fromSlot = (img) => (emp ? img?.crops?.[aspect] : undefined) ?? img?.crop;
  // resolveDoohProps materializes default coordinates for every DOOH cover.
  const crop = label.startsWith('cover-')
    ? (slot.crop ?? (emp ? fromSlot(base) : undefined))
    : fromSlot(slot);
  const { x = 0.5, y = 1 / 3, zoom = 1 } = crop ?? {};
  if (![x, y, zoom].every(Number.isFinite) || x < 0 || x > 1 || y < 0 || y > 1 || zoom < 1 || zoom > 4)
    return null;
  // [narrowest, widest] covers both the opening and the no-PMV video plane.
  // Budget is in physical pixels, with headroom for moving projections.
  if (emp) return { x, y, zoom, ratios: [social ? 9 / 16 : 16 / 9], budget: social ? 2160 : 3840 };
  if (composition === 'us-dooh-la-test-v1') {
    if (variant.startsWith('static')) return { x, y, zoom, ratios: [1360 / 894], budget: 2720 };
    return { x, y, zoom, ratios: [1360 / 894, 16 / 9], budget: 4096 };
  }
  // A panel is a window into the SAME 8248-pixel central surface as the flat.
  return { x, y, zoom, ratios: [16 / 9], budget: social || variant === 'insitu' ? 4096 : 8704 };
}
function plan(width, height, { x, y, zoom, ratios, budget }) {
  if (width * height < 12000000) return null;
  const aspect = width / height;
  // Both object-position and transform-origin use the same normalized focal
  // point. A viewport of fraction f therefore begins at (1-f)*focal.
  const fx = Math.min(1, Math.max(...ratios) / aspect) / zoom;
  const fy = Math.min(1, aspect / Math.min(...ratios)) / zoom;
  const left = Math.max(0, Math.floor(width * x * (1 - fx)) - 16);
  const top = Math.max(0, Math.floor(height * y * (1 - fy)) - 16);
  const right = Math.min(width, Math.ceil(width * (x * (1 - fx) + fx)) + 16);
  const bottom = Math.min(height, Math.ceil(height * (y * (1 - fy) + fy)) + 16);
  const region = { left, top, width: right - left, height: bottom - top };
  // Avoid a second resampling pass for marginal reductions.
  const scale = width * fx <= budget * 1.08 ? 1 : budget / (width * fx);
  const w = Math.min(region.width, Math.ceil(region.width * scale));
  const h = Math.min(region.height, Math.ceil(region.height * scale));
  if (w * h > width * height * 0.9) return null;
  return { region, w, h, geometry: [width, height, left, top, region.width, region.height] };
}
async function optimize(source, file, settings, signal) {
  if (!settings || !['image/jpeg', 'image/png', 'image/webp'].includes(source.type)) return null;
  const task = tail.then(async () => {
    signal.throwIfAborted();
    const image = sharp(source.file, { sequentialRead: true, failOn: 'error' });
    const meta = await image.metadata();
    if (meta.pages > 1 || meta.depth !== 'uchar' || !['srgb', 'b-w'].includes(meta.space)) return null;
    const rotate = meta.orientation >= 5;
    const p = plan(rotate ? meta.height : meta.width, rotate ? meta.width : meta.height, settings);
    if (!p) return null;
    const { region, w, h, geometry } = p;
    // Extract in upright coordinates, never recompress a JPEG as JPEG.
    image.autoOrient().extract(region);
    if (w !== region.width || h !== region.height)
      image.resize(w, h, { fit: 'fill', kernel: 'lanczos3' });
    const info = await image.keepIccProfile().png({ compressionLevel: 2 }).toFile(file);
    signal.throwIfAborted();
    if (info.width !== w || info.height !== h || !info.size) throw Error('Invalid optimized dimensions');
    return { file, type: 'image/png', bytes: info.size, geometry, width: w, height: h };
  });
  tail = task.catch(() => {});
  return task.catch(async (err) => {
    await fs.rm(file, { force: true });
    throw err;
  });
}
module.exports = { profile, plan, optimize };
