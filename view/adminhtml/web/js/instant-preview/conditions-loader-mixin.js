define([
    'jquery',
    'underscore',
    'Magento_Rule/rules',
    'uiRegistry',
    'mage/utils/objects',
    'Magento_PageBuilder/js/form/provider/conditions-data-processor',
], function ($, _, RulesForm, registry, objectUtils, conditionsDataProcessor) {
    'use strict';

    function collect(container) {
        var result = {};

        container.querySelectorAll('[name^="parameters["]').forEach(item => {
            switch (item.type) {
                case 'checkbox':
                    result[item.name] = +!!item.checked;
                    break;

                case 'radio':
                    if (item.checked) {
                        result[item.name] = item.value;
                    }
                    break;

                case 'select-multiple':
                    result[item.name.substring(0, item.name.length - 2)] = _.pluck(item.selectedOptions, 'value');
                    break;

                default:
                    result[item.name] = item.value;
            }
        });

        return result;
    }

    var restoring = false;

    // Core conditions-loader.js, but a response for a placeholder that left the DOM (form closed or re-rendered),
    // or one overtaken by a newer request, is dropped: RulesForm would look up a missing element and throw
    function load(config, element) {
        var request = (element.mlsConditionsRequest || 0) + 1,
            form = registry.get(config.formNamespace + '.' + config.formNamespace),
            conditions = form ? objectUtils.nested(form.source.data, config.attribute) || '[]' : null;

        if (conditions === null || !element.isConnected) {
            return;
        }

        element.mlsConditionsRequest = request;
        $('body').trigger('processStart');

        $.ajax(config.componentUrl, {
            method: 'POST',
            data: {
                conditions: conditions
            }
        })
        .done(function (response) {
            if (!element.isConnected || element.mlsConditionsRequest !== request) {
                return;
            }

            $(element).html(response);
            window[config.jsObjectName] = new RulesForm(config.jsObjectName, config.childComponentUrl);
        })
        .always(function () {
            $('body').trigger('processStop');
        });
    }

    $(document)
        .on('melios:history:restoreBefore', () => restoring = true)
        .on('melios:history:restoreAfter', () => restoring = false);

    function watch(config, element, form) {
        var source = form.source,
            // The tree's conditions as loaded: only edits made after loading are applied
            loaded = null,
            fromTree = pairs => {
                var probe = Object.assign({}, source.data, pairs, { condition_option: 'condition' });

                conditionsDataProcessor(probe, config.attribute);

                return objectUtils.nested(probe, config.attribute) || '';
            },
            reload = () => {
                loaded = null;
                load(config, element);
            },
            save = pairs => {
                _.each(pairs, (value, name) => source.set('data.' + name, value));
                source.save();
            },
            apply = _.debounce(() => {
                var pairs = element.isConnected ? collect(element) : {},
                    conditions;

                if (_.isEmpty(pairs)) {
                    return;
                }

                conditions = fromTree(pairs);

                if (loaded === null || conditions === loaded) {
                    loaded = conditions;
                    return;
                }

                loaded = conditions;
                save(pairs);
            }, 400);

        new MutationObserver(apply).observe(element, { childList: true, subtree: true, characterData: true });
        $(element).on('change input', apply);

        source.on('data.' + config.attribute, value => {
            if (loaded !== null && element.isConnected && (value || '') !== loaded) {
                apply.cancel();
                reload();
            }
        });

        // Products: another filter (e.g. SKU) replaced the conditions, switching back must restore them from the tree
        source.on('data.condition_option', value => {
            var pairs = element.isConnected ? collect(element) : {};

            // Undo/redo syncs fields one by one: saving midway would write the rest back stale
            if (value === 'condition' && !restoring && loaded !== null && !_.isEmpty(pairs)) {
                apply.cancel();
                save(pairs);
            }
        });

        reload();
    }

    return function () {
        return function (config, element) {
            // conditions.phtml inits every placeholder in the page by data-role, other forms' ones too:
            // only the placeholder in this form's fieldset (id = jsObjectName) is this config's
            if (element.closest('fieldset')?.id !== config.jsObjectName) {
                return;
            }

            // The form may not be registered yet
            registry.get(config.formNamespace + '.' + config.formNamespace, form => {
                if (element.isConnected && !element.mlsConditionsWatched) {
                    element.mlsConditionsWatched = true;
                    watch(config, element, form);
                }
            });
        };
    };
});
