// The form gets desktop values plus "mobile_overrides": {field: mobile value}
define([
    'underscore',
    'mageUtils',
    'Magento_PageBuilder/js/config'
], function (_, utils, Config) {
    'use strict';

    const VIEWPORT = 'mobile';
    const KEY = 'mobile_overrides';

    const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    const desktopStore = contentType => contentType.dataStores[Config.getConfig('defaultViewport')];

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
        VIEWPORT: VIEWPORT,
        hasValue: hasValue,
        emptyLike: emptyLike,

        // Null when the content type uses Magento's separate mobile form
        fields: function (contentType) {
            const fields = contentType?.config?.mobile_overrides;

            return _.isArray(fields) && fields.length && contentType.dataStores?.[VIEWPORT] ? fields : null;
        },

        isMobileViewport: () => Config.getConfig('viewport') === VIEWPORT,

        // Same check as ContentType.getDiffViewportFields(), which decides what gets saved
        isOverride: (value, desktopValue) => {
            const comparison = utils.compare(value, desktopValue);

            return !comparison.equal && comparison.changes.some(change => !_.isEmpty(change.oldValue));
        },

        overrides: function (contentType) {
            const desktop = desktopStore(contentType).getState();
            const mobile = contentType.dataStores[VIEWPORT].getState();
            const result = {};

            this.fields(contentType).forEach(key => {
                if (this.isOverride(mobile[key], desktop[key])) {
                    result[key] = copy(mobile[key]);
                }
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
            const fields = this.fields(contentType);
            const backup = _.pick(data, fields.concat(KEY));
            const overrides = data[KEY] || {};
            const desktop = desktopStore(contentType);
            const mobile = contentType.dataStores[VIEWPORT];
            const inMobile = this.isMobileViewport();

            delete data[KEY];

            fields.forEach(key => {
                const override = this.isOverride(overrides[key], data[key]);

                // In mobile view Magento doesn't write mobile fields to the desktop store
                if (inMobile) {
                    desktop.set(key, copy(data[key]));
                }

                if (override) {
                    mobile.set(key, copy(overrides[key]));
                } else {
                    mobile.unset(key);
                }

                // edit.js: an empty mobile value is inherited from desktop
                if (inMobile) {
                    data[key] = override ? copy(overrides[key]) : undefined;
                }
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
