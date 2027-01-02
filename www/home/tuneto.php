<?php
// Home page of the "Tune-to" role: the sign's LED panels up front, and then what
// it plays.  A standalone sign (Player mode) has its own sequences and hours; one
// that is a remote (Remote mode) plays what the show player plays.  Included by
// index.php from inside its <head>, after config.php and common.php; see
// RoleHomePage().
if (!function_exists('RoleHomePage')) {
    exit(0);
}
require_once __DIR__ . '/panels.inc';
if (HomeNeedsSetup()) {
    return;
}
$alone = $settings['fppMode'] == 'player';
$tabs = array('panels' => array('Panels', 'table-cells-large'))
    + ($alone ? array('plays' => array('What it plays', 'play')) : array('sequences' => array('Sequences', 'music')))
    + array('settings' => array('Settings', 'gear'));
HomeHead(array_merge(array('js/home-tabs.js', 'js/panels.js'), $alone ? array('js/sign.js') : array()),
    array('help' => 'help/home-tuneto.php', 'tabs' => array_keys($tabs)) + PanelsData());
?>

<body class="home home-with-nav d-flex flex-column flex-lg-row-reverse">
    <div class="flex-grow-1 home-shrink d-flex flex-column">
        <div class="pt-3"><? HomeNotices(); ?></div>
        <main class="home-scroll px-3 px-lg-4 pb-3 d-flex flex-column">
            <? PanelsPage();
            if ($alone) { ?>
                <form data-page="plays" id="signForm" class="d-none d-flex flex-column gap-3">
                    <header class="home-save-bar py-2 d-flex flex-wrap align-items-center gap-2">
                        <div class="flex-grow-1 home-shrink">
                            <h1 class="h3 fw-bold mb-0">What it plays</h1>
                            <p id="signSay" class="mb-0 text-body-secondary">Loading</p>
                        </div>
                        <div id="signTools" class="d-flex gap-2"></div>
                        <button type="submit" id="signSave" class="btn btn-primary">Save</button>
                    </header>
                    <section class="card p-3 home-settings" aria-labelledby="signSongs">
                        <h2 id="signSongs" class="fs-6 fw-bold">Sequences on this sign</h2>
                        <p class="text-body-secondary mb-2">It plays the ones you pick in a loop.</p>
                        <div id="signList"></div>
                    </section>
                    <section class="card p-3 home-settings" aria-labelledby="signHours">
                        <h2 id="signHours" class="fs-6 fw-bold">When it is on</h2>
                        <div id="signTimes"></div>
                    </section>
                    <div><a class="btn btn-secondary" href="filemanager.php">Open the File Manager</a></div>
                </form>
            <? } else {
                HomeSequencesPage();
            }
            HomeSettingsPage('sign'); ?>
        </main>
    </div>
    <? HomeNav($tabs, $alone ? 'Tune-to, standalone' : 'Tune-to, remote');
    HomePanels(false); ?>
    <noscript>This page needs JavaScript.</noscript>
</body>

</html>
