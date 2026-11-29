/**
 * "mobileOverride": desktop field with the phone badge, renders the "on mobile" row of its copy.
 * "mobileOverrideOf": the copy, renders nothing by itself unless "mobileOnly".
 */
define([
    'ko',
    'uiRegistry',
    'Melios_PageBuilder/js/mobile-overrides/utils'
], function (ko, registry, mobileOverrides) {
    'use strict';

    const CORE_TEMPLATE = 'ui/form/field';
    const TEMPLATE = 'Melios_PageBuilder/form/mobile-override/field';
    const EMPTY = 'Melios_PageBuilder/form/mobile-override/empty';

    return function (Abstract) {
        return Abstract.extend({
            defaults: {
                mobileOverride: '',
                mobileOverrideOf: '',
                mobileOnly: false
            },

            initObservable: function () {
                this._super();

                // Before subclasses build on them (margins and padding rows)
                this.mobileClone = ko.observable(null);
                this.mobileOpen = ko.observable(false);
                this.mobileLocked = false;

                return this;
            },

            // After subclasses set their templates in initConfig
            initialize: function () {
                this._super();

                if (this.mobileOverride) {
                    registry.get(this.parentName + '.' + this.mobileOverride, clone => this.mobileClone(clone));
                    this.template = this.template === CORE_TEMPLATE ? TEMPLATE : this.template;
                }

                if (this.mobileOverrideOf) {
                    // Mobile view opens every mobile row, the mobile-only one can't be closed
                    this.mobileLocked = this.mobileOnly;
                    this.mobileOpen(this.mobileOnly || mobileOverrides.isMobileViewport() ||
                        mobileOverrides.hasValue(this.value()));
                    this.mobileRowTemplate = this.template === CORE_TEMPLATE ? TEMPLATE : this.template;
                    this.template = this.mobileOnly ? this.mobileRowTemplate : EMPTY;
                    // A value from outside (undo) shows the row
                    this.value.subscribe(value => mobileOverrides.hasValue(value) && this.mobileOpen(true));
                }

                return this;
            },

            // Unpressing clears the mobile value, pressing again brings it back
            toggleMobile: function () {
                if (this.mobileLocked) {
                    return false;
                }

                if (this.mobileOpen()) {
                    this.mobileStash = mobileOverrides.hasValue(this.value()) ? this.value() : null;
                    this.value(mobileOverrides.emptyLike(this.value()));
                    this.mobileOpen(false);
                } else {
                    if (this.mobileStash && !mobileOverrides.hasValue(this.value())) {
                        this.value(this.mobileStash);
                    }
                    this.mobileStash = null;
                    this.mobileOpen(true);
                    setTimeout(() => this.focused(true));
                }

                return false;
            },

            toggleMobileByKey: function (data, event) {
                if (event.key !== 'Enter' && event.key !== ' ') {
                    return true;
                }

                return this.toggleMobile();
            }
        });
    };
});
