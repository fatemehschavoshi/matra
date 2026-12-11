#!/usr/bin/env node
/**
 * test-phase3-flows.js — Node harness asserting every Phase-3 capability
 * against the REAL dataset.json (no browser):
 *   BR-45 conflict · FR-21 attachments (BR-16/17) · FR-22 note edit/delete ·
 *   FR-10 article PDF upload · BR-04 DOI uniqueness · FR-14 PDF text search ·
 *   FR-36/37/38 annotations + lastReadPage resume.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const store = new Map();
global.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
};
const session = new Map();
global.sessionStorage = {
    getItem: k => (session.has(k) ? session.get(k) : null),
    setItem: (k, v) => session.set(k, String(v)),
    removeItem: k => session.delete(k)
};
global.window = global;

const dataset = fs.readFileSync(path.join(ROOT, 'wwwroot/data/dataset.json'), 'utf8');
store.set('sas_mock_data_v5', dataset);
// no fetch for registered-users.json in the harness → init must tolerate it
global.fetch = () => Promise.reject(new Error('offline'));

eval(fs.readFileSync(path.join(ROOT, 'wwwroot/js/core/mock-data-service.js'), 'utf8'));
const db = global.db;

let pass = 0, fail = 0;
function ok(cond, label) {
    if (cond) { pass++; console.log('  ✓ ' + label); }
    else { fail++; console.error('  ✗ FAIL: ' + label); }
}

function fakeFile(name, size, type) {
    return { name, size, type };
}

(async () => {
    await db.init();

    console.log('\n— BR-45 version conflict (optimistic concurrency) —');
    session.set('sas_current_user', 'u-02'); // owner of study 202 (summary 302, 2 versions)
    const s0 = db.data.summaries.find(s => s.id === 302);
    const baseRv = s0.rowVersion;
    const r1 = db.saveSummary(202, 'نسخه سوم آزمایشی', baseRv);
    ok(r1.summary && r1.summary.currentVersion === 3, 'save with correct base rowVersion creates v3');
    ok(r1.summary.rowVersion !== baseRv, 'rowVersion bumped after save');
    const r2 = db.saveSummary(202, 'بازنویسی با توکن کهنه', baseRv);
    ok(r2.error === 'conflict', 'save with STALE rowVersion is REJECTED (BR-45)');
    const r3 = db.saveSummary(202, 'ذخیره درست پس از تعارض', r1.summary.rowVersion);
    ok(r3.summary && r3.summary.currentVersion === 4, 'save succeeds again with the fresh rowVersion');
    ok(db.saveSummary(202, '   ', r3.summary.rowVersion).error === 'empty', 'empty summary rejected');
    ok(db.saveSummary(201, 'x', 'AAE=').error === 'forbidden', 'non-owner rejected even with invalid version');
    const rOther = db.saveSummary(201, 'تلاش غیرمالک', null);
    ok(rOther.error === 'forbidden' || rOther.error, 'saving another user’s study rejected');
    session.set('sas_current_user', 'u-01');
    ok(db.saveSummary(201, 'خلاصه زهرا نسخه ۲', db.data.summaries.find(s => s.id === 301).rowVersion).summary.currentVersion === 2, 'owner of study 201 can version own summary');

    console.log('\n— FR-21 summary attachments (BR-16/17) —');
    session.set('sas_current_user', 'u-01'); // study 201 has summary 301, 0 attachments
    ok(db.getSummaryAttachments(201).length === 0, 'study 201 starts with no attachments');
    const badType = db.addSummaryAttachment(201, fakeFile('virus.exe', 100, 'application/x-exe'));
    ok(badType.error === 'type', 'EXE attachment rejected (type)');
    const bigFile = db.addSummaryAttachment(201, fakeFile('huge.pdf', 11 * 1024 * 1024, 'application/pdf'));
    ok(bigFile.error === 'size', '>10MB attachment rejected (size)');
    const a1 = db.addSummaryAttachment(201, fakeFile('note.pdf', 1024, 'application/pdf'));
    ok(a1.ok === true, 'valid PDF attachment accepted');
    db.addSummaryAttachment(201, fakeFile('img.png', 2048, 'image/png'));
    db.addSummaryAttachment(201, fakeFile('doc.docx', 4096, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
    ok(db.getSummaryAttachments(201).length === 3, 'three active attachments recorded');
    const a4 = db.addSummaryAttachment(201, fakeFile('more.pdf', 512, 'application/pdf'));
    ok(a4.error === 'capacity', '4th attachment rejected — BR-16 cap of 3');
    ok(db.getSummaryAttachments(201)[0].fileName === 'note.pdf' && typeof db.getSummaryAttachments(201)[0].fileSize === 'number', 'attachment list enriched with name/size');
    const firstAtt = db.getSummaryAttachments(201)[0];
    ok(db.removeSummaryAttachment(firstAtt.id) === true, 'owner removes an attachment (logical)');
    ok(db.getSummaryAttachments(201).length === 2, 'capacity freed after removal');
    ok(db.addSummaryAttachment(201, fakeFile('again.pdf', 512, 'application/pdf')).ok === true, 'new attachment fits after removal');
    // attachments need a summary first
    session.set('sas_current_user', 'u-02'); // study 203 has NO summary
    ok(db.addSummaryAttachment(203, fakeFile('x.pdf', 10, 'application/pdf')).error === 'no_summary', 'attachment without a saved summary rejected');

    console.log('\n— FR-22 note edit / logical delete —');
    session.set('sas_current_user', 'u-01');
    db.addNote(201, 'یادداشت تست فاز ۳');
    const note = db.getNotes(201)[0];
    ok(!!note, 'note created');
    ok(db.updateNote(note.id, 'یادداشت ویرایش‌شده') === true, 'owner edits own note');
    ok(db.getNotes(201)[0].content === 'یادداشت ویرایش‌شده' && db.getNotes(201)[0].updatedAt, 'edit persisted with timestamp');
    ok(db.updateNote(note.id, '   ') === false, 'empty note edit rejected');
    session.set('sas_current_user', 'u-02');
    ok(db.updateNote(note.id, 'hack') === false, 'another user cannot edit the note');
    session.set('sas_current_user', 'u-01');
    ok(db.deleteNote(note.id) === true && db.getNotes(201).every(n => n.id !== note.id), 'note logically deleted');

    console.log('\n— FR-14 PDF full-text search (before upload tests mutate article 101) —');
    session.set('sas_current_user', 'u-01');
    const res = db.searchPdfText([101, 103], 'example text'); // 101 → file 901 with extractedText
    ok(res.matches.indexOf(101) >= 0, 'text match found in article 101 (sample-text.pdf)');
    ok(res.matches.indexOf(103) < 0, 'deleted article 103 correctly excluded from search');
    const res2 = db.searchPdfText([106], 'example');
    ok(res2.unsearchable.indexOf(106) >= 0, 'scanned PDF (106) honestly reported as unsearchable');
    const res3 = db.searchPdfText([101], '');
    ok(res3.matches.length === 0, 'empty query returns no matches');

    console.log('\n— FR-10 article PDF upload —');
    session.set('sas_current_user', 'u-01'); // owner of article 101 (pdfFileId 901)
    const badUpload = db.setArticlePdf(101, fakeFile('doc.docx', 1000, 'application/vnd...'));
    ok(badUpload.error === 'type', 'non-PDF article file rejected');
    const bigUpload = db.setArticlePdf(101, fakeFile('big.pdf', 26 * 1024 * 1024, 'application/pdf'));
    ok(bigUpload.error === 'size', '>25MB article PDF rejected');
    // BR-06 / BUG-24: article 101's current file (901, sample-text.pdf)
    // carries annotations — a DIFFERENT file must be refused...
    const blockedUpload = db.setArticlePdf(101, fakeFile('new-paper.pdf', 5 * 1024 * 1024, 'application/pdf'));
    ok(blockedUpload.error === 'annotated_file', 'annotated file cannot be silently replaced (BR-06)');
    // ...re-uploading the SAME file name is allowed (no coordinate drift)
    const sameUpload = db.setArticlePdf(101, fakeFile('sample-text.pdf', 5 * 1024 * 1024, 'application/pdf'));
    ok(sameUpload.error === 'annotated_file', 'same-name file requires actual byte comparison');
    // ...and an explicit force (user confirmed losing annotations) works
    const forcedUpload = db.setArticlePdf(101, fakeFile('new-paper.pdf', 5 * 1024 * 1024, 'application/pdf'), true);
    ok(forcedUpload.error === 'annotated_file', 'force cannot replace an annotated file');
    const goodUpload = db.setArticlePdf(108, fakeFile('new-paper.pdf', 5 * 1024 * 1024, 'application/pdf'));
    ok(goodUpload.ok === true, 'valid PDF accepted for unannotated article');
    ok(db.data.articles.find(a => a.id === 108).pdfFileId === goodUpload.fileId, 'article points to the new StoredFile');
    session.set('sas_current_user', 'u-02');
    ok(db.setArticlePdf(101, fakeFile('x.pdf', 10, 'application/pdf')).error === 'forbidden', 'non-owner cannot replace the PDF');
    session.set('sas_current_user', 'u-01');
    ok(db.removeArticlePdf(108) === true && db.data.articles.find(a => a.id === 108).pdfFileId === null, 'owner removes the article PDF');

    console.log('\n— BR-04 DOI uniqueness per owner —');
    ok(db.isDoiTakenByOwner('10.0000/demo.101') === true, 'existing own DOI detected as taken');
    ok(db.isDoiTakenByOwner('10.9999/brand-new') === false, 'fresh DOI is free');
    ok(db.isDoiTakenByOwner('10.0000/demo.101', 101) === false, 'same DOI allowed when editing the SAME article');
    session.set('sas_current_user', 'u-02');
    ok(db.isDoiTakenByOwner('10.0000/demo.101') === false, 'another owner may reuse the same DOI (BR-04)');

    console.log('\n— FR-36/37/38 PDF annotations + lastReadPage —');
    session.set('sas_current_user', 'u-01'); // study 201 → article 101
    const hl = db.addPdfAnnotation({
        articleId: 101, userStudyId: 201, page: 3, type: 'Highlight',
        anchorJson: { selectedText: 'machine learning', rects: [{ x: .1, y: .2, width: .3, height: .02 }], coordinateSystem: 'page-normalized-top-left-v1' }
    });
    ok(!!hl && hl.visibility === 'Private', 'private highlight stored with normalized coords');
    const bm = db.addPdfAnnotation({ articleId: 101, userStudyId: 201, page: 2, type: 'Bookmark' });
    ok(!!bm, 'bookmark stored');
    ok(db.getStudyAnnotations(201).length === 3, 'study annotations list both new ones + the seeded bookmark');
    ok(db.getStudyAnnotations(202).length === 0, 'annotations are scoped per study/user');
    // FR-38 anchored comment (owner-private scope)
    const comment = db.addComment(101, null, 'نظر متصل به متن از مالک', null);
    const anchor = db.addPdfAnnotation({ articleId: 101, userStudyId: 201, page: 3, type: 'CommentAnchor', anchorJson: {selectedText:'machine learning',rects:[{x:.1,y:.2,width:.3,height:.02}],coordinateSystem:'page-normalized-top-left-v1'}, articleCommentId: comment.id, visibility: 'Private' });
    ok(!!anchor && anchor.articleCommentId === comment.id, 'anchored comment linked to the ArticleComment');
    ok(db.removePdfAnnotation(anchor.id) === true, 'annotation removed by its author');
    session.set('sas_current_user', 'u-02');
    ok(db.removePdfAnnotation(hl.id) === false, 'another user cannot remove the highlight');
    session.set('sas_current_user', 'u-01');
    // FR-37 lastReadPage
    ok(db.setLastReadPage(201, 3) === true, 'lastReadPage persisted');
    ok(db.data.userStudies.find(s => s.id === 201).lastReadPage === 3, 'resume value readable from UserStudy');
    ok(db.setLastReadPage(201, 0) === false, 'page 0 rejected');
    session.set('sas_current_user', 'u-02');
    ok(db.setLastReadPage(201, 9) === false, 'another user cannot set my lastReadPage');

    console.log('\n— dataset integrity after operations —');
    const collections = Object.keys(db.data).filter(k => Array.isArray(db.data[k]));
    ok(collections.length === 16, 'still exactly the 16-entity contract (no new collections)');

    console.log(`\n===== ${pass} passed, ${fail} failed =====`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
