/**
 * Mobile view preview: empty sides of object values (margins and padding) show the desktop ones,
 * like the storefront's @media rules do. Only the preview data is filled.
 */
define([
    'underscore',
    'Magento_PageBuilder/js/config'
], function (_, Config) {
    'use strict';

    const isPlainObject = value => _.isObject(value) && !_.isArray(value) && !_.isFunction(value);

    // Empty leaves take desktop's
    const fill = (value, desktop) => isPlainObject(value) && isPlainObject(desktop)
        ? _.extend({}, value, _.mapObject(desktop, (side, key) => fill(value[key], side)))
        : (value === '' || value === null || value === undefined ? desktop : value);

    return function (Preview) {
        const updateObservables = Preview.prototype.updateObservables;

        Preview.prototype.updateObservables = function () {
            const stores = this.contentType.dataStores || {};
            const desktop = stores[Config.getConfig('defaultViewport')];

            if (!desktop || stores[Config.getConfig('viewport')] === desktop) {
                return updateObservables.apply(this, arguments);
            }

            const desktopState = desktop.getState();
            const state = _.mapObject(this.contentType.dataStore.getState(), (value, key) => fill(value, desktopState[key]));

            this.observableUpdater.update(this, state);
            this.afterObservablesUpdated();
        };

        return Preview;
    };
});
