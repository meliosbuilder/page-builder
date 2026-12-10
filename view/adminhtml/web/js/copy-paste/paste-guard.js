define([
    'jquery',
    'Melios_PageBuilder/js/copy-paste/serializer'
], function ($, serializer) {
    'use strict';

    $(document).on('paste', e => {
        var el = document.activeElement;

        if (!el || !el.isContentEditable && !$(el).is('input, textarea')) {
            return;
        }

        if (serializer.unserialize(e.originalEvent.clipboardData?.getData('text'))) {
            // don't insert PB json into inputs
            e.preventDefault();
        }
    });
});
