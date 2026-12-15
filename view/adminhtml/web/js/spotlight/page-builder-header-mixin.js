define([
    'jquery',
    'ko',
    'mage/utils/wrapper',
    'Melios_PageBuilder/js/utils/wait-for'
], function ($, ko, wrapper, waitFor) {
    'use strict';

    $(document).on('click', '.spotlight-show', e => {
        ko.dataFor($(e.target).closest('.pagebuilder-stage-wrapper')[0])
            ?.spotlight
            ?.spotlight('open');
    });

    function addButtons(pagebuilder) {
        var panel = $(pagebuilder.panel.element).parent().find('.pagebuilder-header');

        if (!panel.length) {
            return false;
        }

        if (panel.find('.spotlight-buttons').length) {
            return;
        }

        panel.prepend(`
            <span class="spotlight-buttons">
                <span class="spotlight-faux-input spotlight-show">
                    Add content
                    <span class="hotkey">/</span>
                </span>
            </span>
        `);
    }

    return function (target) {
        target.prototype.initListeners = wrapper.wrapSuper(
            target.prototype.initListeners,
            function () {
                this.isFullScreen.subscribe(flag => {
                    if (!flag) {
                        return;
                    }

                    waitFor(() => addButtons(this));
                });

                return this._super();
            }
        );

        return target;
    };
});
