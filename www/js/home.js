/*
 * Shared by the home pages (home/*.php): API calls, menus, dialogs and the Setup
 * panel.  Loaded before the page's own script, which has to define poll().
 */
'use strict';

const $ = id => document.getElementById(id);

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
			toast(e instanceof TypeError ? 'This ' + HOME.thing + ' isn’t answering.' : e.message);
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

// ---- menus and dialogs -----------------------------------------------------------------

let menuFrom = null;
function openMenu (button, entries) {
	const menu = $('menu');
	if (menuFrom === button) return closeMenu();
	menuFrom = button;
	menu.replaceChildren(...entries.map(([text, run, kind]) => el('button', { type: 'button', class: 'dropdown-item py-2 ' + (kind || ''), role: 'menuitem', onclick: () => { closeMenu(); run(); } }, text)));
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
	const wrong = el('p', { class: 'text-danger mb-0 px-3 pb-2 d-none', role: 'alert' });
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
			wrong.textContent = x instanceof TypeError ? 'This ' + HOME.thing + ' isn’t answering.' : x.message;
			wrong.classList.remove('d-none');
		}
		go.disabled = false;
	} },
	el('div', { class: 'd-flex align-items-center p-3 pb-2' }, el('h2', { class: 'h5 fw-bold mb-0 flex-grow-1' }, title), el('button', { type: 'button', class: 'btn-close', 'aria-label': 'Close', onclick: () => box.close() })),
	el('div', { class: 'home-scroll p-3 pt-1' }, body), wrong,
	el('div', { class: 'd-flex flex-wrap gap-2 p-3 border-top' }, buttons || '', el('span', { class: 'flex-grow-1' }),
		submit ? el('button', { type: 'button', class: 'btn btn-secondary', onclick: () => box.close() }, 'Cancel') : '',
		el('button', { type: 'submit', class: 'btn ' + (kind || (submit ? 'btn-primary' : 'btn-secondary')) }, submit ? submit[0] : 'Close')));
	box.setAttribute('aria-label', title);
	box.replaceChildren(form);
	if (!box.open) box.showModal();
	return box;
}

function ask (title, text, verb, work, kind) {
	openDialog(title, [el('p', { class: 'mb-0' }, text)], null, verb ? [verb, work] : null, verb ? kind || 'btn-danger' : '');
}

function field (label, control, help) {
	return el('label', { class: 'd-block fw-semibold mb-3' }, label, el('span', { class: 'd-block mt-1 fw-normal' }, control), help || '');
}

const SUN = { SunSet: 'sunset', SunRise: 'sunrise', Dusk: 'dusk', Dawn: 'dawn' };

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

// ---- notices and the Setup panel -----------------------------------------------------------

// Warnings from fppd, and settings that wait for a restart
function drawNotices (list) {
	const warnings = list || [];
	const flags = [HOME.restartNeeded, HOME.rebootNeeded, warnings];
	if (changed('notices', flags)) {
		document.querySelectorAll('#notices [data-live]').forEach(n => n.remove());
		const add = (kind, text, button) => $('notices').append(el('div', { class: 'alert alert-' + kind + ' d-flex align-items-center gap-2 py-2 mb-2', 'data-live': true }, el('span', { class: 'flex-grow-1 text-break' }, text), button));
		if (HOME.rebootNeeded) add('warning', 'A changed setting needs a reboot.', el('button', { type: 'button', class: 'btn btn-secondary flex-shrink-0', onclick: () => power('reboot') }, 'Reboot'));
		else if (HOME.restartNeeded) add('warning', 'A changed setting needs FPP to restart.', el('button', { type: 'button', class: 'btn btn-secondary flex-shrink-0', onclick: () => power('restart') }, 'Restart FPP'));
		if (warnings.length) {
			add('warning', warnings.length === 1 ? warnings[0] : warnings.length + ' warnings',
				warnings.length === 1 ? el('a', { class: 'btn btn-secondary flex-shrink-0', href: 'index.php?view=status' }, 'Details')
					: el('button', { type: 'button', class: 'btn btn-secondary flex-shrink-0', onclick: () => openDialog('Warnings', [el('ul', { class: 'mb-0' }, warnings.map(w => el('li', {}, w)))], [el('a', { class: 'btn btn-secondary', href: 'index.php?view=status' }, 'Open the Status page')]) }, 'Show them'));
		}
	}
}

// fppd is still running in another mode than this page is for. Either the mode
// was just changed and waits for a restart, or it was changed somewhere else and
// this device has another home page now.
async function otherMode (mine) {
	const set = await api('settings/fppMode');
	if (set && set.value && set.value !== mine) return location.reload();
	S.status = null;
	S.lost = 0;
	S.otherMode = true;
}

function power (what) {
	// What goes dark: the show itself, or only what this device drives
	const stops = HOME.role === 'show' ? 'The show stops' : 'The lights on this device go dark';
	const text = {
		restart: ['Restart FPP?', stops + ' for a few seconds while FPP restarts.', 'Restart FPP', 'system/fppd/restart'],
		reboot: ['Reboot this device?', stops + ' for a minute or two while it starts up again.', 'Reboot', 'system/reboot'],
		shutdown: ['Shut down this device?', stops + '. To start it again you have to unplug the power and plug it back in.', 'Shut down', 'system/shutdown']
	}[what];
	$('setup').close();
	ask(text[0], text[1], text[2], async () => {
		// Cleared first, as fpp.js does: after the restart nothing is waiting.
		await api('settings/restartFlag', 'PUT', '0');
		if (what !== 'restart') await api('settings/rebootFlag', 'PUT', '0');
		HOME.restartNeeded = 0;
		if (what !== 'restart') HOME.rebootNeeded = false;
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
	const text = await (await fetch(HOME.help)).text();
	const body = el('div', {});
	body.innerHTML = text; // FPP's own help file
	$('setup').close();
	openDialog('Help', [body]);
}

document.querySelectorAll('[data-setup]').forEach(b => b.addEventListener('click', () => { filterSetup(); $('setup').showModal(); }));
$('setupFind').addEventListener('input', filterSetup);
$('setupMore').addEventListener('click', e => {
	e.currentTarget.setAttribute('aria-pressed', String(e.currentTarget.getAttribute('aria-pressed') !== 'true'));
	filterSetup();
});
DeviceRole.saveOnChange();
Appearance.watch(Appearance.put);
document.querySelectorAll('[data-help]').forEach(b => b.addEventListener('click', act(openHelp)));
document.querySelectorAll('[data-power]').forEach(b => b.addEventListener('click', () => power(b.dataset.power)));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => {
	if (e.target === d && d.id === 'setup') d.close();
	if (e.target.closest('[data-close]')) d.close();
}));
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
