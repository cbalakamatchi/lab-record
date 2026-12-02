// Paste this in your Google Sheet: Extensions > Apps Script. Then Deploy > New deployment > Web app
// (Execute as: Me, Who has access: Anyone). Copy the /exec URL into the admin page.
// If you already deployed an older version: Deploy > Manage deployments > pencil > Version: New version > Deploy.
const SECRET = 'CHANGE_ME';   // must match the "Secret key" in the admin page

function T(v) { const s = String(v == null ? '' : v); return /^[=+@-]/.test(s) ? "'" + s : s; }
function say(s) { return ContentService.createTextOutput(s); }

// Run this ONCE from the editor (select "setup" > Run) so the three tabs exist before students start
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  [['Logs', ['Timestamp','Course','Degree','RegNo','Name','Program','Language','Action','Status']],
   ['Submissions', ['Key','Course','RegNo','Name','Program','Language','Date','Attempts','Violations','Aim','Algorithm','ProgramMarks','OutputMarks','Total','Code','Output']],
   ['Links', ['Code','Payload','Created']]].forEach(x => {
    const s = ss.getSheetByName(x[0]) || ss.insertSheet(x[0]);
    if (s.getLastRow() === 0) { s.appendRow(x[1]); s.setFrozenRows(1); }
  });
}

// Short links: students open ?g=...&c=CODE and the page fetches the course data from here
function doGet(e) {
  const code = String((e.parameter && e.parameter.id) || '');
  let out = { ok: false };
  const cache = CacheService.getScriptCache();
  const hit = /^[a-z0-9]{6,12}$/i.test(code) ? cache.get('L' + code) : null;
  if (hit) return ContentService.createTextOutput(JSON.stringify({ ok: true, p: hit })).setMimeType(ContentService.MimeType.JSON);
  if (/^[a-z0-9]{6,12}$/i.test(code)) {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Links');
    if (sh && sh.getLastRow() > 1) {
      const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
      for (let i = vals.length - 1; i >= 0; i--) if (vals[i][0] === code) { out = { ok: true, p: String(vals[i][1]) }; try { cache.put('L' + code, out.p, 21600); } catch (x) {} break; }
    }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) return say('busy');
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.key !== SECRET) return say('forbidden');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (d.action === 'store') {
      if (!/^[a-z0-9]{6,12}$/i.test(String(d.code)) || typeof d.payload !== 'string' || d.payload.length > 45000) return say('bad');
      const sl = ss.getSheetByName('Links') || ss.insertSheet('Links');
      if (sl.getLastRow() === 0) { sl.appendRow(['Code', 'Payload', 'Created']); sl.setFrozenRows(1); }
      const r = sl.getLastRow() + 1;
      sl.getRange(r, 1, 1, 2).setNumberFormat('@').setValues([[d.code, d.payload]]);
      sl.getRange(r, 3).setValue(new Date());
      return say('ok');
    }
    const sh = ss.getSheetByName('Logs') || ss.insertSheet('Logs');
    const H = ['Timestamp','Course','Degree','RegNo','Name','Program','Language','Action','Status'];
    if (sh.getLastRow() === 0) { sh.appendRow(H); sh.setFrozenRows(1); }
    const rows = (d.rows || []).map(r => H.map(h => T(r[h])));
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, H.length).setValues(rows);
    const recs = d.records || [];
    if (recs.length) {
      const s2 = ss.getSheetByName('Submissions') || ss.insertSheet('Submissions');
      const H2 = ['Key','Course','RegNo','Name','Program','Language','Date','Attempts','Violations','Aim','Algorithm','ProgramMarks','OutputMarks','Total','Code','Output'];
      if (s2.getLastRow() === 0) { s2.appendRow(H2); s2.setFrozenRows(1); }
      const keys = s2.getLastRow() > 1 ? s2.getRange(2, 1, s2.getLastRow() - 1, 1).getValues().map(r => r[0]) : [];
      recs.forEach(r => {
        const key = [r.Course, r.RegNo, r.Program].join('|');
        const row = H2.map(h => h === 'Key' ? T(key) : T(String(r[h] == null ? '' : r[h]).slice(0, 40000)));
        const i = keys.indexOf(key);
        if (i >= 0) s2.getRange(i + 2, 1, 1, H2.length).setValues([row]);
        else { s2.appendRow(row); keys.push(key); }
      });
    }
    return say('ok');
  } catch (err) {
    return say('error ' + err);
  } finally { try { lock.releaseLock(); } catch (x) {} }
}
