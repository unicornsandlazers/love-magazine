/**
 * Love Magazine: bookings, talk proposals and emails.
 * Lives in the Google Sheet (Extensions > Apps Script). Run setup() once, then deploy as a web app.
 * To start a NEW evening, change "Date" in the Evening sheet: old rows stay, the site starts empty.
 * To MOVE the current evening with all its bookings, set MOVE_TO below and run moveEvening().
 */
const SITE = 'https://unicornsandlazers.github.io/love-magazine/';
const REGULAR = { Sofa: 4, Chair: 6, Stairs: 4, Balcony: 4 };
const OVERFLOW = { Floor: 4 };              // opens to guests once the regular seats are gone
const SHEETS = {
  Evening: ['Setting', 'Value'],
  Guests: ['Booked at', 'Evening', 'Seat', 'Name', 'Email', 'Role', 'Status', 'Reminder', 'Token'],
  Talks: ['Proposed at', 'Evening', 'Title', 'Speaker', 'Status', 'About (private)', 'Email', 'Token'],
};
const TALK_STATUS = ['proposed', 'approved', 'declined', 'withdrawn'];

const MOVE_TO = '2027-01-27';

/* ---------- one-time setup ---------- */
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(name => {
    if (ss.getSheetByName(name)) return;
    const sh = ss.insertSheet(name), head = SHEETS[name];
    sh.getRange(1, 1, sh.getMaxRows(), head.length).setNumberFormat('@');   // plain text: no surprise dates or formulas
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
    if (name === 'Evening') sh.getRange(2, 1, 5, 2).setValues([['Date', '2027-01-28'], ['Doors', '18:00'], ['Address', ''], ['Talk slots', '6'], ['Organiser email', Session.getEffectiveUser().getEmail()]]);
    if (name === 'Talks') sh.getRange(2, 5, sh.getMaxRows() - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(TALK_STATUS, true).build());
  });
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onTalkEdit').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('sendReminders').timeBased().everyDays(1).atHour(10).create();
}

/* ---------- web app ---------- */
function doGet(e) {
  const token = e && e.parameter && e.parameter.cancel;
  if (token) return cancelPage_(token);
  return json_({ ok: true, state: state_() });
}
function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'The booking system is busy. Please try again.' });
  try {
    const b = JSON.parse(e.postData.contents);
    let result;
    if (b.action === 'reserve') result = reserve_(b);
    else if (b.action === 'propose') result = propose_(b);
    else throw new UserError('Unknown request.');
    return json_(Object.assign({ ok: true, state: state_() }, result));
  } catch (err) {
    if (!(err instanceof UserError)) console.error(err);
    return json_({ ok: false, error: err instanceof UserError ? err.message : 'Something went wrong. Please try again.', state: state_() });
  } finally { lock.releaseLock(); }
}
class UserError extends Error {}
const json_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

/* ---------- reading ---------- */
const sheet_ = name => SpreadsheetApp.getActive().getSheetByName(name);
function rows_(name) {
  const v = sheet_(name).getDataRange().getDisplayValues(), head = v[0];
  return v.slice(1).map((r, i) => { const o = { row: i + 2 }; head.forEach((h, c) => o[h] = r[c].replace(/^'(?=[=+\-@'])/, '')); return o; });
}
function evening_() {
  const o = {}; rows_('Evening').forEach(r => o[r.Setting] = r.Value.trim());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.Date)) throw new Error('Evening > Date must look like 2027-01-28');
  return o;
}
const guests_ = ev => rows_('Guests').filter(g => g.Evening === ev.Date && g.Status === 'active');
const talks_ = ev => rows_('Talks').filter(t => t.Evening === ev.Date && (t.Status === 'proposed' || t.Status === 'approved'));
function state_() {   // public: no emails, no guest names, no titles before approval
  const ev = evening_();
  return {
    date: ev.Date, doors: ev.Doors, talkSlots: Number(ev['Talk slots']),
    taken: guests_(ev).map(g => g.Seat),
    talks: talks_(ev).sort((a, b) => (a.Status === 'approved' ? 0 : 1) - (b.Status === 'approved' ? 0 : 1))
      .map(t => t.Status === 'approved' ? { status: 'approved', title: t.Title, speaker: t.Speaker } : { status: 'review' }),
  };
}

