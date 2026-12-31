/*
 * The Show player home page (home/show.php): one screen to play, edit and
 * schedule playlists.  Plain JavaScript against the FPP API; nothing here is
 * shared with fpp.js, which this page does not load.
 */
'use strict';

const $ = id => document.getElementById(id);
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SECTIONS = ['leadIn', 'mainPlaylist', 'leadOut'];
const DAY_SECONDS = 86400;
// The night belongs to the day it started on until this hour.
const DAY_STARTS = 4;

const S = {
	status: null, // api/fppd/status, or null while fppd doesn't answer
	names: [],
	view: '', // the playlist shown
	lists: {}, // name -> the playlist as saved
	running: {}, // name -> the playlist as it was when fppd last read it
	schedule: null,
	items: [], // what the schedule works out to for the days shown
	day: 0, // days from today
	tab: 'playlist',
	dragging: false
};

// ---- small helpers --------------------------------------------------------

function el (tag, props, ...children) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(props || {})) {
		if (value === null || value === undefined || value === false) continue;
		if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
		else if (key === 'value' || key === 'checked') node[key] = value;
		else node.setAttribute(key, value === true ? '' : value);
	}
	node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false && c !== ''));
	return node;
}

const icon = name => el('i', { class: 'fas fa-' + name, 'aria-hidden': 'true' });
const enc = encodeURIComponent;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const copy = value => JSON.parse(JSON.stringify(value));
const num = value => Number(value) || 0;
const stem = file => String(file || '').split('/').pop().replace(/\.[^.]+$/, '');

// Rebuild a part of the page only when what it shows has changed, so a poll
// doesn't take the focus or the scroll position away.
const drawn = {};
function changed (key, value) {
	const text = JSON.stringify(value);
	if (drawn[key] === text) return false;
	drawn[key] = text;
	return true;
}

async function api (path, method, body) {
	const options = { method: method || 'GET', cache: 'no-store' };
	if (body !== undefined) {
		options.body = typeof body === 'string' ? body : JSON.stringify(body);
		options.headers = { 'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/json' };
	}
	const reply = await fetch('api/' + path, options);
	const text = await reply.text();
	let data = text;
	try {
		data = JSON.parse(text);
	} catch (e) {
		// not every reply is JSON
	}
	if (!reply.ok) {
		throw new Error((data && (data.Message || data.message)) || 'FPP answered with an error (' + reply.status + ').');
	}
	return data;
}

async function command (name, ...args) {
	await api('command', 'POST', { command: name, args: args.map(String) });
	setTimeout(poll, 250);
}

// Run something for a click, and say so when it fails.
function act (work) {
	return async () => {
		try {
			await work();
		} catch (e) {
			toast(e instanceof TypeError ? 'This player isn’t answering.' : e.message);
		}
	};
}

let toastTimer = 0;
function toast (text, undo) {
	const box = $('toast');
	box.replaceChildren(
		el('span', {}, text),
		undo ? el('button', { type: 'button', class: 'btn btn-link link-light fw-bold', onclick: () => { hideToast(); undo(); } }, 'Undo') : ''
	);
	box.classList.replace('d-none', 'd-flex');
	clearTimeout(toastTimer);
	toastTimer = setTimeout(hideToast, undo ? 8000 : 5000);
}
function hideToast () {
	$('toast').classList.replace('d-flex', 'd-none');
}

// ---- time, in the player's time zone ----------------------------------------

const zoneFormat = new Intl.DateTimeFormat('en-US', {
	timeZone: SHOW_PLAYER.timeZone || undefined,
	hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'
});

function zoned (epoch) {
	const p = {};
	zoneFormat.formatToParts(epoch * 1000).forEach(part => { p[part.type] = Number(part.value); });
	return p;
}

// Days since 1970 of a calendar date, and back
const dayNumber = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 1000 / DAY_SECONDS);
const dateOf = day => new Date(day * DAY_SECONDS * 1000);
const isoOf = day => dateOf(day).toISOString().slice(0, 10);

// Epoch of local midnight at the start of a day
function midnight (day) {
	let guess = day * DAY_SECONDS;
	for (let i = 0; i < 2; i++) {
		const z = zoned(guess);
		guess -= dayNumber(z.year, z.month, z.day) * DAY_SECONDS + z.hour * 3600 + z.minute * 60 + z.second - day * DAY_SECONDS;
	}
	return guess;
}

const now = () => Date.now() / 1000 + (S.skew || 0);
function today () {
	const z = zoned(now() - DAY_STARTS * 3600);
	return dayNumber(z.year, z.month, z.day);
}

function clockText (hour, minute) {
	const h = ((hour % 24) + 24) % 24;
	return (h % 12 || 12) + ':' + String(minute).padStart(2, '0') + (h < 12 ? ' AM' : ' PM');
}
function timeAt (epoch) {
	const z = zoned(epoch);
	return clockText(z.hour, z.minute);
}
function length (seconds) {
	const s = Math.max(0, Math.round(num(seconds)));
	const minutes = Math.floor(s / 60);
	const text = String(s % 60).padStart(2, '0');
	return minutes < 60 ? minutes + ':' + text : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + text;
}
function monthDay (iso, withYear) {
	const [y, m, d] = iso.split('-').map(Number);
	const options = { month: 'long', day: 'numeric', timeZone: 'UTC' };
	if (withYear && y) options.year = 'numeric';
	return new Date(Date.UTC(y || 2000, m - 1, d)).toLocaleDateString('en-US', options);
}

function sentenceList (words) {
	return words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
}

// ---- playlists ---------------------------------------------------------------

function entryTitle (e) {
	switch (e.type) {
		case 'both':
		case 'sequence':
			return stem(e.sequenceName);
		case 'media':
			return e.mediaName ? stem(e.mediaName) : 'Random music';
		case 'pause':
			return 'Pause for ' + num(e.duration) + (num(e.duration) === 1 ? ' second' : ' seconds');
		case 'playlist':
			return 'Playlist: ' + e.name;
		case 'command':
			return 'Command: ' + e.command;
		case 'script':
			return 'Script: ' + e.scriptName;
		case 'image':
			return 'Image: ' + stem(e.imagePath);
		default:
			return e.type.charAt(0).toUpperCase() + e.type.slice(1);
	}
}

// The rows of a playlist in the order they play
function rowsOf (list) {
	const rows = [];
	for (const section of SECTIONS) {
		((list && list[section]) || []).forEach((entry, at) => rows.push({ entry, section, at }));
	}
	return rows;
}

const isLive = name => !!playing() && S.status.current_playlist.playlist === name;
const playing = () => !!S.status && S.status.status !== 0 && S.status.mode_name === 'player';
const paused = () => playing() && S.status.status === 5;
const stopping = () => (!playing() ? '' : { 2: 'song', 3: 'list', 4: 'song' }[S.status.status] || '');

// Which row of the shown playlist is playing: the one with the song fppd names,
// nearest to the position it gives.  Its positions are those of the playlist as
// it last read it, so after an edit they can be off until the next song.
function liveRow (rows) {
	const s = S.status;
	const at = num(s.current_playlist.index) - 1;
	let best = -1;
	rows.forEach(({ entry }, i) => {
		const match = s.current_sequence ? entry.sequenceName === s.current_sequence
			: s.current_song ? entry.mediaName === s.current_song
				: entry.type === s.current_playlist.type;
		if (match && (best < 0 || Math.abs(i - at) < Math.abs(best - at))) best = i;
	});
	return best;
}

function nextRow (rows, from, repeats) {
	const usable = i => rows[i].entry.enabled !== 0 && rows[i].entry.enabled !== false;
	for (let i = from + 1; i < rows.length; i++) {
		if (usable(i) && !(repeats && rows[i].section === 'leadOut' && rows[from].section === 'mainPlaylist')) return i;
	}
	return repeats ? rows.findIndex((r, i) => r.section === 'mainPlaylist' && usable(i)) : -1;
}

