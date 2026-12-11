#!/usr/bin/env node
/**
 * test-phase2-flows.js — Node harness that boots MockDataService with the
 * REAL dataset.json (no browser) and asserts every Phase-2 flow:
 *   P-18 archive · P-23 sharing (BR-21/23/24/25) · P-24 discussion
 *   (FR-26/27) · P-27 review detail (FR-29..32, BR-34/35) · P-40 inactive.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

// --- minimal browser shims ---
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
global.window = global; // service attaches window.db

// pre-seed localStorage with the real dataset so init() skips fetch
const dataset = fs.readFileSync(path.join(ROOT, 'wwwroot/data/dataset.json'), 'utf8');
store.set('sas_mock_data_v5', dataset);

eval(fs.readFileSync(path.join(ROOT, 'wwwroot/js/core/mock-data-service.js'), 'utf8'));
const db = global.db;

let pass = 0, fail = 0;
function ok(cond, label) {
    if (cond) { pass++; console.log('  ✓ ' + label); }
    else { fail++; console.error('  ✗ FAIL: ' + label); }
}

(async () => {
    await db.init();

    console.log('\n— P-18 Archive (FR-15) —');
    session.set('sas_current_user', 'u-03');
    const archived = db.getArchivedArticles('u-03');
    ok(archived.length === 1 && archived[0].id === 104, 'u-03 sees archived article 104');
    ok(Array.isArray(archived[0].categories), 'archived article is enriched with categories');
    ok(db.getArchivedArticles('u-01').length === 0, 'u-01 has no archived articles');
    session.set('sas_current_user', 'u-01'); // owner of article 101
    ok(db.archiveArticle(101) === true, 'u-01 (owner) can archive article 101');
    const sharesBeforeRestore = db.getSharesForArticle(101).filter(s => !s.revokedAt).length;
    ok(db.unarchiveArticle(101) === true, 'restore from archive works');
    ok(db.getSharesForArticle(101).filter(s => !s.revokedAt).length === sharesBeforeRestore,
        'archive/restore does NOT touch valid shares (spec: آرشیو اشتراک‌ها را لغو نمی‌کند)');
    ok(db.archiveArticle(102) === false, 'non-owner cannot archive someone else’s article');

    console.log('\n— P-23 Sharing (FR-23/24/25, BR-21/23) —');
    session.set('sas_current_user', 'u-01'); // owner of article 101
    // BR-21: administrator cannot be a recipient
    ok(db.createShare(101, 'u-06', 'View') === null, 'sharing with Administrator is rejected (BR-21)');
    // share with self
    ok(db.createShare(101, 'u-01', 'View') === null, 'sharing with self is rejected');
    // inactive recipient
    ok(db.createShare(101, 'u-07', 'View') === null, 'inactive recipient is rejected');
    // valid new share (u-04 is Student+Supervisor → eligible)
    const s = db.createShare(101, 'u-04', 'ViewComment');
    ok(s && s.permission === 'ViewComment', 'Student+Supervisor is an eligible recipient (BR-21)');
    // BR-23: an active share changes permission in place.
    const s2 = db.createShare(101, 'u-04', 'View');
    ok(s2 && s2.id === s.id, 'active share updates in place (BR-23)');
    const forArt = db.getSharesForArticle(101);
    const activeForU04 = forArt.filter(x => x.recipientUserId === 'u-04' && !x.revokedAt);
    ok(activeForU04.length === 1, 'only ONE active share per recipient (BR-23)');
    // FR-24: change permission on the same record
    const before = activeForU04[0];
    ok(db.updateSharePermission(before.id, 'ViewComment') === true, 'permission change on the SAME record (FR-24)');
    const after = db.getSharesForArticle(101).find(x => x.id === before.id);
    ok(after.permission === 'ViewComment' && after.updatedAt !== null, 'permission update is persisted with timestamp');
    // FR-25 revoke
    ok(db.revokeShare(before.id) === true, 'owner can revoke a share (FR-25)');
    ok(db.revokeShare(before.id) === false, 'double revoke is rejected');
    const afterRevoke = db.createShare(101, 'u-04', 'View');
    ok(afterRevoke && afterRevoke.id !== before.id, 'new period only after revocation (BR-25)');
    const past = db.getSharesForArticle(101).filter(x => x.revokedAt);
    ok(past.length >= 2, 'past periods remain visible to the owner (سوابق دوره‌های قبلی)');

    console.log('\n— P-24 Discussion (FR-26/27, BR-28/29) —');
    session.set('sas_current_user', 'u-01'); // owner
    const ownerNote = db.addComment(101, null, 'یادداشت خصوصی مالک', null);
    ok(ownerNote !== null, 'owner posts an OwnerOnly comment (articleShareId=null)');
    const reply = db.addComment(101, 502, 'پاسخ مالک در دوره ۵۰۲', 602);
    ok(reply !== null && reply.parentCommentId === 602, 'reply is bound to the same thread + parent');
    session.set('sas_current_user', 'u-02'); // recipient of active ViewComment share 502
    const c2 = db.addComment(101, 502, 'نظر گیرنده در دوره فعال', null);
    ok(c2 !== null, 'recipient with active ViewComment share can comment (FR-26)');
    ok(db.addComment(101, null, 'نباید شود', null) === null, 'recipient CANNOT post into the OwnerOnly scope');
    ok(db.addComment(101, 503, 'نباید شود', null) === null, 'recipient of a View-only share CANNOT comment');
    ok(db.addComment(101, 501, 'نباید شود', null) === null, 'comments in a REVOKED period are rejected');
    // FR-27 edit own comment
    session.set('sas_current_user', 'u-01');
    ok(db.editComment(c2.id, 'ویرایش نامعتبر') === false, 'editing someone else’s comment is rejected (FR-27)');
    session.set('sas_current_user', 'u-02');
    ok(db.editComment(c2.id, 'متن ویرایش‌شده گیرنده') === true, 'author can edit own comment');
    const edited = db.data.articleComments.find(x => x.id === c2.id);
    ok(edited.updatedAt !== null, 'edit timestamp recorded');
    ok(db.editComment(c2.id, '') === false, 'empty comment text rejected');
    // BR-29 owner hide
    session.set('sas_current_user', 'u-01');
    ok(db.hideComment(c2.id) === true, 'owner can hide an inappropriate comment (BR-29)');
    session.set('sas_current_user', 'u-03');
    ok(db.hideComment(c2.id) === false, 'non-owner cannot hide');
    // delete own (logical)
    session.set('sas_current_user', 'u-02');
    ok(db.deleteComment(c2.id) === true, 'author logical-deletes own comment');
    ok(db.data.articleComments.find(x => x.id === c2.id).isDeleted === true, 'logical delete flag set');

    console.log('\n— P-27 Review details (FR-29..32, BR-34/35) —');
    session.set('sas_current_user', 'u-04'); // supervisor
    const g = db.getGrantById(701);
    ok(g !== null, 'supervisor u-04 opens grant 701');
    ok(g.studentName === 'فاطمه' && g.article && g.article.id === 101, 'grant is enriched with student + article');
    ok(g.canViewSummary === true, 'grant 701 has summary permission');
    ok(Array.isArray(g.revisions) && g.revisions.length >= 1, 'summary revisions are exposed');
    ok(Array.isArray(g.attachments), 'summary attachments are exposed (read-only)');
    session.set('sas_current_user', 'u-05');
    ok(db.getGrantById(701) === null, 'another supervisor CANNOT open this grant (FR-29 gate)');
    session.set('sas_current_user', 'u-01');
    ok(db.getGrantById(701) === null, 'the student themself CANNOT open P-27');
    session.set('sas_current_user', 'u-04');
    // BR-34 duplicate active feedback per revision
    const fb = db.submitFeedback(701, 312, 'بازخورد تست', 4);
    ok(fb === null, 'duplicate active feedback for the same revision rejected (BR-34 — revision 312 already has feedback 801)');
    const rev313 = db.revisionsOf = (g.revisions.find(r => r.id !== 312) || g.revisions[0]);
    const fb2 = db.submitFeedback(701, rev313.id, 'بازخورد برای نسخه دیگر', 5);
    ok(fb2 !== null && fb2.score === 5, 'feedback for a different revision is accepted');
    ok(db.submitFeedback(701, rev313.id, '', 3) === null, 'empty feedback text rejected (BR-34)');
    ok(db.submitFeedback(701, rev313.id, 'x', 9) === null, 'score out of 1..5 rejected (BR-35)');
    // BR-35 edit + retract
    ok(db.updateFeedback(fb2.id, 'متن اصلاح‌شده', 3) === true, 'supervisor edits own feedback while grant is active (BR-35)');
    const editedFb = db.data.summaryFeedbacks.find(f => f.id === fb2.id);
    ok(editedFb.text === 'متن اصلاح‌شده' && editedFb.score === 3 && editedFb.updatedAt !== null, 'feedback edit persisted');
    ok(db.retractFeedback(fb2.id) === true, 'retract feedback (BR-35)');
    const unscored=db.submitFeedback(701,rev313.id,'بدون امتیاز','');
    ok(unscored!==null && unscored.score===null, 'empty score is allowed (optional)');
    session.set('sas_current_user', 'u-05');
    ok(db.updateFeedback(801, 'hack', 1) === false, 'another supervisor cannot edit this feedback');
    // revoked grant → getGrantById still returns it so P-27 can detect & bounce
    session.set('sas_current_user', 'u-05');
    const rg = db.getGrantById(704);
    ok(rg !== null && rg.revokedAt !== null, 'revoked grant is detectable (P-27 shows no-fresh-access)');

    console.log('\n— P-40 Inactive account (BR-40) —');
    const users = db.data.users;
    ok(users.find(u => u.id === 'u-07').isActive === false, 'u-07 is the inactive test account (redirects to P-40 on login)');
    ok(users.find(u => u.id === 'u-07').roles.length === 1, 'inactive account has a plain Student role');

    console.log(`\n===== ${pass} passed, ${fail} failed =====`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
