/**
 * "mobileOverride": desktop field with the phone badge, lists its device copies and renders their
 * "on <device>" rows: the badge opens and clears all of them.
 * "mobileOverrideOf": a device copy, renders nothing by itself unless "mobileOnly".
 * "mobileOnly" without "mobileOverrideOf": a field saved with the desktop values that only device forms show,
 * rendered as their row ("mobileViewport" lists them).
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
                mobileOverride: [],
                mobileOverrideOf: '',
                mobileViewport: '',
                mobileLabel: '',
                mobileOnly: false,
                mobileBadge: false,
                mobileShowDevice: false,
                mobileAfter: null
            },

            initObservable: function () {
                this._super();

                // Before subclasses build on them (margins and padding rows)
                this.mobileClones = ko.observableArray([]);
                this.mobileOpen = ko.observable(false);
                this.mobileLocked = false;
                this.isCurrentDevice = ko.pureComputed(() =>
                    [].concat(this.mobileViewport || []).includes(mobileOverrides.viewport()));

                return this;
            },

            // After subclasses set their templates in initConfig
            initialize: function () {
                this._super();

                if (this.mobileOverride.length) {
                    this.template = this.template === CORE_TEMPLATE ? TEMPLATE : this.template;
                    registry.get(this.mobileOverride.map(name => this.parentName + '.' + name), (...clones) => {
                        this.mobileClones(clones);
                        this.syncMobileOpen();
                        // A value from outside (undo) shows the rows
                        clones.forEach(clone => clone.value.subscribe(value => this.onMobileValue(value)));
                    });
                }

                if (this.mobileOverrideOf) {
                    // The device-only rows can't be closed
                    this.mobileLocked = this.mobileOnly;
                    this.mobileOpen(this.mobileOnly);
                    this.mobileRowTemplate = this.template === CORE_TEMPLATE ? TEMPLATE : this.template;
                    this.template = this.mobileOnly ? this.mobileRowTemplate : EMPTY;
                } else if (this.mobileOnly) {
                    this.mobileLocked = true;
                    this.mobileOpen(true);
                    this.template = this.template === CORE_TEMPLATE ? TEMPLATE : this.template;

                    // Equal sortOrder: keep it after the field before it
                    if (this.mobileAfter) {
                        registry.get(this.parentName, parent =>
                            parent.insertChild(this.name, { after: this.parentName + '.' + this.mobileAfter }));
                    }
                }

                return this;
            },

            onMobileValue: function (value) {
                if (mobileOverrides.hasValue(value)) {
                    this.mobileOpen(true);
                }
            },

            // Device views open every device row, and so does a device value
            syncMobileOpen: function () {
                this.mobileOpen(mobileOverrides.isDeviceViewport() ||
                    this.mobileClones().some(clone => mobileOverrides.hasValue(clone.value())));
            },

            // Unpressing clears the device values, pressing again brings them back
            toggleMobile: function () {
                if (this.mobileLocked) {
                    return false;
                }

                const clones = this.mobileClones();

                if (this.mobileOpen()) {
                    clones.forEach(clone => {
                        clone.mobileStash = mobileOverrides.hasValue(clone.value()) ? clone.value() : null;
                        clone.value(mobileOverrides.emptyLike(clone.value()));
                    });
                    this.mobileOpen(false);
                } else {
                    clones.forEach(clone => {
                        if (clone.mobileStash && !mobileOverrides.hasValue(clone.value())) {
                            clone.value(clone.mobileStash);
                        }
                        clone.mobileStash = null;
                    });
                    this.mobileOpen(true);
                    setTimeout(() => clones[0]?.focused(true));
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
