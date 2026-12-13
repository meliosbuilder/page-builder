define([
    'Magento_PageBuilder/js/events'
], function (events) {
    'use strict';

    /**
     * Upload finished, the file saved or not (validation or server error): paste-image.js waits for it.
     * Both of Magento's uploaders (jQuery File Upload, Uppy) end with onLoadingStop.
     */
    return function (target) {
        return target.extend({
            onLoadingStop: function () {
                this._super();
                events.trigger('image:' + this.id + ':uploadStop');
            }
        });
    };
});
