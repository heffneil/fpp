<?php
// What the home pages (home/*.php) have in common: the document head, the
// notices at the top, and the Setup panel with every other FPP page.
//
// Kept light on purpose: no jQuery and no fpp.js.  js/home.js and the page's own
// script do the work, through the same API every other client uses.
require_once __DIR__ . '/../common/mediaDiagnose.inc.php';
require_once __DIR__ . '/../common/pluginMenu.inc';
require_once __DIR__ . '/../common/deviceRole.inc';
require_once __DIR__ . '/../common/appearance.inc';

// First setup comes before any page (see common/menuHead.inc). True when the
// page is done because of that.
function HomeNeedsSetup()
{
    if (count(MissingSetupSettings()) == 0) {
        return false;
    }
    echo "<meta http-equiv='refresh' content='0;url=initialSetup.php?redirect=index.php'>\n</head>\n</html>";
    return true;
}

// The pages of the Setup panel, in groups.
function HomeSetupGroups()
{
    global $settings;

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
            array('cape-info.php', 'Cape info', 'The board on this player', false, file_exists($settings['mediaDirectory'] . '/tmp/eeprom.bin') || file_exists($settings['mediaDirectory'] . '/config/cape-eeprom.bin')),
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
    return $setupGroups;
}

// Ends the <head>. $scripts: the page's own, in js/. $data: what they need, in HOME.
function HomeHead($scripts, $data)
{
    global $settings;

    $things = array('show' => 'player', 'controller' => 'controller', 'matrix' => 'matrix', 'tuneto' => 'sign');
    $data += array(
        'role' => $settings['uiRole'],
        'thing' => $things[$settings['uiRole']], // what the page calls this device
        'mode' => $settings['fppMode'],
        'restartNeeded' => intval($settings['restartFlag']),
        'rebootNeeded' => intval($settings['rebootFlag']) && $settings['Platform'] != 'MacOS',
    );
    ?>
    <title><?= htmlspecialchars($settings['HostName']) ?></title>
    <link rel="icon" href="<?= VersionedAssetURL('favicon.ico') ?>" type="image/x-icon">
    <link rel="manifest" href="manifest.json">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/fontawesome.all.min.css') ?>">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/fpp-bootstrap/dist/fpp-bootstrap-5-3.css') ?>">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/fpp-system-design.css') ?>">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/fpp-dark.css') ?>">
    <link rel="stylesheet" href="<?= VersionedAssetURL('css/home.css') ?>">
    <script>const HOME = <?= json_encode($data, JSON_HEX_TAG) ?>;</script>
    <script defer src="<?= VersionedAssetURL('js/fpp-device-role.js') ?>"></script>
    <script defer src="<?= VersionedAssetURL('js/fpp-appearance.js') ?>"></script>
    <script defer src="<?= VersionedAssetURL('js/home.js') ?>"></script>
    <? foreach ((array) $scripts as $script) { ?>
        <script defer src="<?= VersionedAssetURL($script) ?>"></script>
    <? } ?>
</head>
    <?
}

// js/home.js adds fppd's warnings, and settings that wait for a restart.
function HomeNotices()
{
    global $settings;

    // Trouble that stops things being saved. The Status page has the details.
    $storageProblem = '';
    if (!is_dir($settings['mediaDirectory']) || !is_writable($settings['mediaDirectory'])) {
        $storageProblem = 'FPP can’t save anything: its storage is missing or read-only.';
    } else if (MediaSpaceProblem($settings['mediaDirectory'])['kind'] != '') {
        $storageProblem = 'This player is almost out of storage space.';
    }
    ?>
    <div id="notices" class="px-3">
        <? if ($storageProblem != '') { ?>
            <div class="alert alert-danger py-2 mb-2"><?= $storageProblem ?> <a class="btn btn-secondary" href="index.php?view=status">Details</a></div>
        <? } ?>
    </div>
    <?
}

