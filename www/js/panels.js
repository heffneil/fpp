/*
 * The Panels tab of the Matrix and Tune-to home pages (home/panels.inc): the LED
 * panels as they hang, how their data cables run, and their size and brightness.
 * It edits the LEDPanelMatrix outputs of channeloutputs.json in place and leaves
 * every field it doesn't know alone, because co-ledPanels.php writes them too.
 *
 * panels[] is stored as seen from the front: col 0 is on the left there, and
 * orientation is the way the arrow on the panel points from there.  Seen from
 * behind, both are mirrored.
 */
'use strict';

const FILE = 'configfile/channeloutputs.json';
const TURN = { N: 'R', R: 'U', U: 'L', L: 'N' }; // clockwise
const MIRROR = { N: 'N', R: 'L', U: 'U', L: 'R' };
const ANGLE = { N: 0, R: 90, U: 180, L: 270 };
const COLOR_ORDERS = ['RGB', 'RBG', 'GRB', 'GBR', 'BRG', 'BGR'];
// What everything on one cape has to share
const SHARED = ['ledPanelsSize', 'ledPanelsWidth', 'ledPanelsHeight', 'ledPanelsScan', 'panelWidth', 'panelHeight', 'panelScan', 'panelAddressing', 'LEDPanelAddressing', 'panelInterleave', 'panelDataLayout', 'wiringPinout'];
// name, test type in LEDPanel::drawTestPattern(), color
const TESTS = [['Show the numbers', 1], ['Red', 4, '#f00'], ['Green', 5, '#0f0'], ['Blue', 6, '#00f'], ['White', 7, '#fff']];

const S = {
	status: null, // api/fppd/status, or null while fppd doesn't answer
	sync: {}, // api/fppd/multiSyncStats
	show: null, // these two: js/home-tabs.js
	local: [],
	saved: null, // channeloutputs.json
	edited: null, // the same with unsaved changes
	at: 0, // which matrix
	picked: 0, // which of its panels
	front: null, // the side looked at; null until someone chose
	wire: null // while panels are numbered by clicking: { output, next, done }
};

const matrices = config => ((config && config.channelOutputs) || []).filter(o => o.type === 'LEDPanelMatrix');
const current = () => matrices(S.edited)[S.at];
const onCape = m => m.subType !== 'ColorLight5a75' && m.subType !== 'X11PanelMatrix';
const dirty = () => !!S.edited && !same(S.edited, S.saved);
const outputsOf = m => onCape(m) ? num(m.ledPanelsOutputs) || HOME.outputs : 24;
const perOutputOf = m => num(m.ledPanelsPanelsPerOutput) || HOME.perOutput;
const rotated = p => p.orientation === 'L' || p.orientation === 'R';
const wide = (m, p) => rotated(p) ? num(m.panelHeight) : num(m.panelWidth);
const high = (m, p) => rotated(p) ? num(m.panelWidth) : num(m.panelHeight);
const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

function gridOf (m) {
	const text = String(m.ledPanelsLayout || '').split('x');
	const panels = m.panels || [];
	return {
		cols: num(m.LEDPanelCols) || num(text[0]) || Math.max(0, ...panels.map(p => num(p.col))) + 1,
		rows: num(m.LEDPanelRows) || num(text[1]) || Math.max(0, ...panels.map(p => num(p.row))) + 1
	};
}

// Panels in plain rows and columns. Others (placed by hand on the LED Panels
// tab, or from an old config) are shown where they are, and keep their places.
function inGrid (m) {
	const { cols, rows } = gridOf(m);
	return !num(m.advanced) && (m.panels || []).length === cols * rows && m.panels.every(p => Number.isInteger(p.row) && Number.isInteger(p.col));
}

function extent (m) {
	return {
		width: Math.max(0, ...m.panels.map(p => num(p.xOffset) + wide(m, p))),
		height: Math.max(0, ...m.panels.map(p => num(p.yOffset) + high(m, p)))
	};
}

