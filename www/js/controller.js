/*
 * The Controller home page (home/controller.php): every pixel port with what it
 * drives and how it is doing, and a test for one port at a time.  Plain
 * JavaScript against the FPP API; js/home.js has what every home page needs.
 *
 * A port only reports what its board can measure: "ma" needs a current sensor,
 * "status" an eFuse and "enabled" an enable pin, and many boards have none of
 * them.  The page says nothing about what it can't know.
 */
'use strict';

const LETTERS = ['', 'B', 'C', 'D', 'E', 'F'];
const TABS = ['ports', 'outputs', 'sequences', 'settings'];
// name, what a 3-channel and a 4-channel string is sent
const COLORS = [['Red', '#FF0000', '#FF000000'], ['Green', '#00FF00', '#00FF0000'], ['Blue', '#0000FF', '#0000FF00'], ['White', '#FFFFFF', '#000000FF']];
// Fewer pixels off than this is within what counting by current can tell
const COUNT_SLACK = 2;

const S = {
	status: null, // api/fppd/status, or null while fppd doesn't answer
	sync: {}, // api/fppd/multiSyncStats
	live: [], // api/fppd/ports
	saved: null, // the output file as saved
	edited: null, // the same with unsaved changes
	ports: [],
	selected: '',
	picked: false, // by hand
	show: null, // api/sequences/show
	local: [], // the sequences this device has
	counting: false
};

const plural = (n, one, many) => n.toLocaleString() + ' ' + (n === 1 ? one : many || one + 's');
const songName = file => String(file || '').replace(/\.fseq$/i, '');

// ---- what is on each port ------------------------------------------------------

// Every port of every pixel output, in order: [{ key, label, strings }]. A port
// with smart receivers counts as one port for each receiver.
function portsOf (config) {
	const list = [];
	((config && config.channelOutputs) || []).forEach(output => {
		(Array.isArray(output.outputs) ? output.outputs : []).forEach((port, i) => {
			const number = num(port.portNumber === undefined ? i : port.portNumber) + 1;
			const receivers = num(port.differentialType) > 1;
			LETTERS.forEach((letter, n) => {
				const strings = port['virtualStrings' + letter];
				if (!Array.isArray(strings) || (n && !receivers)) return;
				const label = number + (receivers ? 'ABCDEF'[n] : '');
				list.push({ key: 'Port ' + label, label, strings });
			});
		});
	});
	return list;
}

const perPixel = string => String(string.colorOrder || 'RGB').length === 4 ? 4 : 3;
// Grouped pixels share their channels.
const channelsOf = string => Math.ceil(num(string.pixelCount) / Math.max(1, num(string.groupCount))) * perPixel(string);
const rangesOf = strings => strings.filter(s => num(s.pixelCount)).map(s => (num(s.startChannel) + 1) + '-' + (num(s.startChannel) + channelsOf(s))).join(';');

