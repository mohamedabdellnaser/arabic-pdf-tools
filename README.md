# ملفاتي — أدوات PDF بالعربي

**أدوات PDF سريعة وخاصة — ملفاتك لا تغادر جهازك.**

مجموعة أدوات PDF تعمل بالكامل داخل متصفحك، بواجهة عربية كاملة من اليمين لليسار. لا تُرفع ملفاتك إلى أي خادم، ولا توجد أي طلبات شبكة أثناء الاستخدام — يمكنك فصل الإنترنت تماماً وستعمل الأدوات كالمعتاد.

**جرّبها الآن:** https://mohamedabdellnaser.github.io/arabic-pdf-tools/

## الأدوات

- **دمج PDF** — اجمع عدة ملفات في ملف واحد، مع إعادة ترتيب بالسحب أو الأسهم.
- **تقسيم PDF** — استخراج صفحات بنطاقات مثل `1-3,5,8-10` إلى ملف واحد، أو تقسيمها إلى ملف مستقل لكل نطاق.
- **حذف صفحات** — اختر الصفحات من شبكة أرقام واحذفها.
- **تدوير الصفحات** — 90° أو 180° أو 270°، لكل الصفحات أو لصفحات محددة.
- **صور إلى PDF** — حوّل صور JPG و PNG إلى ملف PDF واحد (A4 / A5 / Letter / على مقاس الصورة، مع هامش اختياري).
- **ضغط PDF** — ضغط خفيف بإعادة الحفظ بتدفقات كائنات مضغوطة وحذف البيانات الوصفية، مع عرض الحجم قبل وبعد بصدق (لا نعيد ضغط الصور، فالنتيجة متواضعة في الملفات المليئة بالصور).
- **معلومات الملف** — عرض عدد الصفحات والحجم والبيانات الوصفية، وتعديل العنوان والمؤلف والموضوع.

## الخصوصية

- كل المعالجة تتم محلياً في متصفحك باستخدام مكتبة [pdf-lib](https://github.com/Hopding/pdf-lib).
- لا خوادم، لا رفع ملفات، لا تتبّع، لا طلبات شبكة إطلاقاً — حتى الخطوط محلية من نظامك.
- تعمل دون إنترنت: احفظ المجلد وافتح `index.html` من جهازك في أي وقت.

## التشغيل محلياً

لا توجد خطوة بناء. انسخ المجلد ثم افتح `index.html` في أي متصفح حديث — هذا كل شيء.

للاختبارات (Node):

```bash
node test/run.js
```

## التقنية

- HTML/CSS/JavaScript خالصة، دون أي إطار عمل أو خطوة بناء.
- [pdf-lib](https://github.com/Hopding/pdf-lib) (رخصة MIT) مضمّنة محلياً في `vendor/pdf-lib.min.js`.
- منطق المعالجة في `pdfops.js` — دوال نقية تعمل في المتصفح وNode معاً، ومغطاة بالاختبارات في `test/run.js`.

## خارطة الطريق

- تحويل PDF إلى صور.
- معاينة مصغّرة للصفحات في أدوات الحذف والتدوير.
- إعادة ترتيب الصفحات داخل الملف.
- التعرف الضوئي على النصوص (OCR) للعربية — لاحقاً.

## المساهمة

المساهمات مرحّب بها: افتح Issue لاقتراح أو بلاغ، أو أرسل Pull Request. حافظ على قاعدتين: لا طلبات شبكة أبداً، والواجهة عربية أولاً.

## الرخصة

MIT — انظر [LICENSE](LICENSE). مكتبة pdf-lib مرخّصة أيضاً برخصة MIT، وإشعار حقوقها محفوظ داخل ملفها في `vendor/`.

---

# Malafaty — Arabic-first PDF Tools

**Fast, private PDF tools — your files never leave your device.**

A set of PDF tools that run entirely in your browser, with a fully Arabic RTL interface. Files are never uploaded, and the app makes zero network requests — disconnect from the internet and everything still works.

**Live demo:** https://mohamedabdellnaser.github.io/arabic-pdf-tools/

## Tools

- **Merge PDF** — combine files in any order (drag or arrow buttons).
- **Split PDF** — extract ranges like `1-3,5,8-10` into one file, or one file per range.
- **Delete pages** — pick pages from a number grid.
- **Rotate pages** — 90° / 180° / 270°, all pages or selected ones.
- **Images to PDF** — JPG/PNG → one PDF (A4 / A5 / Letter / fit-to-image, optional margins).
- **Compress PDF** — light compression via object-stream re-save + metadata stripping, with honest before/after sizes (images are not recompressed).
- **File info** — view metadata and edit title/author/subject.

## Privacy

All processing is local, powered by [pdf-lib](https://github.com/Hopding/pdf-lib) vendored in `vendor/`. No servers, no uploads, no tracking, no webfonts — it works fully offline from `file://`.

## Run locally

No build step: clone the folder and open `index.html`. Tests: `node test/run.js`.

## Roadmap

PDF→images export, page thumbnails, in-file page reordering, Arabic OCR later.

## Contributing

Issues and PRs welcome. Two hard rules: zero network requests, Arabic-first UI.

## License

MIT — see [LICENSE](LICENSE). pdf-lib is MIT-licensed; its notice is preserved in the vendored file.