async function loadList (name) {
	if (!name || S.saving || S.dragging) return;
	const list = await api('playlist/' + enc(name));
	if (!S.saving && !S.dragging && list && list.name !== undefined) {
		S.lists[name] = list;
		draw();
	}
}

async function loadNames () {
	S.names = await api('playlists');
	if (!S.names.includes(S.view)) {
		const kept = localStorage.getItem('showPlayerList');
		const live = playing() ? S.status.current_playlist.playlist : '';
		show(S.names.includes(live) ? live : S.names.includes(kept) ? kept : S.names[0] || '');
	}
	draw();
}

function show (name) {
	S.view = name;
	localStorage.setItem('showPlayerList', name);
	draw();
	act(() => loadList(name))();
}

function withInfo (list) {
	const info = { ...(list.playlistInfo || {}) };
	info.total_duration = 0;
	info.total_items = 0;
	for (const section of SECTIONS) {
		const entries = list[section] || [];
		info[section + '_duration'] = entries.reduce((sum, e) => sum + (num(e.enabled) ? num(e.duration) : 0), 0);
		info[section + '_items'] = entries.length;
		info.total_duration += info[section + '_duration'];
		info.total_items += entries.length;
	}
	return { ...list, playlistInfo: info };
}

// Change the playlist shown: on the page at once, then on the player.  Someone
// else's edit (another phone, xLights) is never written over.
let saves = Promise.resolve();
function edit (name, change, said) {
	const before = S.lists[name];
	const after = copy(before);
	change(after);
	if (same(before, after)) return;
	S.lists[name] = withInfo(after);
	S.saving = (S.saving || 0) + 1;
	draw();
	saves = saves.then(async () => {
		try {
			const saved = await api('playlist/' + enc(name));
			if (S.savedAs && S.savedAs.name === name ? !sameList(saved, S.savedAs.list) : !sameList(saved, before)) {
				S.lists[name] = saved;
				throw new Error('This playlist was just changed somewhere else, so your change was not saved. Try it again.');
			}
			const result = await api('playlist/' + enc(name), 'POST', withInfo(after));
			S.savedAs = { name, list: result && result.mainPlaylist ? result : after };
			if (said) toast(said, () => edit(name, list => { SECTIONS.forEach(s => { list[s] = copy(before[s] || []); }); }));
		} catch (e) {
			toast(e.message);
			S.failed = true;
		}
		S.saving--;
		if (!S.saving) {
			S.savedAs = null;
			if (S.failed) {
				S.failed = false;
				await loadList(name).catch(() => {});
			}
			draw();
		}
	});
}
// The parts an edit here can touch; fppd and PHP may add or reorder the rest.
function sameList (a, b) {
	return SECTIONS.every(s => same(a[s] || [], b[s] || [])) && num(a.repeat) === num(b.repeat);
}

function moveRow (name, section, from, to) {
	edit(name, list => {
		const [entry] = list[section].splice(from, 1);
		list[section].splice(to, 0, entry);
	}, 'Moved');
}

function removeRow (name, row) {
	edit(name, list => list[row.section].splice(row.at, 1), 'Removed ' + entryTitle(row.entry));
}

// Put a row right after the one that is playing
function playNext (name, row) {
	const rows = rowsOf(S.lists[name]);
	const live = rows[liveRow(rows)];
	const after = live && live.section === 'mainPlaylist' ? live.at : -1;
	edit(name, list => {
		const [entry] = list[row.section].splice(row.at, 1);
		const shift = row.section === 'mainPlaylist' && row.at <= after ? 0 : 1;
		list.mainPlaylist.splice(after + shift, 0, entry);
	}, entryTitle(row.entry) + ' plays next');
}

// ---- play ----------------------------------------------------------------------

// The schedule entry due right now, playing or stopped by hand
function dueShow () {
	const t = now();
	return S.items.filter(i => i.playlist && i.from <= t && i.to > t).sort((a, b) => a.id - b.id)[0];
}

async function start (name, item) {
	const due = dueShow();
	if (due && due.playlist === name && !playing() && !item) {
		// Asked for the playlist that is due, with the repeat the schedule gives
		// it, fppd hands it back to its scheduler, which keeps the end time.
		return command('Start Playlist At Item', name, 1, num(S.schedule[due.id].repeat) !== 0, false);
	}
	const repeat = isLive(name) ? num(S.status.repeat_mode) !== 0 : num(S.lists[name] && S.lists[name].repeat) !== 0;
	return item ? command('Start Playlist At Item', name, item, repeat, false) : command('Start Playlist', name, repeat, false);
}

const playPressed = act(async () => {
	if (paused()) return command('Resume Playlist');
	if (playing()) return command('Pause Playlist');
	if (S.view) return start(S.view);
});

// ---- the schedule ----------------------------------------------------------------

const DAY_BITS = [0x4000, 0x2000, 0x1000, 0x0800, 0x0400, 0x0200, 0x0100]; // Sunday first
const DAY_SETS = { 7: 0x7f00, 8: 0x3e00, 9: 0x4100, 10: 0x2a00, 11: 0x1400, 12: 0x7c00, 13: 0x0300 };
const SUN = { SunSet: 'sunset', SunRise: 'sunrise', Dusk: 'dusk', Dawn: 'dawn' };

function daysOf (day) {
	const d = num(day);
	if (d === 14 || d === 15) return null; // odd or even dates
	const bits = d & 0x10000 ? d : d < 7 ? DAY_BITS[d] : DAY_SETS[d] || 0;
	return DAY_BITS.map(bit => (bits & bit) !== 0);
}
function dayCode (days) {
	const bits = days.reduce((sum, on, i) => sum | (on ? DAY_BITS[i] : 0), 0);
	const set = Object.keys(DAY_SETS).find(k => DAY_SETS[k] === bits);
	const one = DAY_BITS.indexOf(bits);
	return set ? Number(set) : one >= 0 ? one : 0x10000 | bits;
}
function nightsText (day) {
	const days = daysOf(day);
	if (!days) return num(day) === 14 ? 'Odd dates' : 'Even dates';
	const on = DAY.filter((d, i) => days[i]);
	return on.length === 7 ? 'Every night'
		: on.length === 1 ? on[0] + 's'
			: on.length ? sentenceList(on.map(d => d.slice(0, 3))) : 'Never';
}

function whenText (time, offset) {
	if (SUN[time]) {
		const m = num(offset);
		return (m ? Math.abs(m) + ' minutes ' + (m < 0 ? 'before ' : 'after ') : '') + SUN[time];
	}
	const [h, m] = String(time).split(':').map(Number);
	return h % 24 === 0 && m === 0 ? 'midnight' : clockText(h, m);
}

function datesText (e) {
	const plain = d => /^\d{4}-\d\d-\d\d$/.test(d);
	if (!plain(e.startDate) || !plain(e.endDate)) return e.startDate + ' to ' + e.endDate;
	if (e.startDate.startsWith('0000') || e.endDate.startsWith('0000')) return monthDay(e.startDate) + ' to ' + monthDay(e.endDate) + ', every year';
	if (e.endDate >= '2090') return 'From ' + monthDay(e.startDate, true);
	if (e.startDate === e.endDate) return monthDay(e.startDate, true);
	return monthDay(e.startDate, e.startDate.slice(0, 4) !== e.endDate.slice(0, 4)) + ' to ' + monthDay(e.endDate, true);
}

const entryName = e => e.playlist ? e.playlist.replace(/\.fseq$/i, '') : 'Command: ' + e.command;

// fppd leaves out entries it can't use, so its numbering can differ from the
// file's: fppd id -> index in the schedule.
function matchEntries (raw, used) {
	const key = e => [e.playlist || e.command || '', num(e.day), num(e.enabled)].join('|');
	const map = {};
	let at = 0;
	used.forEach((u, n) => {
		let i = at;
		if (raw.length !== used.length) {
			while (i < raw.length && key(raw[i]) !== key(u)) i++;
		}
		if (i < raw.length) {
			map[u.id === undefined ? n : u.id] = i;
			at = i + 1;
		}
	});
	return map;
}