// The configured ports with what fppd measures on them, and any port only one
// of the two knows about.
function mergePorts () {
	const live = {};
	S.live.forEach(port => {
		if (!port.smartReceivers) live[port.name] = port;
		else [...'ABCDEF'].forEach(letter => { if (port[letter]) live[port.name + letter] = port[letter]; });
	});
	const list = portsOf(S.saved).map(port => {
		const used = port.strings.filter(s => num(s.pixelCount));
		const names = [...new Set(used.map(s => String(s.description || '').trim()).filter(Boolean))];
		const now = live[port.key] || {};
		delete live[port.key];
		return {
			key: port.key, label: port.label, live: now, strings: used,
			name: names.join(', '),
			pixels: used.reduce((sum, s) => sum + num(s.pixelCount), 0),
			brightness: [...new Set(used.map(s => num(s.brightness)))],
			range: rangesOf(port.strings)
		};
	});
	Object.keys(live).forEach(key => list.push({ key, label: key.replace(/^Port /, ''), live: live[key], strings: [], name: '', pixels: 0, brightness: [], range: '' }));
	S.ports = list.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

const tripped = port => port.live.status === false;
const off = port => port.live.enabled === false && !tripped(port);
const counted = port => num(port.live.pixelCount) >= 0 && port.live.pixelCount !== undefined && !S.counting;
const short = port => port.pixels > 0 && counted(port) && port.pixels - port.live.pixelCount > COUNT_SLACK;
const title = port => port.name || (port.pixels ? 'Port ' + port.label : 'Not used');

// The test fppd runs, as this page starts them: { range, color }, or null
function testNow () {
	const test = S.status && S.status.testMode;
	if (!test || !num(test.enabled)) return null;
	const parts = [test.color1, test.color2, test.color3].concat(num(test.channelsPerNode) === 4 ? [test.color4] : []);
	const hex = test.mode === 'RGBFill' ? '#' + parts.map(v => num(v).toString(16).padStart(2, '0')).join('').toUpperCase() : '';
	const color = COLORS.find(c => c.includes(hex));
	return { range: test.channelSet || '', color: color ? color[0] : '' };
}
const testing = (port, test) => test && port.range !== '' && (test.range === port.range || test.range === allRanges());
const allRanges = () => S.ports.map(p => p.range).filter(Boolean).join(';');

// What a port says about itself: [words, kind]
function stateOf (port, test) {
	if (tripped(port)) return ['Fuse tripped', 'danger'];
	if (!port.pixels) return ['', ''];
	if (off(port)) return ['Turned off', 'warning'];
	if (testing(port, test)) return ['Testing' + (test.color ? ' ' + test.color.toLowerCase() : ''), 'primary'];
	if (short(port)) return [plural(port.pixels - port.live.pixelCount, 'pixel') + ' short', 'warning'];
	return ['', ''];
}

const amps = ma => (num(ma) / 1000).toFixed(1) + ' A';

// ---- drawing -------------------------------------------------------------------------

function draw () {
	if (S.saved) mergePorts();
	// Until someone picks a port, show the one in trouble
	if (!S.picked || !S.ports.some(p => p.key === S.selected)) {
		const first = S.ports.find(tripped) || S.ports.find(short) || S.ports.find(p => p.pixels) || S.ports[0];
		S.selected = first ? first.key : '';
	}
	const test = testNow();
	drawNotices(S.status && S.status.warnings);
	drawHeadline();
	drawTools(test);
	drawPorts(test);
	drawReadings();
	const port = S.ports.find(p => p.key === S.selected);
	$('detail').classList.toggle('d-none', !port);
	if (port) drawDetail($('detail'), port, test);
	if ($('sheet') && port) drawDetail($('sheet'), port, test);
	$('retryRow').classList.toggle('d-none', !S.ports.some(p => p.live.status !== undefined));
}

function drawHeadline () {
	const s = S.status;
	const used = S.ports.filter(p => p.pixels);
	const bad = S.ports.filter(p => tripped(p) || (p.pixels && (off(p) || short(p))));
	let head;
	if (S.otherMode) head = 'FPP needs a restart';
	else if (!s) head = S.lost > 3 ? 'This controller isn’t answering' : 'Loading';
	else if (bad.length) head = plural(bad.length, 'port needs', 'ports need') + ' attention';
	else if (!used.length) head = S.saved ? 'Nothing is plugged in yet' : 'Loading';
	// Only a board with fuses can say so.
	else if (used.every(p => p.live.status === true)) head = used.length === 1 ? 'The port is working' : 'All ' + used.length + ' ports are working';
	else head = plural(used.length, 'port') + ' in use';

	const from = S.sync.masterHostname || S.sync.masterIP || '';
	const song = s && (songName(s.sequence_filename) || String(s.media_filename || '').replace(/\.[^.]+$/, ''));
	let sub;
	if (S.otherMode) sub = 'This device was changed to follow a show player. That starts after FPP restarts.';
	else if (!s) sub = S.lost > 3 ? 'It may be starting up. This page keeps trying.' : '';
	else if (song) sub = (from ? 'In sync with ' + from + ', playing ' : 'Playing ') + song;
	else if (from) sub = 'Following ' + from + '. Nothing is playing.';
	else sub = 'Waiting to hear from a show player.';
	if (!changed('head', [head, sub])) return;
	$('headline').textContent = head;
	$('subline').textContent = sub;
}

function drawTools (test) {
	const used = S.ports.some(p => p.range);
	const measures = S.ports.some(p => p.pixels && p.live.ma !== undefined);
	const missing = S.show ? S.show.sequences.filter(q => !q.here).length : 0;
	if (!changed('tools', [!!test, used, measures, missing, S.counting])) return;
	$('portTools').replaceChildren(...[
		missing ? el('a', { class: 'btn btn-secondary text-warning', href: '#sequences' }, icon('triangle-exclamation'), plural(missing, 'song') + ' missing here') : '',
		test ? el('button', { type: 'button', class: 'btn btn-primary', onclick: stopTest }, S.counting ? 'Stop counting' : 'Stop the test') : '',
		!test && measures ? el('button', { type: 'button', class: 'btn btn-secondary', onclick: countPixels }, 'Count pixels') : '',
		!test && used ? el('button', { type: 'button', class: 'btn btn-secondary', onclick: testAll }, 'Test all ports') : ''
	].filter(Boolean));
}

function drawPorts (test) {
	const box = $('ports');
	const tiles = S.ports.map(port => {
		const [say, kind] = stateOf(port, test);
		const quiet = !port.pixels ? '' : port.live.ma !== undefined ? amps(port.live.ma) : plural(port.pixels, 'pixel');
		return [port.key, port.label, title(port), say, kind, quiet, !!port.pixels, port.key === S.selected];
	});
	if (!S.saved || !changed('ports', tiles)) return;
	const focused = box.contains(document.activeElement) ? document.activeElement.dataset.key : '';
	box.replaceChildren(...tiles.map(([key, label, name, say, kind, quiet, used, on]) => el('button', {
		type: 'button', 'data-key': key, 'aria-pressed': String(on), onclick: () => pick(key),
		class: 'home-port btn' + ({ danger: ' trouble', warning: ' caution' }[kind] || '') + (used ? '' : ' text-body-secondary')
	},
	el('span', { class: 'd-flex align-items-baseline gap-2 w-100' }, el('span', { class: 'fs-5 fw-bold lh-1' }, label), el('span', { class: 'home-shrink text-break' + (used ? ' fw-semibold' : '') }, name)),
	say ? el('span', { class: 'home-pill text-' + kind }, say) : el('small', { class: 'text-body-secondary' }, quiet))));
	if (!tiles.length) {
		box.replaceChildren(el('div', { class: 'card p-4 home-empty' },
			el('p', {}, 'No pixel ports are set up on this controller. Send the setup from xLights, or set the ports up here.'),
			el('div', {}, el('a', { class: 'btn btn-primary', href: 'channeloutputs.php' }, 'Set up outputs'))));
	}
	if (focused) {
		const back = [...box.children].find(b => b.dataset.key === focused);
		if (back) back.focus();
	}
}

function drawReadings () {
	const rows = [];
	const measured = S.ports.filter(p => p.live.ma !== undefined);
	if (measured.length) rows.push(['Total power', amps(measured.reduce((sum, p) => sum + num(p.live.ma), 0))]);
	((S.status && S.status.sensors) || []).forEach(sensor => {
		let value = sensor.formatted === undefined ? sensor.value : sensor.formatted;
		let unit = { Temperature: ' °C', Voltage: ' V' }[sensor.valueType] || '';
		if (sensor.valueType === 'Temperature' && HOME.fahrenheit) {
			value = (num(sensor.value) * 1.8 + 32).toFixed(1);
			unit = ' °F';
		}
		rows.push([String(sensor.label || '').replace(/:\s*$/, ''), value + unit]);
	});
	if (!changed('readings', rows)) return;
	$('readings').classList.toggle('d-none', !rows.length);
	$('readings').replaceChildren(...rows.map(([name, value]) => el('span', {}, el('span', { class: 'text-body-secondary' }, name), ' ' + value)));
}

function drawDetail (box, port, test) {
	const live = port.live;
	const [say, kind] = stateOf(port, test);
	const mine = test && test.range === port.range && port.range !== '';
	const view = [port.key, port.name, port.pixels, port.brightness, port.range, live, say, mine && test.color];
	if (!changed(box.id, view)) return;
	const focused = box.contains(document.activeElement) ? document.activeElement.dataset.key : '';
	const canSwitch = live.enabled !== undefined || live.status !== undefined;
	const help = tripped(port) ? 'The port shut off to protect itself. Look for water or a damaged wire on this prop, then turn it back on.'
		: !port.pixels ? 'Nothing is set up on this port. Add a prop to it under Outputs.'
			: off(port) ? 'The port was turned off. Nothing on it lights up until it is turned on.'
				: short(port) ? 'The string seems to end early. Look at the connection after pixel ' + live.pixelCount + '.' : '';
	const facts = [];
	if (live.ma !== undefined) facts.push(['Power', amps(live.ma)]);
	if (port.pixels) {
		facts.push(['Pixels set up', port.pixels.toLocaleString()]);
		if (counted(port)) facts.push(['Pixels found', num(live.pixelCount).toLocaleString()]);
		facts.push(['Brightness', port.brightness.map(b => b + '%').join(', ')]);
		if (port.strings.length > 1) facts.push(['Strings', port.strings.length]);
	}
	box.replaceChildren(...[
		box.id === 'sheet' ? '' : el('h2', { class: 'h5 fw-bold mb-0 text-break' }, title(port)),
		port.name ? el('p', { class: 'mb-0 text-body-secondary' }, 'Port ' + port.label) : '',
		say ? el('p', { class: 'mt-3 mb-0 fw-semibold text-' + kind }, say)
			: port.pixels && live.status === true ? el('p', { class: 'mt-3 mb-0 fw-semibold text-success' }, 'Working') : '',
		help ? el('p', { class: 'mt-2 mb-0' }, help) : '',
		(tripped(port) || off(port)) && canSwitch ? el('button', { type: 'button', class: 'btn btn-primary w-100 mt-3', 'data-key': 'on', onclick: act(() => turnOn(port)) }, 'Turn port back on') : '',
		facts.length ? el('dl', { class: 'home-facts border-top pt-3 mt-3 mb-0' }, facts.flatMap(([name, value]) => [el('dt', {}, name), el('dd', {}, String(value))])) : '',
		port.range && !tripped(port) && !off(port) ? el('div', { class: 'mt-3' },
			el('h3', { class: 'fs-6 fw-bold' }, 'Test this port'),
			el('div', { class: 'home-tests' }, COLORS.map(([name, rgb]) => {
				const swatch = el('span', { class: 'home-swatch', 'aria-hidden': 'true' });
				swatch.style.background = rgb;
				return el('button', { type: 'button', class: 'btn btn-secondary justify-content-start', 'data-key': name, 'aria-pressed': String(mine && test.color === name), onclick: act(() => testPort(port, name)) }, swatch, name);
			})),
			el('p', { class: 'small text-body-secondary mt-2 mb-0' }, mine && test.color ? 'Press ' + test.color + ' again to go back to the show.' : 'Only this port changes. The others keep playing the show.')) : ''
	].filter(Boolean));
	if (focused) {
		const back = box.querySelector('[data-key="' + focused + '"]');
		if (back) back.focus();
	}
}

function pick (key) {
	S.selected = key;
	S.picked = true;
	draw();
	if (!matchMedia('(min-width: 992px)').matches) {
		const port = S.ports.find(p => p.key === key);
		delete drawn.sheet;
		const box = openDialog(title(port), [el('div', { id: 'sheet' })]);
		box.addEventListener('close', () => { if ($('sheet')) $('sheet').remove(); }, { once: true });
		draw();
	}
}

// ---- turning ports on, and tests --------------------------------------------------------

async function turnOn (port) {
	await command('Set Port Status', port.key, 'true');
	toast('Port ' + port.label + ' is turned on');
}

// Tests go over the show on these channels only, and end when the page is left.
async function testPort (port, name) {
	const test = testNow();
	if (test && test.range === port.range && test.color === name) return stopTest();
	const color = COLORS.find(c => c[0] === name)[perPixel(port.strings[0]) === 4 ? 2 : 1];
	await command('Test Start', 1000, 'RGB Single Color', port.range, color);
	S.started = true;
}

const testAll = act(async () => {
	await command('Test Start', 1000, 'RGB Cycle', allRanges(), 'R-G-B');
	S.started = true;
	toast('Every port goes red, green, then blue');
});

const stopTest = act(async () => {
	await command('Test Stop');
	S.started = false;
	S.counting = false;
});

function countPixels () {
	ask('Count the pixels?', 'The show stops on every port of this controller for about a minute while it lights pixels one by one and measures the power they draw. A port with pixels missing then shows up as a warning.', 'Count pixels', async () => {
		await command('Check Pixel Count', '--ALL--', COUNT_SLACK, 'Warn');
		S.counting = true;
		S.started = true;
		S.countSince = Date.now();
	}, 'btn-primary');
}

window.addEventListener('pagehide', () => {
	// keepalive, or the browser drops it with the page's other requests
	if (S.started && testNow()) fetch('api/command', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: 'Test Stop', args: [] }) }).catch(() => {});
});

