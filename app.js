{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DEMO = !CONFIG.apiUrl;

/* ---------- data ----------
   state.talks: [{title, speaker, status: 'approved' | 'review'}]
   state.taken: seat ids. No guest names ever reach the browser. */
const sample = [
  { title: 'Nine hundred kilometres with a badly packed bicycle', speaker: 'Marta', status: 'approved' },
  { title: 'What a sound engineer hears in your kitchen', speaker: 'Tom', status: 'approved' },
  { title: 'My grandmother’s herbarium, page by page', speaker: 'Elin', status: 'approved' },
  { title: 'Learning to lose at chess', speaker: 'Karim', status: 'approved' },
  { title: 'Why I restore radios nobody listens to', speaker: 'Jonas', status: 'approved' },
  { title: 'A year of swimming in cold rivers', speaker: 'Ida', status: 'approved' },
];
const demos = {
  empty: () => ({ talks: [], taken: [] }),
  half: () => ({ talks: [...sample.slice(0, 3), { status: 'review' }], taken: ['Sofa-1', 'Sofa-2', 'Chair-2', 'Chair-5', 'Stairs-2', 'Balcony-1', 'Balcony-2'] }),
  full: () => ({ talks: [...sample], taken: SEATS.map(s => s.id) }),
};
// The Apps Script web app answers every call with { ok, error?, state }.
async function call(body) {
  let r;
  try {
    // text/plain keeps this a "simple" request, which is the only kind Apps Script accepts from another site
    r = await (await fetch(CONFIG.apiUrl, body ? { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) } : {})).json();
  } catch { throw new Error('We couldn’t reach the booking system. Please try again in a moment.'); }
  if (r.state) apply(r.state);
  if (!r.ok) throw new Error(r.error);
  return r;
}
function apply(s) {
  state = { talks: s.talks, taken: s.taken };
  known = true;
  Object.assign(CONFIG, { date: s.date, doors: s.doors, talkSlots: s.talkSlots });
}
const api = DEMO ? {
  async reserve(g) { state.taken.push(g.seat); },
  async propose(t) { state.talks.push({ status: 'review' }); if (t.seat) state.taken.push(t.seat); },
} : { reserve: g => call({ action: 'reserve', ...g }), propose: t => call({ action: 'propose', ...t }) };
async function busy(btn, err, work) {        // one click = one request, errors shown next to the button
  if (btn) btn.disabled = true; if (err) err.hidden = true;
  try { await work(); return true; }
  catch (e) { draw(); const at = $(err?.id) || err; if (at) { at.textContent = e.message; at.hidden = false; } return false; }
  finally { if (btn) btn.disabled = false; }
}

let state = DEMO ? demos.half() : demos.empty(), selected = null, draft = null;

/* ---------- seat rules ----------
   Every open talk slot keeps one regular seat back for its future speaker.
   Floor cushions open once the regular seats available to guests are gone. */
const isFloor = s => !!SECTIONS[s.section].overflow;
const isTaken = s => state.taken.includes(s.id);
const openTalks = () => Math.max(0, CONFIG.talkSlots - state.talks.length);
function availability() {
  const regular = SEATS.filter(s => !isFloor(s) && !isTaken(s)).length;
  const forGuests = Math.max(0, regular - openTalks());
  return { regularOpen: draft ? regular > 0 : forGuests > 0, floorOpen: draft ? regular === 0 : forGuests === 0, forGuests };
}
function status(s) {
  if (isTaken(s)) return 'taken';
  const a = availability();
  return (isFloor(s) ? a.floorOpen : a.regularOpen) ? 'free' : 'held';
}
const seatName = s => `${s.section} ${s.n}`;