async function loadSchedule () {
	const schedule = await api('schedule');
	const first = today();
	const range = await api('fppd/schedule/range?start=' + (midnight(first) - DAY_SECONDS) + '&end=' + midnight(first + 8));
	const map = matchEntries(schedule, (range.schedule && range.schedule.entries) || []);
	S.items = ((range.schedule && range.schedule.items) || [])
		.map(i => ({ id: map[i.id], from: i.startTime, to: i.endTime, playlist: i.type === 'playlist' ? i.playlist : '' }))
		.filter(i => i.id !== undefined && i.playlist && i.to > i.from);
	S.schedule = schedule;
	S.scheduleRead = Date.now();
	draw();
}

// What really plays through a day: where shows overlap, the one higher in the
// schedule.  A show is one block even when another plays in the middle of it.
function blocksOf (day) {
	const from = midnight(day) + DAY_STARTS * 3600;
	const to = midnight(day + 1) + DAY_STARTS * 3600;
	const items = S.items.filter(i => i.to > from && i.from < to).sort((a, b) => a.id - b.id);
	const edges = [...new Set(items.flatMap(i => [Math.max(from, i.from), Math.min(to, i.to)]))].sort((a, b) => a - b);
	const blocks = [];
	for (let i = 0; i + 1 < edges.length; i++) {
		const winner = items.find(x => x.from <= edges[i] && x.to >= edges[i + 1]);
		if (!winner) continue;
		const last = blocks[blocks.length - 1];
		if (last && last.id === winner.id && last.to === edges[i]) last.to = edges[i + 1];
		else blocks.push({ id: winner.id, from: edges[i], to: edges[i + 1], name: winner.playlist });
	}
	return blocks;
}

// Which shows play instead of this one, when, and on which nights
function clashesOf (id) {
	const found = new Map();
	for (const mine of S.items.filter(i => i.id === id)) {
		for (const other of S.items) {
			const from = Math.max(mine.from, other.from);
			const to = Math.min(mine.to, other.to);
			if (other.id >= id || from >= to) continue;
			const z = zoned(mine.from);
			const day = dateOf(dayNumber(z.year, z.month, z.day)).getUTCDay();
			const key = other.id + '|' + timeAt(from) + '|' + timeAt(to);
			if (!found.has(key)) found.set(key, { name: other.playlist, from, to, days: new Set() });
			found.get(key).days.add(day);
		}
	}
	return [...found.values()].slice(0, 3).map(c => {
		const days = [...c.days].sort((a, b) => a - b).map(d => DAY[d].slice(0, 3));
		return c.name + ' plays instead from ' + timeAt(c.from) + ' to ' + timeAt(c.to) + (days.length === 7 ? '' : ', ' + sentenceList(days)) + '.';
	});
}

async function saveSchedule (change) {
	const fresh = await api('schedule');
	if (!same(fresh, S.schedule)) {
		await loadSchedule();
		throw new Error('The schedule was just changed somewhere else, so your change was not saved. Check it and try again.');
	}
	const next = copy(fresh);
	change(next);
	await api('schedule', 'POST', next);
	await api('schedule/reload', 'POST', '');
	// fppd reads the file on its own thread
	await new Promise(resolve => setTimeout(resolve, 400));
	await loadSchedule();
}

// ---- drawing -----------------------------------------------------------------------

function draw () {
	drawHeader();
	drawTimeline();
	drawLists();
	drawRows();
	drawShows();
	drawFooter();
}

function drawHeader () {
	const s = S.status;
	let head;
	let sub = '';
	const show = dueShow();
	const upcoming = s && s.scheduler && s.scheduler.enabled !== 0 && s.scheduler.nextPlaylist;
	const next = upcoming && upcoming.scheduledStartTime
		? upcoming.playlistName + ' starts ' + dayWord(upcoming.scheduledStartTime) + timeAt(upcoming.scheduledStartTime) + '.' : '';
	if (!s) {
		head = S.lost > 3 ? 'The player isn’t answering' : 'Loading';
		sub = S.lost > 3 ? 'It may be starting up. This page keeps trying.' : '';
	} else if (playing()) {
		const name = (s.current_playlist.playlist || s.current_sequence || s.current_song || '').replace(/\.fseq$/i, '');
		const run = s.scheduler && s.scheduler.currentPlaylist;
		head = (paused() ? 'Paused: ' : stopping() ? 'Stopping ' : 'Playing ') + name;
		sub = stopping() === 'song' ? 'It stops after this song.'
			: stopping() === 'list' ? 'It stops when the list ends.'
				: (run && run.actualEndTime ? 'On until ' + timeAt(run.actualEndTime) + '. ' : 'Started by hand. ') + next;
	} else {
		head = 'Nothing is playing';
		sub = (show ? entryName(show) + ' is scheduled now but was stopped. ' : '') + (next || 'Nothing is scheduled.');
	}
	if (changed('head', [head, sub])) {
		$('headline').textContent = head;
		$('subline').textContent = sub.trim();
	}
	$('clock').textContent = timeAt(now());

	const warnings = (s && s.warnings) || [];
	const flags = [SHOW_PLAYER.restartNeeded, SHOW_PLAYER.rebootNeeded, warnings, !!S.lost && S.lost > 3];
	if (changed('notices', flags)) {
		document.querySelectorAll('#notices [data-live]').forEach(n => n.remove());
		const add = (kind, text, button) => $('notices').append(el('div', { class: 'alert alert-' + kind + ' d-flex align-items-center gap-2 py-2 mb-2', 'data-live': true }, el('span', { class: 'flex-grow-1 text-break' }, text), button));
		if (SHOW_PLAYER.rebootNeeded) add('warning', 'A changed setting needs a reboot.', el('button', { type: 'button', class: 'btn btn-secondary flex-shrink-0', onclick: () => power('reboot') }, 'Reboot'));
		else if (SHOW_PLAYER.restartNeeded) add('warning', 'A changed setting needs FPP to restart.', el('button', { type: 'button', class: 'btn btn-secondary flex-shrink-0', onclick: () => power('restart') }, 'Restart FPP'));
		if (warnings.length) {
			add('warning', warnings.length === 1 ? warnings[0] : warnings.length + ' warnings',
				warnings.length === 1 ? el('a', { class: 'btn btn-secondary text-white flex-shrink-0', href: 'index.php?view=status' }, 'Details')
					: el('button', { type: 'button', class: 'btn btn-secondary flex-shrink-0', onclick: () => openDialog('Warnings', [el('ul', { class: 'mb-0' }, warnings.map(w => el('li', {}, w)))], [el('a', { class: 'btn btn-secondary', href: 'index.php?view=status' }, 'Open the Status page')]) }, 'Show them'));
		}
	}
}

function dayWord (epoch) {
	const z = zoned(epoch - DAY_STARTS * 3600);
	const days = dayNumber(z.year, z.month, z.day) - today();
	return days <= 0 ? 'at ' : days === 1 ? 'tomorrow at ' : days < 7 ? DAY[dateOf(today() + days).getUTCDay()] + ' at ' : monthDay(isoOf(today() + days)) + ' at ';
}

