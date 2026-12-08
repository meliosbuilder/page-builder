define([
    'uiRegistry',
    'Melios_PageBuilder/js/instant-preview/top-modal-utils'
], function (registry, utils) {
    'use strict';

    return function (target) {
        return target.extend({
            onUpdate: function () {
                var result = this._super();

                if (this.name.startsWith('pagebuilder_')) {
                    utils.updateSource(this.source);
                }

                return result;
            },

            // Backport of Magento 2.4.9 (commit 3879518)
            destroy: function () {
                this._super();

                if (this.switcherConfig.enabled) {
                    registry.remove(this.switcherConfig.name);
                }
            }
        });
    };
});
