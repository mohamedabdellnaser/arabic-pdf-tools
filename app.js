/*
 * app.js — UI logic for «ملفاتي» (Malafaty).
 * All PDF work is delegated to pdfops.js (PdfOps). Everything runs
 * locally: files are read with the File API and results are offered
 * as Blob downloads. No network requests are made, ever.
 */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const gridSection = $('#tool-grid');
  const panel = $('#tool-panel');
  const panelTitle = $('#panel-title');
  const panelDesc = $('#panel-desc');
  const dropZone = $('#drop-zone');
  const dropHint = $('#drop-hint');
  const fileInput = $('#file-input');
  const fileList = $('#file-list');
  const optionsBox = $('#tool-options');
  const runBtn = $('#run-btn');
  const statusEl = $('#status');
  const resultBox = $('#result');

  let currentTool = null;
  let files = [];        // [{ file, bytes, name, size, thumb }]
  let pageCount = 0;     // for single-PDF tools, after loading

  /* ---------------- helpers ---------------- */

  function formatBytes(n) {
    if (n < 1024) return n + ' بايت';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' كيلوبايت';
    return (n / (1024 * 1024)).toFixed(2) + ' ميجابايت';
  }

  function baseName(name) {
    return name.replace(/\.[^.]+$/, '');
  }

  function download(bytes, name) {
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function setStatus(text, kind) {
    statusEl.className = 'status' + (kind ? ' ' + kind : '');
    statusEl.innerHTML = kind === 'busy'
      ? '<span class="spinner"></span>' + text
      : text;
  }

  function errorMessage(err) {
    if (err && err.code === 'ENCRYPTED') return 'هذا الملف محمي بكلمة مرور ولا يمكن معالجته هنا.';
    if (err && err.code === 'CORRUPT') return err.message || 'تعذّرت قراءة الملف. تأكد أنه ملف PDF سليم.';
    if (err && (err.code === 'RANGE' || err.code === 'EMPTY')) return err.message;
    return 'حدث خطأ غير متوقع. جرّب ملفاً آخر.';
  }

  async function readFile(file) {
    const buf = await file.arrayBuffer();
    return new Uint8Array(buf);
  }

  function clearResult() {
    resultBox.hidden = true;
    resultBox.innerHTML = '';
  }

  function showResult(html) {
    resultBox.innerHTML = html;
    resultBox.hidden = false;
    resultBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function resultDownloadHtml(title, name, bytes, extraNote) {
    return `<h3>${title}</h3>
      <div class="download-list">
        <div class="download-item">
          <div class="file-meta">
            <div class="file-name">${name}</div>
            <div class="file-size">${formatBytes(bytes.length)}</div>
          </div>
          <button class="btn primary small" data-dl>تنزيل</button>
        </div>
      </div>
      ${extraNote ? `<p class="note">${extraNote}</p>` : ''}`;
  }

  function wireDownload(bytes, name) {
    const btn = resultBox.querySelector('[data-dl]');
    if (btn) btn.addEventListener('click', () => download(bytes, name));
  }

  /* ---------------- file list ---------------- */

  function renderFileList() {
    fileList.innerHTML = '';
    files.forEach((item, i) => {
      const li = document.createElement('li');
      li.className = 'file-item';
      li.draggable = TOOLS[currentTool].reorder === true;
      li.dataset.index = i;
      const thumb = item.thumb
        ? `<img class="file-thumb" src="${item.thumb}" alt="">`
        : `<span class="file-thumb pdf-thumb" aria-hidden="true">PDF</span>`;
      li.innerHTML = `
        ${TOOLS[currentTool].reorder ? '<span class="drag-handle" title="اسحب لإعادة الترتيب">⠿</span>' : ''}
        ${thumb}
        <div class="file-meta">
          <div class="file-name">${item.name}</div>
          <div class="file-size">${formatBytes(item.size)}${item.pages ? ' · ' + item.pages + ' صفحة' : ''}</div>
        </div>
        <div class="file-actions">
          ${TOOLS[currentTool].reorder ? `
            <button class="icon-btn" data-act="up" title="نقل لأعلى" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button class="icon-btn" data-act="down" title="نقل لأسفل" ${i === files.length - 1 ? 'disabled' : ''}>↓</button>` : ''}
          <button class="icon-btn danger" data-act="remove" title="إزالة">✕</button>
        </div>`;
      li.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === 'remove') {
          if (item.thumb) URL.revokeObjectURL(item.thumb);
          files.splice(i, 1);
          afterFilesChanged();
        } else if (act === 'up' && i > 0) {
          [files[i - 1], files[i]] = [files[i], files[i - 1]];
          renderFileList();
        } else if (act === 'down' && i < files.length - 1) {
          [files[i + 1], files[i]] = [files[i], files[i + 1]];
          renderFileList();
        }
      });
      if (TOOLS[currentTool].reorder) {
        li.addEventListener('dragstart', (e) => {
          li.classList.add('dragging');
          e.dataTransfer.setData('text/plain', String(i));
        });
        li.addEventListener('dragend', () => li.classList.remove('dragging'));
        li.addEventListener('dragover', (e) => e.preventDefault());
        li.addEventListener('drop', (e) => {
          e.preventDefault();
          const from = parseInt(e.dataTransfer.getData('text/plain'), 10);
          if (Number.isNaN(from) || from === i) return;
          const [moved] = files.splice(from, 1);
          files.splice(i, 0, moved);
          renderFileList();
        });
      }
      fileList.appendChild(li);
    });
    updateRunState();
  }

  async function afterFilesChanged() {
    clearResult();
    setStatus('');
    const tool = TOOLS[currentTool];
    pageCount = files.length && tool.acceptKind === 'pdf' ? files[0].pages : 0;
    renderFileList();
    if (tool.onFiles) await tool.onFiles();
    updateRunState();
  }

  function updateRunState() {
    const tool = TOOLS[currentTool];
    runBtn.disabled = !(tool && tool.ready());
  }

  async function addFiles(fileObjs) {
    const tool = TOOLS[currentTool];
    const accepted = [];
    for (const f of fileObjs) {
      if (tool.acceptKind === 'pdf' && !/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
        setStatus(`تم تجاهل «${f.name}» لأنه ليس ملف PDF.`, 'error');
        continue;
      }
      if (tool.acceptKind === 'image' && !/\.(jpe?g|png)$/i.test(f.name) && !/^image\/(jpeg|png)$/.test(f.type)) {
        setStatus(`تم تجاهل «${f.name}» — الصيغ المدعومة JPG و PNG فقط.`, 'error');
        continue;
      }
      accepted.push(f);
    }
    if (!accepted.length) return;
    setStatus('جارٍ قراءة الملفات…', 'busy');
    try {
      const items = [];
      for (const f of accepted) {
        const bytes = await readFile(f);
        const item = { file: f, bytes, name: f.name, size: f.size, thumb: null, pages: 0 };
        if (tool.acceptKind === 'image') item.thumb = URL.createObjectURL(f);
        if (tool.acceptKind === 'pdf') {
          const info = await PdfOps.getInfo(bytes);
          item.pages = info.pageCount;
        }
        items.push(item);
      }
      if (tool.multiple) files = files.concat(items);
      else files = items.slice(0, 1);
      await afterFilesChanged();
      setStatus('');
    } catch (err) {
      setStatus(errorMessage(err), 'error');
    }
  }

  /* ---------------- shared option builders ---------------- */

  function pageGridHtml(mode) {
    let cells = '';
    for (let i = 1; i <= pageCount; i++) {
      cells += `<label class="page-cell ${mode === 'delete' ? 'delete-mode' : ''}"><input type="checkbox" value="${i}">${i}</label>`;
    }
    return `<div class="page-tools">
        <button type="button" class="btn ghost small" data-pg="all">تحديد الكل</button>
        <button type="button" class="btn ghost small" data-pg="none">إلغاء التحديد</button>
        <button type="button" class="btn ghost small" data-pg="invert">عكس التحديد</button>
      </div>
      <div class="page-grid">${cells}</div>`;
  }

  function wirePageGrid() {
    $$('[data-pg]', optionsBox).forEach((btn) => {
      btn.addEventListener('click', () => {
        const boxes = $$('.page-grid input[type=checkbox]', optionsBox);
        boxes.forEach((b) => {
          if (btn.dataset.pg === 'all') b.checked = true;
          else if (btn.dataset.pg === 'none') b.checked = false;
          else b.checked = !b.checked;
        });
        updateRunState();
      });
    });
    $$('.page-grid input[type=checkbox]', optionsBox).forEach((b) =>
      b.addEventListener('change', updateRunState));
  }

  function selectedPages() {
    return $$('.page-grid input[type=checkbox]:checked', optionsBox).map((b) => parseInt(b.value, 10));
  }

  function radioChips(name, options, checkedValue) {
    return `<div class="radio-row">${options.map((o) =>
      `<label class="radio-chip"><input type="radio" name="${name}" value="${o.value}" ${o.value === checkedValue ? 'checked' : ''}>${o.label}</label>`
    ).join('')}</div>`;
  }

  function radioValue(name) {
    const el = optionsBox.querySelector(`input[name="${name}"]:checked`);
    return el ? el.value : null;
  }

  /* ---------------- tools ---------------- */

  const TOOLS = {
    merge: {
      title: 'دمج PDF',
      desc: 'اجمع عدة ملفات PDF في ملف واحد. رتّبها بالسحب أو بأزرار الأسهم — سيظهر الناتج بنفس الترتيب.',
      acceptKind: 'pdf', multiple: true, reorder: true,
      hint: 'ملفات PDF — يمكنك اختيار أكثر من ملف',
      runLabel: 'دمج وتنزيل',
      ready: () => files.length >= 2,
      buildOptions() { optionsBox.innerHTML = ''; },
      async run() {
        const out = await PdfOps.mergePdfs(files.map((f) => f.bytes));
        const total = files.reduce((s, f) => s + f.pages, 0);
        showResult(resultDownloadHtml('تم الدمج بنجاح', 'merged.pdf', out,
          `الناتج يحتوي على ${total} صفحة من ${files.length} ملفات.`));
        wireDownload(out, 'merged.pdf');
        download(out, 'merged.pdf');
      },
    },

    split: {
      title: 'تقسيم PDF',
      desc: 'اكتب نطاقات الصفحات بصيغة مثل 1-3,5,8-10. اختر «استخراج» لملف واحد يجمعها، أو «تقسيم» لملف مستقل لكل نطاق.',
      acceptKind: 'pdf', multiple: false,
      hint: 'ملف PDF واحد',
      runLabel: 'تنفيذ',
      ready: () => files.length === 1 && $('#range-input') && $('#range-input').value.trim() !== '',
      buildOptions() {
        optionsBox.innerHTML = `<div class="options">
          <div class="field">
            <label for="range-input">نطاقات الصفحات <span class="hint">(مثال: 1-3,5,8-10)</span></label>
            <input type="text" id="range-input" dir="ltr" placeholder="1-3,5,8-10" autocomplete="off">
          </div>
          <div class="field">
            <label>طريقة الإخراج</label>
            ${radioChips('split-mode', [
              { value: 'extract', label: 'استخراج الصفحات في ملف واحد' },
              { value: 'split', label: 'ملف مستقل لكل نطاق' },
            ], 'extract')}
          </div>
        </div>`;
        $('#range-input').addEventListener('input', updateRunState);
      },
      async run() {
        const ranges = PdfOps.parseRanges($('#range-input').value, pageCount);
        const stem = baseName(files[0].name);
        if (radioValue('split-mode') === 'extract') {
          const out = await PdfOps.extractPages(files[0].bytes, ranges);
          const name = stem + '-extracted.pdf';
          showResult(resultDownloadHtml('تم الاستخراج بنجاح', name, out));
          wireDownload(out, name);
          download(out, name);
        } else {
          const parts = await PdfOps.splitByRanges(files[0].bytes, ranges);
          const items = parts.map((p, i) => {
            const name = `${stem}-pages-${p.label}.pdf`;
            return `<div class="download-item">
              <div class="file-meta">
                <div class="file-name">${name}</div>
                <div class="file-size">الصفحات ${p.label} · ${formatBytes(p.bytes.length)}</div>
              </div>
              <button class="btn primary small" data-part="${i}">تنزيل</button>
            </div>`;
          }).join('');
          showResult(`<h3>تم التقسيم إلى ${parts.length} ملفات</h3>
            <div class="download-list">${items}</div>
            <div class="actions"><button class="btn ghost small" id="dl-all">تنزيل الكل</button></div>`);
          $$('[data-part]', resultBox).forEach((btn) => {
            btn.addEventListener('click', () => {
              const p = parts[parseInt(btn.dataset.part, 10)];
              download(p.bytes, `${stem}-pages-${p.label}.pdf`);
            });
          });
          $('#dl-all').addEventListener('click', () => {
            parts.forEach((p, i) => setTimeout(
              () => download(p.bytes, `${stem}-pages-${p.label}.pdf`), i * 400));
          });
        }
      },
    },

    delete: {
      title: 'حذف صفحات',
      desc: 'اختر الصفحات التي تريد حذفها من الملف، ثم اضغط تنفيذ.',
      acceptKind: 'pdf', multiple: false,
      hint: 'ملف PDF واحد',
      runLabel: 'حذف وتنزيل',
      ready: () => files.length === 1 && selectedPages().length > 0 && selectedPages().length < pageCount,
      buildOptions() { optionsBox.innerHTML = ''; },
      async onFiles() {
        if (!files.length) { optionsBox.innerHTML = ''; return; }
        optionsBox.innerHTML = `<div class="options"><div class="field">
          <label>الصفحات المراد حذفها <span class="hint">(الملف فيه ${pageCount} صفحة)</span></label>
          ${pageGridHtml('delete')}</div></div>`;
        wirePageGrid();
      },
      async run() {
        const sel = selectedPages();
        const out = await PdfOps.deletePages(files[0].bytes, sel);
        const name = baseName(files[0].name) + '-edited.pdf';
        showResult(resultDownloadHtml('تم الحذف بنجاح', name, out,
          `حُذفت ${sel.length} صفحة، وبقي ${pageCount - sel.length} صفحة.`));
        wireDownload(out, name);
        download(out, name);
      },
    },

    rotate: {
      title: 'تدوير الصفحات',
      desc: 'دوّر كل الصفحات أو صفحات محددة. التدوير يُضاف إلى اتجاه الصفحة الحالي.',
      acceptKind: 'pdf', multiple: false,
      hint: 'ملف PDF واحد',
      runLabel: 'تدوير وتنزيل',
      ready: () => files.length === 1 &&
        (radioValue('rot-scope') === 'all' || selectedPages().length > 0),
      buildOptions() { optionsBox.innerHTML = ''; },
      async onFiles() {
        if (!files.length) { optionsBox.innerHTML = ''; return; }
        optionsBox.innerHTML = `<div class="options">
          <div class="field"><label>زاوية التدوير</label>
            ${radioChips('rot-angle', [
              { value: '90', label: '90°' }, { value: '180', label: '180°' }, { value: '270', label: '270°' },
            ], '90')}</div>
          <div class="field"><label>الصفحات</label>
            ${radioChips('rot-scope', [
              { value: 'all', label: 'كل الصفحات' }, { value: 'some', label: 'صفحات محددة' },
            ], 'all')}</div>
          <div class="field" id="rot-pages" hidden><label>اختر الصفحات</label>${pageGridHtml('rotate')}</div>
        </div>`;
        wirePageGrid();
        $$('input[name="rot-scope"]', optionsBox).forEach((r) =>
          r.addEventListener('change', () => {
            $('#rot-pages').hidden = radioValue('rot-scope') !== 'some';
            updateRunState();
          }));
      },
      async run() {
        const angle = parseInt(radioValue('rot-angle'), 10);
        const sel = radioValue('rot-scope') === 'all' ? 'all' : selectedPages();
        const out = await PdfOps.rotatePages(files[0].bytes, sel, angle);
        const name = baseName(files[0].name) + '-rotated.pdf';
        showResult(resultDownloadHtml('تم التدوير بنجاح', name, out));
        wireDownload(out, name);
        download(out, name);
      },
    },

    images: {
      title: 'صور إلى PDF',
      desc: 'حوّل صور JPG و PNG إلى ملف PDF واحد. رتّب الصور بالسحب أو الأسهم، وكل صورة تصبح صفحة.',
      acceptKind: 'image', multiple: true, reorder: true,
      hint: 'صور JPG أو PNG — يمكنك اختيار أكثر من صورة',
      runLabel: 'إنشاء PDF وتنزيله',
      ready: () => files.length >= 1,
      buildOptions() {
        optionsBox.innerHTML = `<div class="options">
          <div class="field"><label>حجم الصفحة</label>
            ${radioChips('img-size', [
              { value: 'A4', label: 'A4' }, { value: 'A5', label: 'A5' },
              { value: 'Letter', label: 'Letter' }, { value: 'fit', label: 'على مقاس الصورة' },
            ], 'A4')}</div>
          <div class="field"><label>الهامش حول الصورة</label>
            ${radioChips('img-margin', [
              { value: '0', label: 'بدون هامش' }, { value: '36', label: 'هامش صغير' }, { value: '72', label: 'هامش كبير' },
            ], '36')}</div>
        </div>`;
      },
      async run() {
        const images = files.map((f) => ({
          bytes: f.bytes,
          type: /\.png$/i.test(f.name) || f.file.type === 'image/png' ? 'png' : 'jpg',
        }));
        const out = await PdfOps.imagesToPdf(images, {
          pageSize: radioValue('img-size'),
          margin: parseInt(radioValue('img-margin'), 10),
        });
        showResult(resultDownloadHtml('تم إنشاء الملف بنجاح', 'images.pdf', out,
          `الناتج يحتوي على ${files.length} صفحة.`));
        wireDownload(out, 'images.pdf');
        download(out, 'images.pdf');
      },
    },

    compress: {
      title: 'ضغط PDF',
      desc: 'ضغط خفيف: نعيد حفظ الملف بتدفقات كائنات مضغوطة ونحذف البيانات الوصفية. لا نعيد ضغط الصور، لذا قد تكون النتيجة متواضعة — سنعرض الحجم قبل وبعد بصدق.',
      acceptKind: 'pdf', multiple: false,
      hint: 'ملف PDF واحد',
      runLabel: 'ضغط',
      ready: () => files.length === 1,
      buildOptions() { optionsBox.innerHTML = ''; },
      async run() {
        const { bytes, before, after } = await PdfOps.compressPdf(files[0].bytes);
        const name = baseName(files[0].name) + '-compressed.pdf';
        const pct = before > 0 ? Math.round((1 - after / before) * 100) : 0;
        const savedHtml = after < before
          ? `<div class="size-box saved"><b>${formatBytes(after)}</b>بعد الضغط — وفّرت ${pct}٪</div>`
          : `<div class="size-box"><b>${formatBytes(after)}</b>بعد الضغط — الملف مضغوط أصلاً، لم يصغر أكثر</div>`;
        showResult(`<h3>نتيجة الضغط</h3>
          <div class="size-compare">
            <div class="size-box"><b>${formatBytes(before)}</b>قبل الضغط</div>
            ${savedHtml}
          </div>
          <div class="download-list"><div class="download-item">
            <div class="file-meta"><div class="file-name">${name}</div>
            <div class="file-size">${formatBytes(after)}</div></div>
            <button class="btn primary small" data-dl>تنزيل</button>
          </div></div>
          <p class="note">ملحوظة: الضغط الخفيف يحذف أيضاً العنوان واسم المؤلف من بيانات الملف.</p>`);
        wireDownload(bytes, name);
      },
    },

    info: {
      title: 'معلومات الملف',
      desc: 'اعرض بيانات الملف الوصفية، وعدّل العنوان والمؤلف والموضوع إن أردت، ثم نزّل النسخة المعدّلة.',
      acceptKind: 'pdf', multiple: false,
      hint: 'ملف PDF واحد',
      runLabel: 'حفظ التعديلات وتنزيل',
      ready: () => files.length === 1,
      buildOptions() { optionsBox.innerHTML = ''; },
      async onFiles() {
        if (!files.length) { optionsBox.innerHTML = ''; return; }
        const info = await PdfOps.getInfo(files[0].bytes);
        const fmtDate = (d) => d ? d.toLocaleString('ar-EG') : '—';
        optionsBox.innerHTML = `<div class="options">
          <table class="info-table">
            <tr><th>عدد الصفحات</th><td>${info.pageCount}</td></tr>
            <tr><th>الحجم</th><td>${formatBytes(info.size)}</td></tr>
            <tr><th>المنشئ</th><td dir="auto">${info.creator || '—'}</td></tr>
            <tr><th>المنتج</th><td dir="auto">${info.producer || '—'}</td></tr>
            <tr><th>تاريخ الإنشاء</th><td>${fmtDate(info.creationDate)}</td></tr>
            <tr><th>آخر تعديل</th><td>${fmtDate(info.modificationDate)}</td></tr>
          </table>
          <div class="field"><label for="meta-title">العنوان</label>
            <input type="text" id="meta-title" value="${(info.title || '').replace(/"/g, '&quot;')}"></div>
          <div class="field"><label for="meta-author">المؤلف</label>
            <input type="text" id="meta-author" value="${(info.author || '').replace(/"/g, '&quot;')}"></div>
          <div class="field"><label for="meta-subject">الموضوع</label>
            <input type="text" id="meta-subject" value="${(info.subject || '').replace(/"/g, '&quot;')}"></div>
        </div>`;
      },
      async run() {
        const out = await PdfOps.setMetadata(files[0].bytes, {
          title: $('#meta-title').value,
          author: $('#meta-author').value,
          subject: $('#meta-subject').value,
        });
        const name = baseName(files[0].name) + '-edited.pdf';
        showResult(resultDownloadHtml('تم حفظ البيانات بنجاح', name, out));
        wireDownload(out, name);
        download(out, name);
      },
    },
  };

  /* ---------------- tool switching ---------------- */

  function openTool(key) {
    currentTool = key;
    const tool = TOOLS[key];
    files.forEach((f) => { if (f.thumb) URL.revokeObjectURL(f.thumb); });
    files = [];
    pageCount = 0;
    panelTitle.textContent = tool.title;
    panelDesc.textContent = tool.desc;
    dropHint.textContent = tool.hint;
    fileInput.accept = tool.acceptKind === 'pdf' ? 'application/pdf,.pdf' : 'image/jpeg,image/png,.jpg,.jpeg,.png';
    fileInput.multiple = tool.multiple;
    runBtn.textContent = tool.runLabel;
    tool.buildOptions();
    renderFileList();
    clearResult();
    setStatus('');
    gridSection.hidden = true;
    panel.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    updateRunState();
  }

  function closeTool() {
    files.forEach((f) => { if (f.thumb) URL.revokeObjectURL(f.thumb); });
    files = [];
    currentTool = null;
    panel.hidden = true;
    gridSection.hidden = false;
    gridSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $$('.tool-card').forEach((card) =>
    card.addEventListener('click', () => openTool(card.dataset.tool)));
  $('#back-btn').addEventListener('click', closeTool);

  /* ---------------- drop zone & input ---------------- */

  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  fileInput.addEventListener('change', () => {
    if (fileInput.files.length) addFiles(Array.from(fileInput.files));
    fileInput.value = '';
  });
  ['dragenter', 'dragover'].forEach((ev) =>
    dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add('dragging'); }));
  ['dragleave', 'drop'].forEach((ev) =>
    dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove('dragging'); }));
  dropZone.addEventListener('drop', (e) => {
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length) addFiles(dropped);
  });
  /* ---------------- run ---------------- */

  runBtn.addEventListener('click', async () => {
    const tool = TOOLS[currentTool];
    if (!tool || runBtn.disabled) return;
    runBtn.disabled = true;
    clearResult();
    setStatus('جارٍ المعالجة على جهازك…', 'busy');
    try {
      await tool.run();
      setStatus('تم بنجاح ✓', 'ok');
    } catch (err) {
      setStatus(errorMessage(err), 'error');
    } finally {
      updateRunState();
    }
  });
})();