function drawTimeline () {
	if (!S.schedule) return;
	const day = today() + S.day;
	const blocks = blocksOf(day);
	const base = midnight(day);
	const hourOf = epoch => (epoch - base) / 3600;
	const first = Math.min(16, ...blocks.map(b => Math.floor(hourOf(b.from))));
	const last = Math.max(24, ...blocks.map(b => Math.ceil(hourOf(b.to))));
	const at = epoch => (hourOf(epoch) - first) / (last - first) * 100;
	const t = now();
	const live = S.status && playing() && S.status.scheduler && S.status.scheduler.currentPlaylist ? S.status.current_playlist.playlist : '';
	if (!changed('timeline', [day, blocks, first, last, live, Math.floor(t / 60)])) return;

	$('days').replaceChildren(...Array.from({ length: 7 }, (x, i) => el('button', {
		type: 'button', class: 'btn' + (i === S.day ? ' btn-secondary' : ''), 'aria-pressed': String(i === S.day),
		onclick: () => { S.day = i; draw(); }
	}, i ? DAY[dateOf(today() + i).getUTCDay()].slice(0, 3) : 'Tonight')));

	$('strip').replaceChildren(...blocks.map(b => {
		const onAir = S.day === 0 && b.name === live && b.from <= t && b.to > t;
		const text = b.name.replace(/\.fseq$/i, '') + ', ' + timeAt(b.from) + ' to ' + timeAt(b.to);
		const button = el('button', { type: 'button', class: 'btn border-2 border-body text-start text-truncate ' + (onAir ? 'btn-danger' : 'btn-secondary'), title: text, 'aria-label': text, onclick: () => editShow(b.id) }, b.name.replace(/\.fseq$/i, ''));
		button.style.left = at(b.from) + '%';
		button.style.width = at(b.to) - at(b.from) + '%';
		return button;
	}), blocks.length ? '' : el('p', { class: 'p-3 mb-0 text-body-secondary' }, 'Nothing scheduled'));
	if (S.day === 0 && hourOf(t) >= first && hourOf(t) <= last) {
		const mark = el('div', { class: 'show-player-strip-now rounded', 'aria-hidden': 'true' });
		mark.style.left = at(t) + '%';
		$('strip').append(mark);
	}
	$('hours').replaceChildren(...Array.from({ length: 5 }, (x, i) => {
		const h = first + (last - first) * i / 4;
		return el('span', {}, h % 1 ? clockText(Math.floor(h), Math.round(h % 1 * 60)) : (h % 12 || 12) + (h % 24 < 12 ? ' AM' : ' PM'));
	}));
}

function drawLists () {
	const live = playing() ? S.status.current_playlist.playlist : '';
	if (changed('lists', [S.names, S.view, live])) {
		$('lists').replaceChildren(...S.names.map(name => el('button', {
			type: 'button', class: 'btn' + (name === S.view ? ' btn-secondary' : ''), 'aria-pressed': String(name === S.view), onclick: () => show(name)
		}, name === live ? el('span', { class: 'badge rounded-pill text-bg-danger' }, 'On') : '', name)),
		el('button', { type: 'button', class: 'btn', 'aria-label': 'New playlist', title: 'New playlist', onclick: newList }, icon('plus')));
		const on = $('lists').querySelector('[aria-pressed=true]');
		if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}
	const list = S.lists[S.view];
	const repeat = isLive(S.view) ? num(S.status.repeat_mode) !== 0 : num(list && list.repeat) !== 0;
	const other = playing() && !isLive(S.view);
	const rows = rowsOf(list);
	if (!changed('tools', [S.view, !!list, repeat, other, rows.length, list && list.playlistInfo])) return;
	$('listTools').replaceChildren(...(!list ? [] : [
		el('span', { class: 'text-body-secondary text-nowrap me-1 d-none d-xxl-inline' }, rows.length + (rows.length === 1 ? ' item, ' : ' items, ') + length(rows.reduce((sum, r) => sum + (num(r.entry.enabled) ? num(r.entry.duration) : 0), 0))),
		other && rows.length ? el('button', { type: 'button', class: 'btn btn-success', onclick: act(() => start(S.view)) }, 'Play this list') : '',
		el('button', { type: 'button', class: 'btn' + (repeat ? ' btn-secondary' : ''), 'aria-pressed': String(repeat), 'aria-label': 'Repeat', title: repeat ? 'Starts over at the end' : 'Plays once', onclick: () => setRepeat(!repeat) }, icon('repeat'), el('span', { class: 'd-none d-xxl-inline' }, repeat ? 'Repeats' : 'Plays once')),
		el('button', { type: 'button', class: 'btn btn-secondary', onclick: addSongs }, icon('plus'), 'Add songs'),
		el('button', { type: 'button', class: 'btn', 'aria-label': 'More for this playlist', 'aria-haspopup': 'menu', onclick: e => openMenu(e.currentTarget, listMenu()) }, icon('ellipsis'))
	].filter(Boolean)));
}

function setRepeat (on) {
	const name = S.view;
	edit(name, list => { list.repeat = on ? 1 : 0; });
	// Ask first: it may have started since the last poll.
	act(async () => {
		await poll();
		if (isLive(name)) await command('Set Playlist Repeat', on);
	})();
	toast(on ? name + ' starts over at its end' : name + ' plays once');
}

function listMenu () {
	const name = S.view;
	return [
		['Open in the full editor', () => { location.href = 'playlists.php'; }],
		['Delete this playlist', () => {
			const used = (S.schedule || []).filter(e => e.playlist === name).length;
			ask('Delete ' + name + '?', isLive(name) ? 'It is playing now. Stop it first.' : 'The songs stay on the player.' + (used ? ' It is on the schedule, which will have nothing to play at those times.' : ''),
				isLive(name) ? '' : 'Delete', async () => {
					await api('playlist/' + enc(name), 'DELETE');
					delete S.lists[name];
					await loadNames();
				});
		}, isLive(name)]
	].filter(m => !m[2]);
}

function drawRows () {
	if (S.dragging) return;
	const list = S.lists[S.view];
	const rows = rowsOf(list);
	const live = isLive(S.view) ? liveRow(rows) : -1;
	const next = live >= 0 && !stopping() && !num(S.status.random) ? nextRow(rows, live, num(S.status.repeat_mode) !== 0) : -1;
	const box = $('rows');
	if (!changed('rows', [S.view, !!list, rows, live, next, paused()])) return;
	const top = drawn.rowsOf === S.view ? box.scrollTop : 0;
	const focused = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.key : '';
	drawn.rowsOf = S.view;
	const parts = rows.some(r => r.section !== 'mainPlaylist');
	const heading = { leadIn: 'Once at the start', mainPlaylist: 'The show', leadOut: 'Once at the end' };
	const out = [];
	rows.forEach((row, i) => {
		if (parts && (!i || rows[i - 1].section !== row.section)) out.push(el('li', { class: 'small fw-semibold text-body-secondary px-2 pt-2' }, heading[row.section]));
		const title = entryTitle(row.entry);
		const off = !num(row.entry.enabled) && row.entry.enabled !== undefined;
		const note = i === live ? (paused() ? 'Paused' : 'Playing now') : i === next ? 'Next' : off ? 'Off, so it is skipped' : '';
		out.push(el('li', { class: 'show-player-row d-flex align-items-center gap-1 rounded' + (i === live ? ' bg-danger-subtle' : ''), 'data-row': i },
			el('button', { type: 'button', class: 'btn show-player-grip text-body-secondary', 'data-key': 'grip' + i, 'aria-label': 'Move ' + title + ', use the arrow keys', title: 'Drag to move', onpointerdown: e => drag(e, row), onkeydown: e => gripKey(e, row, i) }, icon('grip-vertical')),
			el('span', { class: 'show-player-shrink flex-grow-1' }, el('span', { class: 'd-block text-truncate fw-semibold' + (off ? ' text-body-secondary' : '') }, title), note ? el('small', { class: 'd-block ' + (i === live ? 'text-danger-emphasis fw-semibold' : 'text-body-secondary') }, note) : ''),
			num(row.entry.duration) ? el('span', { class: 'text-body-secondary' }, length(row.entry.duration)) : '',
			el('button', { type: 'button', class: 'btn', 'data-key': 'play' + i, 'aria-label': 'Play ' + title + ' now', title: 'Play now', onclick: act(async () => { await saves; await start(S.view, i + 1); }) }, icon('play')),
			el('button', { type: 'button', class: 'btn', 'data-key': 'menu' + i, 'aria-label': 'More for ' + title, 'aria-haspopup': 'menu', onclick: e => openMenu(e.currentTarget, rowMenu(row, i, live)) }, icon('ellipsis'))));
	});
	if (!rows.length) {
		out.push(el('li', { class: 'text-center text-body-secondary p-5' }, !S.names.length ? 'You have no playlists yet. Use the plus button above to make one.' : list ? 'This playlist is empty. Use Add songs to fill it.' : 'Loading'));
	}
	box.replaceChildren(...out);
	box.scrollTop = top;
	if (S.focusKey || focused) {
		const back = box.querySelector('[data-key="' + (S.focusKey || focused) + '"]');
		if (back) back.focus({ preventScroll: !S.focusKey });
		S.focusKey = '';
	}
}