// ---- Outputs --------------------------------------------------------------------------------

const dirty = () => !!S.edited && !same(S.edited, S.saved);

async function readOutputs () {
	const reply = await fetch('api/channel/output/' + HOME.outputFile, { cache: 'no-store' });
	if (reply.status === 404) return { channelOutputs: [] }; // nothing set up yet
	if (!reply.ok) throw new Error('The outputs can’t be read.');
	const data = await reply.json();
	delete data.status;
	if (!Array.isArray(data.channelOutputs)) data.channelOutputs = [];
	return data;
}

async function loadOutputs () {
	const data = await readOutputs();
	if (dirty()) return; // not under someone's typing
	if (same(data, S.saved)) return;
	S.saved = data;
	S.edited = copy(data);
	drawOutputs();
}

function drawOutputs () {
	const rows = [];
	portsOf(S.edited).forEach(port => port.strings.forEach((string, i) => {
		const at = ' on port ' + port.label + (port.strings.length > 1 ? ', string ' + (i + 1) : '');
		const number = (name, key, min, max, shift) => el('input', {
			type: 'number', class: 'form-control form-control-lg', min, max, step: 1, required: true, 'aria-label': name + at,
			value: num(string[key]) + shift, oninput: e => { string[key] = Math.round(num(e.target.value)) - shift; drawSave(); }
		});
		rows.push(el('tr', {},
			el('th', { scope: 'row', class: 'fs-5 align-middle' }, i ? '' : port.label),
			el('td', {}, el('input', { type: 'text', class: 'form-control form-control-lg', maxlength: 60, placeholder: 'Not used', value: string.description || '', 'aria-label': 'Prop' + at, oninput: e => { string.description = e.target.value; drawSave(); } })),
			el('td', {}, number('Pixels', 'pixelCount', 0, Math.max(1600, num(string.pixelCount)), 0)),
			el('td', {}, number('Brightness', 'brightness', 0, 100, 0)),
			el('td', {}, number('First channel', 'startChannel', 0, 8388608, 1))));
	}));
	$('outputTable').replaceChildren(rows.length
		? el('table', { class: 'table home-outputs mb-0' }, el('thead', {}, el('tr', {}, ['Port', 'Prop', 'Pixels', 'Brightness %', 'First channel'].map(h => el('th', { scope: 'col', class: 'text-body-secondary fw-normal' }, h)))), el('tbody', {}, rows))
		: el('p', { class: 'p-4 mb-0' }, 'No pixel ports are set up on this controller. Send the setup from xLights, or set the ports up on FPP’s Channel Outputs page below.'));
	drawSave();
}

