define([
    'jquery',
    'knockout',
    'Melios_PageBuilder/js/utils/can-use-hotkeys',
], function ($, ko, canUseHotkeys) {
    'use strict';

    $(document).on('dblclick', (e) => {
        var target = $(e.target),
            el = $('.pagebuilder-content-type-active .pagebuilder-options-visible:visible');

        if (!el.length || $('.mls-popup:visible').length) {
            return;
        }

        if (target.hasClass('magento-widget') ||
            target.closest('.mls-options-dropdown').length ||
            target.closest('.inline-wysiwyg').length ||
            target.closest('a').length ||
            target.closest('[contenteditable]').length
        ) {
            return;
        }

        $(el).find('.edit-content-type').first().click();
    });

    $(document).on('keydown', (e) => {
        // stop inline editors when pressing ESC
        var editors = $('[contenteditable=true]:focus');
        if (e.code === 'Escape' && editors.length) {
            return editors.blur();
        }

        if (!canUseHotkeys(e)) {
            return;
        }

        // Switch between mobile/desktop cmd+shift+m
        if (e.code === 'KeyM' && (e.metaKey || e.ctrlKey) && e.shiftKey) {
            var switchBtn = $('.pagebuilder-stage-wrapper.stage-full-screen .page-builder-viewport:not([disabled])');
            if (switchBtn.length) {
                e.preventDefault();
                switchBtn.click();
            }

            return;
        }

        if ($(document.activeElement).parents('body').length) {
            return;
        }

        var el = $('.pagebuilder-content-type-active .pagebuilder-options-visible:visible');

        if (!el.length || $('.mls-popup:visible').length) {
            return;
        }

        // delete hovered element
        if (['Backspace', 'Delete'].includes(e.code) && !e.metaKey && !e.ctrlKey) {
            return el.find('.remove-structural').click();
        }

        // edit hovered element
        if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
            return el.find('.edit-content-type').click();
        }

        // add child to the hovered element
        if (e.key === '+' && !e.metaKey && !e.ctrlKey) {
            return el.find('.add-child').click();
        }
    });

    // Modal hotkeys
    $(document).on('keydown', (e) => {
        var modal = $(event.target).closest('[data-role="modal"]');
        if (!modal.length ||
            !modal.hasClass('_show') ||
            (modal.hasClass('pagebuilder_modal_form_pagebuilder_modal_form_modal') &&
                $('body').hasClass('melios-instant-preview'))
        ) {
            return;
        }

        // Ctrl+Enter
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            $(event.target).blur();
            return setTimeout(() => {
                modal.find('.save.primary, .action-primary').click();
            }, 20);
        }
    });

    // Confirm page unload when needed
    (() => {
        var lastScroll = new Date(),
            lastDelta = 0,
            frameDocs = new WeakSet(),
            onWheel = (e) => {
                lastScroll = new Date();
                lastDelta = e.deltaX;
            };

        window.addEventListener('wheel', onWheel, { passive: true });

        // Wheel inside an iframe (TinyMCE in the sidebar form) doesn't reach this window.
        // Listen on the iframe's document once the pointer gets over it.
        document.addEventListener('mouseover', (e) => {
            var doc = e.target.tagName === 'IFRAME' && e.target.contentDocument;

            if (!doc || frameDocs.has(doc)) {
                return;
            }

            frameDocs.add(doc);
            doc.addEventListener('wheel', onWheel, { passive: true });
        }, { passive: true });

        window.addEventListener('scroll', e => {
            lastScroll = new Date();
            lastDelta = e.deltaX;
        }, { passive: true });

        window.addEventListener('beforeunload', e => {
            // Confirm "back"/"forward" if it's caused by swipe gesture and pagebuilder is opened
            // (deltaX < 0 — back, deltaX > 0 — forward; scroll events reset it to undefined)
            if ($('.pagebuilder-stage-wrapper.stage-full-screen').length &&
                lastDelta &&
                (new Date() - lastScroll) < 2000 // assume it's an accidental swipe
            ) {
                e.preventDefault();
                e.returnValue = '';
            }

            // Confirm unload if pagebuilder is dirty
            // if ($('.pagebuilder-stage-wrapper').get().some(el => {
            //     return ko.dataFor(el.parentElement)?.hasChanged();
            // })) {
            //     e.preventDefault();
            //     e.returnValue = '';
            // }
        });
    })();
});