function rowMenu (row, i, live) {
	const name = S.view;
	const count = S.lists[name][row.section].length;
	const off = !num(row.entry.enabled) && row.entry.enabled !== undefined;
	return [
		live >= 0 && i !== live ? ['Play next', () => playNext(name, row)] : null,
		row.at > 0 ? ['Move up', () => moveRow(name, row.section, row.at, row.at - 1)] : null,
		row.at < count - 1 ? ['Move down', () => moveRow(name, row.section, row.at, row.at + 1)] : null,
		[off ? 'Turn on' : 'Skip it for now', () => edit(name, list => { list[row.section][row.at].enabled = off ? 1 : 0; }, off ? 'Turned on' : 'Skipped until you turn it on')],
		['Remove from list', () => removeRow(name, row)]
	].filter(Boolean);
}

function gripKey (e, row, i) {
	const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
	const to = row.at + by;
	if (!by || to < 0 || to >= S.lists[S.view][row.section].length) return;
	e.preventDefault();
	S.focusKey = 'grip' + (i + by);
	moveRow(S.view, row.section, row.at, to);
}

// Drag a row by its grip.  The row moves through the list under the pointer and
// is saved when it is let go; it stays within its part of the playlist.
function drag (e, row) {
	if (e.button) return;
	e.preventDefault(); // no text selection
	e.currentTarget.focus();
	const grip = e.currentTarget;
	const li = grip.closest('li');
	const box = $('rows');
	const name = S.view;
	const first = rowsOf(S.lists[name]).findIndex(r => r.section === row.section);
	const count = S.lists[name][row.section].length;
	const mine = () => [...box.querySelectorAll('[data-row]')].slice(first, first + count);
	let to = row.at;
	S.dragging = true;
	li.classList.add('bg-body-secondary');
	const move = m => {
		const area = box.getBoundingClientRect();
		if (m.clientY < area.top + 40) box.scrollTop -= 12;
		if (m.clientY > area.bottom - 40) box.scrollTop += 12;
		const others = mine().filter(r => r !== li);
		to = others.filter(r => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 < m.clientY; }).length;
		if (mine().indexOf(li) !== to) {
			if (to < others.length) others[to].before(li);
			else others[others.length - 1].after(li);
		}
	};
	const end = u => {
		document.removeEventListener('pointermove', move);
		document.removeEventListener('pointerup', end);
		document.removeEventListener('pointercancel', end);
		S.dragging = false;
		drawn.rows = '';
		if (u.type === 'pointerup' && to !== row.at) moveRow(name, row.section, row.at, to);
		else draw();
	};
	// On the document: moving the row in the page drops a capture on the grip.
	document.addEventListener('pointermove', move);
	document.addEventListener('pointerup', end);
	document.addEventListener('pointercancel', end);
}

function drawShows () {
	if (!S.schedule) return;
	const running = playing() && S.status.scheduler && S.status.scheduler.currentPlaylist;
	const due = running ? S.items.filter(i => i.playlist === S.status.current_playlist.playlist && i.from <= now() && i.to > now()).sort((a, b) => a.id - b.id)[0] : null;
	const clashes = S.schedule.map((e, id) => num(e.enabled) ? clashesOf(id) : []);
	if (!changed('shows', [S.schedule, due && due.id, clashes])) return;
	$('shows').replaceChildren(...S.schedule.map((e, id) => {
		const on = num(e.enabled) !== 0;
		const name = entryName(e);
		const once = !e.playlist || (e.startTime === e.endTime && num(e.startTimeOffset) === num(e.endTimeOffset));
		return el('li', { class: 'd-flex align-items-start rounded bg-body-tertiary' },
			el('button', { type: 'button', class: 'btn d-block text-start flex-grow-1 show-player-shrink', onclick: () => editShow(id) },
				el('span', { class: 'd-block fw-bold' + (on ? '' : ' text-body-secondary') }, name, due && due.id === id ? el('span', { class: 'badge text-bg-danger ms-2' }, 'On now') : ''),
				el('span', { class: 'd-block fw-normal' + (on ? '' : ' text-body-secondary') }, nightsText(e.day) + ', ' + whenText(e.startTime, e.startTimeOffset) + (once ? '' : ' to ' + whenText(e.endTime, e.endTimeOffset))),
				el('small', { class: 'd-block fw-normal text-body-secondary' }, datesText(e)),
				clashes[id].map(c => el('small', { class: 'd-block fw-normal text-body-secondary mt-1' }, c))),
			el('label', { class: 'd-flex align-items-center gap-2 p-3 small text-body-secondary' }, on ? 'On' : 'Off',
				el('input', { type: 'checkbox', class: 'form-check-input mt-0', role: 'switch', checked: on, 'aria-label': name + ' is on', onchange: act(async () => {
					try {
						await saveSchedule(list => { list[id].enabled = on ? 0 : 1; });
					} finally {
						drawn.shows = '';
						draw();
					}
				}) })));
	}), S.schedule.length ? '' : el('li', { class: 'text-center text-body-secondary p-4' }, 'Nothing is scheduled. Use Add a show to pick a playlist and its hours.'));
}

function drawFooter () {
	const s = S.status;
	const on = playing();
	const played = on ? num(s.seconds_played) : 0;
	const total = on ? played + num(s.seconds_remaining) : 0;
	const percent = total ? Math.min(100, Math.round(played / total * 100)) : 0;
	const list = on ? S.lists[s.current_playlist.playlist] : null;
	const rows = rowsOf(list);
	const live = on && list ? liveRow(rows) : -1;
	let title = 'Nothing playing';
	let next = S.view ? 'Press Play to start ' + S.view : '';
	if (on) {
		title = stem(s.current_sequence || s.current_song) || (live >= 0 ? entryTitle(rows[live].entry) : s.current_playlist.playlist);
		const after = live >= 0 && !num(s.random) ? nextRow(rows, live, num(s.repeat_mode) !== 0 && stopping() !== 'list') : -1;
		next = stopping() === 'song' ? 'Stops after this song'
			: num(s.random) ? 'Shuffled'
				: after >= 0 ? 'Next: ' + entryTitle(rows[after].entry) : live >= 0 ? 'Last in the list' : '';
	}
	$('nowTitle').textContent = title;
	$('nowTime').textContent = on && total ? length(played) + ' / ' + length(total) : '';
	$('nextUp').textContent = next;
	$('progress').setAttribute('aria-valuenow', percent);
	$('progress').firstElementChild.style.width = percent + '%';
	if (changed('transport', [on, paused(), stopping(), !!s, !!S.view])) {
		$('play').replaceChildren(icon(on && !paused() ? 'pause' : 'play'), on ? (paused() ? 'Resume' : 'Pause') : 'Play');
		$('play').disabled = !s || (!on && !S.view) || !!stopping();
		$('stop').replaceChildren(icon('stop'), stopping() ? 'Stop now' : 'Stop');
		$('stop').disabled = !on;
		$('prev').disabled = $('next').disabled = !on || paused();
	}
	const volume = $('volume');
	if (volume && s && document.activeElement !== volume && Date.now() - (S.volumeSet || 0) > 3000) {
		volume.value = s.volume;
		$('volumeText').textContent = s.volume;
	}
}

