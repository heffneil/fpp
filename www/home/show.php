<?php
// Home page of the "Show player" role: the playlist, the schedule and the
// transport, with every other page behind Setup.  Included by index.php from
// inside its <head>, after config.php and common.php; see RoleHomePage().
//
// Kept light on purpose: no jQuery and no fpp.js.  js/showplayer.js does the
// work, through the same API every other client uses.
if (!function_exists('RoleHomePage')) {
    exit(0);
}
if (count(MissingSetupSettings()) > 0) {
    // First setup comes before any page (see common/menuHead.inc).
    echo "<meta http-equiv='refresh' content='0;url=initialSetup.php?redirect=index.php'>\n</head>\n</html>";
    return;
}
require_once __DIR__ . '/../common/mediaDiagnose.inc.php';
require_once __DIR__ . '/../common/pluginMenu.inc';

$isMac = $settings['Platform'] == 'MacOS';
$cape = $settings['cape-info'] ?? array();
$virtualDisplays = array();
if (isset($settings['co-other']) && file_exists($settings['co-other'])) {
    $others = json_decode(file_get_contents($settings['co-other']), true);
    foreach ($others['channelOutputs'] ?? array() as $output) {
        if (!empty($output['enabled'])) {
            $virtualDisplays[$output['type']] = true;
        }
    }
}
$shellHost = preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? '');

// Every page of the full menu (menu.inc), in groups. Each entry: page, name,
// what it is for, whether it waits behind "Show advanced pages", and whether
// this device has it.
$setupGroups = array(
    'Songs and add-ons' => array(
        array('filemanager.php', 'Files', 'Upload and manage sequences, music and video', false, true),
        array('playlists.php', 'Playlist editor', 'Every kind of playlist entry, and shuffle', false, true),
        array('scheduler.php', 'Full schedule', 'Commands, holidays and other schedule options', false, true),
        array('plugins.php', 'Plugins', 'Add features made by others', false, true),
        array('effects.php', 'Effects', 'Run an effect by hand', false, true),
        array('commandPresets.php', 'Command presets', 'Save actions to reuse', false, true),
        array('scriptbrowser.php', 'Script browser', 'Ready-made scripts', true, true),
        array('variables.php', 'Variables', 'Values that commands can use', true, true),
        array('recurringtasks.php', 'Recurring tasks', 'Jobs that run on a timer', true, true),
    ),
    'Lights and controllers' => array(
        array('multisync.php', 'Controllers', 'See and sync every controller (MultiSync)', false, true),
        array('channeloutputs.php', 'Outputs', 'Pixel strings, panels, E1.31, DDP and DMX', false, true),
        array('testing.php', 'Test the lights', 'Send a test pattern', false, true),
        array('currentmonitor.php', 'Port status', 'Power draw of each port', false, in_array('currentMonitoring', $cape['provides'] ?? array())),
        array('cape-info.php', 'Cape info', 'The board on this player', false, file_exists($mediaDirectory . '/tmp/eeprom.bin') || file_exists($mediaDirectory . '/config/cape-eeprom.bin')),
        array('virtualdisplaywrapper.php', '2D virtual display', 'See the show on screen', false, isset($virtualDisplays['HTTPVirtualDisplay'])),
        array('virtualdisplaywrapper3d.php', '3D virtual display', 'See the show on screen in 3D', false, isset($virtualDisplays['HTTPVirtualDisplay3D'])),
        array('channelinputs.php', 'Inputs', 'Take live data from other software', true, true),
        array('gpio.php', 'Buttons and sensors', 'GPIO inputs', true, true),
        array('pixeloverlaymodels.php', 'Overlay models', 'Draw text and effects over the show', true, true),
        array('outputprocessors.php', 'Output processors', 'Change channel data on the way out', true, true),
    ),
    'This player' => array(
        array('index.php?view=status', 'Status page', 'FPP’s full status page, with every menu', false, true),
        array('networkconfig.php', 'Network', 'Wi-Fi, wired and host name', false, !$settings['IsDesktop'] || $settings['uiLevel'] > 2),
        array('settings.php', 'Settings', 'Audio, time zone, privacy and more', false, true),
        array('about.php', 'Updates', 'Install a new FPP version', false, true),
        array('backup.php', 'Backup', 'Save or restore this setup', false, true),
        array('proxies.php', 'Proxies', 'Reach other devices through this one', true, true),
        array('packages.php', 'Packages', 'Extra system software', true, !$isMac),
        array('http://' . $shellHost . ':4200', 'Command line', 'SSH shell', true, !$isMac && !$settings['hideExternalURLs']),
    ),
    'Help' => array(
        array('help.php', 'Get help', 'Manual, forum and guides', false, true),
        array('system-stats.php', 'Health check', 'Find common problems', false, true),
        array('troubleshooting.php', 'Troubleshooting', 'Detailed command output', true, true),
        array('credits.php', 'Credits', 'Who makes FPP', true, true),
    ),
);

