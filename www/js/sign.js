/*
 * "What it plays" on the home page of a standalone tune-to sign
 * (home/tuneto.php): the sequences it loops and its hours.  Both are ordinary
 * FPP data, one playlist and one schedule entry with a fixed name, so the
 * playlist editor and the scheduler show and change them too.
 */
'use strict';

const SIGN = 'Tune-to sign';
const P = {
	list: null, // the playlist, or null when there is none yet
	entry: null, // its schedule entry
	others: 0, // schedule entries for anything else
	picked: [], // file names
	times: null,
	touched: false
};

const signOn = () => !!S.status && num(S.status.status) !== 0;

async function loadSign () {
	const [local, schedule, names] = await Promise.all([api('sequence'), api('schedule'), api('playlists')]);
	const list = names.includes(SIGN) ? await api('playlist/' + enc(SIGN)) : null;
	if (P.touched) return;
	S.local = Array.isArray(local) ? local.map(String) : [];
	P.list = list;
	P.entry = schedule.find(e => e.playlist === SIGN) || null;
	P.others = schedule.filter(e => num(e.enabled) && e.playlist !== SIGN).length;
	P.picked = ((list && list.mainPlaylist) || []).map(e => e.sequenceName).filter(Boolean);
	if (changed('sign', [S.local, list, P.entry, P.others])) drawForm();
}

function drawForm () {
	const files = [...new Set([...P.picked, ...S.local.map(n => n + '.fseq')])];
	$('signList').replaceChildren(...(files.length ? files.map(file => el('label', { class: 'd-flex align-items-center gap-3 py-2 border-top' },
		el('input', { type: 'checkbox', class: 'form-check-input mt-0 flex-shrink-0', checked: P.picked.includes(file), onchange: e => {
			P.picked = e.target.checked ? [...P.picked, file] : P.picked.filter(f => f !== file);
			P.touched = true;
		} }),
		el('span', { class: 'flex-grow-1 home-shrink text-break' }, songName(file)),
		S.local.includes(songName(file)) ? '' : el('span', { class: 'home-pill text-danger' }, 'Missing here')))
		: [el('p', { class: 'mb-0' }, 'There are none yet. Send them from xLights with FPP Connect, or upload them in the File Manager.')]));

	const e = P.entry;
	const always = e && e.startTime === '00:00:00' && /^24:/.test(e.endTime);
	const kind = e && !num(e.enabled) ? 'hand' : e && !always ? 'hours' : 'always';
	const radio = (value, text) => el('label', { class: 'd-flex align-items-center gap-2 py-2' }, el('input', { type: 'radio', class: 'form-check-input mt-0 flex-shrink-0', name: 'hours', value, checked: value === kind }), text);
	const from = timeField('Turns on', e && !always ? e.startTime : 'SunSet', e && !always ? e.startTimeOffset : 0);
	const to = timeField('Turns off', e && !always ? e.endTime : '22:30:00', e && !always ? e.endTimeOffset : 0);
	const times = el('div', { class: 'row g-3 pt-2' }, el('div', { class: 'col-sm-6' }, from.node), el('div', { class: 'col-sm-6' }, to.node));
	const box = $('signTimes');
	box.replaceChildren(...[radio('always', 'All the time'), radio('hours', 'Every night, at set hours'), radio('hand', 'Only when I turn it on'), times,
		P.others ? el('p', { class: 'text-body-secondary mb-0 mt-2' }, 'This sign also has ' + plural(P.others, 'other schedule entry', 'other schedule entries') + '. ', el('a', { href: 'scheduler.php' }, 'Open the full schedule')) : ''].filter(Boolean));
	const sync = () => times.classList.toggle('d-none', box.querySelector('[name=hours]:checked').value !== 'hours');
	box.oninput = () => { P.touched = true; sync(); };
	sync();
	P.times = () => {
		const how = box.querySelector('[name=hours]:checked').value;
		if (how !== 'hours') return { enabled: how === 'always' ? 1 : 0, startTime: '00:00:00', startTimeOffset: 0, endTime: '24:00:00', endTimeOffset: 0 };
		const [startTime, startTimeOffset] = from.read(false);
		const [endTime, endTimeOffset] = to.read(true);
		if (startTime === endTime && startTimeOffset === endTimeOffset) throw new Error('It turns on and off at the same time.');
		return { enabled: 1, startTime, startTimeOffset, endTime, endTimeOffset };
	};
}

// Called by draw() in js/panels.js
function drawSign () {
	if (!changed('signHead', [signOn(), doing(), !!P.list])) return;
	$('signSay').textContent = doing();
	$('signTools').replaceChildren(...[
		signOn() ? el('button', { type: 'button', class: 'btn btn-secondary', onclick: act(() => command('Stop Now')) }, 'Turn it off now')
			: P.list ? el('button', { type: 'button', class: 'btn btn-secondary', onclick: act(() => command('Start Playlist', SIGN, true, false)) }, 'Turn it on now') : ''
	].filter(Boolean));
}

const saveSign = act(async () => {
	if (!P.picked.length) throw new Error('Pick at least one sequence.');
	const times = P.times();
	// What is in the playlist stays as it is, as long as it is still picked
	const before = (P.list && P.list.mainPlaylist) || [];
	const entries = before.filter(e => !e.sequenceName || P.picked.includes(e.sequenceName));
	for (const file of P.picked) {
		if (entries.some(e => e.sequenceName === file)) continue;
		const meta = await api('sequence/' + enc(file) + '/meta').catch(() => ({}));
		entries.push({ type: 'sequence', enabled: 1, playOnce: 0, sequenceName: file, duration: Math.round(num(meta.NumFrames) * num(meta.StepTime) / 10) / 100 });
	}
	const list = { name: SIGN, version: 4, loopCount: 0, desc: 'Made by the Tune-to home page', random: 0, leadIn: [], leadOut: [], ...(P.list || {}), repeat: 1, mainPlaylist: entries };
	list.playlistInfo = { ...(list.playlistInfo || {}), total_duration: entries.reduce((sum, e) => sum + num(e.duration), 0), total_items: entries.length };
	const names = await api('playlists');
	await api(names.includes(SIGN) ? 'playlist/' + enc(SIGN) : 'playlists', 'POST', list);

	const schedule = await api('schedule');
	const at = schedule.findIndex(e => e.playlist === SIGN);
	const entry = { sequence: 0, day: 7, repeat: 1, startDate: '0000-01-01', endDate: '0000-12-31', stopType: 1, playlist: SIGN, command: '', ...(at < 0 ? {} : schedule[at]), ...times };
	if (at < 0) schedule.push(entry);
	else schedule[at] = entry;
	await api('schedule', 'POST', schedule);
	await api('schedule/reload', 'POST', '');
	P.touched = false;
	await loadSign();
	setTimeout(poll, 500);
	toast('Saved');
});

$('signForm').addEventListener('submit', e => { e.preventDefault(); saveSign(); });
window.addEventListener('beforeunload', e => { if (P.touched) e.preventDefault(); });
load(loadSign);
setInterval(() => { if (!document.hidden) load(loadSign); }, 30000);
