define([], function () {
    'use strict';

    return function (target) {
        require([
            'Melios_PageBuilder/js/copy-paste/copy-paste',
            'Melios_PageBuilder/js/hotkeys/hotkeys',
            'Melios_PageBuilder/js/tailwind/editor',
        ]);

        return target;
    };
});