// What plugins add to the menus, as this page's own links.
$pluginLinks = array();
foreach (array('status', 'content', 'output', 'help') as $pluginMenu) {
    ob_start();
    list_plugin_entries($pluginMenu);
    if (preg_match_all('/<a\b[^>]*\bhref\s*=\s*(["\'])(.*?)\1[^>]*>(.*?)<\/a>/is', ob_get_clean(), $found, PREG_SET_ORDER)) {
        foreach ($found as $link) {
            $pluginLinks[] = array(html_entity_decode($link[2]), trim(html_entity_decode(strip_tags($link[3]))), '', false, true);
        }
    }
}
if (count($pluginLinks)) {
    $setupGroups = array_slice($setupGroups, 0, 1) + array('Plugin pages' => $pluginLinks) + $setupGroups;
}

LoadSettingInfos();
$roles = $settingInfos['uiRole']['options'];

// Trouble that stops things being saved. The Status page has the details.
$storageProblem = '';
if (!is_dir($mediaDirectory) || !is_writable($mediaDirectory)) {
    $storageProblem = 'FPP can’t save anything: its storage is missing or read-only.';
} else if (MediaSpaceProblem($mediaDirectory)['kind'] != '') {
    $storageProblem = 'This player is almost out of storage space.';
}

$pageData = array(
    'timeZone' => $settings['TimeZone'],
    'volume' => ($settings['disableAudioVolumeSlider'] ?? '0') != '1',
    'restartNeeded' => intval($settings['restartFlag']),
    'rebootNeeded' => intval($settings['rebootFlag']) && !$isMac,
);
?>
    <title><?= htmlspecialchars($settings['HostName']) ?></title>
    <link rel="icon" href="<?= VersionedAssetURL('favicon.ico') ?>" type="image/x-icon">
    <link rel="manifest" href="manifest.json">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/fontawesome.all.min.css') ?>">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/fpp-bootstrap/dist/fpp-bootstrap-5-3.css') ?>">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/fpp-system-design.css') ?>">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/fpp-dark.css') ?>">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/showplayer.css') ?>">
    <script>const SHOW_PLAYER = <?= json_encode($pageData, JSON_HEX_TAG) ?>;</script>
    <script defer src="<?= VersionedAssetURL('js/showplayer.js') ?>"></script>
</head>

