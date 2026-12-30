/* Export: file names (ASCII slugs without diacritics), sizes per format, the caption file and the ZIP writer
   (a valid archive: signatures, offsets, sizes and CRC-32s checked by an independent reader and by Node's zlib). */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 as zlibCrc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { FORMATS, format } from '@/lib/content';
import { JPEG_QUALITY, captionText, exportNames, mimeOf, qualityOf, slugify } from '@/lib/export/names';
import { crc32, dosDateTime, zip } from '@/lib/export/zip';
import { t } from '@/i18n';

describe('file names', () => {
  it('slugs titles: Romanian letters (comma and cedilla forms) lose their marks, the rest becomes "-"', () => {
    expect(slugify('Înot la 6, fără chef!')).toBe('inot-la-6-fara-chef');
    expect(slugify('ȘȚșț ŞŢşţ ĂÂÎăâî')).toBe('stst-stst-aaiaai');
    expect(slugify('  Ziua 1 / 30: *motivatie* 💪  ')).toBe('ziua-1-30-motivatie');
    expect(slugify('Straße Ærø Łódź')).toBe('strasse-aero-lodz');
    expect(slugify('')).toBe('creator-brain');
    expect(slugify('💪🔥')).toBe('creator-brain');
    expect(slugify('../../etc/passwd')).toBe('etc-passwd');
    const long = slugify('a'.repeat(30) + ' ' + 'b'.repeat(60));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith('-')).toBe(false);
  });

  it('names slides with two-digit numbers in the app language, and the ZIP and caption file after the title', () => {
    const words = (l: 'ro' | 'en') => ({ slide: t(l, 'ex.fileSlide'), carousel: t(l, 'ex.fileCarousel'), caption: t(l, 'ex.fileCaption') });
    const ro = exportNames('Înot la 6, fără chef', 'png', words('ro'));
    expect(ro.slide(0)).toBe('inot-la-6-fara-chef-slide-01.png');
    expect(ro.slide(9)).toBe('inot-la-6-fara-chef-slide-10.png');
    expect(ro.zip).toBe('inot-la-6-fara-chef-carusel.zip');
    expect(ro.caption).toBe('inot-la-6-fara-chef-descriere.txt');
    const en = exportNames('', 'jpeg', words('en'));
    expect(en.slide(4)).toBe('creator-brain-slide-05.jpg');
    expect(en.zip).toBe('creator-brain-carousel.zip');
    for (const n of [ro.slide(0), ro.zip, ro.caption, en.slide(4)]) expect(n).toMatch(/^[a-z0-9-]+\.(png|jpg|zip|txt)$/);
  });

  it('exports at each format\'s full resolution', () => {
    expect(format('ig-carousel')).toMatchObject({ w: 1080, h: 1350 });
    expect(format('ig-post')).toMatchObject({ w: 1080, h: 1350 });
    expect(format('ig-story')).toMatchObject({ w: 1080, h: 1920 });
    for (const f of FORMATS) expect(f.w).toBe(1080);
    expect(mimeOf('png')).toBe('image/png');
    expect(mimeOf('jpeg')).toBe('image/jpeg');
  });

  it('JPEG quality is a clamped percentage', () => {
    expect(qualityOf(JPEG_QUALITY.initial)).toBe(0.92);
    expect(qualityOf(10)).toBe(0.6);
    expect(qualityOf(150)).toBe(1);
  });
});

describe('caption file', () => {
  it('has the caption, the call to action and the hashtags, without repeating a CTA the caption already has', () => {
    expect(captionText('Am inotat.', 'Tu ce ai facut azi?', '#inot #dimineata')).toBe('Am inotat.\n\nTu ce ai facut azi?\n\n#inot #dimineata');
    expect(captionText('Am inotat. Tu ce ai facut azi?', 'tu ce ai facut azi?', '')).toBe('Am inotat. Tu ce ai facut azi?');
    expect(captionText('', '', '#a')).toBe('#a');
  });
});