// ---- menus and dialogs -----------------------------------------------------------------

let menuFrom = null;
function openMenu (button, entries) {
	const menu = $('menu');
	if (menuFrom === button) return closeMenu();
	menuFrom = button;
	menu.replaceChildren(...entries.map(([text, run]) => el('button', { type: 'button', class: 'dropdown-item py-2', role: 'menuitem', onclick: () => { closeMenu(); run(); } }, text)));
	menu.classList.add('show', 'position-fixed');
	const at = button.getBoundingClientRect();
	const size = menu.getBoundingClientRect();
	menu.style.left = Math.max(8, Math.min(at.right - size.width, innerWidth - size.width - 8)) + 'px';
	menu.style.top = (at.bottom + size.height + 8 > innerHeight ? Math.max(8, at.top - size.height - 4) : at.bottom + 4) + 'px';
	menu.firstElementChild.focus();
}
function closeMenu () {
	if (!menuFrom) return;
	$('menu').classList.remove('show');
	if ($('menu').contains(document.activeElement) && menuFrom.isConnected) menuFrom.focus();
	menuFrom = null;
}

// buttons: elements to put on the left; submit: [label, work], where work may
// throw a message to show and keep the dialog open.
function openDialog (title, body, buttons, submit, kind) {
	const box = $('dialog');
	const wrong = el('p', { class: 'text-danger-emphasis mb-0 px-3 pb-2 d-none', role: 'alert' });
	const form = el('form', { method: 'dialog', onsubmit: async e => {
		e.preventDefault();
		if (!submit) return box.close();
		const go = form.querySelector('[type=submit]');
		go.disabled = true;
		wrong.classList.add('d-none');
		try {
			await submit[1]();
			box.close();
		} catch (x) {
			wrong.textContent = x instanceof TypeError ? 'This player isn’t answering.' : x.message;
			wrong.classList.remove('d-none');
		}
		go.disabled = false;
	} },
	el('div', { class: 'd-flex align-items-center p-3 pb-2' }, el('h2', { class: 'h5 fw-bold mb-0 flex-grow-1' }, title), el('button', { type: 'button', class: 'btn-close', 'aria-label': 'Close', onclick: () => box.close() })),
	el('div', { class: 'show-player-scroll p-3 pt-1' }, body), wrong,
	el('div', { class: 'd-flex flex-wrap gap-2 p-3 border-top' }, buttons || '', el('span', { class: 'flex-grow-1' }),
		submit ? el('button', { type: 'button', class: 'btn btn-secondary', onclick: () => box.close() }, 'Cancel') : '',
		el('button', { type: 'submit', class: 'btn ' + (kind || (submit ? 'btn-success' : 'btn-secondary')) }, submit ? submit[0] : 'Close')));
	box.setAttribute('aria-label', title);
	box.replaceChildren(form);
	if (!box.open) box.showModal();
	return box;
}

function ask (title, text, verb, work) {
	openDialog(title, [el('p', { class: 'mb-0' }, text)], null, verb ? [verb, work] : null, verb ? 'btn-danger' : '');
}

function field (label, control, help) {
	return el('label', { class: 'd-block fw-semibold mb-3' }, label, el('span', { class: 'd-block mt-1 fw-normal' }, control), help || '');
}

function newList () {
	const name = el('input', { class: 'form-control form-control-lg', maxlength: 64, required: true });
	openDialog('New playlist', [field('Name', name)], null, ['Create', async () => {
		const text = name.value.trim();
		if (/[^\w \-,;()[\].]/.test(text)) throw new Error('Use letters, numbers, spaces and dashes in the name.');
		if (S.names.some(n => n.toLowerCase() === text.toLowerCase())) throw new Error('There is already a playlist with that name.');
		await api('playlists', 'POST', withInfo({ name: text, version: 4, repeat: 0, loopCount: 0, desc: '', random: 0, leadIn: [], mainPlaylist: [], leadOut: [] }));
		await loadNames();
		show(text);
	}]);
}

const seconds = text => { const m = /(?:(\d+)h:)?(\d+)m:(\d+)s/.exec(text || ''); return m ? num(m[1]) * 3600 + num(m[2]) * 60 + num(m[3]) : 0; };

async function library () {
	const [sequences, music, videos] = await Promise.all([api('files/sequences?nameOnly=1'), api('files/music'), api('files/videos')]);
	const songs = sequences.filter(f => /\.fseq$/i.test(f)).map(f => ({ name: stem(f), sequence: f }));
	const covered = new Set(songs.map(s => s.name.toLowerCase()));
	for (const [files, what] of [[music.files, 'Music only'], [videos.files, 'Video']]) {
		for (const f of files || []) {
			if (f.isDirectory) continue;
			const song = songs.find(s => s.sequence && s.name.toLowerCase() === stem(f.name).toLowerCase());
			if (song) song.length = song.length || seconds(f.playtimeSeconds);
			if (!covered.has(stem(f.name).toLowerCase())) songs.push({ name: stem(f.name), media: f.name, what, length: seconds(f.playtimeSeconds) });
		}
	}
	S.media = [...(music.files || []), ...(videos.files || [])].map(f => f.name);
	return songs.sort((a, b) => a.name.localeCompare(b.name));
}

// A playlist entry for a song: the sequence with the audio it names, or that
// has the same name.
async function entryFor (song) {
	const entry = { type: 'media', enabled: 1, playOnce: 0, videoOut: '--Default--' };
	if (!song.sequence) {
		entry.mediaName = song.media;
		entry.duration = song.length;
		if (!song.length) {
			const found = await api('media/' + enc(song.media) + '/duration').catch(() => null);
			entry.duration = found && found[song.media] ? num(found[song.media].duration) : 0;
		}
		return entry;
	}
	const meta = await api('sequence/' + enc(song.sequence) + '/meta').catch(() => ({}));
	const named = String((meta.variableHeaders && meta.variableHeaders.mf) || '').split(/[\\/]/).pop();
	const media = S.media.includes(named) ? named : S.media.find(m => stem(m).toLowerCase() === song.name.toLowerCase());
	entry.sequenceName = song.sequence;
	entry.duration = Math.round(num(meta.NumFrames) * num(meta.StepTime) / 10) / 100 || song.length || 0;
	entry.type = media ? 'both' : 'sequence';
	if (media) entry.mediaName = media;
	else delete entry.videoOut;
	return entry;
}

const addSongs = act(async () => {
	const name = S.view;
	const songs = await library();
	const picked = [];
	const find = el('input', { type: 'search', class: 'form-control form-control-lg mb-2', placeholder: 'Search your songs', 'aria-label': 'Search your songs' });
	const list = el('ul', { class: 'list-unstyled mb-0' });
	const pause = el('input', { type: 'number', class: 'form-control w-auto', min: 1, max: 3600, value: 10, 'aria-label': 'Seconds' });
	const count = () => { $('dialog').querySelector('[type=submit]').textContent = picked.length ? 'Add ' + picked.length : 'Add'; };
	const fill = () => {
		const text = find.value.trim().toLowerCase();
		const hits = songs.filter(s => s.name.toLowerCase().includes(text));
		list.replaceChildren(...hits.map(song => el('li', {}, el('label', { class: 'd-flex align-items-center gap-3 rounded py-2 px-1' },
			el('input', { type: 'checkbox', class: 'form-check-input mt-0', checked: picked.includes(song), onchange: e => { e.target.checked ? picked.push(song) : picked.splice(picked.indexOf(song), 1); count(); } }),
			el('span', { class: 'flex-grow-1 show-player-shrink text-truncate' }, song.name), song.what ? el('small', { class: 'text-body-secondary' }, song.what) : '',
			song.length ? el('span', { class: 'text-body-secondary' }, length(song.length)) : ''))),
		hits.length ? '' : el('li', { class: 'text-body-secondary py-3' }, songs.length ? 'No song matches that.' : 'There are no songs on this player yet.'));
	};
	find.addEventListener('input', fill);
	openDialog('Add to ' + name, [find, list], [
		el('a', { class: 'btn btn-secondary', href: 'filemanager.php' }, 'Upload songs'),
		el('div', { class: 'd-flex align-items-center gap-2' }, el('button', { type: 'button', class: 'btn btn-secondary', onclick: () => {
			const wait = Math.max(1, Math.round(num(pause.value)));
			edit(name, l => l.mainPlaylist.push({ type: 'pause', enabled: 1, playOnce: 0, duration: wait }), 'Added a pause');
			$('dialog').close();
		} }, 'Add a pause of'), pause, 'seconds')
	], ['Add', async () => {
		if (!picked.length) throw new Error('Pick at least one song.');
		const entries = [];
		for (const song of picked) entries.push(await entryFor(song));
		edit(name, l => { l.mainPlaylist = (l.mainPlaylist || []).concat(entries); }, entries.length === 1 ? 'Added ' + picked[0].name : 'Added ' + entries.length + ' songs');
	}]);
	fill();
	count();
});