// The place of every panel, as co-ledPanels.php works it out. Only where panels
// in one row are turned differently is it not the same: that page goes by the
// last panel in the row, and the next row could then cover a taller one.
function place (m) {
	const { cols, rows } = gridOf(m);
	const at = {};
	m.panels.forEach(p => { at[p.row + ',' + p.col] = p; });
	const list = [];
	let y = 0;
	for (let row = 0; row < rows; row++) {
		let x = 0;
		let down = 0;
		for (let col = 0; col < cols; col++) {
			const p = at[row + ',' + col] || { outputNumber: row, panelNumber: cols - 1 - col, colorOrder: '', orientation: 'N' };
			list.push({ ...p, xOffset: x, yOffset: y, row, col });
			x += wide(m, p);
			down = Math.max(down, high(m, p));
		}
		y += down;
	}
	m.panels = list;
	m.LEDPanelCols = cols;
	m.LEDPanelRows = rows;
	m.ledPanelsLayout = cols + 'x' + rows;
	m.channelCount = cols * rows * num(m.panelWidth) * num(m.panelHeight) * 3;
}

// Number all panels at once. snake: one cable for every row, which turns back at
// the end of each. right: the cable starts at the right, seen from the front.
function number (m, snake, right) {
	const { cols } = gridOf(m);
	const first = freeOutput(m);
	m.panels.forEach(p => {
		const fromRight = snake && p.row % 2 ? !right : right;
		const step = fromRight ? cols - 1 - p.col : p.col;
		p.outputNumber = first + (snake ? 0 : p.row);
		p.panelNumber = (snake ? p.row * cols : 0) + step;
		p.orientation = fromRight ? 'N' : 'U';
	});
	place(m);
}

// The first output no other panels on this cape use
function freeOutput (m) {
	if (!onCape(m)) return 0;
	return Math.max(0, ...matrices(S.edited).filter(o => o !== m && onCape(o)).flatMap(o => (o.panels || []).map(p => num(p.outputNumber) + 1)));
}

// Two panels with the same number on one output: [index, index, ...]
function clashes (m) {
	const seen = {};
	m.panels.forEach((p, i) => { (seen[p.outputNumber + '-' + p.panelNumber] ||= []).push(i); });
	return Object.values(seen).filter(list => list.length > 1).flat();
}

function setSize (m, size) {
	const [w, h, scan, addressing] = size.split('x').map(Number);
	const grid = inGrid(m);
	Object.assign(m, { ledPanelsSize: size, ledPanelsWidth: w, ledPanelsHeight: h, ledPanelsScan: scan, panelWidth: w, panelHeight: h, panelScan: scan });
	delete m.panelAddressing;
	delete m.LEDPanelAddressing;
	if (addressing) m.panelAddressing = m.LEDPanelAddressing = addressing;
	if (scan !== h) m.panelDataLayout = 0;
	// As checkInterleave() in co-ledPanels.php: fppd refuses "Off" for these
	if (HOME.beagle && scan !== h && scan * 2 !== h && !num(m.panelInterleave)) m.panelInterleave = '8';
	if (scan * 2 === h) m.panelInterleave = '0';
	if (grid) place(m);
	if (onCape(m)) {
		matrices(S.edited).filter(o => o !== m && onCape(o)).forEach(o => {
			const plain = inGrid(o);
			SHARED.forEach(key => { if (key in m) o[key] = m[key]; else delete o[key]; });
			if (plain) place(o);
		});
	}
}

const sizeOf = m => [m.panelWidth, m.panelHeight, m.panelScan].join('x') + (num(m.panelAddressing) ? 'x' + m.panelAddressing : '');
const sizeName = size => { const [w, h, scan] = size.split('x'); return w + ' × ' + h + ', 1/' + scan + ' scan' + ({ '32x16x4x1': ' ABCD', '32x16x2x1': ' AB' }[size] || ''); };

// Something was changed by hand: redraw, and show Save
function change (work) {
	work(current());
	draw();
}

// ---- the first panels ------------------------------------------------------------

