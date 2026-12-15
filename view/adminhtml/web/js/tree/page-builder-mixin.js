define([
    'jquery',
    'mage/utils/wrapper',
    'Melios_PageBuilder/js/utils/wait-for',
    'Melios_PageBuilder/js/utils/storage'
], function ($, wrapper, waitFor, storage) {
    'use strict';

    return function (target) {
        target.prototype.initListeners = wrapper.wrapSuper(
            target.prototype.initListeners,
            function () {
                var loaded = new Promise(resolve => require([
                    'Melios_PageBuilder/js/tree/panel'
                ], resolve));

                this.isFullScreen.subscribe(flag => {
                    if (!flag) {
                        return;
                    }

                    if (!this.leftPanel && storage.get('tree.tab') !== 'none') {
                        waitFor(() => $(this.panel?.element).closest('.pagebuilder-stage-wrapper')
                            .addClass('mls-panel-open').length > 0);
                    }

                    loaded.then(Panel => waitFor(() => {
                        this.leftPanel = this.leftPanel || new Panel(this);

                        return this.leftPanel.mount();
                    }));
                });

                return this._super();
            }
        );

        return target;
    };
});
