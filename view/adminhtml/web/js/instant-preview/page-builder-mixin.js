define([
    'jquery',
    'underscore',
    'knockout',
    'uiRegistry',
    'Magento_PageBuilder/js/config',
    'Magento_PageBuilder/js/events',
    'mage/utils/wrapper',
    'Melios_PageBuilder/js/instant-preview/top-modal-utils',
    'Melios_PageBuilder/js/mobile-overrides/utils',
], function ($, _, ko, registry, Config, events, wrapper, topModalUtils, mobileOverrides) {
    'use strict';

    $('body').addClass('melios-instant-preview');

    /**
     * Update on input event
     */
    var memo = new WeakMap();

    $(document)
        .on('change', '.pagebuilder_modal_form_pagebuilder_modal_form_modal', (e) => {
            memo.set(e.target, new Date());
        })
        .on('input', '.pagebuilder_modal_form_pagebuilder_modal_form_modal', (e) => {
            setTimeout(() => {
                var record = memo.get(e.target);
                if (!record || new Date() - record > 30) {
                    $(e.target).change();
                }
            });
        });

    /**
     * Colorpicker
     * 1. Update preview instantly without adding color to recent.
     * 2. Restore proper value when closed using "Cancel"
     */
    $(document).on(
        'move.spectrum hide.spectrum',
        '.pagebuilder_modal_form_pagebuilder_modal_form_modal',
        (e, color) => {
            var input = $(e.target).nextAll('.colorpicker-input'),
                cmp = ko.dataFor(input[0]);

            input.val(color?.toString() || '');
            cmp.source.data[cmp.index] = input.val();
            cmp.source.save();
        }
    );

    // Close form on pagebuilder exit
    events.on('stage:fullScreenModeChangeAfter', (data) => {
        if (!data.fullScreen) {
            $('.pagebuilder_modal_form_pagebuilder_modal_form_modal._show:not(.mls-leaving) button.close').click();
        }
    });

    // Like edit.js getFormNamespace() and open(): a viewport form or viewport fields change what the form shows
    function hasViewportForm(contentType) {
        var data = contentType.dataStore.getState(),
            breakpoints = contentType.config.appearances?.[data.appearance]?.breakpoints || {};

        return _.some(Config.getConfig('viewports'), (viewport, name) => name !== Config.getConfig('defaultViewport') &&
            (breakpoints[name]?.form || contentType.config.breakpoints?.[name]?.form ||
                contentType.config.breakpoints?.[name]?.fields && !_.isEmpty(contentType.getViewportFields(name, data))));
    }

    // Update form when switching view mode
    var lastEdit, prevEdit, prevSyncFn;
    events.on('contentType:editBefore', (data) => {
        prevEdit = lastEdit;
        lastEdit = data.contentType;
    });
    events.on('stage:viewportChangeAfter', () => {
        var popup = $('.pagebuilder_modal_form_pagebuilder_modal_form_modal._show');

        if (!popup.length || !lastEdit?.preview) {
            return;
        }

        // The desktop form edits every viewport: only the device rows follow it
        if (mobileOverrides.enabled(lastEdit)) {
            var source = ko.dataFor(popup.find('[name="appearance"]')[0])?.source;

            registry
                .filter(cmp => cmp.mobileOverride?.length && cmp.provider === source?.name)
                .forEach(cmp => cmp.syncMobileOpen());

            return;
        }

        // Same form and data in every viewport: nothing to reload
        if (!hasViewportForm(lastEdit)) {
            return;
        }

        // Magento's mobile form: reopen it at the same scroll position
        var scroller = popup.find('.modal-content')[0], // the form's scrolling part (_instant-preview.less)
            scrollTop = scroller?.scrollTop,
            until = Date.now() + 2000;

        lastEdit.preview.onOptionEdit();

        // The form renders async and grows: wait until it's tall enough
        (function restore() {
            var el = popup.find('.modal-content')[0];

            if (!scrollTop || !el) {
                return;
            }

            if (el.scrollHeight - el.clientHeight >= scrollTop) {
                el.scrollTop = scrollTop;
            } else if (Date.now() < until) {
                requestAnimationFrame(restore);
            } else {
                el.scrollTop = scrollTop;
            }
        })();
    });

    // Update form data when inline editor inside preview stage is used
    function syncDataToModal(event, data) {
        topModalUtils.updateModalData(data.state, this);
    }
    events.on('contentType:editBefore', (data) => {
        prevEdit?.dataStore.events.off('state', prevSyncFn);
        prevSyncFn = syncDataToModal.bind(data.contentType)
        lastEdit.dataStore.events.on('state', prevSyncFn);
    });

    // Update form data when changing visibility
    events.on('contentType:visibilityAfter', (data) => {
        if (lastEdit && lastEdit.id === data.contentType.id) {
            topModalUtils.updateModalData(data.contentType.dataStore.state, data.contentType);
        }
    });

    // Close slideout when element is removed
    events.on('contentType:removeAfter', (data) => {
        if (data.contentType.id === lastEdit?.id) {
            $('.pagebuilder_modal_form_pagebuilder_modal_form_modal._show button.close').click();
        }
    });

    return function (target) {
        target.prototype.toggleFullScreen = wrapper.wrapSuper(
            target.prototype.toggleFullScreen,
            function (args) {
                var form = $('.pagebuilder_modal_form_pagebuilder_modal_form_modal._show');

                if (args?.animate !== false && this.isFullScreen() && form.length) {
                    form.addClass('mls-leaving');
                    setTimeout(() => {
                        form.find('button.close').click();
                        form[0].offsetWidth;
                        form.removeClass('mls-leaving');
                    }, 350);
                }

                return this._super(args);
            }
        );

        return target;
    };
});