function addPanels (subType) {
	S.edited.channelOutputs = S.edited.channelOutputs || [];
	const id = Math.max(0, ...matrices(S.edited).map(m => num(m.panelMatrixID))) + 1;
	const m = {
		cfgVersion: 3, type: 'LEDPanelMatrix', subType, panelMatrixID: id, enabled: 1, advanced: 0, LEDPanelUIFrontView: false,
		startChannel: 1, colorOrder: 'RGB', gamma: '2.2', invertedData: 0, panelColorDepth: 8,
		LEDPanelCols: 2, LEDPanelRows: 1, ledPanelsOutputs: subType === 'ColorLight5a75' ? 24 : HOME.outputs, ledPanelsPanelsPerOutput: HOME.perOutput,
		maxLEDPanels: 96, LEDPanelMatrixName: '', panels: []
	};
	if (subType === 'ColorLight5a75') {
		const wired = HOME.interfaces.filter(n => !/^wl/.test(n));
		Object.assign(m, { interface: wired.includes('eth1') ? 'eth1' : wired[0] || 'eth0', brightness: 100, firmwareVersion: 0, linkCheck: 1 });
	} else {
		Object.assign(m, { brightness: HOME.percent ? 100 : 10, gpioSlowdown: HOME.gpioSlowdown });
		if (HOME.capeName) m.configName = HOME.capeName;
		if (HOME.pinouts) m.wiringPinout = 'regular';
	}
	S.edited.channelOutputs.push(m);
	S.at = matrices(S.edited).length - 1;
	setSize(m, '64x32x16');
	place(m);
	S.picked = 0;
	draw();
}

function drawEmpty (none) {
	$('panelEmpty').classList.toggle('d-none', !none);
	if (!none || !changed('empty', HOME.screens)) return;
	const way = (name, text, button) => el('div', { class: 'home-setting' }, el('div', {}, el('b', {}, name), el('small', {}, text)), button);
	$('panelEmpty').replaceChildren(el('section', { class: 'card home-settings', 'aria-label': 'Choose the display' },
		HOME.cape ? way('Panels on a hat or cape', 'The panels plug into a board on this ' + HOME.thing + '.', el('button', { type: 'button', class: 'btn btn-primary', onclick: () => addPanels(HOME.cape) }, 'Set up')) : '',
		way('Panels on a ColorLight card', 'The card is connected to this ' + HOME.thing + ' with a network cable.', el('button', { type: 'button', class: 'btn ' + (HOME.cape ? 'btn-secondary' : 'btn-primary'), onclick: () => addPanels('ColorLight5a75') }, 'Set up')),
		way('A TV or projector', HOME.screens.length ? 'Set up: ' + HOME.screens.join(', ') + '.' : 'FPP calls this a Virtual Matrix. You add it on the Channel Outputs page.', el('a', { class: 'btn btn-secondary', href: 'channeloutputs.php' + (HOME.screens.length ? '#tab-other-VirtualDisplay' : '') }, HOME.screens.length ? 'Change' : 'Set up'))));
}

// ---- drawing -------------------------------------------------------------------------

// The test fppd runs on panels, as this page starts it: its type, or 0
function testNow () {
	const test = S.status && S.status.testMode;
	return test && num(test.enabled) && test.mode === 'Outputs' ? num(test.type) : 0;
}

function draw () {
	const list = matrices(S.edited);
	S.at = Math.min(S.at, Math.max(0, list.length - 1));
	const m = current();
	if (m && !Array.isArray(m.panels)) m.panels = [];
	if (m && S.picked >= m.panels.length) S.picked = 0;
	drawNotices(S.status && S.status.warnings);
	drawHeadline(m);
	$('panelSave').classList.toggle('d-none', !dirty() || !!S.wire);
	$('panelEdit').classList.toggle('d-none', !m);
	drawEmpty(!!S.edited && !m);
	drawMatrices(list);
	if (window.drawSign) drawSign();
	if (!m) return;
	drawWall(m);
	drawWireTools(m);
	drawPick(m);
	drawFields(m);
	drawTests(m);
}

function drawHeadline (m) {
	let head = 'Loading';
	const twice = m && !S.wire ? clashes(m).length : 0;
	if (S.otherMode) head = 'FPP needs a restart';
	else if (!S.status && S.lost > 3) head = 'This ' + HOME.thing + ' isn’t answering';
	else if (m) {
		const size = extent(m);
		head = !num(m.enabled) ? 'These panels are turned off' : twice ? twice + ' panels have the same number'
			: plural(m.panels.length, 'panel') + ', ' + size.width + ' × ' + size.height + ' pixels';
	} else if (S.edited) head = HOME.screens.length ? 'Showing on a screen' : 'Set up your panels';
	if (changed('head', [head, doing()])) {
		$('headline').textContent = head;
		$('subline').textContent = doing();
	}
	const turnOn = !!m && !num(m.enabled);
	if (changed('headTools', turnOn)) {
		$('headTools').replaceChildren(...[
			turnOn ? el('button', { type: 'button', class: 'btn btn-primary', onclick: () => change(x => { x.enabled = 1; }) }, 'Turn them on') : '',
			HOME.role === 'tuneto' ? el('a', { class: 'btn btn-secondary', href: '#settings' }, icon(HOME.mode === 'player' ? 'circle-play' : 'link'), HOME.mode === 'player' ? 'Standalone' : 'Remote') : ''
		].filter(Boolean));
	}
}

