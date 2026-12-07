/*
 * pdfops.js — core PDF operations for «ملفاتي» (Malafaty).
 *
 * Pure functions built on pdf-lib. This file runs unchanged in the
 * browser (global PDFLib from vendor/pdf-lib.min.js) and in Node
 * (require), so the exact same code is covered by test/run.js.
 *
 * Every function takes/returns Uint8Array PDF bytes. Errors are thrown
 * as Error objects with a `.code` the UI maps to Arabic messages:
 *   'ENCRYPTED' — the PDF is password-protected
 *   'CORRUPT'   — the file is not a readable PDF
 *   'RANGE'     — an invalid page range / page selection
 *   'EMPTY'     — an operation would produce a PDF with no pages
 */
(function (global) {
  'use strict';

  const PDFLib = (typeof module !== 'undefined' && module.exports)
    ? require('./vendor/pdf-lib.min.js')
    : global.PDFLib;
  const { PDFDocument, degrees } = PDFLib;

  function opError(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  /**
   * Normalize any byte input to a standalone Uint8Array. Node Buffers
   * can sit at an offset inside a shared pool, which breaks pdf-lib's
   * JPEG parser ("SOI not found") — a copy avoids that everywhere.
   */
  function toU8(bytes) {
    if (bytes instanceof Uint8Array && bytes.byteOffset === 0 &&
        bytes.buffer.byteLength === bytes.byteLength) return bytes;
    return new Uint8Array(bytes);
  }

  /** Load a PDF, mapping pdf-lib failures to friendly error codes. */
  async function loadPdf(bytes) {
    try {
      return await PDFDocument.load(toU8(bytes), { ignoreEncryption: false });
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/encrypt/i.test(msg)) {
        throw opError('ENCRYPTED', 'هذا الملف محمي بكلمة مرور ولا يمكن معالجته.');
      }
      throw opError('CORRUPT', 'تعذّرت قراءة هذا الملف. تأكد أنه ملف PDF سليم.');
    }
  }

  /** Merge several PDFs (in the given order) into one. */
  async function mergePdfs(buffers) {
    if (!buffers || buffers.length < 2) {
      throw opError('RANGE', 'اختر ملفين على الأقل للدمج.');
    }
    const out = await PDFDocument.create();
    for (const buf of buffers) {
      const src = await loadPdf(buf);
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => out.addPage(p));
    }
    return out.save();
  }

  /**
   * Parse a page-range string like "1-3,5,8-10" (1-based, inclusive).
   * Returns [{ start, end }] with 0-based indices, sorted as typed.
   * Throws RANGE on malformed input or out-of-bounds pages.
   */
  function parseRanges(text, pageCount) {
    if (!text || !String(text).trim()) {
      throw opError('RANGE', 'اكتب نطاق الصفحات، مثال: 1-3,5,8-10');
    }
    const ranges = [];
    const parts = String(text).split(/[,،]/);
    for (const raw of parts) {
      const part = raw.trim();
      if (!part) continue;
      const m = part.match(/^(\d+)\s*[-–—]\s*(\d+)$/) || part.match(/^(\d+)$/);
      if (!m) throw opError('RANGE', `نطاق غير صحيح: «${part}»`);
      let start = parseInt(m[1], 10);
      let end = m[2] !== undefined ? parseInt(m[2], 10) : start;
      if (start > end) { const t = start; start = end; end = t; }
      if (start < 1 || end > pageCount) {
        throw opError('RANGE', `الصفحات يجب أن تكون بين 1 و ${pageCount}.`);
      }
      ranges.push({ start: start - 1, end: end - 1 });
    }
    if (!ranges.length) throw opError('RANGE', 'اكتب نطاق الصفحات، مثال: 1-3,5,8-10');
    return ranges;
  }

  function rangeIndices(range) {
    const idx = [];
    for (let i = range.start; i <= range.end; i++) idx.push(i);
    return idx;
  }

  /** Extract the given ranges into ONE new PDF (pages in typed order). */
  async function extractPages(bytes, ranges) {
    const src = await loadPdf(bytes);
    const out = await PDFDocument.create();
    for (const range of ranges) {
      const pages = await out.copyPages(src, rangeIndices(range));
      pages.forEach((p) => out.addPage(p));
    }
    if (out.getPageCount() === 0) throw opError('EMPTY', 'لم يتم اختيار أي صفحة.');
    return out.save();
  }

  /**
   * Split into one PDF per range.
   * Returns [{ label: '1-3', bytes }] so the UI can name the downloads.
   */
  async function splitByRanges(bytes, ranges) {
    const src = await loadPdf(bytes);
    const results = [];
    for (const range of ranges) {
      const out = await PDFDocument.create();
      const pages = await out.copyPages(src, rangeIndices(range));
      pages.forEach((p) => out.addPage(p));
      results.push({
        label: range.start === range.end
          ? String(range.start + 1)
          : `${range.start + 1}-${range.end + 1}`,
        bytes: await out.save(),
      });
    }
    return results;
  }

  /** Delete the given 1-based page numbers. */
  async function deletePages(bytes, pageNumbers) {
    const src = await loadPdf(bytes);
    const count = src.getPageCount();
    const drop = new Set(pageNumbers);
    if (!drop.size) throw opError('RANGE', 'اختر صفحة واحدة على الأقل لحذفها.');
    const keep = [];
    for (let i = 1; i <= count; i++) if (!drop.has(i)) keep.push(i - 1);
    if (!keep.length) throw opError('EMPTY', 'لا يمكن حذف كل الصفحات.');
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, keep);
    pages.forEach((p) => out.addPage(p));
    return out.save();
  }

  /**
   * Rotate pages by `angle` (90 | 180 | 270, added to current rotation).
   * `selection` is 'all' or an array of 1-based page numbers.
   */
  async function rotatePages(bytes, selection, angle) {
    const src = await loadPdf(bytes);
    const count = src.getPageCount();
    const targets = selection === 'all'
      ? src.getPageIndices()
      : selection.map((n) => n - 1);
    if (!targets.length) throw opError('RANGE', 'اختر صفحة واحدة على الأقل لتدويرها.');
    for (const i of targets) {
      if (i < 0 || i >= count) throw opError('RANGE', `الصفحة ${i + 1} غير موجودة.`);
      const page = src.getPage(i);
      const current = page.getRotation().angle || 0;
      page.setRotation(degrees((current + angle) % 360));
    }
    return src.save();
  }

  const PAGE_SIZES = { A4: [595.28, 841.89], A5: [419.53, 595.28], Letter: [612, 792] };

  /**
   * Build a PDF from images. Each image: { bytes, type: 'jpg'|'png' }.
   * Options: { pageSize: 'A4'|'A5'|'Letter'|'fit', margin: points }
   * 'fit' makes each page exactly the image's pixel size (1px = 1pt).
   */
  async function imagesToPdf(images, options) {
    const opts = Object.assign({ pageSize: 'A4', margin: 36 }, options || {});
    if (!images || !images.length) throw opError('RANGE', 'اختر صورة واحدة على الأقل.');
    const out = await PDFDocument.create();
    for (const img of images) {
      let embedded;
      try {
        embedded = img.type === 'png'
          ? await out.embedPng(toU8(img.bytes))
          : await out.embedJpg(toU8(img.bytes));
      } catch (e) {
        throw opError('CORRUPT', 'تعذّرت قراءة إحدى الصور. الصيغ المدعومة: JPG و PNG.');
      }
      const iw = embedded.width;
      const ih = embedded.height;
      if (opts.pageSize === 'fit') {
        const page = out.addPage([iw, ih]);
        page.drawImage(embedded, { x: 0, y: 0, width: iw, height: ih });
      } else {
        const [pw, ph] = PAGE_SIZES[opts.pageSize] || PAGE_SIZES.A4;
        const landscape = iw > ih;
        const pageW = landscape ? ph : pw;
        const pageH = landscape ? pw : ph;
        const availW = pageW - opts.margin * 2;
        const availH = pageH - opts.margin * 2;
        const scale = Math.min(availW / iw, availH / ih);
        const w = iw * scale;
        const h = ih * scale;
        const page = out.addPage([pageW, pageH]);
        page.drawImage(embedded, {
          x: (pageW - w) / 2,
          y: (pageH - h) / 2,
          width: w,
          height: h,
        });
      }
    }
    return out.save();
  }

  /**
   * Light compression: re-save with object streams and strip metadata.
   * pdf-lib cannot recompress embedded images, so gains are modest —
   * the UI says so honestly and shows before/after sizes.
   * Returns { bytes, before, after }.
   */
  async function compressPdf(bytes) {
    const doc = await loadPdf(bytes);
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setProducer('Malafaty');
    doc.setCreator('Malafaty');
    const out = await doc.save({ useObjectStreams: true });
    return { bytes: out, before: bytes.length, after: out.length };
  }

  /** Read basic info + metadata. */
  async function getInfo(bytes) {
    const doc = await loadPdf(bytes);
    return {
      pageCount: doc.getPageCount(),
      size: bytes.length,
      title: doc.getTitle() || '',
      author: doc.getAuthor() || '',
      subject: doc.getSubject() || '',
      creator: doc.getCreator() || '',
      producer: doc.getProducer() || '',
      creationDate: doc.getCreationDate() || null,
      modificationDate: doc.getModificationDate() || null,
    };
  }

  /** Update title/author metadata, returns new bytes. */
  async function setMetadata(bytes, meta) {
    const doc = await loadPdf(bytes);
    if (meta.title !== undefined) doc.setTitle(meta.title);
    if (meta.author !== undefined) doc.setAuthor(meta.author);
    if (meta.subject !== undefined) doc.setSubject(meta.subject);
    return doc.save();
  }

  const api = {
    loadPdf, mergePdfs, parseRanges, extractPages, splitByRanges,
    deletePages, rotatePages, imagesToPdf, compressPdf, getInfo, setMetadata,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.PdfOps = api;
  }
})(typeof self !== 'undefined' ? self : this);
