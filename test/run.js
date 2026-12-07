/*
 * Node tests for pdfops.js — run: node test/run.js
 * Builds sample PDFs with pdf-lib, then exercises every operation and
 * verifies page counts, page order, rotations and error handling.
 * Page identity is tracked by page width (page n gets width 100 + n).
 */
'use strict';

const { PDFDocument, StandardFonts, rgb } = require('../vendor/pdf-lib.min.js');
const ops = require('../pdfops.js');

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
}
async function checkThrows(name, fn, code) {
  try {
    await fn();
    check(name, false, 'did not throw');
  } catch (e) {
    check(name, e.code === code, `threw code=${e.code} (${e.message})`);
  }
}

/** Make a PDF with `n` pages; page i (1-based) has width 100+i, height 200. */
async function makePdf(n, title) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= n; i++) {
    const page = doc.addPage([100 + i, 200]);
    page.drawText(`Page ${i}`, { x: 10, y: 100, size: 12, font, color: rgb(0, 0, 0) });
  }
  if (title) doc.setTitle(title);
  return doc.save();
}

async function widths(bytes) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => Math.round(p.getWidth()));
}

// Real sample images (generated fixtures: PNG 120x80 landscape, JPG 80x120 portrait).
const fs = require('fs');
const path = require('path');
const PNG_1x1 = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.png'));
const JPG_1x1 = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.jpg'));