function choice (options, value) {
	return el('select', { class: 'form-select form-select-lg', value }, options.map(([key, text]) => el('option', { value: key, selected: String(key) === String(value) }, text)));
}

// A start or end time: a clock time, or the sun with minutes before or after
function timeField (label, time, offset) {
	const sun = SUN[time] ? time : '';
	const kind = choice([['', 'At a set time'], ['SunSet', 'Sunset'], ['Dusk', 'Dusk'], ['SunRise', 'Sunrise'], ['Dawn', 'Dawn']], sun);
	const clock = el('input', { type: 'time', class: 'form-control form-control-lg mt-2', value: sun ? '17:00' : time.slice(0, 5).replace(/^24/, '00'), 'aria-label': label + ' time' });
	const shift = el('input', { type: 'number', class: 'form-control mt-2', min: -720, max: 720, value: num(offset), 'aria-label': label + ', minutes after, or before with a minus' });
	const help = el('small', { class: 'text-body-secondary' }, 'Minutes after it (use a minus for before)');
	const sync = () => {
		clock.classList.toggle('d-none', kind.value !== '');
		shift.classList.toggle('d-none', kind.value === '');
		help.classList.toggle('d-none', kind.value === '');
	};
	kind.addEventListener('change', sync);
	sync();
	return {
		node: el('div', {}, field(label, kind, el('span', { class: 'fw-normal' }, clock, shift, help))),
		read: end => {
			if (kind.value) return [kind.value, Math.trunc(num(shift.value))];
			if (!clock.value) throw new Error('Enter the ' + label.toLowerCase() + ' time.');
			return [(end && clock.value === '00:00' ? '24:00' : clock.value) + ':00', 0];
		}
	};
}

function editShow (id) {
	const isNew = id === undefined;
	const original = isNew ? null : S.schedule[id];
	if (!isNew && !original.playlist) {
		return ask(entryName(original), 'This runs an FPP command. Commands are changed on the full schedule page.', 'Open it', () => { location.href = 'scheduler.php'; });
	}
	const first = today();
	const e = original ? copy(original) : {
		enabled: 1, sequence: 0, day: 7, startTime: 'SunSet', startTimeOffset: 0, endTime: '22:00:00', endTimeOffset: 0, repeat: 1,
		startDate: isoOf(first), endDate: isoOf(first + 30), stopType: 0, playlist: S.view, command: ''
	};
	const names = S.names.includes(e.playlist) || !e.playlist ? S.names : [e.playlist, ...S.names];
	const playlist = choice(names.map(n => [n, n.replace(/\.fseq$/i, '')]), e.playlist);
	const days = daysOf(e.day);
	const buttons = DAY.map((d, i) => el('button', { type: 'button', class: 'btn px-0 ' + (days && days[i] ? 'btn-secondary' : 'btn-outline-secondary'), 'aria-pressed': String(!!(days && days[i])), 'aria-label': d, onclick: x => {
		const on = x.currentTarget.getAttribute('aria-pressed') !== 'true';
		x.currentTarget.setAttribute('aria-pressed', String(on));
		x.currentTarget.classList.toggle('btn-secondary', on);
		x.currentTarget.classList.toggle('btn-outline-secondary', !on);
		say();
	} }, d.slice(0, 3)));
	const from = timeField('Starts', e.startTime, e.startTimeOffset);
	const to = timeField('Ends', e.endTime, e.endTimeOffset);
	const yearly = /^0000-/.test(e.startDate) && /^0000-/.test(e.endDate);
	const plain = yearly || (/^\d{4}-\d\d-\d\d$/.test(e.startDate) && /^\d{4}-\d\d-\d\d$/.test(e.endDate) && !/^0000/.test(e.startDate + e.endDate));
	const year = String(dateOf(first).getUTCFullYear());
	const date = v => el('input', { type: 'date', class: 'form-control form-control-lg', value: yearly ? year + v.slice(4) : v });
	const d1 = date(e.startDate);
	const d2 = date(e.endDate);
	const every = el('input', { type: 'checkbox', class: 'form-check-input mt-0', checked: yearly });
	const repeat = el('input', { type: 'checkbox', class: 'form-check-input mt-0', checked: num(e.repeat) !== 0 });
	const stop = choice([[0, 'Finish the song, then stop'], [2, 'Finish the list, then stop'], [1, 'Stop right then']], num(e.stopType));
	const rank = choice([['keep', isNew ? 'The other show plays' : 'Keep it as it is'], ['first', 'This show plays'], ...(isNew ? [] : [['last', 'The other show plays']])], 'keep');
	const sentence = el('p', { class: 'mb-0 p-3 rounded bg-body-tertiary', 'aria-live': 'polite' });

	const read = () => {
		const next = { ...e, playlist: playlist.value };
		if (!next.playlist) throw new Error('Make a playlist first.');
		if (next.playlist !== e.playlist) next.sequence = 0;
		const on = buttons.map(b => b.getAttribute('aria-pressed') === 'true');
		if (on.some(Boolean)) next.day = dayCode(on);
		else if (days) throw new Error('Pick at least one night.');
		[next.startTime, next.startTimeOffset] = from.read(false);
		[next.endTime, next.endTimeOffset] = to.read(true);
		if (next.startTime === next.endTime && next.startTimeOffset === next.endTimeOffset) throw new Error('The start and end are the same time.');
		if (plain) {
			if (!d1.value || !d2.value) throw new Error('Enter the first and last night.');
			if (!every.checked && d2.value < d1.value) throw new Error('The last night is before the first one.');
			next.startDate = every.checked ? '0000' + d1.value.slice(4) : d1.value;
			next.endDate = every.checked ? '0000' + d2.value.slice(4) : d2.value;
		}
		next.repeat = repeat.checked ? num(e.repeat) || 1 : 0;
		next.stopType = Number(stop.value);
		return next;
	};
	const say = () => {
		try {
			const n = read();
			sentence.textContent = nightsText(n.day) + ' from ' + whenText(n.startTime, n.startTimeOffset) + ' to ' + whenText(n.endTime, n.endTimeOffset) + ', play ' + entryName(n) + '. ' + datesText(n) + '.';
		} catch (x) {
			sentence.textContent = x.message;
		}
	};

	const box = openDialog(isNew ? 'Add a show' : 'Edit ' + entryName(e), [
		field('Play', playlist),
		el('div', { class: 'fw-semibold mb-1' }, 'On these nights'),
		el('div', { class: 'show-player-days mb-3', role: 'group', 'aria-label': 'On these nights' }, buttons),
		days ? '' : el('p', { class: 'small text-body-secondary' }, nightsText(e.day) + ' for now. Picking nights replaces that.'),
		el('div', { class: 'row' }, el('div', { class: 'col-6' }, from.node), el('div', { class: 'col-6' }, to.node),
			plain ? [el('div', { class: 'col-6' }, field('First night', d1)), el('div', { class: 'col-6' }, field('Last night', d2))]
				: el('p', { class: 'col-12' }, 'Dates: ' + datesText(e) + '. Holidays are changed on the ', el('a', { href: 'scheduler.php' }, 'full schedule page'), '.')),
		el('details', { class: 'mb-3' }, el('summary', { class: 'fw-semibold py-2' }, 'More options'),
			el('label', { class: 'd-flex align-items-center gap-2 my-2' }, repeat, 'Repeat the playlist until the end time'),
			plain ? el('label', { class: 'd-flex align-items-center gap-2 my-3' }, every, 'Same dates every year') : '',
			field('At the end time', stop), field('If it overlaps another show', rank)),
		sentence
	], isNew ? null : [el('button', { type: 'button', class: 'btn btn-secondary', onclick: () => ask('Delete this show?', entryName(e) + ' comes off the schedule. The playlist stays.', 'Delete', () => saveSchedule(list => list.splice(id, 1))) }, 'Delete')],
	['Save', async () => {
		const next = read();
		await saveSchedule(list => {
			if (!isNew) list.splice(id, 1);
			const at = rank.value === 'first' ? 0 : rank.value === 'last' || isNew ? list.length : id;
			list.splice(at, 0, next);
		});
		toast('Schedule saved');
	}]);
	box.addEventListener('input', say);
	say();
}

