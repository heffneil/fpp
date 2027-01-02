<?php
// The question "what is this device for?", asked by first-time setup, by
// Settings > UI and by the Show player page's Setup panel. The role decides the
// FPP mode: js/fpp-device-role.js turns the answers into settings.
//
// Nothing stores whether a Tune-to is standalone: fppMode already says so
// (Remote follows a show player, Player runs by itself).

// $ask: start with nothing chosen unless the role was answered before. Without
// it, a player that was never asked shows the role it is running with.
function PrintDeviceRole($ask = false)
{
    global $settings, $settingInfos;

    LoadSettingInfos();
    $info = $settingInfos['uiRole'];
    $mode = ($settings['fppMode'] ?? '') === 'remote' ? 'remote' : 'player';
    $role = ReadSettingFromFile('uiRole');
    if (!is_string($role) || !in_array($role, $info['options'], true)) {
        $role = ($ask || $mode === 'remote') ? '' : $info['default'];
    }
    $label = 'printSettingLabelCol col-md-4 col-lg-3 col-xxxl-2';
    ?>
    <div id="deviceRole" data-mode="<?= $mode ?>" data-sync="<?= ($settings['MultiSyncEnabled'] ?? '0') == '1' ? 1 : 0 ?>"
        data-restart="<?= intval($settings['restartFlag'] ?? 0) ?>">
        <div class="row" id="uiRoleRow">
            <div class="<?= $label ?>"><div class="description"><? PrintIcon(0); ?><label for="uiRole"><?= htmlspecialchars($info['description']) ?></label></div></div>
            <div class="printSettingFieldCol col-md">
                <select id="uiRole" class="form-select w-auto mw-100" aria-describedby="deviceRoleResult">
                    <? if ($role === '') { ?>
                        <option value="" selected>-- Choose an Option --</option>
                    <? }
                    foreach ($info['options'] as $name => $value) { ?>
                        <option value="<?= htmlspecialchars($value, ENT_QUOTES) ?>" <?= $value === $role ? 'selected' : '' ?>><?= htmlspecialchars($name) ?></option>
                    <? } ?>
                </select>
            </div>
        </div>
        <div class="row d-none" id="tuneToPartRow">
            <div class="<?= $label ?>"><div class="description" id="tuneToPartLabel"><? PrintIcon(0); ?>How does this sign run?</div></div>
            <div class="printSettingFieldCol col-md" role="radiogroup" aria-labelledby="tuneToPartLabel">
                <? foreach (array('player' => 'Standalone: it runs its own sequences', 'remote' => 'Remote: it plays in sync with the show player') as $value => $text) { ?>
                    <label class="d-flex align-items-center gap-2 py-1">
                        <input type="radio" class="form-check-input mt-0 flex-shrink-0" name="tuneToPart" value="<?= $value ?>" <?= $role === 'tuneto' && $mode === $value ? 'checked' : '' ?>>
                        <?= $text ?>
                    </label>
                <? } ?>
            </div>
        </div>
        <p id="deviceRoleResult" class="text-body-secondary mb-2" aria-live="polite"></p>
    </div>
    <?
}
