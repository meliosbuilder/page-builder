// The form gets desktop values plus "viewport_overrides": {viewport: {field: that device's value}}
define([
    'underscore',
    'ko',
    'mageUtils',
    'Magento_PageBuilder/js/config',
    'Magento_PageBuilder/js/events'
], function (_, ko, utils, Config, events) {
    'use strict';

    const KEY = 'viewport_overrides';

    const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    const desktopStore = contentType => contentType.dataStores[Config.getConfig('defaultViewport')];

    // Current stage viewport, for bindings
    const viewport = ko.observable(Config.getConfig('viewport'));

    events.on('stage:viewportChangeAfter', () => viewport(Config.getConfig('viewport')));

    function hasValue(value) {
        if (value === null || value === undefined) {
            return false;
        }

        if (typeof value === 'object') {
            return _.some(value, hasValue);
        }

        return String(value).trim() !== '';
    }

    function emptyLike(value) {
        if (value && typeof value === 'object') {
            return _.mapObject(value, emptyLike);
        }

        return '';
    }

    return {
        KEY: KEY,
        viewport: viewport,
        hasValue: hasValue,
        emptyLike: emptyLike,

        // Fields by viewport of the appearance (all appearances when none given),
        // null when the content type uses Magento's separate forms or the appearance's form is the same on every device
        devices: function (contentType, appearance) {
            const byAppearance = contentType?.config?.viewport_overrides;

            if (!_.isObject(byAppearance) || _.isEmpty(byAppearance)) {
                return null;
            }

            const devices = appearance === undefined
                ? _.reduce(byAppearance, (result, fields) => {
                    _.each(fields, (keys, name) => {
                        result[name] = _.union(result[name] || [], keys);
                    });

                    return result;
                }, {})
                : byAppearance[appearance] || {};

            if (_.isEmpty(devices) || _.some(devices, (fields, name) => !contentType.dataStores?.[name])) {
                return null;
            }

            return devices;
        },

        enabled: function (contentType) {
            return !!this.devices(contentType);
        },

        // Like edit.js getFormNamespace(), but the desktop form in every viewport
        formNamespace: function (contentType, appearance) {
            return contentType.config.appearances?.[appearance]?.form || contentType.config.form;
        },

        // Any device view: every device row is open
        isDeviceViewport: () => {
            const current = Config.getConfig('viewport');

            return !!current && current !== Config.getConfig('defaultViewport');
        },

        // Same check as ContentType.getDiffViewportFields(), which decides what gets saved
        isOverride: (value, desktopValue) => {
            const comparison = utils.compare(value, desktopValue);

            return !comparison.equal && comparison.changes.some(change => !_.isEmpty(change.oldValue));
        },

        overrides: function (contentType) {
            const desktop = desktopStore(contentType).getState();
            const result = {};

            _.each(this.devices(contentType), (fields, name) => {
                const state = contentType.dataStores[name].getState();

                result[name] = {};
                fields.forEach(key => {
                    if (this.isOverride(state[key], desktop[key])) {
                        result[name][key] = copy(state[key]);
                    }
                });
            });

            return result;
        },

        formData: function (contentType) {
            const data = copy(desktopStore(contentType).getState()) || {};

            data[KEY] = this.overrides(contentType);

            return data;
        },

        // Runs before edit.js "saveAfter", leaving data in the shape it expects for the viewport.
        // "data" is the form provider's own: call the returned function after edit.js.
        save: function (contentType, data) {
            if (!_.isObject(data[KEY])) {
                return () => {};
            }

            // Only the saved appearance's fields: values of the others stay as they are
            const devices = this.devices(contentType, data.appearance) || {};

            const fields = _.union(..._.values(devices));
            const backup = _.pick(data, fields.concat(KEY));
            const overrides = data[KEY];
            const desktop = desktopStore(contentType);
            const current = Config.getConfig('viewport');

            delete data[KEY];

            _.each(devices, (deviceFields, name) => {
                const store = contentType.dataStores[name];

                deviceFields.forEach(key => {
                    const value = overrides[name]?.[key];
                    const override = this.isOverride(value, backup[key]);

                    if (override) {
                        store.set(key, copy(value));
                    } else {
                        store.unset(key);
                    }

                    if (name !== current) {
                        return;
                    }

                    // In a device view Magento writes that device's fields to its store only
                    desktop.set(key, copy(backup[key]));
                    // edit.js: an empty device value is inherited from desktop
                    data[key] = override ? copy(value) : undefined;
                });
            });

            return () => {
                fields.concat(KEY).forEach(key => {
                    if (_.has(backup, key)) {
                        data[key] = backup[key];
                    } else {
                        delete data[key];
                    }
                });
            };
        }
    };
});
