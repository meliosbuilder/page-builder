// Content types with viewport overrides open the desktop form in every viewport
define([
    'mage/utils/wrapper',
    'Magento_PageBuilder/js/events',
    'Melios_PageBuilder/js/mobile-overrides/utils'
], function (wrapper, events, mobileOverrides) {
    'use strict';

    return function (Edit) {
        const proto = Edit.prototype;

        // Handlers around edit.js's own "saveAfter" one: same data object, run in order
        function EditWithMobileOverrides(instance, dataStore) {
            const enabled = mobileOverrides.enabled(instance);
            const event = 'form:' + instance.id + ':saveAfter';
            let restore = null;

            if (enabled) {
                events.on(event, data => {
                    restore = mobileOverrides.save(instance, data);
                });
            }

            Edit.call(this, instance, dataStore);

            if (enabled) {
                events.on(event, () => {
                    restore?.();
                    restore = null;
                });
            }
        }

        EditWithMobileOverrides.prototype = proto;

        proto.open = wrapper.wrap(proto.open, function (original) {
            if (!mobileOverrides.enabled(this.instance)) {
                return original();
            }

            const data = mobileOverrides.formData(this.instance);

            events.trigger('contentType:editBefore', {
                contentType: this.instance
            });
            events.trigger('form:renderAfter', {
                data: data,
                appearances: this.instance.config.appearances,
                defaultNamespace: this.getDefaultNamespaceForm(),
                id: this.instance.id,
                namespace: this.getFormNamespace(data),
                title: this.instance.config.label
            });
        });

        proto.getFormNamespace = wrapper.wrap(proto.getFormNamespace, function (original, ...args) {
            return mobileOverrides.enabled(this.instance)
                ? mobileOverrides.formNamespace(this.instance, this.dataStore.get('appearance'))
                : original(...args);
        });

        // insert-form.js opens it for appearances without a form of their own
        proto.getDefaultNamespaceForm = wrapper.wrap(proto.getDefaultNamespaceForm, function (original, ...args) {
            return mobileOverrides.enabled(this.instance) ? this.instance.config.form : original(...args);
        });

        return EditWithMobileOverrides;
    };
});