/* ---------- booking ---------- */
const seatIds_ = g => Object.keys(g).reduce((a, k) => a.concat(Array.from({ length: g[k] }, (_, i) => k + '-' + (i + 1))), []);
const today_ = (plus) => Utilities.formatDate(new Date(Date.now() + (plus || 0) * 864e5), Session.getScriptTimeZone(), 'yyyy-MM-dd');
function text_(v, max, what) {
  const s = String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim();
  if (!s || s.length > max) throw new UserError('Please check this field: ' + what + '.');
  return s;
}
function email_(v) {
  const s = text_(v, 120, 'email').toLowerCase();
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(s)) throw new UserError('Please check your email address.');
  return s;
}
// Every open talk slot keeps one regular seat back for its future speaker.
function checkSeat_(ev, seat, speaker, openSlots) {
  const taken = guests_(ev).map(g => g.Seat), regular = seatIds_(REGULAR), floor = seatIds_(OVERFLOW);
  if (regular.concat(floor).indexOf(seat) < 0) throw new UserError('Please choose a seat.');
  if (taken.indexOf(seat) >= 0) throw new UserError('Someone has just taken this seat. Please choose another one.');
  const free = regular.filter(s => taken.indexOf(s) < 0).length, regularOpen = speaker ? free > 0 : free > openSlots;
  if ((floor.indexOf(seat) >= 0) === regularOpen) throw new UserError('This seat isn’t open right now. Please choose another one.');
}
function open_(ev) {
  if (today_() > ev.Date) throw new UserError('Bookings for this evening are closed.');
}
const slots_ = ev => Math.max(0, Number(ev['Talk slots']) - talks_(ev).length);
// A leading apostrophe keeps text such as "=1+1" from ever becoming a formula.
function add_(name, cells) {
  const sh = sheet_(name), row = sh.getLastRow() + 1;
  if (row > sh.getMaxRows()) sh.insertRowAfter(sh.getMaxRows());
  sh.getRange(row, 1, 1, cells.length).setNumberFormat('@').setValues([cells.map(c => /^[=+\-@']/.test(c) ? "'" + c : c)]);
}
const now_ = () => Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');

// The confirmation goes out before the row is saved: if it can't be sent, nothing is booked and the visitor can retry.
function reserve_(b) {
  const ev = evening_(), name = text_(b.name, 80, 'name'), email = email_(b.email), seat = String(b.seat);
  open_(ev);
  if (guests_(ev).some(g => g.Email === email)) throw new UserError('This email already has a seat. To change it, cancel with the link in your confirmation email first.');
  checkSeat_(ev, seat, false, slots_(ev));
  const token = Utilities.getUuid();
  mail_(email, 'Your seat at Love Magazine', ['Hello ' + name + ',', 'your seat is reserved: ' + seatName_(seat) + '.', details_(ev),
    slots_(ev) ? 'Would you like to give a talk as well? Propose it any time at ' + SITE + ' and tick “I already have a seat”. Your seat stays yours.' : ''], token);
  add_('Guests', [now_(), ev.Date, seat, name, email, 'guest', 'active', '', token]);
  tell_(ev, 'New guest: ' + name, [name + ' (' + email + ') reserved ' + seatName_(seat) + '.']);
}
function propose_(b) {
  const ev = evening_(), title = text_(b.title, 90, 'title'), about = text_(b.about, 1000, 'what is it about'), name = text_(b.name, 80, 'name'), email = email_(b.email);
  open_(ev);
  if (talks_(ev).some(t => t.Email === email)) throw new UserError('You have already proposed a talk for this evening. To change it, withdraw it with the link in your email first.');
  if (!slots_(ev)) throw new UserError('All talk slots have just been filled.');
  // Someone who already has a seat always keeps it, whatever they picked this time.
  const own = guests_(ev).find(g => g.Email === email);
  if (b.hasSeat && !own) throw new UserError('We can’t find a seat under this email. Use the address you reserved with, or untick “I already have a seat”.');
  const seat = own ? own.Seat : String(b.seat || ''), full = guests_(ev).length >= seatIds_(REGULAR).length + seatIds_(OVERFLOW).length;
  if (!own && (seat || !full)) checkSeat_(ev, seat, true, 0);
  const token = own ? own.Token : Utilities.getUuid();
  mail_(email, 'We have your talk proposal', ['Hello ' + name + ',', 'thank you for proposing “' + title + '”. We will read it and let you know by email.', seat ? (own ? 'Your seat stays the same: ' : 'Your seat is held for you: ') + seatName_(seat) + '.' : '', details_(ev)], token);
  add_('Talks', [now_(), ev.Date, title, name, 'proposed', about, email, token]);
  if (own) role_(own, 'speaker');
  else if (seat) add_('Guests', [now_(), ev.Date, seat, name, email, 'speaker', 'active', '', token]);
  tell_(ev, 'New talk proposal: ' + title, [name + ' (' + email + ') proposes “' + title + '”.', about, 'To decide, set its Status in the Talks sheet to approved or declined: ' + SpreadsheetApp.getActive().getUrl()]);
  return { seat: seat, kept: !!own };
}
const role_ = (g, role) => sheet_('Guests').getRange(g.row, SHEETS.Guests.indexOf('Role') + 1).setValue(role);

/* ---------- organiser decides in the Talks sheet ---------- */
function onTalkEdit(e) {
  const r = e.range, col = SHEETS.Talks.indexOf('Status') + 1;
  if (r.getSheet().getName() !== 'Talks' || r.getColumn() !== col || r.getNumRows() !== 1 || r.getNumColumns() !== 1 || r.getRow() < 2) return;
  const t = rows_('Talks').find(x => x.row === r.getRow());
  if (!t || !t.Email || e.oldValue === t.Status) return;
  const ev = evening_(); if (t.Evening !== ev.Date) return;
  if (t.Status === 'approved') mail_(t.Email, 'Your talk is in the programme', ['Hello ' + t.Speaker + ',', '“' + t.Title + '” is now in the Love Magazine programme. You have ten minutes and a TV screen.', details_(ev)], t.Token);
  if (t.Status === 'declined') {
    const g = guests_(ev).find(x => x.Token === t.Token);
    if (g) role_(g, 'guest');
    mail_(t.Email, 'About your talk proposal', ['Hello ' + t.Speaker + ',', 'thank you for proposing “' + t.Title + '”. It won’t be part of this evening’s programme.', g ? 'We would still love to see you there. Your seat stays reserved: ' + seatName_(g.Seat) + '.' : ''], t.Token);
  }
}

/* ---------- cancelling ---------- */
function cancelPage_(token) {   // needs a click, because mail scanners open links on their own
  const g = rows_('Guests').find(x => x.Token === token && x.Status === 'active'), t = rows_('Talks').find(x => x.Token === token && (x.Status === 'proposed' || x.Status === 'approved'));
  const button = (label, talkOnly, dark) => '<p><button style="font:inherit;padding:12px 20px;border:1px solid #111113;border-radius:10px;' + (dark ? 'background:#111113;color:#fff' : 'background:#fff;color:#111113') + '" onclick="go(' + talkOnly + ')">' + label + '</button></p>';
  const seat = g && esc_(seatName_(g.Seat)), talk = t && 'your talk “' + esc_(t.Title) + '”';
  const ask = g && t ? '<p>You have ' + seat + ' and ' + talk + '. What would you like to cancel?</p>' + button('Only my talk, I keep my seat', true, true) + button('Both my talk and my seat', false, false)
    : g || t ? '<p>Cancel ' + (seat || talk) + '?</p>' + button('Yes, cancel', false, true)
    : '<p>This booking has already been cancelled.</p>';
  const html = '<body style="font:17px/1.5 system-ui,sans-serif;max-width:32em;margin:12vh auto;padding:0 20px;color:#111113"><h1 style="font-size:28px">Love Magazine</h1><div id="m">' + ask + '</div>'
    + '<script>function go(talkOnly){var m=document.getElementById("m");m.textContent="One moment";google.script.run.withSuccessHandler(function(){m.textContent=talkOnly?"Your talk is withdrawn. Your seat is still yours.":"Cancelled. Thank you for letting us know."}).withFailureHandler(function(){m.textContent="That did not work. Please open the link again."}).cancelByToken(' + JSON.stringify(String(token)).replace(/</g, '\\u003c') + ',talkOnly)}</script></body>';
  return HtmlService.createHtmlOutput(html).setTitle('Love Magazine').addMetaTag('viewport', 'width=device-width,initial-scale=1');
}
function cancelByToken(token, talkOnly) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (!token) return;
    const own = rows_('Guests').find(x => x.Token === token && x.Status === 'active'), t = rows_('Talks').find(x => x.Token === token && (x.Status === 'proposed' || x.Status === 'approved'));
    const g = talkOnly ? null : own;
    if (talkOnly && own) role_(own, 'guest');
    if (g) sheet_('Guests').getRange(g.row, SHEETS.Guests.indexOf('Status') + 1).setValue('cancelled');
    if (t) sheet_('Talks').getRange(t.row, SHEETS.Talks.indexOf('Status') + 1).setValue('withdrawn');
    if (g || t) tell_(evening_(), 'Cancelled: ' + (g ? g.Name : t.Speaker), [(g ? seatName_(g.Seat) + ' is free again. ' : '') + (t ? 'The talk “' + t.Title + '” is withdrawn and its slot is open.' : '') + (talkOnly && own ? ' They keep ' + seatName_(own.Seat) + '.' : '')]);
  } finally { lock.releaseLock(); }
}

/* ---------- the day before ---------- */
function sendReminders() {
  const ev = evening_(); if (ev.Date !== today_(1)) return;
  const talks = talks_(ev);
  guests_(ev).filter(g => !g.Reminder).forEach(g => {
    const t = talks.find(x => x.Token === g.Token && x.Status === 'approved');
    try {
      mail_(g.Email, 'Tomorrow: Love Magazine', ['Hello ' + g.Name + ',', 'we look forward to seeing you tomorrow. Your seat: ' + seatName_(g.Seat) + '.', t ? 'Your talk: “' + t.Title + '”, ten minutes.' : '', details_(ev)], g.Token);
      sheet_('Guests').getRange(g.row, SHEETS.Guests.indexOf('Reminder') + 1).setValue(now_());
    } catch (err) { console.error(g.Email, err); }
  });
}

/* ---------- moving the evening to another date ----------
   Keeps every seat and talk, then emails everyone the new date. Safe to run again: it only finishes what is left. */
function moveEvening() {
  const store = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(MOVE_TO) || MOVE_TO < today_()) throw new Error('MOVE_TO must be a date from today on, such as 2027-01-27.');
    const ev = evening_(), old = ev.Date; let job = JSON.parse(store.getProperty('move') || 'null');
    if (job && job.to !== MOVE_TO && job.tokens.length) throw new Error('An earlier move to ' + job.to + ' is not finished. Set MOVE_TO back to that date and run this again first.');
    if (old !== MOVE_TO) {
      if (!job || job.to !== MOVE_TO || job.from !== old) {
        if (rows_('Guests').concat(rows_('Talks')).some(x => x.Evening === MOVE_TO)) throw new Error('There are already bookings for ' + MOVE_TO + '. Nothing was changed.');
        const tokens = guests_(ev).concat(talks_(ev)).map(x => x.Token).filter((t, i, all) => all.indexOf(t) === i);
        if (MailApp.getRemainingDailyQuota() < tokens.length) throw new Error('Not enough emails left for today (' + tokens.length + ' needed). Nothing was changed. Try again tomorrow.');
        job = { from: old, to: MOVE_TO, tokens: tokens };
        store.setProperty('move', JSON.stringify(job));
      }
      ['Guests', 'Talks'].forEach(name => rows_(name).filter(x => x.Evening === old).forEach(x => {
        sheet_(name).getRange(x.row, SHEETS[name].indexOf('Evening') + 1).setNumberFormat('@').setValue(MOVE_TO);
        if (name === 'Guests') sheet_(name).getRange(x.row, SHEETS.Guests.indexOf('Reminder') + 1).setValue('');
      }));
      const row = rows_('Evening').find(x => x.Setting === 'Date').row;    // last, so the site switches once the rows are ready
      sheet_('Evening').getRange(row, 2).setNumberFormat('@').setValue(MOVE_TO);
      SpreadsheetApp.flush();
    }
    if (!job || job.to !== MOVE_TO) { console.log('The evening is already on ' + MOVE_TO + '. Nothing to do.'); return; }
    const now = evening_(), guests = guests_(now), talks = talks_(now); let sent = 0;
    job.tokens.slice().forEach(token => {
      const g = guests.find(x => x.Token === token), t = talks.find(x => x.Token === token);
      if (g || t) {
        mail_((g || t).Email, 'New date: Love Magazine is on ' + day_(MOVE_TO), ['Hello ' + (g ? g.Name : t.Speaker) + ',', 'Love Magazine has moved from ' + day_(job.from) + ' to ' + day_(MOVE_TO) + '.',
          (g ? 'Your seat stays the same: ' + seatName_(g.Seat) + '. ' : '') + (t ? 'Your talk “' + t.Title + '” moves with it.' : ''), 'You don’t need to do anything if the new date works for you.', details_(now)], token);
        sent++;
      }
      job.tokens = job.tokens.filter(x => x !== token);
      store.setProperty('move', JSON.stringify(job));
    });
    console.log('Done. The evening is on ' + MOVE_TO + ' with ' + guests.length + ' seats and ' + talks.length + ' talks. Emails sent now: ' + sent + '.');
  } finally { lock.releaseLock(); }
}