(async () => {
  console.log('pdfops tests');

  const a = await makePdf(3, 'Doc A');   // widths 101,102,103
  const b = await makePdf(2, 'Doc B');   // widths 101,102

  // --- merge ---
  const merged = await ops.mergePdfs([a, b]);
  const mw = await widths(merged);
  check('merge: total pages = 5', mw.length === 5, JSON.stringify(mw));
  check('merge: order preserved', JSON.stringify(mw) === JSON.stringify([101, 102, 103, 101, 102]));
  const mergedBA = await ops.mergePdfs([b, a]);
  check('merge: reversed order works', JSON.stringify(await widths(mergedBA)) === JSON.stringify([101, 102, 101, 102, 103]));
  await checkThrows('merge: single file rejected', () => ops.mergePdfs([a]), 'RANGE');

  // --- parseRanges ---
  const r = ops.parseRanges('1-3,5,8-10', 10);
  check('ranges: parsed', JSON.stringify(r) === JSON.stringify([
    { start: 0, end: 2 }, { start: 4, end: 4 }, { start: 7, end: 9 },
  ]), JSON.stringify(r));
  check('ranges: reversed 3-1 normalized', JSON.stringify(ops.parseRanges('3-1', 5)) === JSON.stringify([{ start: 0, end: 2 }]));
  check('ranges: arabic comma accepted', ops.parseRanges('1،2', 5).length === 2);
  await checkThrows('ranges: empty rejected', () => ops.parseRanges('', 5), 'RANGE');
  await checkThrows('ranges: out of bounds rejected', () => ops.parseRanges('1-9', 5), 'RANGE');
  await checkThrows('ranges: garbage rejected', () => ops.parseRanges('abc', 5), 'RANGE');

  const five = await makePdf(5); // widths 101..105

  // --- extract ---
  const extracted = await ops.extractPages(five, ops.parseRanges('2-3,5', 5));
  check('extract: pages 2,3,5', JSON.stringify(await widths(extracted)) === JSON.stringify([102, 103, 105]));

  // --- split ---
  const parts = await ops.splitByRanges(five, ops.parseRanges('1-2,4', 5));
  check('split: two outputs', parts.length === 2);
  check('split: labels', parts[0].label === '1-2' && parts[1].label === '4');
  check('split: part 1 pages', JSON.stringify(await widths(parts[0].bytes)) === JSON.stringify([101, 102]));
  check('split: part 2 pages', JSON.stringify(await widths(parts[1].bytes)) === JSON.stringify([104]));

  // --- delete ---
  const afterDelete = await ops.deletePages(five, [2, 4]);
  check('delete: pages 1,3,5 remain', JSON.stringify(await widths(afterDelete)) === JSON.stringify([101, 103, 105]));
  await checkThrows('delete: all pages rejected', () => ops.deletePages(five, [1, 2, 3, 4, 5]), 'EMPTY');
  await checkThrows('delete: empty selection rejected', () => ops.deletePages(five, []), 'RANGE');

  // --- rotate ---
  const rotAll = await ops.rotatePages(five, 'all', 90);
  const rotDoc = await PDFDocument.load(rotAll);
  check('rotate all: every page 90°', rotDoc.getPages().every((p) => p.getRotation().angle === 90));
  const rotSome = await ops.rotatePages(five, [2, 4], 270);
  const rotDoc2 = await PDFDocument.load(rotSome);
  const angles = rotDoc2.getPages().map((p) => p.getRotation().angle);
  check('rotate selected: [0,270,0,270,0]', JSON.stringify(angles) === JSON.stringify([0, 270, 0, 270, 0]), JSON.stringify(angles));
  const rotTwice = await ops.rotatePages(rotAll, 'all', 90);
  const rotDoc3 = await PDFDocument.load(rotTwice);
  check('rotate accumulates: 90+90=180', rotDoc3.getPages().every((p) => p.getRotation().angle === 180));

  // --- images to PDF ---
  const imgPdf = await ops.imagesToPdf(
    [{ bytes: PNG_1x1, type: 'png' }, { bytes: JPG_1x1, type: 'jpg' }],
    { pageSize: 'A4', margin: 36 }
  );
  const imgDoc = await PDFDocument.load(imgPdf);
  check('images: 2 pages', imgDoc.getPageCount() === 2);
  const p0 = imgDoc.getPage(0);
  check('images: landscape image → landscape A4', Math.abs(p0.getWidth() - 841.89) < 1 && Math.abs(p0.getHeight() - 595.28) < 1,
    `${p0.getWidth()}x${p0.getHeight()}`);
  const p1 = imgDoc.getPage(1);
  check('images: portrait image → portrait A4', Math.abs(p1.getWidth() - 595.28) < 1 && Math.abs(p1.getHeight() - 841.89) < 1,
    `${p1.getWidth()}x${p1.getHeight()}`);
  const fitPdf = await ops.imagesToPdf([{ bytes: PNG_1x1, type: 'png' }], { pageSize: 'fit' });
  const fitDoc = await PDFDocument.load(fitPdf);
  check('images fit: page = image size', fitDoc.getPage(0).getWidth() === 120 && fitDoc.getPage(0).getHeight() === 80);
  await checkThrows('images: bad bytes rejected', () => ops.imagesToPdf([{ bytes: new Uint8Array([1, 2, 3]), type: 'png' }]), 'CORRUPT');

  // --- compress ---
  const comp = await ops.compressPdf(merged);
  check('compress: returns before/after', comp.before === merged.length && comp.after === comp.bytes.length);
  const compDoc = await PDFDocument.load(comp.bytes);
  check('compress: page count preserved', compDoc.getPageCount() === 5);
  check('compress: metadata stripped', !compDoc.getTitle() && !compDoc.getAuthor());

  // --- info + metadata ---
  const info = await ops.getInfo(a);
  check('info: pageCount', info.pageCount === 3);
  check('info: title', info.title === 'Doc A');
  check('info: size', info.size === a.length);
  const edited = await ops.setMetadata(a, { title: 'عنوان جديد', author: 'محمد' });
  const info2 = await ops.getInfo(edited);
  check('metadata: title updated (Arabic)', info2.title === 'عنوان جديد');
  check('metadata: author updated (Arabic)', info2.author === 'محمد');

  // --- errors ---
  await checkThrows('corrupt file rejected', () => ops.getInfo(new Uint8Array([9, 9, 9, 9])), 'CORRUPT');
  await checkThrows('empty file rejected', () => ops.mergePdfs([a, new Uint8Array(0)]), 'CORRUPT');

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('Test run crashed:', e);
  process.exit(1);
});