<body class="show-player d-flex flex-column">
    <header class="d-flex align-items-center gap-3 px-3 pt-3 pb-2">
        <div class="flex-grow-1 show-player-shrink">
            <h1 id="headline" class="h3 fw-bold mb-0">Loading</h1>
            <p id="subline" class="mb-0 text-body-secondary"></p>
        </div>
        <a id="controllers" href="multisync.php" class="btn text-body-secondary d-none"></a>
        <span id="clock" class="fs-5 fw-semibold text-nowrap d-none d-md-inline"></span>
        <button type="button" id="openSetup" class="btn btn-secondary flex-shrink-0"><i class="fas fa-sliders" aria-hidden="true"></i> Setup</button>
    </header>

    <div id="notices" class="px-3">
        <? if ($storageProblem != '') { ?>
            <div class="alert alert-danger py-2 mb-2"><?= $storageProblem ?> <a class="btn btn-secondary" href="index.php?view=status">Details</a></div>
        <? } ?>
    </div>

    <div id="phoneTabs" class="btn-group mx-3 mb-2 d-lg-none" role="group" aria-label="Show">
        <button type="button" class="btn btn-outline-secondary active" data-tab="playlist" aria-pressed="true">Playlist</button>
        <button type="button" class="btn btn-outline-secondary" data-tab="schedule" aria-pressed="false">Schedule</button>
    </div>

    <section id="timeline" class="card mx-3 mb-3 p-2" data-panel="schedule" aria-label="What plays when">
        <div id="days" class="show-player-lists d-flex gap-1 mb-2" role="group" aria-label="Day"></div>
        <div id="strip" class="show-player-strip rounded bg-body-tertiary"></div>
        <div id="hours" class="d-flex justify-content-between mt-1 small text-body-secondary"></div>
    </section>

    <main class="d-flex gap-3 px-3 pb-3 flex-grow-1">
        <section id="playlist" class="card flex-grow-1 active" data-panel="playlist" aria-label="Playlist">
            <div class="d-flex flex-wrap align-items-center gap-2 p-2 border-bottom">
                <div id="lists" class="show-player-lists d-flex gap-1 flex-grow-1" role="group" aria-label="Playlists"></div>
                <div id="listTools" class="d-flex flex-wrap align-items-center gap-2"></div>
            </div>
            <ul id="rows" class="show-player-scroll list-unstyled mb-0 p-2"></ul>
        </section>
        <section id="schedule" class="show-player-schedule card" data-panel="schedule" aria-label="Schedule">
            <div class="d-flex align-items-center gap-2 p-2 ps-3">
                <h2 class="h5 fw-bold mb-0 flex-grow-1">Schedule</h2>
                <button type="button" id="addShow" class="btn btn-secondary"><i class="fas fa-plus" aria-hidden="true"></i> Add a show</button>
            </div>
            <ul id="shows" class="show-player-scroll list-unstyled mb-0 px-2 pb-2 d-flex flex-column gap-2"></ul>
        </section>
    </main>

    <footer class="d-flex flex-wrap align-items-center gap-3 px-3 py-2 bg-body border-top">
        <div class="show-player-now flex-grow-1">
            <div class="d-flex align-items-baseline gap-2">
                <span id="nowTitle" class="fs-5 fw-bold flex-grow-1 text-truncate"></span>
                <span id="nowTime" class="text-body-secondary text-nowrap"></span>
            </div>
            <div class="progress my-1" role="progressbar" aria-label="Song progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="progress"><div class="progress-bar bg-danger"></div></div>
            <div id="nextUp" class="small text-body-secondary text-truncate"></div>
        </div>
        <div class="show-player-transport d-flex align-items-center gap-2">
            <button type="button" id="prev" class="btn btn-lg" aria-label="Previous song"><i class="fas fa-backward-step" aria-hidden="true"></i></button>
            <button type="button" id="play" class="btn btn-lg btn-success flex-grow-1"></button>
            <button type="button" id="next" class="btn btn-lg" aria-label="Next song"><i class="fas fa-forward-step" aria-hidden="true"></i></button>
            <button type="button" id="stop" class="btn btn-lg btn-secondary flex-grow-1" aria-haspopup="menu"></button>
        </div>
        <? if ($pageData['volume']) { ?>
            <label data-panel="playlist" class="show-player-volume active d-flex align-items-center gap-2"><i class="fas fa-volume-high" aria-hidden="true"></i>
                <input type="range" id="volume" class="form-range" min="0" max="100" aria-label="Volume"><output id="volumeText" class="text-end"></output></label>
        <? } ?>
    </footer>

    <div id="menu" class="dropdown-menu shadow" role="menu"></div>
    <div id="toast" class="show-player-toast d-none align-items-center gap-3 px-3 py-2 rounded text-bg-dark border shadow" role="status"></div>

    <dialog id="setup" class="show-player-drawer bg-body text-body border-start" aria-label="Setup">
        <div class="d-flex align-items-center p-3 pb-2">
            <h2 class="h4 fw-bold mb-0 flex-grow-1">Setup</h2>
            <button type="button" class="btn-close" data-close aria-label="Close setup"></button>
        </div>
        <div class="px-3 pb-2"><input id="setupFind" type="search" class="form-control form-control-lg" placeholder="Find a setting or page" aria-label="Find a setting or page"></div>
        <div class="show-player-scroll px-3" id="setupPages">
            <? foreach ($setupGroups as $group => $pages) { ?>
                <section>
                    <h3 class="h6 text-body-secondary mt-3 mb-1"><?= htmlspecialchars($group) ?></h3>
                    <? foreach ($pages as list($href, $name, $what, $advanced, $here)) {
                        if (!$here) {
                            continue;
                        } ?>
                        <a class="dropdown-item rounded px-2 py-2 text-wrap" href="<?= htmlspecialchars($href, ENT_QUOTES) ?>" <?= $advanced ? 'data-advanced' : '' ?>><span class="d-block fw-semibold"><?= htmlspecialchars($name) ?></span><small class="d-block text-body-secondary"><?= htmlspecialchars($what) ?></small></a>
                    <? } ?>
                </section>
            <? } ?>
            <p id="setupNone" class="text-body-secondary py-3 d-none">Nothing matches that.</p>
            <button type="button" id="setupMore" class="btn btn-secondary my-3" aria-pressed="false">Show advanced pages</button>
        </div>
        <div class="border-top p-3">
            <label class="d-flex align-items-center gap-2 mb-3"><span class="fw-semibold text-nowrap">Home screen</span>
                <select id="role" class="form-select">
                    <? foreach ($roles as $name => $value) { ?>
                        <option value="<?= htmlspecialchars($value, ENT_QUOTES) ?>" <?= $value == $settings['uiRole'] ? 'selected' : '' ?>><?= htmlspecialchars($name) ?></option>
                    <? } ?>
                </select></label>
            <div class="d-flex flex-wrap gap-2">
                <button type="button" class="btn btn-secondary" data-power="restart">Restart FPP</button>
                <? if (!$isMac) { ?>
                    <button type="button" class="btn btn-secondary" data-power="reboot">Reboot</button>
                    <button type="button" class="btn btn-secondary" data-power="shutdown">Shut down</button>
                <? } ?>
                <button type="button" id="help" class="btn btn-link">Help for this page</button>
            </div>
        </div>
    </dialog>
    <dialog id="dialog" class="show-player-dialog bg-body text-body border rounded p-0"></dialog>
    <noscript>This page needs JavaScript.</noscript>
</body>

</html>
