define([
    'underscore',
    'ko',
    'mage/translate',
    'Melios_PageBuilder/js/mobile-overrides/utils',
    'Melios_PageBuilder/js/form/spacing-group'
], function (_, ko, $t, mobileOverrides, spacingGroup) {
    'use strict';

    const SIDES = ['top', 'right', 'bottom', 'left'];
    const NUMBER = /^-?\d+(\.\d+)?$/;

    // Magento stores plain numbers (px): "10px" => "10", " Auto " => "auto"
    function clean(value) {
        return String(value ?? '').trim().toLowerCase().replace(/^(-?\d*\.?\d+)\s*px$/, '$1');
    }

    return function (target) {
        return target.extend({
            // Whole field template (two Magento field rows), set after config: forms set "template" to ui/form/field
            initConfig: function () {
                this._super();
                this.template = 'Melios_PageBuilder/form/element/margins-and-padding';

                return this;
            },

            initObservable: function () {
                this._super();

                this.spacingGroups = [
                    this._createSpacingGroup('margin', $t('Margin')),
                    this._createSpacingGroup('padding', $t('Padding'))
                ];

                // Each group, then its device rows when open (margin and padding separately)
                this.spacingRows = ko.pureComputed(() => this.spacingGroups.flatMap((group, i) => [{ field: this, group }]
                    .concat(this.mobileGroupOpen?.[group.type]()
                        ? this.mobileClones().map(clone => ({ field: clone, group: clone.spacingGroups[i] }))
                        : [])));

                // Desktop field: a phone badge per group, for the rows of every device
                this.mobileGroupOpen = {};
                this.mobileGroupBadges = {};
                this.spacingGroups.forEach((group, i) => {
                    const open = ko.observable(false);
                    const groupOf = clone => clone.spacingGroups[i];
                    const badge = {
                        mobileOpen: open,
                        mobileLocked: false,
                        toggleMobile: () => {
                            const clones = this.mobileClones();

                            if (open()) {
                                clones.forEach(clone => {
                                    const values = groupOf(clone).values();

                                    clone.mobileGroupStash = Object.assign(clone.mobileGroupStash || {}, {
                                        [group.type]: mobileOverrides.hasValue(values) ? values : null
                                    });
                                    groupOf(clone).resetAll();
                                });
                                open(false);
                            } else {
                                clones.forEach(clone => {
                                    const stash = clone.mobileGroupStash?.[group.type];

                                    if (stash && !mobileOverrides.hasValue(groupOf(clone).values())) {
                                        groupOf(clone).setValues(stash);
                                    }
                                    if (clone.mobileGroupStash) {
                                        clone.mobileGroupStash[group.type] = null;
                                    }
                                });
                                open(true);
                            }

                            return false;
                        },
                        toggleMobileByKey: (data, event) => event.key === 'Enter' || event.key === ' '
                            ? badge.toggleMobile()
                            : true
                    };

                    this.mobileGroupOpen[group.type] = open;
                    this.mobileGroupBadges[group.type] = badge;
                });

                return this;
            },

            // A value from outside (undo) shows its rows
            onMobileValue: function (value) {
                this._super(value);
                this.spacingGroups.forEach(group => {
                    if (mobileOverrides.hasValue(value?.[group.type])) {
                        this.mobileGroupOpen[group.type](true);
                    }
                });
            },

            syncMobileOpen: function () {
                this._super();

                _.each(this.mobileGroupOpen, (open, type) => open(mobileOverrides.isDeviceViewport() ||
                    this.mobileClones().some(clone => mobileOverrides.hasValue(clone.value()?.[type]))));
            },

            setInitialValue: function () {
                this._super();
                this.spacingGroups.forEach(group => group.resetMode());

                return this;
            },

            // Margin allows "auto", which isn't a number
            validate: function () {
                const value = this.value;

                // ponytail: swaps this.value for the sync validate call only
                this.value = () => {
                    const data = value();

                    return data?.margin
                        ? { ...data, margin: _.mapObject(data.margin, v => v === 'auto' ? '' : v) }
                        : data;
                };

                try {
                    return this._super();
                } finally {
                    this.value = value;
                }
            },

            _createSpacingGroup: function (type, label) {
                const observables = SIDES.map(side => this[type + side.capitalize()]);

                return Object.assign(spacingGroup({
                    label: label,
                    observables: observables,
                    placeholder: this.placeholder,
                    disabled: this.disabled,
                    clean: clean,
                    min: type === 'padding' ? 0 : -999,
                    isValid: v => v === '' || NUMBER.test(v) || (type === 'margin' && v === 'auto'),
                    // Sides are written one by one, each echoes back via _updateObservables.
                    // Half-written values must not switch the mode.
                    write: (sides, list) => {
                        this._spacingWriting = true;
                        try {
                            // One value update for all sides: instant preview drops saves after the first
                            this._spacingBatch = true;
                            try {
                                sides.forEach((side, i) => observables[side](list[i]));
                            } finally {
                                this._spacingBatch = false;
                            }
                            this.updateValue();
                        } finally {
                            this._spacingWriting = false;
                        }
                    }
                }), { type: type });
            },

            // Sides written together update the value once, see write()
            updateValue: function () {
                if (!this._spacingBatch) {
                    this._super();
                }
            },

            // Fixed not working "reset"
            reset: function () {
                this._super();

                _.each(this.initialValue, (attributeData, attributeType) => {
                    _.each(attributeData, (attributeValue, attributeDirection) => {
                        if (attributeValue === '') {
                            this[attributeType + attributeDirection.capitalize()](attributeValue);
                        }
                    });
                });
            },

            // Magento skips empty sides, so a value set from outside (undo/redo) couldn't clear an input
            _updateObservables: function (value) {
                if (value && _.isString(value)) {
                    value = JSON.parse(value);
                }

                ['margin', 'padding'].forEach(type => {
                    ['top', 'right', 'bottom', 'left'].forEach(direction => {
                        this[type + direction.capitalize()](value?.[type]?.[direction] ?? '');
                    });
                });

                if (!this._spacingWriting) {
                    this.spacingGroups?.forEach(group => group.expandMode());
                }
            }
        });
    };
});
