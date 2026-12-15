define([
    'mage/utils/wrapper',
    'Melios_PageBuilder/js/utils/wait-for'
], function (wrapper, waitFor) {
    'use strict';

    return function (target) {
        target.prototype.initListeners = wrapper.wrapSuper(
            target.prototype.initListeners,
            function () {
                var loaded;

                this.isFullScreen.subscribe(flag => {
                    if (!flag) {
                        return;
                    }

                    loaded = loaded || new Promise(resolve => require([
                        'Melios_PageBuilder/js/tree/panel'
                    ], resolve));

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