// The menu, messages and dialogs js/home.js fills, and the Setup panel.
// $withRole: ask for the device role in it, for a page that doesn't itself.
function HomePanels($withRole)
{
    global $settings;
    ?>
    <div id="menu" class="dropdown-menu shadow" role="menu"></div>
    <div id="toast" class="home-toast d-none align-items-center gap-3 px-3 py-2 rounded text-bg-dark border shadow" role="status"></div>

    <dialog id="setup" class="home-drawer bg-body text-body border-start" aria-label="Setup">
        <div class="d-flex align-items-center p-3 pb-2">
            <h2 class="h4 fw-bold mb-0 flex-grow-1">Setup</h2>
            <button type="button" class="btn-close" data-close aria-label="Close setup"></button>
        </div>
        <div class="px-3 pb-2"><input id="setupFind" type="search" class="form-control form-control-lg" placeholder="Find a setting or page" aria-label="Find a setting or page"></div>
        <div class="home-scroll px-3" id="setupPages">
            <? foreach (HomeSetupGroups() as $group => $pages) { ?>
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
            <? if ($withRole) { ?>
                <div class="mb-3 d-flex flex-column gap-2"><? PrintAppearance(); PrintDeviceRole(); ?></div>
            <? } ?>
            <div class="d-flex flex-wrap gap-2">
                <button type="button" class="btn btn-secondary" data-power="restart">Restart FPP</button>
                <? if ($settings['Platform'] != 'MacOS') { ?>
                    <button type="button" class="btn btn-secondary" data-power="reboot">Reboot</button>
                    <button type="button" class="btn btn-secondary" data-power="shutdown">Shut down</button>
                <? } ?>
                <button type="button" data-help class="btn btn-link">Help for this page</button>
            </div>
        </div>
    </dialog>
    <dialog id="dialog" class="home-dialog bg-body text-body border rounded p-0"></dialog>
    <?
}

// ---- pages with a menu of their own; js/home-tabs.js does their work ----

// $tabs: key => array(name, icon). $what: the role, under the device's name.
function HomeNav($tabs, $what)
{
    global $settings;
    ?>
    <nav class="home-nav bg-body" aria-label="<?= $what ?>">
        <div class="d-none d-lg-block px-2 pb-3">
            <div class="fs-5 fw-bold text-truncate"><?= htmlspecialchars($settings['HostName']) ?></div>
            <div class="text-body-secondary"><?= $what ?></div>
        </div>
        <? foreach ($tabs as $tab => list($name, $icon)) { ?>
            <a class="btn" href="#<?= $tab ?>" data-tab="<?= $tab ?>"><i class="fas fa-fw fa-<?= $icon ?>" aria-hidden="true"></i> <?= $name ?></a>
        <? } ?>
        <button type="button" id="openSetup" class="btn mt-auto d-none d-lg-inline-flex" data-setup><i class="fas fa-fw fa-sliders" aria-hidden="true"></i> All FPP pages</button>
    </nav>
    <?
}

// The songs of the show, and which of them this device has
function HomeSequencesPage()
{
    ?>
            <div data-page="sequences" class="d-none d-flex flex-column gap-3">
                <header>
                    <h1 class="h3 fw-bold mb-0">Sequences</h1>
                    <p id="sequenceSay" class="mb-0 text-body-secondary">Loading</p>
                </header>
                <div id="sequences" class="d-flex flex-column gap-3"></div>
                <div><a class="btn btn-secondary" href="filemanager.php">Open the File Manager</a></div>
            </div>
    <?
}

// $thing: what the page calls this device. $extra prints more rows of the first card.
function HomeSettingsPage($thing, $extra = null)
{
    global $settings;
    ?>
            <div data-page="settings" class="d-none d-flex flex-column gap-3">
                <h1 class="h3 fw-bold mb-0">Settings</h1>
                <section class="home-settings card" aria-label="This device">
                    <div class="home-setting">
                        <div><b>Name</b><small><?= htmlspecialchars($settings['HostName']) ?></small></div>
                        <a class="btn btn-secondary" href="networkconfig.php">Change</a>
                    </div>
                    <div class="home-ask"><? PrintAppearance(); ?></div>
                    <div class="home-ask"><? PrintDeviceRole(); ?></div>
                    <? if ($extra) { $extra(); } ?>
                </section>
                <section class="home-settings card" aria-label="More">
                    <? foreach (array(
                        array('networkconfig.php', 'Network', "Wi-Fi, wired and the address of this $thing.", 'Open'),
                        array('about.php', 'Updates', 'See which FPP version this is, and install a newer one.', 'Open'),
                        array('backup.php', 'Backup', 'Save this setup, or restore an earlier one.', 'Open'),
                    ) as list($href, $name, $what, $verb)) { ?>
                        <div class="home-setting">
                            <div><b><?= $name ?></b><small><?= $what ?></small></div>
                            <a class="btn btn-secondary" href="<?= $href ?>" aria-label="<?= $verb . ' ' . $name ?>"><?= $verb ?></a>
                        </div>
                    <? } ?>
                    <div class="home-setting">
                        <div><b>Restart FPP</b><small>The lights on this <?= $thing ?> go dark for a few seconds.</small></div>
                        <button type="button" class="btn btn-secondary" data-power="restart">Restart</button>
                    </div>
                </section>
                <div class="d-lg-none"><button type="button" class="btn btn-secondary" data-setup>All FPP pages</button></div>
            </div>
    <?
}
