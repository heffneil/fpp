'use strict';
// Turns the answers printed by common/deviceRole.inc into settings. Plain
// JavaScript: the Show player page loads no jQuery.
(function () {
	// The FPP mode each role runs in. Tune-to asks, and Advanced leaves it alone.
	const MODES = { show: 'player', matrix: 'remote', controller: 'remote' };
	const WHAT = {
		show: 'Runs the show from its own playlists and schedule.',
		matrix: 'Shows its part of the show on LED panels, a TV or a projector, in sync with the show player.',
		controller: 'Drives pixels and props in sync with the show player.',
		advanced: 'Opens on the Status page with every menu. The FPP mode stays as it is.'
	};
	const SIGN = {
		remote: 'Plays in sync with the show player.',
		player: 'Runs its own sequences. It sends no sync packets, so it cannot take over devices that follow a show player.'
	};
	const row = () => document.getElementById('tuneToPartRow');

	// The settings the answers stand for, or null while a question is open.
	function answer () {
		const role = document.getElementById('uiRole').value;
		if (!role) return null;
		const out = { uiRole: role };
		if (role === 'tuneto') {
			const part = row().querySelector('input:checked');
			if (!part) return null;
			out.fppMode = part.value;
			if (part.value === 'player') out.MultiSyncEnabled = '0';
		} else if (MODES[role]) {
			out.fppMode = MODES[role];
		}
		return out;
	}

	function render () {
		const role = document.getElementById('uiRole').value;
		const now = answer();
		row().classList.toggle('d-none', role !== 'tuneto');
		const what = role === 'tuneto' ? (now ? SIGN[now.fppMode] : 'A sign that tells visitors which radio station to tune to.') : WHAT[role] || '';
		const mode = now && now.fppMode ? ' FPP runs in ' + (now.fppMode === 'remote' ? 'Remote' : 'Player') + ' mode.' : '';
		document.getElementById('deviceRoleResult').textContent = what + mode;
		return now;
	}

	// changed(answer) runs after every change, with null while a question is open.
	function watch (changed) {
		document.getElementById('deviceRole').addEventListener('change', () => changed(render()));
		return render();
	}

	// Outside first-time setup: save a complete answer, then open the home page.
	function saveOnChange () {
		const box = document.getElementById('deviceRole');
		watch(async now => {
			if (!now) return;
			const moves = now.fppMode && now.fppMode !== box.dataset.mode;
			if (moves && !confirm('This changes FPP to ' + (now.fppMode === 'remote' ? 'Remote mode. It will follow a show player and stop running its own playlists and schedule' : 'Player mode. It will run its own playlists and schedule') + ' after FPP restarts. Nothing is deleted.\n\nChange the role?')) {
				location.reload();
				return;
			}
			if (!moves) delete now.fppMode;
			if (box.dataset.sync === '0') delete now.MultiSyncEnabled;
			// fppd reads both when it starts: 2 asks for a quick restart, and a
			// full one (1) that is already due stays.
			if ((now.fppMode || now.MultiSyncEnabled) && box.dataset.restart !== '1') now.restartFlag = '2';
			try {
				// The role goes last: it is what the home page is chosen by.
				for (const key of ['fppMode', 'MultiSyncEnabled', 'restartFlag', 'uiRole']) {
					if (!(key in now)) continue;
					const r = await fetch('api/settings/' + key, { method: 'PUT', body: now[key] });
					if (!r.ok) throw new Error(key);
				}
				location.href = 'index.php';
			} catch (e) {
				alert('The role was not saved. Check that FPP is reachable and try again.');
				location.reload();
			}
		});
	}

	window.DeviceRole = { answer, watch, saveOnChange };
})();