/** An independent ZIP reader: walks the central directory and checks every local header against it. */
function readZip(buf: Uint8Array) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = buf.length - 22;
  expect(dv.getUint32(eocd, true)).toBe(0x06054b50);
  const count = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOff = dv.getUint32(eocd + 16, true);
  expect(cdOff + cdSize).toBe(eocd);
  const out: { name: string; data: Uint8Array; crc: number; flags: number }[] = [];
  let p = cdOff;
  for (let i = 0; i < count; i++) {
    expect(dv.getUint32(p, true)).toBe(0x02014b50);
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true), size = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    expect(method).toBe(0);
    expect(size).toBe(usize);
    expect(dv.getUint32(off, true)).toBe(0x04034b50);
    expect(dv.getUint32(off + 14, true)).toBe(crc);
    expect(dv.getUint32(off + 18, true)).toBe(size);
    const lnlen = dv.getUint16(off + 26, true), lxlen = dv.getUint16(off + 28, true);
    expect(new TextDecoder().decode(buf.subarray(off + 30, off + 30 + lnlen))).toBe(name);
    const data = buf.subarray(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + size);
    out.push({ name, data, crc, flags });
    p += 46 + nlen + xlen + clen;
  }
  expect(p).toBe(eocd);
  return out;
}

describe('ZIP writer', () => {
  const rnd = (n: number, seed: number) => { const a = new Uint8Array(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; a[i] = x >>> 24; } return a; };

  it('computes CRC-32 like zlib (known vectors too)', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
    for (const n of [1, 255, 4096, 100_003]) { const d = rnd(n, n); expect(crc32(d)).toBe(zlibCrc32(d) >>> 0); }
  });

  it('writes a valid archive: 5 images and the caption, data and CRCs intact, UTF-8 names', () => {
    const files = [...[0, 1, 2, 3, 4].map((i) => ({ name: `inot-slide-0${i + 1}.png`, data: rnd(20_000 + i * 777, i + 1) })),
      { name: 'inot-descriere.txt', data: new TextEncoder().encode('Am inotat. Înot la 6.\n\n#inot\n') }];
    const z = zip(files, new Date(2027, 0, 2, 6, 30, 10));
    const back = readZip(z);
    expect(back.map((e) => e.name)).toEqual(files.map((f) => f.name));
    back.forEach((e, i) => {
      expect(Buffer.from(e.data).equals(Buffer.from(files[i]!.data))).toBe(true);
      expect(e.crc).toBe(zlibCrc32(files[i]!.data) >>> 0);
      expect(e.flags & 0x0800).toBe(0x0800);
    });
  });

  it('is accepted by the system unzip when there is one', () => {
    let has = true;
    try { execFileSync('unzip', ['-v'], { stdio: 'ignore' }); } catch { has = false; }
    if (!has) return;
    const dir = mkdtempSync(join(tmpdir(), 'cb-zip-'));
    try {
      const p = join(dir, 'a.zip');
      writeFileSync(p, zip([{ name: 'a-slide-01.jpg', data: rnd(5000, 7) }, { name: 'a-caption.txt', data: new TextEncoder().encode('hei') }]));
      const out = execFileSync('unzip', ['-t', p], { encoding: 'utf8' });
      expect(out).toMatch(/No errors detected/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('stores DOS time and date, and refuses unsafe or duplicate names', () => {
    const { time, date } = dosDateTime(new Date(2027, 0, 2, 6, 30, 10));
    expect(date).toBe(((2027 - 1980) << 9) | (1 << 5) | 2);
    expect(time).toBe((6 << 11) | (30 << 5) | 5);
    expect(() => zip([{ name: '../x', data: new Uint8Array(1) }])).toThrow();
    expect(() => zip([{ name: '/abs', data: new Uint8Array(1) }])).toThrow();
    expect(() => zip([{ name: 'a', data: new Uint8Array(1) }, { name: 'a', data: new Uint8Array(1) }])).toThrow();
    expect(() => zip([{ name: '', data: new Uint8Array(1) }])).toThrow();
    expect(readZip(zip([]))).toEqual([]);
  });
});
