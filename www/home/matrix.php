<?php
// Home page of the "Matrix" role: LED panels that show their part of the show,
// in sync with the show player, with the panel setup up front.  Included by
// index.php from inside its <head>, after config.php and common.php; see
// RoleHomePage().
if (!function_exists('RoleHomePage')) {
    exit(0);
}
require_once __DIR__ . '/panels.inc';
if (HomeNeedsSetup()) {
    return;
}
$tabs = array(
    'panels' => array('Panels', 'table-cells-large'),
    'sequences' => array('Sequences', 'music'),
    'settings' => array('Settings', 'gear'),
);
HomeHead(array('js/home-tabs.js', 'js/panels.js'), array('help' => 'help/home-matrix.php', 'tabs' => array_keys($tabs)) + PanelsData());
?>

<body class="home home-with-nav d-flex flex-column flex-lg-row-reverse">
    <div class="flex-grow-1 home-shrink d-flex flex-column">
        <div class="pt-3"><? HomeNotices(); ?></div>
        <main class="home-scroll px-3 px-lg-4 pb-3 d-flex flex-column">
            <? PanelsPage();
            HomeSequencesPage();
            HomeSettingsPage('matrix'); ?>
        </main>
    </div>
    <? HomeNav($tabs, 'Matrix');
    HomePanels(false); ?>
    <noscript>This page needs JavaScript.</noscript>
</body>

</html>