function drawMatrices (list) {
	const names = list.map((m, i) => m.LEDPanelMatrixName || 'Panels ' + (i + 1));
	$('panelTabs').classList.toggle('d-none', list.length < 2);
	$('panelTabs').classList.toggle('d-flex', list.length > 1);
	if (!changed('matrices', [names, S.at])) return;
	$('panelTabs').replaceChildren(...names.map((name, i) => el('button', { type: 'button', class: 'btn ' + (i === S.at ? 'btn-secondary' : 'btn-outline-secondary'), 'aria-pressed': String(i === S.at), onclick: () => { S.at = i; S.picked = 0; S.wire = null; S.front = null; draw(); } }, name)));
}

const fromFront = m => S.front === null ? !!num(m.LEDPanelUIFrontView) : S.front;

// "Top row, 2nd from the left", from the side looked at
function whereIs (m, p) {
	if (!inGrid(m)) return 'This panel';
	const { cols, rows } = gridOf(m);
	const from = fromFront(m) ? p.col : cols - 1 - p.col;
	const row = rows === 1 ? '' : p.row === 0 ? 'Top row' : p.row === rows - 1 ? 'Bottom row' : ordinal(p.row + 1) + ' row';
	const col = cols === 1 ? '' : ordinal(from + 1) + ' from the left';
	return [row, col].filter(Boolean).join(', ') || 'The panel';
}