/* ---------- mail ---------- */
const esc_ = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const seatName_ = s => s.replace('-', ' ');
function day_(date) {
  const d = date.split('-').map(Number), M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const D = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(Date.UTC(d[0], d[1] - 1, d[2])).getUTCDay()];
  return D + ' ' + d[2] + ' ' + M[d[1] - 1] + ' ' + d[0];
}
function details_(ev) {
  return day_(ev.Date) + ', doors open at ' + ev.Doors + '.\n' + (ev.Address ? 'Address: ' + ev.Address : 'We will send you the address separately.');
}
function link_(token) {
  const p = PropertiesService.getScriptProperties(); let url = ScriptApp.getService().getUrl();
  if (/\/exec$/.test(url || '')) p.setProperty('url', url); else url = p.getProperty('url') || url;
  return url + '?cancel=' + encodeURIComponent(token);
}
function mail_(to, subject, parts, token) {
  const p = parts.filter(Boolean), url = link_(token);
  MailApp.sendEmail({ to: to, subject: subject, name: 'Love Magazine', body: p.concat('If your plans change, let us know here: ' + url).join('\n\n'),
    htmlBody: '<div style="font:16px/1.55 Arial,sans-serif;color:#111113;max-width:34em">' + p.map(x => '<p>' + esc_(x).replace(/\n/g, '<br>') + '</p>').join('') + '<p style="color:#66666e">If your plans change, <a href="' + esc_(url) + '" style="color:#4a7196">cancel here</a> so someone else can take your place.</p></div>' });
}
function tell_(ev, subject, parts) {   // a failed note to the organiser must not undo a booking
  try { MailApp.sendEmail({ to: ev['Organiser email'], subject: '[Love Magazine] ' + subject, name: 'Love Magazine', body: parts.filter(Boolean).join('\n\n') }); } catch (err) { console.error(err); }
}