function power (what) {
	const text = {
		restart: ['Restart FPP?', 'The show stops for a few seconds while FPP restarts.', 'Restart FPP', 'system/fppd/restart'],
		reboot: ['Reboot this player?', 'The show stops for a minute or two while it starts up again.', 'Reboot', 'system/reboot'],
		shutdown: ['Shut down this player?', 'The show stops. To start it again you have to unplug the power and plug it back in.', 'Shut down', 'system/shutdown']
	}[what];
	$('setup').close();
	ask(text[0], text[1], text[2], async () => {
		// Cleared first, as fpp.js does: after the restart nothing is waiting.
		await api('settings/restartFlag', 'PUT', '0');
		if (what !== 'restart') await api('settings/rebootFlag', 'PUT', '0');
		SHOW_PLAYER.restartNeeded = 0;
		if (what !== 'restart') SHOW_PLAYER.rebootNeeded = false;
		await api(text[3], 'POST', '');
		toast(what === 'shutdown' ? 'Shutting down' : 'Restarting');
	});
}

function filterSetup () {
	const text = $('setupFind').value.trim().toLowerCase();
	const all = $('setupMore').getAttribute('aria-pressed') === 'true';
	let hits = 0;
	document.querySelectorAll('#setupPages section').forEach(section => {
		let some = false;
		section.querySelectorAll('a').forEach(a => {
			const on = text ? a.textContent.toLowerCase().includes(text) : all || !a.hasAttribute('data-advanced');
			a.classList.toggle('d-none', !on);
			if (on) { some = true; hits++; }
		});
		section.classList.toggle('d-none', !some);
	});
	$('setupNone').classList.toggle('d-none', hits > 0);
	$('setupMore').classList.toggle('d-none', text !== '');
	$('setupMore').textContent = all ? 'Hide advanced pages' : 'Show advanced pages';
}

async function openHelp () {
	const text = await (await fetch('help/home-show.php')).text();
	const body = el('div', {});
	body.innerHTML = text; // FPP's own help file
	$('setup').close();
	openDialog('Help', [body]);
}

// ---- keeping up with the player ------------------------------------------------------------

let pollTimer = 0;
async function poll () {
	clearTimeout(pollTimer);
	try {
		const before = S.status && playing() ? S.status.current_playlist.playlist : '';
		const status = await api('fppd/status');
		if (!status || status.status === undefined || !status.current_playlist) throw new Error('not running');
		S.status = status;
		const back = S.lost > 3;
		S.lost = 0;
		if (status.mode_name !== 'player') return location.reload(); // now a Remote: another home page
		const live = playing() ? status.current_playlist.playlist : '';
		if (live && live !== before) {
			if (S.names.includes(live)) {
				if (!before && S.view !== live && !document.querySelector('dialog[open]')) show(live);
				else act(() => loadList(live))();
			}
		}
		if (back) refresh();
	} catch (e) {
		S.lost = (S.lost || 0) + 1;
		if (S.lost > 3) S.status = null;
	}
	draw();
	clearTimeout(pollTimer);
	if (!document.hidden) pollTimer = setTimeout(poll, S.status ? 1000 : 3000);
}

// What changes seldom: playlists and schedules edited somewhere else
async function refresh () {
	if (document.hidden) return;
	await Promise.allSettled([loadNames(), loadSchedule(), loadControllers()]);
	await Promise.allSettled([...new Set([S.view, playing() ? S.status.current_playlist.playlist : ''])].filter(n => S.names.includes(n)).map(loadList));
}

async function loadControllers () {
	const systems = ((await api('fppd/multiSyncSystems')).systems || []).filter(s => !s.local);
	$('controllers').classList.toggle('d-none', !systems.length);
	$('controllers').textContent = systems.length + (systems.length === 1 ? ' other controller' : ' other controllers');
}

function setTab (tab) {
	S.tab = tab;
	document.querySelectorAll('[data-panel]').forEach(p => p.classList.toggle('active', p.dataset.panel === tab));
	document.querySelectorAll('[data-tab]').forEach(b => {
		b.classList.toggle('active', b.dataset.tab === tab);
		b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
	});
}

$('play').addEventListener('click', playPressed);
$('prev').addEventListener('click', act(() => command('Prev Playlist Item')));
$('next').addEventListener('click', act(async () => { await saves; await command('Next Playlist Item'); }));
$('stop').addEventListener('click', e => {
	if (stopping()) return act(() => command('Stop Now'))();
	openMenu(e.currentTarget, [
		['After this song', act(() => command('Stop Gracefully', false))],
		['When the list ends', act(() => command('Stop Gracefully', true))],
		['Right now', act(() => command('Stop Now'))]
	]);
});
$('addShow').addEventListener('click', () => S.schedule && editShow());
$('openSetup').addEventListener('click', () => { filterSetup(); $('setup').showModal(); });
$('setupFind').addEventListener('input', filterSetup);
$('setupMore').addEventListener('click', e => {
	e.currentTarget.setAttribute('aria-pressed', String(e.currentTarget.getAttribute('aria-pressed') !== 'true'));
	filterSetup();
});
$('role').addEventListener('change', act(async () => {
	await api('settings/uiRole', 'PUT', $('role').value);
	location.reload();
}));
$('help').addEventListener('click', act(openHelp));
document.querySelectorAll('[data-power]').forEach(b => b.addEventListener('click', () => power(b.dataset.power)));
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => {
	if (e.target === d && d.id === 'setup') d.close();
	if (e.target.closest('[data-close]')) d.close();
}));
if ($('volume')) {
	let sending = 0;
	$('volume').addEventListener('input', () => {
		S.volumeSet = Date.now();
		$('volumeText').textContent = $('volume').value;
		clearTimeout(sending);
		sending = setTimeout(act(() => api('system/volume', 'POST', { volume: Number($('volume').value) })), 150);
	});
	$('volume').addEventListener('change', () => $('volume').blur());
}
document.addEventListener('pointerdown', e => { if (menuFrom && !$('menu').contains(e.target) && !menuFrom.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', e => {
	if (e.key === 'F1') {
		e.preventDefault();
		act(openHelp)();
	}
	if (!menuFrom) return;
	const items = [...$('menu').children];
	const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
	if (by) {
		e.preventDefault();
		items[(items.indexOf(document.activeElement) + by + items.length) % items.length].focus();
	} else if (e.key === 'Escape' || e.key === 'Tab') {
		closeMenu();
	}
});
document.addEventListener('visibilitychange', () => {
	if (document.hidden) return;
	poll();
	refresh();
});

poll().then(refresh);
setInterval(() => refresh(), 30000);
