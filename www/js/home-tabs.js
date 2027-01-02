/*
 * What the home pages with a menu of their own share: the tabs, the line that
 * says what is playing, and the Sequences tab.  Loaded after js/home.js and
 * before the page's own script, which defines S and draw().
 */
'use strict';

const plural = (n, one, many) => n.toLocaleString() + ' ' + (n === 1 ? one : many || one + 's');
const songName = file => String(file || '').replace(/\.fseq$/i, '');

// What this device is doing, in one line
function doing () {
	const s = S.status;
	if (S.otherMode) return 'This device was changed to ' + (HOME.mode === 'remote' ? 'follow a show player' : 'run by itself') + '. That starts after FPP restarts.';
	if (!s) return S.lost > 3 ? 'It may be starting up. This page keeps trying.' : '';
	const song = songName(s.sequence_filename || s.current_sequence) || String(s.media_filename || s.current_song || '').replace(/\.[^.]+$/, '');
	if (HOME.mode === 'player') return song ? 'Playing ' + song : 'Nothing is playing.';
	const from = S.sync.masterHostname || S.sync.masterIP || '';
	if (song) return (from ? 'In sync with ' + from + ', playing ' : 'Playing ') + song;
	return from ? 'Following ' + from + '. Nothing is playing.' : 'Waiting to hear from a show player.';
}

// ---- Sequences ----------------------------------------------------------------------------------

async function loadSequences () {
	const [show, local] = await Promise.all([api('sequences/show'), api('sequence')]);
	S.show = show;
	S.local = Array.isArray(local) ? local.map(String) : [];
	drawSequences();
	draw();
}

function drawSequences () {
	const show = S.show;
	if (!show) return;
	const playing = S.status ? songName(S.status.sequence_filename) : '';
	if (!changed('sequences', [show, S.local, playing])) return;
	const who = show.player ? show.player.hostname || show.player.address : '';
	const missing = show.sequences.filter(q => !q.here).length;
	const total = show.sequences.length;
	$('sequenceSay').textContent = show.reason === 'no-player' ? 'This ' + HOME.thing + ' hasn’t heard from a show player yet, so it can’t tell which songs it needs.'
		: show.reason ? 'The song list of ' + who + ' can’t be read. It may be off, or ask for a password.'
			: !total ? who + ' has no sequences in its playlists.'
				: missing ? plural(missing, 'song') + ' of the ' + total + ' that ' + who + ' plays ' + (missing === 1 ? 'is' : 'are') + ' missing here. Send ' + (missing === 1 ? 'it' : 'them') + ' from xLights with FPP Connect.'
					: 'Every song that ' + who + ' plays is on this ' + HOME.thing + '.';
	const list = (name, rows) => rows.length ? el('section', { class: 'card', 'aria-label': name }, el('h2', { class: 'fs-6 fw-bold px-3 pt-3 mb-2' }, name), el('ul', { class: 'list-unstyled mb-0' }, rows.map(([song, say, kind]) => el('li', { class: 'd-flex align-items-center gap-3 px-3 py-2 border-top' }, el('span', { class: 'flex-grow-1 home-shrink text-break' }, song), say ? el('span', { class: 'home-pill text-' + kind }, say) : '')))) : '';
	const sorted = show.sequences.slice().sort((a, b) => a.here - b.here || a.name.localeCompare(b.name));
	const needed = new Set(show.sequences.map(q => q.name));
	$('sequences').replaceChildren(...[
		list('In the show', sorted.map(q => [q.name, q.here ? (q.name === playing ? 'Playing' : 'Ready') : 'Missing here', q.here ? (q.name === playing ? 'primary' : 'body-secondary') : 'danger'])),
		list(total ? 'Also on this ' + HOME.thing : 'On this ' + HOME.thing, S.local.filter(n => !needed.has(n)).map(n => [n, n === playing ? 'Playing' : '', 'primary']))
	].filter(Boolean));
}

// ---- the tabs ----

const load = (...work) => Promise.allSettled(work.map(w => w())).then(draw);

function openTab () {
	const tab = HOME.tabs.includes(location.hash.slice(1)) ? location.hash.slice(1) : HOME.tabs[0];
	document.querySelectorAll('[data-page]').forEach(p => p.classList.toggle('d-none', p.dataset.page !== tab));
	document.querySelectorAll('[data-tab]').forEach(a => {
		if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
		else a.removeAttribute('aria-current');
	});
	document.querySelector('main').scrollTop = 0;
	if (tab === 'sequences') load(loadSequences);
}

window.addEventListener('hashchange', openTab);
