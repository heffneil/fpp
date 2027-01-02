<?php
// Automatic, Light or Dark, for first-time setup and the home pages. This is the
// themeOverride setting, which Settings > UI calls Theme. js/fpp-appearance.js
// does the work. $label and $field: classes that line it up with its neighbors.
function PrintAppearance($label = '', $field = '')
{
    global $settings;

    $now = $settings['themeOverride'] ?? '';
    ?>
    <div class="row align-items-center" id="appearance">
        <div class="<?= $label ?>"><div class="description" id="appearanceLabel"><? $label && PrintIcon(0); ?>Appearance</div></div>
        <div class="<?= $field ?>">
            <div class="btn-group" role="group" aria-labelledby="appearanceLabel">
                <? foreach (array('' => 'Automatic', 'light' => 'Light', 'dark' => 'Dark') as $value => $name) { ?>
                    <button type="button" class="btn btn-outline-secondary" data-theme="<?= $value ?>" aria-pressed="<?= $now === $value ? 'true' : 'false' ?>"
                        <?= $value === '' ? 'title="Follows this phone or computer"' : '' ?>><?= $name ?></button>
                <? } ?>
            </div>
        </div>
    </div>
    <?
}