function drawWall (m) {
	const front = fromFront(m);
	const size = extent(m);
	const bad = clashes(m);
	document.querySelectorAll('[data-side]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.side === 'front') === front)));
	const view = [m.panels, sizeOf(m), front, S.picked, S.wire, bad];
	if (!changed('wall', view)) return;
	const wall = $('wall');
	const focused = wall.contains(document.activeElement) ? document.activeElement.dataset.key : '';
	const box = p => ({ x: front ? num(p.xOffset) : size.width - num(p.xOffset) - wide(m, p), y: num(p.yOffset), w: wide(m, p), h: high(m, p) });
	const percent = (v, of) => (100 * v / (of || 1)) + '%';
	// Never narrower than a finger per panel; the box around it scrolls
	const across = size.width / Math.max(1, Math.min(...m.panels.map(p => wide(m, p))));
	wall.style.aspectRatio = size.width + ' / ' + size.height;
	wall.style.minWidth = Math.ceil(across) * 3.25 + 'rem';
	// And never taller than the screen has room for
	wall.style.maxWidth = 'max(' + Math.ceil(across) * 3.25 + 'rem, ' + (26 * size.width / (size.height || 1)) + 'rem)';

	const SVG = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(SVG, 'svg');
	svg.setAttribute('viewBox', '0 0 ' + size.width + ' ' + size.height);
	svg.setAttribute('aria-hidden', 'true');
	const chains = {};
	m.panels.forEach((p, i) => { if (!S.wire || S.wire.done.includes(i)) (chains[p.outputNumber] ||= []).push(p); });
	Object.values(chains).forEach(chain => {
		const line = document.createElementNS(SVG, 'polyline');
		line.setAttribute('points', chain.sort((a, b) => a.panelNumber - b.panelNumber).map(p => { const b = box(p); return (b.x + b.w / 2) + ',' + (b.y + b.h * 0.8); }).join(' '));
		svg.append(line);
	});
	wall.replaceChildren(...m.panels.map((p, i) => {
		const b = box(p);
		const waits = S.wire && !S.wire.done.includes(i);
		const arrow = el('i', { class: 'fas fa-arrow-up', 'aria-hidden': 'true' });
		arrow.style.transform = 'rotate(' + ANGLE[front ? p.orientation || 'N' : MIRROR[p.orientation || 'N']] + 'deg)';
		const tile = el('button', {
			type: 'button', 'data-key': i, class: 'btn home-panel' + (bad.includes(i) && !S.wire ? ' trouble' : '') + (waits ? ' waits' : ''), 'aria-pressed': String(!S.wire && i === S.picked),
			'aria-label': whereIs(m, p) + (waits ? '' : ': output ' + (num(p.outputNumber) + 1) + ', panel ' + (num(p.panelNumber) + 1)), onclick: () => pick(i)
		}, waits ? '?' : [el('span', { class: 'fw-bold' }, (num(p.outputNumber) + 1) + '–' + (num(p.panelNumber) + 1)), arrow]);
		tile.style.left = percent(b.x, size.width);
		tile.style.top = percent(b.y, size.height);
		tile.style.width = percent(b.w, size.width);
		tile.style.height = percent(b.h, size.height);
		return tile;
	}), svg);
	if (focused !== '') {
		const back = wall.querySelector('[data-key="' + focused + '"]');
		if (back) back.focus();
	}
}

function pick (i) {
	if (!S.wire) {
		S.picked = i;
		return draw();
	}
	if (S.wire.done.includes(i)) return;
	const wire = S.wire;
	const m = current();
	if (wire.next >= perOutputOf(m)) return toast('One output can drive ' + perOutputOf(m) + ' panels. Go on with the next output.');
	m.panels[i].outputNumber = wire.output;
	m.panels[i].panelNumber = wire.next++;
	wire.done.push(i);
	if (wire.done.length === m.panels.length) endWire();
	draw();
}

// ---- numbering by clicking --------------------------------------------------------------

function startWire () {
	const m = current();
	S.wire = { output: freeOutput(m), next: 0, done: [], before: copy(m.panels) };
	draw();
}
function endWire () {
	S.wire = null;
	toast('Every panel has its number');
}

function drawWireTools (m) {
	const wire = S.wire;
	if (!changed('wireTools', [wire && [wire.output, wire.next, wire.done.length], outputsOf(m), inGrid(m), S.at])) return;
	$('wireTools').replaceChildren(...(wire ? [
		wire.next && wire.output + 1 < outputsOf(m) ? el('button', { type: 'button', class: 'btn btn-secondary', onclick: () => { wire.output++; wire.next = 0; draw(); } }, 'Next output') : '',
		el('button', { type: 'button', class: 'btn btn-secondary', onclick: () => { m.panels = wire.before; S.wire = null; draw(); } }, 'Cancel')
	] : [
		el('button', { type: 'button', class: 'btn btn-secondary', onclick: startWire }, 'Click the cable order'),
		inGrid(m) ? el('button', { type: 'button', class: 'btn btn-secondary', onclick: askNumber }, 'Number them for me') : ''
	]).filter(Boolean));
	$('wireSay').classList.toggle('d-none', !wire);
	if (wire) $('wireSay').textContent = 'Output ' + (wire.output + 1) + ': click ' + (wire.next ? 'the next panel its cable runs to.' : 'the panel its cable goes to first.');
}

function askNumber () {
	const m = current();
	const { rows } = gridOf(m);
	const radio = (name, value, text, on) => el('label', { class: 'd-flex align-items-center gap-2 py-2' }, el('input', { type: 'radio', class: 'form-check-input mt-0 flex-shrink-0', name, value, checked: on }), text);
	const how = el('div', {}, radio('how', 'rows', 'Every row has its own cable', true), radio('how', 'snake', 'One cable runs through every row and turns back at each end', false));
	const front = fromFront(m);
	const start = el('div', {}, radio('start', 'left', 'On the left', !front), radio('start', 'right', 'On the right', front));
	openDialog('Number the panels', [
		...(rows > 1 ? [el('p', { class: 'fw-semibold mb-0' }, 'How do the data cables run?'), how] : []),
		el('p', { class: 'fw-semibold mb-0 mt-2' }, 'Where does the first cable start, seen from ' + (front ? 'the front?' : 'behind?')), start,
		el('p', { class: 'text-body-secondary mb-0 mt-2' }, 'This replaces the numbers and directions set now. Nothing changes on the panels until you save.')
	], null, ['Number them', async () => {
		const snake = rows > 1 && how.querySelector(':checked').value === 'snake';
		const right = (start.querySelector(':checked').value === 'right') === front;
		if (freeOutput(m) + (snake ? 1 : rows) > outputsOf(m)) throw new Error('There are not enough free outputs for a cable per row.');
		if (snake && m.panels.length > perOutputOf(m)) throw new Error('One cable can drive ' + perOutputOf(m) + ' panels here.');
		change(x => number(x, snake, right));
	}]);
}

// ---- the picked panel, and the settings of all of them ---------------------------------------

function options (count, text) {
	return Array.from({ length: count }, (x, i) => [i, text(i + 1)]);
}

function drawPick (m) {
	const p = m.panels[S.picked];
	if (!changed('pick', [p, S.at, S.picked, !!S.wire, fromFront(m), outputsOf(m), perOutputOf(m)])) return;
	const box = $('panelPick');
	box.classList.toggle('d-none', !!S.wire || !p);
	if (S.wire || !p) return;
	const focused = box.contains(document.activeElement) ? document.activeElement.id : '';
	const set = (id, label, control) => {
		control.id = id;
		return el('div', {}, el('label', { for: id, class: 'd-block fw-semibold mb-1' }, label), control);
	};
	const select = (id, label, list, value, save) => {
		const control = choice(list, value);
		control.addEventListener('change', () => change(x => { save(x.panels[S.picked], control.value); }));
		return set(id, label, control);
	};
	box.replaceChildren(el('h2', { class: 'fs-6 fw-bold' }, whereIs(m, p)), el('div', { class: 'd-flex flex-wrap gap-3 align-items-end' },
		select('pickOutput', 'Output', options(Math.max(outputsOf(m), num(p.outputNumber) + 1), n => 'Output ' + n), num(p.outputNumber), (x, v) => { x.outputNumber = Number(v); }),
		select('pickNumber', 'Place on the cable', options(Math.max(perOutputOf(m), num(p.panelNumber) + 1), n => 'Panel ' + n), num(p.panelNumber), (x, v) => { x.panelNumber = Number(v); }),
		select('pickColors', 'Colors', [['', 'Same as the others'], ...COLOR_ORDERS.map(c => [c, c])], p.colorOrder || '', (x, v) => { x.colorOrder = v; }),
		el('button', { type: 'button', id: 'pickTurn', class: 'btn btn-secondary', onclick: () => change(x => {
			const panel = x.panels[S.picked];
			const now = panel.orientation || 'N';
			panel.orientation = fromFront(x) ? TURN[now] : MIRROR[TURN[MIRROR[now]]];
			if (inGrid(x)) place(x);
		}) }, icon('rotate-right'), 'Turn it')));
	if (focused && $(focused)) $(focused).focus();
}

function drawFields (m) {
	const grid = inGrid(m);
	const size = sizeOf(m);
	const { cols, rows } = gridOf(m);
	if (!changed('fields', [S.at, size, grid, cols, rows, m.brightness, m.colorOrder, m.startChannel, m.channelCount, m.interface, m.wiringPinout, m.subType])) return;
	const box = $('panelFields');
	const focused = box.contains(document.activeElement) ? document.activeElement.id : '';
	const known = Object.keys(onCape(m) || m.subType === 'X11PanelMatrix' ? HOME.sizes : HOME.colorLightSizes);
	const sizes = known.includes(size) ? known : [size, ...known];
	const input = (id, control, save) => {
		control.id = id;
		control.addEventListener('change', () => { if (control.checkValidity()) change(x => save(x, control.value)); else control.reportValidity(); });
		return control;
	};
	const count = (id, value, save, max) => input(id, el('input', { type: 'number', class: 'form-control form-control-lg', min: 1, max, step: 1, required: true, value }), save);
	const level = HOME.percent || m.subType === 'ColorLight5a75';
	const shown = el('output', { class: 'fw-normal text-body-secondary' }, num(m.brightness) + (level ? '%' : ' of 10'));
	const bright = input('brightness', el('input', { type: 'range', class: 'form-range', min: level ? 5 : 1, max: level ? 100 : 10, step: level ? 5 : 1, oninput: e => { shown.textContent = e.target.value + (level ? '%' : ' of 10'); } }), (x, v) => { x.brightness = Number(v); });
	bright.value = num(m.brightness);
	const fold = num(m.panelScan) === num(m.panelHeight) || num(m.panelScan) * 2 !== num(m.panelHeight);
	const last = num(m.startChannel) + num(m.channelCount) - 1;
	box.replaceChildren(...[
		grid ? field('Panel size', input('panelSize', choice(sizes.map(s => [s, sizeName(s)]), size), setSize),
			el('small', { class: 'd-block fw-normal text-body-secondary' }, fold ? 'This kind of panel can come in several wirings. If the picture looks scrambled, try the interleave choices under All panel options.' : 'It is on the label on the back, such as P5-64x32-16S. P5 is only how far apart the pixels are.')) : '',
		grid ? el('div', { class: 'row g-3' },
			el('div', { class: 'col-6' }, field('Panels wide', count('panelCols', cols, (x, v) => regrid(x, Number(v), rows), 96))),
			el('div', { class: 'col-6' }, field('Panels high', count('panelRows', rows, (x, v) => regrid(x, cols, Number(v)), 96)))) : el('p', {}, 'These panels were placed by hand. Their size and places are changed under All panel options.'),
		m.subType === 'X11PanelMatrix' ? '' : field(el('span', { class: 'd-flex justify-content-between' }, 'Brightness', shown), bright),
		el('details', {}, el('summary', { class: 'fw-semibold py-2' }, 'Colors and connection'),
			el('div', { class: 'pt-2' },
				field('Color order', input('panelColors', choice(COLOR_ORDERS.map(c => [c, c]), m.colorOrder || 'RGB'), (x, v) => { x.colorOrder = v; }), el('small', { class: 'd-block fw-normal text-body-secondary' }, 'If the red test shows another color, change this.')),
				field('First channel', count('panelStart', num(m.startChannel) || 1, (x, v) => { x.startChannel = Number(v); }, 8388608), el('small', { class: 'd-block fw-normal text-body-secondary' }, 'The matrix in xLights has to use channels ' + (num(m.startChannel) || 1).toLocaleString() + ' to ' + last.toLocaleString() + '.')),
				m.subType === 'ColorLight5a75' ? field('Network port the card is on', input('panelInterface', choice([...new Set([m.interface || 'eth1', ...HOME.interfaces])].map(n => [n, n]), m.interface || 'eth1'), (x, v) => { x.interface = v; })) : '',
				m.subType === 'RGBMatrix' && HOME.pinouts ? field('Panel hat wiring', input('panelPinout', choice(Object.entries(HOME.pinouts), m.wiringPinout || 'regular'), (x, v) => { x.wiringPinout = v; })) : ''))
	].filter(Boolean));
	if (S.fieldsOpen) box.querySelector('details').open = true;
	box.querySelector('details').addEventListener('toggle', e => { S.fieldsOpen = e.target.open; });
	if (focused && $(focused)) $(focused).focus();
}

// More or fewer panels. The ones that stay keep their number and direction.
function regrid (m, cols, rows) {
	const was = gridOf(m).cols;
	S.wire = null;
	if (cols * rows > 96) return toast('FPP can drive 96 panels in one set.');
	m.LEDPanelCols = cols;
	m.LEDPanelRows = rows;
	// With a new width the numbers in a row no longer run through
	if (cols !== was) m.panels = [];
	else m.panels = m.panels.filter(p => p.row < rows);
	place(m);
	if (onCape(m) && cols !== was) {
		const first = freeOutput(m);
		m.panels.forEach(p => { p.outputNumber += first; });
	}
}

// ---- tests ------------------------------------------------------------------------------------

const testName = m => ({ ColorLight5a75: 'ColorLight Panels', RGBMatrix: 'Pi Panels', BBShiftPanel: 'BB64 Panels' }[m.subType] || 'BBB Panels');

function drawTests (m) {
	const now = testNow();
	if (!changed('tests', [now, dirty(), m.subType])) return;
	const focused = $('panelTests').contains(document.activeElement) ? document.activeElement.dataset.key : '';
	$('panelTests').replaceChildren(...TESTS.map(([name, type, rgb], i) => {
		const swatch = rgb ? el('span', { class: 'home-swatch', 'aria-hidden': 'true' }) : '';
		if (rgb) swatch.style.background = rgb;
		return el('button', { type: 'button', 'data-key': type, class: 'btn btn-secondary' + (i ? ' justify-content-start' : ' home-empty'), 'aria-pressed': String(now === type), onclick: act(() => test(type)) }, swatch, now === type ? name + ' (on)' : name);
	}));
	$('testSay').textContent = (now === 1 ? 'Each panel shows its output, then its place on the cable. They should match the picture here. ' : '')
		+ (dirty() ? 'The test shows the setup as it was last saved.' : now ? 'Press it again to stop.' : 'The test covers the show on this ' + HOME.thing + ' until you stop it or leave this page.');
	if (focused) $('panelTests').querySelector('[data-key="' + focused + '"]').focus();
}

async function test (type) {
	if (testNow() === type) {
		S.started = false;
		return command('Test Stop');
	}
	await command('Test Start', 1000, 'Output Specific', testName(current()), type);
	S.started = true;
}

window.addEventListener('pagehide', () => {
	// keepalive, or the browser drops it with the page's other requests
	if (S.started && testNow()) fetch('api/command', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: 'Test Stop', args: [] }) }).catch(() => {});
});

