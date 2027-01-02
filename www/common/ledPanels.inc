<?php
// What this device can do with LED panels: the cape it has, and the panel sizes
// each kind of connection can drive. Used by the LED Panels tab
// (co-ledPanels.php) and by the Matrix and Tune-to home pages (home/panels.inc).

function readPanelCapes($cd, $panelCapes)
{
    if (is_dir($cd)) {
        if ($dh = opendir($cd)) {
            while (($file = readdir($dh)) !== false) {
                $string = "";
                if (substr($file, 0, 1) == '.') {
                    $string = "";
                } else {
                    $string = file_get_contents($cd . $file);
                }
                if ($string != "") {
                    $panelCapes[] = $string;
                }
            }
            closedir($dh);
        }
    }
    return $panelCapes;
}

// 'capes': the panel capes found, as JSON text. 'driver', 'name' and 'sel4' come
// from the cape when exactly one was found. 'outputs' and 'perOutput': how many
// panel cables the cape has and how many panels fit on one. 'percent': brightness
// is a percentage here, and not a level from 1 to 10.
function LEDPanelHardware()
{
    global $settings;

    $pi = $settings['Platform'] == 'Raspberry Pi';
    $hw = array(
        'capes' => readPanelCapes($settings['mediaDirectory'] . '/tmp/panels/', array()),
        'driver' => '', 'name' => '', 'sel4' => false,
        'outputs' => 24, 'perOutput' => 24, 'gpioSlowdown' => 0,
        'percent' => $pi, 'brightness' => $pi ? 100 : 10,
    );
    $cape = count($hw['capes']) == 1 ? json_decode($hw['capes'][0], true) : null;
    if ($cape) {
        $hw['sel4'] = isset($cape['controls']['sel4']);
        $hw['driver'] = $cape['driver'] ?? '';
        $hw['name'] = $cape['name'] ?? '';
    }
    if ($settings['BeaglePlatform']) {
        $hw['perOutput'] = 16;
        if ($cape) {
            $hw['outputs'] = count($cape['outputs']);
        } else if (strpos($settings['SubPlatform'], 'Green Wireless') !== false) {
            $hw['outputs'] = 5;
        } else if (strpos($settings['SubPlatform'], 'PocketBeagle') !== false) {
            $hw['outputs'] = 6;
        } else {
            $hw['outputs'] = 8;
        }
    }
    if ($pi) {
        // SubPlatform is the full device-tree model ("Raspberry Pi 4 Model B
        // Rev 1.4"); the older and Zero models keep the default of 0
        foreach (array('Raspberry Pi 5 ', 'Raspberry Pi 4 ', 'Raspberry Pi 3 ') as $model) {
            if (strpos($settings['SubPlatform'] . ' ', $model) === 0) {
                $hw['gpioSlowdown'] = 1;
            }
        }
    }
    return $hw;
}

// Width x height x scan, and x addressing where a size needs it => its name
function LEDPanelSizes($hw, $colorLight)
{
    global $settings;

    if ($settings['BeaglePlatform']) {
        $sizes = array('32x16x8', '32x16x4');
        if (strpos($settings['SubPlatform'], 'PocketBeagle2') !== false) {
            $sizes[] = '32x16x2';
        } else {
            array_push($sizes, '32x16x4x1', '32x16x2', '32x16x2x1');
        }
        array_push($sizes, '32x32x16', '32x32x8', '64x32x16', '64x32x8', '64x64x16');
        if ($hw['sel4']) {
            // The last two are full height panels: every row has its own scan
            // address, so they need a Panel Data Layout other than Standard
            array_push($sizes, '64x64x32', '128x64x16', '128x64x32', '64x64x64', '128x64x64');
        }
        array_push($sizes, '40x20x5', '80x40x10');
        if ($hw['sel4']) {
            $sizes[] = '80x40x20';
        }
    } else {
        $sizes = array('32x16x8', '32x16x4', '32x16x2', '32x32x16', '32x32x8', '64x32x16', '64x32x8', '64x64x8', '64x64x32');
        if ($colorLight) {
            array_push($sizes, '48x48x6', '80x40x10', '80x40x20');
        }
        array_push($sizes, '128x64x16', '128x64x32');
    }
    $special = array('32x16x4x1' => ' ABCD', '32x16x2x1' => ' AB');
    $names = array();
    foreach ($sizes as $size) {
        list($w, $h, $scan) = explode('x', $size);
        $names[$size] = "{$w}x{$h} 1/$scan Scan" . ($special[$size] ?? '');
    }
    if (isset($names['32x16x4x1'])) {
        $names['32x16x2'] .= ' A';
    }
    return $names;
}

// How a Raspberry Pi panel hat is wired
function LEDPanelPiPinouts()
{
    return array(
        'regular' => 'Standard', 'adafruit-hat' => 'Adafruit', 'adafruit-hat-pwm' => 'Adafruit PWM',
        'regular-pi1' => 'Standard Pi1', 'classic' => 'Classic', 'classic-pi1' => 'Classic Pi1',
    );
}
