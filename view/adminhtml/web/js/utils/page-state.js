define([
    'jquery',
    'Magento_PageBuilder/js/config',
    'Magento_PageBuilder/js/events'
], function ($, Config, events) {
    'use strict';

    /**
     * State of the page as classes, for styles that depend on elements in another part of it.
     * Not body:has(...): browsers check it on every change of the page, which freezes the code editor on scroll.
     */
    function sync() {
        var stage = $('.pagebuilder-stage-wrapper.stage-full-screen'),
            form = $('.pagebuilder_modal_form_pagebuilder_modal_form_modal._show');

        $('html, body').toggleClass('mls-full-screen', stage.length > 0);
        $('body')
            .toggleClass('mls-panel-shown', stage.is('.mls-panel-open'))
            .toggleClass('mls-panel-hidden', stage.is(':not(.mls-panel-open)'))
            .toggleClass('mls-form-shown', form.length > 0)
            .toggleClass('mls-device-view', Config.getConfig('viewport') !== Config.getConfig('defaultViewport'));
    }

    events.on('stage:viewportChangeAfter', sync);
    // The stage gets its class right after this event
    events.on('stage:fullScreenModeChangeAfter', () => Promise.resolve().then(sync));

    return { sync };
});