// ---- reading and saving ---------------------------------------------------------------------------

async function readPanels () {
	const reply = await fetch('api/' + FILE, { cache: 'no-store' });
	if (reply.status === 404) return { channelOutputs: [] }; // nothing set up yet
	if (!reply.ok) throw new Error('The panel setup can’t be read.');
	const text = await reply.text();
	if (!text.trim()) return { channelOutputs: [] };
	try {
		return JSON.parse(text);
	} catch (e) {
		throw new Error('The panel setup can’t be read.');
	}
}

async function loadPanels () {
	const data = await readPanels();
	if (dirty() || S.wire || same(data, S.saved)) return; // not under someone's hands
	S.saved = data;
	S.edited = copy(data);
}

const savePanels = act(async () => {
	const owner = {};
	for (const [i, m] of matrices(S.edited).entries()) {
		if (!onCape(m) || !num(m.enabled)) continue;
		for (const output of new Set((m.panels || []).map(p => p.outputNumber))) {
			if (owner[output] !== undefined) throw new Error('Output ' + (output + 1) + ' is used by two sets of panels. Each output can only drive one.');
			owner[output] = i;
		}
	}
	S.wire = null;
	if (!same(await readPanels(), S.saved)) {
		S.edited = null;
		await loadPanels();
		draw();
		throw new Error('Someone else changed the outputs in the meantime. Yours were not saved, and this is what is set up now.');
	}
	// As co-ledPanels.php saves it
	matrices(S.edited).forEach(m => { m.cfgVersion = Math.max(3, num(m.cfgVersion)); });
	await api(FILE, 'POST', JSON.stringify(S.edited));
	S.saved = copy(S.edited);
	draw();
	toast('Panels saved');
});

