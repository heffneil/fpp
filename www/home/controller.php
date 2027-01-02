<?php
// Home page of the "Controller" role: the ports, what is plugged into them, the
// songs this device has, and its few settings, with every other page behind
// Setup.  Included by index.php from inside its <head>, after config.php and
// common.php; see RoleHomePage().  js/controller.js does the work.
if (!function_exists('RoleHomePage')) {
    exit(0);
}
require_once __DIR__ . '/common.inc';
if (HomeNeedsSetup()) {
    return;
}
HomeHead(array('js/home-tabs.js', 'js/controller.js'), array(
    'tabs' => array('ports', 'outputs', 'sequences', 'settings'),
    'help' => 'help/home-controller.php',
    'outputFile' => $settings['BeaglePlatform'] ? 'co-bbbStrings' : 'co-pixelStrings',
    'fahrenheit' => ($settings['temperatureInF'] ?? '0') == '1',
    'retries' => intval($settings['eFuseRetryCount'] ?? 0),
));
$tabs = array(
    'ports' => array('Ports', 'plug'),
    'outputs' => array('Outputs', 'list'),
    'sequences' => array('Sequences', 'music'),
    'settings' => array('Settings', 'gear'),
);
?>

<body class="home home-with-nav d-flex flex-column flex-lg-row-reverse">
    <div class="flex-grow-1 home-shrink d-flex flex-column">
        <div class="pt-3"><? HomeNotices(); ?></div>
        <main class="home-scroll px-3 px-lg-4 pb-3 d-flex flex-column">

            <div data-page="ports" class="flex-grow-1 d-flex flex-column gap-3">
                <header class="d-flex flex-wrap align-items-center gap-2">
                    <div class="flex-grow-1 home-shrink">
                        <h1 id="headline" class="h3 fw-bold mb-0">Loading</h1>
                        <p id="subline" class="mb-0 text-body-secondary"></p>
                    </div>
                    <div id="portTools" class="d-flex flex-wrap gap-2"></div>
                </header>
                <div class="d-flex gap-3 align-items-start">
                    <section class="flex-grow-1 home-shrink" aria-label="Ports">
                        <div id="ports" class="home-ports"></div>
                        <div id="readings" class="card flex-row flex-wrap column-gap-4 row-gap-1 mt-3 px-3 py-2 d-none"></div>
                    </section>
                    <aside id="detail" class="home-detail card p-3 d-none" aria-label="Selected port"></aside>
                </div>
            </div>

            <form data-page="outputs" id="outputs" class="d-none d-flex flex-column gap-3">
                <header class="home-save-bar py-2 d-flex flex-wrap align-items-center gap-2">
                    <div class="flex-grow-1 home-shrink">
                        <h1 class="h3 fw-bold mb-0">Outputs</h1>
                        <p class="mb-0 text-body-secondary">What is plugged into each port. xLights can send all of this for you.</p>
                    </div>
                    <div id="outputSave" class="d-none d-flex gap-2">
                        <button type="button" id="discard" class="btn btn-secondary">Discard</button>
                        <button type="submit" class="btn btn-primary">Save changes</button>
                    </div>
                </header>
                <div id="outputTable" class="card table-responsive"></div>
                <div><a class="btn btn-secondary" href="channeloutputs.php">Color order, gamma and grouping</a></div>
            </form>

            <? HomeSequencesPage();
            HomeSettingsPage('controller', function () { ?>
                    <div id="retryRow" class="home-setting d-none">
                        <div><label for="retries">When a fuse trips</label><small>Turning the port back on by itself helps with brief surges. A real short trips it again.</small></div>
                        <select id="retries" class="form-select form-select-lg w-auto">
                            <option value="0">Leave it off</option>
                            <option value="1">Try once more</option>
                            <option value="3">Try 3 times</option>
                        </select>
                    </div>
            <? }); ?>
        </main>
    </div>

    <? HomeNav($tabs, 'Controller'); ?>

    <? HomePanels(false); ?>
    <noscript>This page needs JavaScript.</noscript>
</body>

</html>
