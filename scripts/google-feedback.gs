/**
 * Chess World feedback -> Google Doc (Google Apps Script).
 *
 * Setup (works in a phone browser too):
 *   1. Open https://script.google.com and tap "New project".
 *   2. Delete what is there, paste this whole file, tap Save.
 *   3. Deploy > New deployment > type "Web app".
 *      Execute as: Me.  Who has access: Anyone.  Tap Deploy, then Authorize access.
 *   4. Copy the "Web app URL" and set it as FEEDBACK_WEBHOOK_URL on the server (Netlify env var).
 *
 * The first report creates a Google Doc called "Chess World - Feedback" in your Drive.
 * Newest reports appear at the top.
 */
function doPost(e) {
  const fb = JSON.parse(e.postData.contents);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const doc = getDoc_();
    const body = doc.getBody();
    const title = (fb.type === 'bug' ? 'Bug' : 'Suggestion') + ' - ' + (fb.user || 'guest') + ' - ' + (fb.at || new Date().toISOString());
    const meta = [fb.contact && 'Contact: ' + fb.contact, fb.page && 'Page: ' + fb.page, fb.device && 'Device: ' + fb.device].filter(Boolean).join('\n');
    // Inserted bottom-up at index 1 (right under the intro line) so the newest report is on top.
    body.insertParagraph(1, '');
    if (meta) body.insertParagraph(1, meta).editAsText().setFontSize(9).setForegroundColor('#777777');
    body.insertParagraph(1, String(fb.message || ''));
    body.insertParagraph(1, title).setHeading(DocumentApp.ParagraphHeading.HEADING2);
    return ContentService.createTextOutput(JSON.stringify({ ok: true, doc: doc.getUrl() })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function getDoc_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('DOC_ID');
  if (id) return DocumentApp.openById(id);
  const doc = DocumentApp.create('Chess World - Feedback');
  doc.getBody().getParagraphs()[0].setText('Bug reports and suggestions from chess-world-play.netlify.app (newest first).');
  props.setProperty('DOC_ID', doc.getId());
  return doc;
}