/* ---------- drawing ---------- */
let hall = null;
function drawMap() {
  hall?.update(status, selected);
  const regular = SEATS.filter(s => !isFloor(s) || availability().floorOpen || isTaken(s));
  $('booked').textContent = state.taken.length; $('total').textContent = `of ${regular.length} seats`;
  $('bar').style.width = `${state.taken.length / regular.length * 100}%`;
  $('sections').innerHTML = Object.entries(SECTIONS).map(([k, v]) => {
    const all = SEATS.filter(s => s.section === k), later = v.overflow && !availability().floorOpen;
    return `<div><dt>${v.plural || k}<span>${later ? 'opens when the rest is full' : `${all.filter(s => !isTaken(s)).length} of ${all.length} free`}</span></dt><dd>${all.map(s => {
      const st = status(s);
      return `<button class="${st}" data-id="${s.id}" ${st === 'free' ? '' : 'disabled'} aria-pressed="${s.id === selected}" aria-label="${seatName(s)}, ${{ free: 'free', taken: 'taken', held: 'not open yet' }[st]}">${s.n}</button>`;
    }).join('')}</dd></div>`;
  }).join('');
}
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const day = () => { const [y, m, d] = CONFIG.date.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = o => day().toLocaleDateString('en-GB', o);
function drawPanel() {
  const s = SEATS.find(x => x.id === selected), any = SEATS.some(x => status(x) === 'free'), seated = hall?.mode === 'seat';
  $('panel').innerHTML = s
    ? `<h3>${seatName(s)}</h3><p>${s.note || SECTIONS[s.section].note}</p>
      ${hall ? `<button class="btn look" id="sit">${EYE}${seated ? 'Back to the hall' : 'View from this seat'}</button>` : ''}
      <dl class="rows"><div><dt>Date</dt><dd>${fmt({ weekday: 'short', day: 'numeric', month: 'short' })}, doors ${esc(CONFIG.doors)}</dd></div></dl>
      <button class="btn" id="take">${draft ? 'Take this seat and send my talk' : 'Reserve this seat'}</button><p class="error" id="takeError" role="alert" hidden></p>`
    : any ? '<h3>Select a seat</h3><p>You can check the view of the stage from any seat before you reserve it.</p>'
    : `<h3>Fully booked</h3><p>${openTalks() ? 'The remaining seats are reserved for speakers. Give a talk to take one of them.' : 'If someone cancels, their seat becomes available here again.'}</p>`;
  if (!s) return;
  $('take').onclick = () => draft ? sendTalk() : openSeat(s);
  if (hall) $('sit').onclick = seated ? overview : sitDown;
}
function drawTalks() {
  const n = openTalks();
  $('talkNote').textContent = n ? `${n} ${n === 1 ? 'slot is' : 'slots are'} open for proposals.` : 'The programme is complete.';
  $('heroTalk').hidden = !n;
  $('slots').innerHTML = state.talks.map(t => t.status === 'review'
    ? '<li class="review"><h3>Talk under review</h3><p>To be announced</p></li>'
    : `<li><h3>${esc(t.title)}</h3><p>${esc(t.speaker)}</p></li>`).join('')
    + '<li class="open"><p>Open slot</p><button class="btn" data-talk>Give a talk</button></li>'.repeat(n);
}
/* ---------- countdown to doors ---------- */
let known = DEMO;                            // live: the date is only shown once the sheet has answered
function doorsAt() {                         // the moment doors open, whatever time zone the visitor is in
  const [y, m, d] = CONFIG.date.split('-').map(Number), [h, min] = CONFIG.doors.split(':').map(Number), utc = Date.UTC(y, m - 1, d, h, min || 0);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: CONFIG.timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(utc).map(x => [x.type, Number(x.value)]));
  return utc - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - utc);
}
function tick() {
  const left = Math.ceil((doorsAt() - Date.now()) / 1000), el = $('countdown');
  el.hidden = !known || !(left > -6 * 3600);  // gone six hours after doors open
  if (el.hidden) return;
  if (left <= 0) { el.innerHTML = '<dl><div><dd>Doors are open</dd></div></dl>'; return; }
  const parts = [[Math.floor(left / 86400), 'day'], [Math.floor(left / 3600) % 24, 'hour'], [Math.floor(left / 60) % 60, 'minute'], [left % 60, 'second']];
  el.innerHTML = `<p>Doors open in</p><dl>${parts.map(([n, w]) => `<div><dt>${w}${n === 1 ? '' : 's'}</dt><dd>${n}</dd></div>`).join('')}</dl>`;
}
setInterval(tick, 1000);

function draw() {
  $('date').textContent = known ? fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '\u00a0';
  $('time').textContent = CONFIG.doors;
  tick();
  if (selected && status(SEATS.find(s => s.id === selected)) !== 'free') selected = null;
  drawTalks(); drawMap(); drawPanel();
  const a = availability(), free = SEATS.filter(s => status(s) === 'free').length;
  $('speakerBar').hidden = !draft;
  $('hallNote').textContent = draft ? `${free} seats to choose from.`
    : !free ? (openTalks() ? 'Guest seats are fully booked. The remaining seats are reserved for speakers.' : 'This evening is fully booked.')
    : a.floorOpen ? `${free} floor ${free === 1 ? 'cushion is' : 'cushions are'} left.`
    : `${a.forGuests} ${a.forGuests === 1 ? 'seat is' : 'seats are'} left for guests${openTalks() ? `, plus ${openTalks()} reserved for speakers` : ''}.`;
}

