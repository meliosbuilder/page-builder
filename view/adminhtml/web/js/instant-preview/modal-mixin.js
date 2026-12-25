define([
    'jquery',
    'knockout',
    'underscore',
    'Melios_PageBuilder/js/instant-preview/top-modal-utils',
    'Melios_PageBuilder/js/utils/storage',
    'Melios_PageBuilder/js/utils/page-state',
    'mage/translate',
    'jquery-ui-modules/resizable'
], function ($, ko, _, utils, storage, pageState, $t) {
    'use strict';

    // Close modal when pressing "Save" inside this modal
    // We need our own listener because original is disabled in "startListen" below.
    $(document).on('click', '#save', (e) => {
        if (!$(e.currentTarget).closest('.pagebuilder_modal_form_pagebuilder_modal_form_modal').length) {
            return;
        }

        var button = $(e.currentTarget).closest('.modal-header').find('#close');

        setTimeout(() => button.click(), 20);
    });

    // restore panel width from the storage
    if (storage.isSet('layout.slideout-width')) {
        $(':root').css('--mls-slideout-width', storage.get('layout.slideout-width'));
    }

    // Docked form (narrow screens, see _dock.less): its top edge, restored from the storage
    if (storage.isSet('layout.dock-top')) {
        document.documentElement.style.setProperty('--mls-dock-top', storage.get('layout.dock-top'));
    }

    /**
     * Drag (or arrow keys) on the docked form's top edge moves the split between the tree and the form.
     * Hidden by CSS when the form isn't docked.
     */
    function mountDockHandle(slideout) {
        var root = document.documentElement,
            handle = $('<div class="mls-dock-handle" role="separator" aria-orientation="horizontal" tabindex="0">')
                .attr('aria-label', $t('Resize'))
                .appendTo(slideout),
            offset = 0;

        function top() {
            return slideout[0].getBoundingClientRect().top;
        }

        function move(y) {
            y = Math.round(Math.min(Math.max(y, 120), window.innerHeight - 160));
            root.style.setProperty('--mls-dock-top', y + 'px');
        }

        function save() {
            storage.set('layout.dock-top', root.style.getPropertyValue('--mls-dock-top'));
        }

        handle
            .on('pointerdown', (e) => {
                e.preventDefault();
                offset = e.clientY - top();
                handle[0].setPointerCapture(e.pointerId);
                slideout.addClass('_dragging');
            })
            .on('pointermove', (e) => {
                if (slideout.hasClass('_dragging')) {
                    move(e.clientY - offset);
                }
            })
            .on('pointerup pointercancel', () => {
                if (slideout.hasClass('_dragging')) {
                    slideout.removeClass('_dragging');
                    save();
                }
            })
            .on('dblclick', () => {
                root.style.removeProperty('--mls-dock-top');
                save();
            })
            .on('keydown', (e) => {
                var step = { ArrowUp: -24, ArrowDown: 24 }[e.key];

                if (step) {
                    e.preventDefault();
                    move(top() + step);
                    save();
                }
            });
    }

    // Below the breakpoint of _dock.less the form is docked in the panel, at its own width
    function isDocked() {
        return getComputedStyle(document.body).getPropertyValue('--mls-dock').trim() === '1';
    }

    function updateContainerSize(container, width) {
        var size = 'xs';

        width = parseFloat(width);

        if (width > 599) {
            size = 'lg';
        } else if (width > 404) {
            size = 'md';
        } else if (width > 349) {
            size = 'sm';
        }

        container.attr('data-mls-size', size);
    }

    return function (target) {
        return target.extend({
            initToolbarSection: function () {
                this._super();

                var slideout = $(this.get('toolbarSection'))
                    .closest('.pagebuilder_modal_form_pagebuilder_modal_form_modal');

                slideout.each((i, el) => new MutationObserver(pageState.sync).observe(el, { attributeFilter: ['class'] }));
                pageState.sync();

                // The width it has, docked or not. Read again on each opening: at this point the form isn't
                // laid out where it will show yet, so its width may not be the docked one.
                this.mlsUpdateSize = () => updateContainerSize(slideout, slideout.css('--mls-slideout-width'));
                this.mlsUpdateSize();
                $(window).on('resize', _.debounce(this.mlsUpdateSize, 100));

                // Scripts may run before the stylesheets apply (not cached): read again once they have
                if (document.readyState !== 'complete') {
                    $(window).one('load', this.mlsUpdateSize);
                }

                slideout.css('position', slideout.css('position')).resizable({
                    autoHide: true,
                    minWidth: 300,
                    maxWidth: 500,
                    handles: 'w',
                    ghost: true,
                    resize: function (event, ui) {
                        $(':root').css('--mls-slideout-width', ui.size.width + 'px');
                        updateContainerSize(slideout, ui.size.width);
                    },
                    start: function() {
                        // hide body content when making panel smaller
                        $('<div class="melios-overlay">').css({
                            position: 'fixed',
                            inset: 0,
                            background: '#fff',
                            zIndex: 550
                        }).appendTo('body');
                    },
                    stop: function (event, ui) {
                        storage.set('layout.slideout-width', ui.size.width + 'px');
                        ui.element.css({
                            width: '',
                            height: '',
                            left: '',
                        });
                        $('.melios-overlay').remove();
                        $(window).trigger('orientationchange'); // trigger slick slider update
                    }
                });

                mountDockHandle(slideout);

                $(this.get('toolbarSection')).prepend(`
                    <div class="melios-toolbar page-main-actions">
                        <div class="page-actions floating-header">
                            <button title="Expand" type="button" class="action- scalable expand" data-form-role="expand">
                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-expand-icon lucide-expand"><path d="m15 15 6 6"/><path d="m15 9 6-6"/><path d="M21 16v5h-5"/><path d="M21 8V3h-5"/><path d="M3 16v5h5"/><path d="m3 21 6-6"/><path d="M3 8V3h5"/><path d="M9 9 3 3"/></svg>
                            </button>
                            <button title="Reset" type="button" class="action- scalable reset" data-form-role="reset">
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-rotate-ccw-icon lucide-rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
                                <span>Reset</span>
                            </button>
                            <button title="Close" type="button" class="action- scalable close" data-form-role="close">
                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x-icon lucide-x"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                            </button>
                        </div>
                    </div>
                `);

                $('.melios-toolbar').on('click', 'button', (e) => {
                    switch ($(e.currentTarget).data('form-role')) {
                        case 'reset':
                            var el = $(this.get('toolbarSection'))
                                .closest('.pagebuilder_modal_form_pagebuilder_modal_form_modal')
                                .find('.fieldset-wrapper');

                            ko.dataFor(el[0]).source.trigger?.('data.reset');
                            break;
                        case 'close':
                            this.closeModal();
                            break;
                        case 'expand':
                            $('body').removeClass('melios-instant-preview');
                            $(e.currentTarget)
                                .closest('.modal-inner-wrap')
                                .one('modalclosed', () => {
                                    $('body').addClass('melios-instant-preview');
                                });
                            break;
                    }
                });
            },

            startListen: function () {
                // do not close modal on 'form:' + id + ':saveAfter'
            },

            openModal: function () {
                setTimeout(() => $(window).trigger('orientationchange'), 500); // trigger slick slider update

                // Docked form: it shows with the panel only, so open the panel
                if ($('body').hasClass('melios-instant-preview') && isDocked()) {
                    $('.pagebuilder-stage-wrapper.stage-full-screen:not(.mls-panel-open) .mls-panel-rail [data-tab="layers"]')
                        .first()
                        .trigger('click');
                }

                // After the opening has laid the form out (on the first one its toolbar is set up meanwhile)
                requestAnimationFrame(() => this.mlsUpdateSize?.());

                return this._super();
            },

            closeModal: function () {
                setTimeout(() => $(window).trigger('orientationchange'), 100); // trigger slick slider update
                return this._super();
            }
        });
    };
});