// ---- keeping up with the device -----------------------------------------------------------------------

let pollTimer = 0;
async function poll () {
	clearTimeout(pollTimer);
	try {
		const status = await api('fppd/status');
		if (!status || status.status === undefined) throw new Error('not running');
		if (status.mode_name !== HOME.mode) {
			await otherMode(HOME.mode);
		} else {
			S.status = status;
			S.otherMode = false;
			S.lost = 0;
		}
		if (HOME.mode === 'remote') S.sync = await api('fppd/multiSyncStats') || {};
	} catch (e) {
		S.lost = (S.lost || 0) + 1;
		if (S.lost > 3) S.status = null;
	}
	draw();
	if (HOME.mode === 'remote') drawSequences();
	clearTimeout(pollTimer);
	if (!document.hidden) pollTimer = setTimeout(poll, S.status ? 1000 : 3000);
}

window.addEventListener('beforeunload', e => { if (dirty()) e.preventDefault(); });
document.addEventListener('visibilitychange', () => {
	if (document.hidden) return;
	poll();
	load(loadPanels);
});
document.querySelectorAll('[data-side]').forEach(b => b.addEventListener('click', () => { S.front = b.dataset.side === 'front'; draw(); }));
$('panelForm').addEventListener('submit', e => { e.preventDefault(); savePanels(); });
$('discard').addEventListener('click', () => { S.wire = null; S.edited = copy(S.saved); draw(); });

openTab();
poll();
load(loadPanels, ...(HOME.mode === 'remote' ? [loadSequences] : []));
setInterval(() => { if (!document.hidden) load(loadPanels); }, 30000);
if (HOME.mode === 'remote') setInterval(() => { if (!document.hidden) load(loadSequences); }, 300000);