/* ---------- actions ---------- */
function openSeat(s) { $('seatTitle').textContent = `Reserve ${seatName(s)}`; $('seatError').hidden = true; $('seatDlg').showModal(); }
function done(title, text) { $('doneTitle').textContent = title; $('doneText').textContent = text; $('doneDemo').hidden = !DEMO; $('doneDlg').showModal(); }
// People who already have a seat skip the seat step and keep the one they have.
function talkDone(r, seat) {
  const mine = SEATS.find(s => s.id === (r?.seat || seat)), kept = r?.kept || !seat;
  done('Your talk is in', `We will review it and get back to you by email.${mine ? ` ${seatName(mine)} ${kept ? 'stays yours' : 'is held for you'}.` : kept && $('tSeat').checked ? ' Your seat stays yours.' : ''}`);
}
async function sendTalk() {
  const seat = selected; let r;
  if (!await busy($('take'), $('takeError') || $('hallNote'), async () => { r = await api.propose({ ...draft, seat: selected || '' }); })) return;
  if (hall?.mode === 'seat') overview();
  draft = selected = null; draw(); talkDone(r, seat); resetTalk();
}
$('seatForm').onsubmit = async e => {
  e.preventDefault();
  const s = SEATS.find(x => x.id === selected);
  if (!await busy(e.submitter, $('seatError'), () => api.reserve({ seat: s.id, name: $('gName').value.trim(), email: $('gMail').value.trim() }))) return;
  if (hall?.mode === 'seat') overview();
  selected = null; e.target.reset(); $('seatDlg').close(); draw();
  done(`${seatName(s)} is yours`, 'Your confirmation email has the address and a link to cancel. A reminder follows the day before.' + (openTalks() ? ' If you decide to give a talk later, you keep this seat.' : ''));
};
const talkLabel = () => { $('talkGo').textContent = $('tSeat').checked ? 'Send my talk' : 'Next: choose your seat'; $('talkError').hidden = true; };
function resetTalk() { $('talkForm').reset(); talkLabel(); }
$('tSeat').onchange = talkLabel;
$('talkForm').onsubmit = async e => {
  e.preventDefault();
  const talk = { title: $('tTitle').value.trim(), about: $('tDesc').value.trim(), name: $('tName').value.trim(), email: $('tMail').value.trim() };
  if ($('tSeat').checked) {
    let r;
    if (!await busy($('talkGo'), $('talkError'), async () => { r = await api.propose({ ...talk, seat: '', hasSeat: true }); })) return;
    $('talkDlg').close(); draw(); talkDone(r, ''); resetTalk(); return;
  }
  draft = talk; selected = null; $('talkDlg').close();
  if (SEATS.every(isTaken)) return sendTalk();
  draw(); $('hall').scrollIntoView();
};
$('speakerBack').onclick = () => { draft = null; selected = null; draw(); $('talkDlg').showModal(); };
$('slots').onclick = e => { if (e.target.closest('[data-talk]')) $('talkDlg').showModal(); };
function pick(id) {
  selected = selected === id ? null : id;
  if (hall?.mode === 'seat') overview();
  drawMap(); drawPanel();
}
$('sections').onclick = e => {
  const id = e.target.closest('button.free')?.dataset.id; if (!id) return;
  pick(id); $('sections').querySelector(`[data-id="${id}"]`).focus({ preventScroll: true });
  if (selected && innerWidth < 900) $('panel').scrollIntoView({ block: 'center' });
};
/* ---------- 3D hall controls ---------- */
function seatView(on) { $('orbit').hidden = on; $('leave').hidden = $('viewName').hidden = !on; }
function overview() { hall.home(); seatView(false); drawPanel(); }
function sitDown() {
  hall.sitIn(selected); $('viewName').textContent = `View from ${seatName(SEATS.find(x => x.id === selected))}`; seatView(true); drawPanel();
  if (innerWidth < 900) $('stage').scrollIntoView({ block: 'center' });
}
$('leave').onclick = overview;
$('orbit').onclick = e => ({ left: () => hall.turn(-0.6), right: () => hall.turn(0.6), in: () => hall.zoom(0.8), out: () => hall.zoom(1.25), home: overview })[e.target.closest('button')?.dataset.do]?.();
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('preview').hidden = !DEMO;
document.querySelectorAll('[data-demo]').forEach(b => b.onclick = () => {
  state = demos[b.dataset.demo](); selected = draft = null; if (hall?.mode === 'seat') overview(); draw();
  document.querySelectorAll('[data-demo]').forEach(x => x.setAttribute('aria-pressed', x === b));
});

draw();
const ready = DEMO ? Promise.resolve() : (async () => {
  $('talkNote').textContent = $('hallNote').textContent = 'Loading the latest availability';
  try { await call(); draw(); }
  catch (e) { SEATS.forEach(s => state.taken.push(s.id)); CONFIG.talkSlots = 0; draw(); $('talkNote').textContent = $('hallNote').textContent = e.message; $('panel').innerHTML = '<h3>Bookings are unavailable</h3><p>Please reload the page in a moment.</p>'; }
})();
// Fonts first: the screen and seat numbers are painted with them.
Promise.all([ready, Promise.race([document.fonts.load('600 20px Inter'), new Promise(r => setTimeout(r, 2500))])]).catch(() => {}).then(() => {
  try {
    hall = createHall($('map'), SEATS, { onPick: id => { pick(id); if (selected && innerWidth < 900) $('panel').scrollIntoView({ block: 'nearest' }); }, title: 'Love Magazine', subtitle: fmt({ day: 'numeric', month: 'long', year: 'numeric' }) });
    window.hall = hall; $('wait').hidden = true; drawMap(); drawPanel();
  } catch (err) { console.warn(err); $('stage').hidden = true; }   // no WebGL: the seat list still works
});
}
