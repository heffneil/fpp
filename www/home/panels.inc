<?php
// The Panels tab, which the Matrix and Tune-to home pages open on: the LED
// panels of this device as they hang, and the few settings that describe them.
// js/panels.js does the work. Everything else about panels stays on the LED
// Panels tab of channeloutputs.php, which writes the same file.
require_once __DIR__ . '/common.inc';
require_once __DIR__ . '/../common/ledPanels.inc';

// For HomeHead(): what js/panels.js has to know about this device
function PanelsData()
{
    global $settings;

    $hw = LEDPanelHardware();
    $pi = $settings['Platform'] == 'Raspberry Pi';
    $provides = $settings['cape-info']['provides'] ?? array('all');
    // What a cape or hat's output is called, in the config and in tests
    $cape = '';
    if (($pi || $settings['BeaglePlatform']) && array_intersect(array('all', 'panels'), $provides)) {
        $cape = $pi ? 'RGBMatrix' : ($hw['driver'] ?: 'LEDscapeMatrix');
    }
    // A picture on a TV or projector instead of panels
    $screens = array();
    $others = file_exists($settings['co-other']) ? json_decode(file_get_contents($settings['co-other']), true) : null;
    foreach ($others['channelOutputs'] ?? array() as $output) {
        if (!empty($output['enabled']) && ($output['type'] ?? '') == 'VirtualMatrix') {
            $screens[] = trim(intval($output['width'] ?? 0) . ' × ' . intval($output['height'] ?? 0) . ' pixels on ' . ($output['device'] ?? 'the screen'));
        }
    }
    return array(
        'cape' => $cape,
        'capeName' => $hw['name'],
        'outputs' => $hw['outputs'],
        'perOutput' => $hw['perOutput'],
        'gpioSlowdown' => $hw['gpioSlowdown'],
        'percent' => $hw['percent'],
        'beagle' => (bool) $settings['BeaglePlatform'],
        'sizes' => LEDPanelSizes($hw, false),
        'colorLightSizes' => LEDPanelSizes($hw, true),
        'pinouts' => $pi ? LEDPanelPiPinouts() : null,
        'interfaces' => array_values(network_list_interfaces_array()),
        'screens' => $screens,
    );
}

function PanelsPage()
{
    ?>
            <form data-page="panels" id="panelForm" class="d-flex flex-column gap-3">
                <header class="home-save-bar py-2 d-flex flex-wrap align-items-center gap-2">
                    <div class="flex-grow-1 home-shrink">
                        <h1 id="headline" class="h3 fw-bold mb-0">Loading</h1>
                        <p id="subline" class="mb-0 text-body-secondary"></p>
                    </div>
                    <div id="headTools" class="d-flex flex-wrap gap-2"></div>
                    <div id="panelSave" class="d-none d-flex gap-2">
                        <button type="button" id="discard" class="btn btn-secondary">Discard</button>
                        <button type="submit" class="btn btn-primary">Save changes</button>
                    </div>
                </header>
                <div id="panelTabs" class="d-none flex-wrap gap-2" role="group" aria-label="Which panels"></div>
                <div id="panelEmpty" class="d-none"></div>
                <div id="panelEdit" class="d-none home-panels">
                    <section class="card p-3" aria-label="Your panels">
                        <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
                            <div class="btn-group" role="group" aria-label="Which side you are looking at">
                                <button type="button" class="btn btn-outline-secondary" data-side="back">From behind</button>
                                <button type="button" class="btn btn-outline-secondary" data-side="front">From the front</button>
                            </div>
                            <span class="flex-grow-1"></span>
                            <div id="wireTools" class="d-flex flex-wrap gap-2"></div>
                        </div>
                        <p id="wireSay" class="mb-3 d-none" aria-live="polite"></p>
                        <div class="home-wall-scroll"><div id="wall" class="home-wall"></div></div>
                        <p class="small text-body-secondary mt-2 mb-0">1–2 means output 1, 2nd panel on its cable. The arrow points to the top of the panel.</p>
                        <div id="panelPick" class="border-top mt-3 pt-3"></div>
                    </section>
                    <div class="d-flex flex-column gap-3">
                        <section id="panelFields" class="card p-3" aria-label="Panel setup"></section>
                        <section class="card p-3" aria-labelledby="testHead">
                            <h2 id="testHead" class="fs-6 fw-bold">Test the panels</h2>
                            <div id="panelTests" class="home-tests"></div>
                            <p id="testSay" class="small text-body-secondary mt-2 mb-0"></p>
                        </section>
                        <a class="btn btn-secondary" href="channeloutputs.php#tab-LEDPanels">All panel options</a>
                    </div>
                </div>
            </form>
    <?
}