const drawSave = () => $('outputSave').classList.toggle('d-none', !dirty());

const saveOutputs = act(async () => {
	const now = await readOutputs();
	if (!same(now, S.saved)) {
		S.edited = null;
		await loadOutputs();
		throw new Error('Someone else changed the outputs in the meantime. Yours were not saved, and this is what is set up now.');
	}
	await api('channel/output/' + HOME.outputFile, 'POST', S.edited);
	S.saved = copy(S.edited);
	drawSave();
	draw();
	toast('Outputs saved');
});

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
	$('sequenceSay').textContent = show.reason === 'no-player' ? 'This controller hasn’t heard from a show player yet, so it can’t tell which songs it needs.'
		: show.reason ? 'The song list of ' + who + ' can’t be read. It may be off, or ask for a password.'
			: !total ? who + ' has no sequences in its playlists.'
				: missing ? plural(missing, 'song') + ' of the ' + total + ' that ' + who + ' plays ' + (missing === 1 ? 'is' : 'are') + ' missing here. Send ' + (missing === 1 ? 'it' : 'them') + ' from xLights with FPP Connect.'
					: 'Every song that ' + who + ' plays is on this controller.';
	const list = (name, rows) => rows.length ? el('section', { class: 'card', 'aria-label': name }, el('h2', { class: 'fs-6 fw-bold px-3 pt-3 mb-2' }, name), el('ul', { class: 'list-unstyled mb-0' }, rows.map(([song, say, kind]) => el('li', { class: 'd-flex align-items-center gap-3 px-3 py-2 border-top' }, el('span', { class: 'flex-grow-1 home-shrink text-break' }, song), say ? el('span', { class: 'home-pill text-' + kind }, say) : '')))) : '';
	const sorted = show.sequences.slice().sort((a, b) => a.here - b.here || a.name.localeCompare(b.name));
	const needed = new Set(show.sequences.map(q => q.name));
	$('sequences').replaceChildren(...[
		list('In the show', sorted.map(q => [q.name, q.here ? (q.name === playing ? 'Playing' : 'Ready') : 'Missing here', q.here ? (q.name === playing ? 'primary' : 'body-secondary') : 'danger'])),
		list(total ? 'Also on this controller' : 'On this controller', S.local.filter(n => !needed.has(n)).map(n => [n, n === playing ? 'Playing' : '', 'primary']))
	].filter(Boolean));
}

