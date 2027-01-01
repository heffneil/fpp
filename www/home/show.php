<?php
// Home page of the "Show player" role: the playlist, the schedule and the
// transport, with every other page behind Setup.  Included by index.php from
// inside its <head>, after config.php and common.php; see RoleHomePage().
// js/showplayer.js does the work.
if (!function_exists('RoleHomePage')) {
    exit(0);
}
require_once __DIR__ . '/common.inc';
if (HomeNeedsSetup()) {
    return;
}
$volumeSlider = ($settings['disableAudioVolumeSlider'] ?? '0') != '1';
HomeHead('js/showplayer.js', array('help' => 'help/home-show.php', 'timeZone' => $settings['TimeZone']));
?>

<body class="home d-flex flex-column">
    <header class="d-flex align-items-center gap-3 px-3 pt-3 pb-2">
        <div class="flex-grow-1 home-shrink">
            <h1 id="headline" class="h3 fw-bold mb-0">Loading</h1>
            <p id="subline" class="mb-0 text-body-secondary"></p>
        </div>
        <a id="controllers" href="multisync.php" class="btn text-body-secondary d-none"></a>
        <span id="clock" class="fs-5 fw-semibold text-nowrap d-none d-md-inline"></span>
        <button type="button" id="openSetup" data-setup class="btn btn-secondary flex-shrink-0"><i class="fas fa-sliders" aria-hidden="true"></i> Setup</button>
    </header>

    <? HomeNotices(); ?>

    <div id="phoneTabs" class="btn-group mx-3 mb-2 d-lg-none" role="group" aria-label="Show">
        <button type="button" class="btn btn-outline-secondary active" data-tab="playlist" aria-pressed="true">Playlist</button>
        <button type="button" class="btn btn-outline-secondary" data-tab="schedule" aria-pressed="false">Schedule</button>
    </div>

    <section id="timeline" class="card mx-3 mb-3 p-2" data-panel="schedule" aria-label="What plays when">
        <div id="days" class="home-lists d-flex gap-1 mb-2" role="group" aria-label="Day"></div>
        <div id="strip" class="home-strip rounded"></div>
        <div id="hours" class="d-flex justify-content-between mt-1 small text-body-secondary"></div>
    </section>

    <main class="d-flex gap-3 px-3 pb-3 flex-grow-1">
        <section id="playlist" class="card flex-grow-1 active" data-panel="playlist" aria-label="Playlist">
            <div class="d-flex flex-wrap align-items-center gap-2 p-2 border-bottom">
                <div id="lists" class="home-lists d-flex gap-1 flex-grow-1" role="group" aria-label="Playlists"></div>
                <div id="listTools" class="d-flex flex-wrap align-items-center gap-2"></div>
            </div>
            <ul id="rows" class="home-scroll list-unstyled mb-0 p-2"></ul>
        </section>
        <section id="schedule" class="home-schedule card" data-panel="schedule" aria-label="Schedule">
            <div class="d-flex align-items-center gap-2 p-2 ps-3">
                <h2 class="h5 fw-bold mb-0 flex-grow-1">Schedule</h2>
                <button type="button" id="addShow" class="btn btn-secondary"><i class="fas fa-plus" aria-hidden="true"></i> Add a show</button>
            </div>
            <ul id="shows" class="home-scroll list-unstyled mb-0 px-2 pb-2 d-flex flex-column gap-2"></ul>
        </section>
    </main>

    <footer class="d-flex flex-wrap align-items-center gap-3 px-3 py-2 bg-body border-top">
        <div class="home-now flex-grow-1">
            <div class="d-flex align-items-baseline gap-2">
                <span id="nowTitle" class="fs-5 fw-bold flex-grow-1 text-truncate"></span>
                <span id="nowTime" class="text-body-secondary text-nowrap"></span>
            </div>
            <div class="progress my-1" role="progressbar" aria-label="Song progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="progress"><div class="progress-bar"></div></div>
            <div id="nextUp" class="small text-body-secondary text-truncate"></div>
        </div>
        <div class="home-transport d-flex align-items-center gap-2">
            <button type="button" id="prev" class="btn btn-lg" aria-label="Previous song"><i class="fas fa-backward-step" aria-hidden="true"></i></button>
            <button type="button" id="play" class="btn btn-lg btn-primary flex-grow-1"></button>
            <button type="button" id="next" class="btn btn-lg" aria-label="Next song"><i class="fas fa-forward-step" aria-hidden="true"></i></button>
            <button type="button" id="stop" class="btn btn-lg btn-secondary flex-grow-1" aria-haspopup="menu"></button>
        </div>
        <? if ($volumeSlider) { ?>
            <label data-panel="playlist" class="home-volume active d-flex align-items-center gap-2"><i class="fas fa-volume-high" aria-hidden="true"></i>
                <input type="range" id="volume" class="form-range" min="0" max="100" aria-label="Volume"><output id="volumeText" class="text-end"></output></label>
        <? } ?>
    </footer>

    <? HomePanels(true); ?>
    <noscript>This page needs JavaScript.</noscript>
</body>

</html>
