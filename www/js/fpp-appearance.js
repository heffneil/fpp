'use strict';
// The Automatic, Light and Dark buttons printed by common/appearance.inc. Plain
// JavaScript: the home pages load no jQuery.
(function () {
	// save(value) keeps the choice. The page changes at once, and changes back if
	// saving fails.
	function watch (save) {
		const buttons = [...document.querySelectorAll('#appearance [data-theme]')];
		const show = value => {
			window.fppSetTheme(value);
			buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === value)));
		};
		buttons.forEach(b => b.addEventListener('click', async () => {
			const before = buttons.find(x => x.getAttribute('aria-pressed') === 'true').dataset.theme;
			show(b.dataset.theme);
			try {
				await save(b.dataset.theme);
			} catch (e) {
				show(before);
				alert('The appearance was not saved. Check that FPP is reachable and try again.');
			}
		}));
	}

	async function put (value) {
		const r = await fetch('api/settings/themeOverride', { method: 'PUT', body: value });
		if (!r.ok) throw new Error('themeOverride');
	}

	window.Appearance = { watch, put };
})();