// ---- keeping up with the controller ----------------------------------------------------------------

let pollTimer = 0;
async function poll () {
	clearTimeout(pollTimer);
	try {
		const status = await api('fppd/status');
		if (!status || status.status === undefined) throw new Error('not running');
		if (status.mode_name !== 'remote') {
			await otherMode('remote');
		} else {
			S.status = status;
			S.otherMode = false;
			S.lost = 0;
		}
		const [live, sync] = await Promise.all([api('fppd/ports'), api('fppd/multiSyncStats')]);
		S.live = Array.isArray(live) ? live : [];
		S.sync = sync || {};
		// It ends by itself. The test takes a moment to show up in the status.
		if (S.counting && !testNow() && Date.now() - S.countSince > 4000) S.counting = false;
	} catch (e) {
		S.lost = (S.lost || 0) + 1;
		if (S.lost > 3) S.status = null;
	}
	draw();
	drawSequences();
	clearTimeout(pollTimer);
	if (!document.hidden) pollTimer = setTimeout(poll, S.status ? 1000 : 3000);
}

const load = (...work) => Promise.allSettled(work.map(w => w())).then(draw);

function openTab () {
	const tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'ports';
	document.querySelectorAll('[data-page]').forEach(p => p.classList.toggle('d-none', p.dataset.page !== tab));
	document.querySelectorAll('[data-tab]').forEach(a => {
		if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
		else a.removeAttribute('aria-current');
	});
	document.querySelector('main').scrollTop = 0;
	if (tab === 'sequences') load(loadSequences);
}

window.addEventListener('hashchange', openTab);
window.addEventListener('beforeunload', e => { if (dirty()) e.preventDefault(); });
document.addEventListener('visibilitychange', () => {
	if (document.hidden) return;
	poll();
	load(loadOutputs);
});
$('outputs').addEventListener('submit', e => { e.preventDefault(); saveOutputs(); });
$('discard').addEventListener('click', () => { S.edited = copy(S.saved); drawOutputs(); });
if (![...$('retries').options].some(o => num(o.value) === HOME.retries)) $('retries').append(el('option', { value: HOME.retries }, 'Try ' + HOME.retries + ' times'));
$('retries').value = HOME.retries;
$('retries').addEventListener('change', act(async () => {
	await api('settings/eFuseRetryCount', 'PUT', $('retries').value);
	toast('Saved');
}));

openTab();
poll();
load(loadOutputs, loadSequences);
setInterval(() => { if (!document.hidden) load(loadOutputs); }, 30000);
setInterval(() => { if (!document.hidden) load(loadSequences); }, 300000);
