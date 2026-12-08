<?php

namespace Melios\PageBuilder\Plugin;

use Magento\Framework\View\Element\UiComponentInterface;
use Magento\Framework\View\Layout\Generator\Structure;
use Melios\PageBuilder\Model\MobileOverrides;

/**
 * Adds a copy of each device field per device that has it, editing "viewport_overrides.<viewport>.<field>".
 * A field hidden in the desktop form is device-only: its copies take its place.
 * A hidden field a device form shows (not a device field) is shown as that device's row, without a copy:
 * on its own, or under the field its "mobileRowOf" names, opened by that field's badge.
 */
class UiFormMobileOverrides
{
    // Settings the device forms change, by viewport and field (of the form being processed)
    private array $adopted = [];

    public function __construct(
        private MobileOverrides $mobileOverrides,
        private UiFormVisualSelect $visualSelect,
        private UiFormImagePicker $imagePicker
    ) {
    }

    public function afterGenerate(
        Structure $subject,
        $result,
        UiComponentInterface $component
    ) {
        foreach ($result['components'] ?? [] as $name => $form) {
            if (!str_starts_with($name, 'pagebuilder_') || !isset($form['children'][$name])) {
                continue;
            }

            $devices = $this->mobileOverrides->getFormDevices($name);
            if ($devices) {
                $this->adopted = $this->mobileOverrides->getFormAdopted($name);
                $result['components'][$name]['children'][$name] = $this->process(
                    $form['children'][$name],
                    $devices,
                    $this->mobileOverrides->getFormShown($name)
                );
            }
        }

        return $result;
    }

    private function process(array $node, array $devices, array $shown): array
    {
        if (empty($node['children'])) {
            return $node;
        }

        $children = [];
        foreach ($node['children'] as $key => $child) {
            $config = $child['config'] ?? [];
            // The generator moves dataScope from config to the node
            $scope = $child['dataScope'] ?? $config['dataScope'] ?? $key;
            $viewports = $this->isField($child)
                ? array_keys(array_filter($devices, fn ($fields) => in_array($scope, $fields, true)))
                : [];

            if (!$viewports && $this->isField($child) && isset($shown[$scope])) {
                $children[$key] = $this->showForDevices($child, $scope, $shown[$scope], array_key_last($children));
                continue;
            }

            if (!$viewports) {
                $children[$key] = $this->process($child, $devices, $shown);
                continue;
            }

            // Not hidden until another field shows it (imports: {visible: ...})
            $mobileOnly = isset($config['visible'])
                && !filter_var($config['visible'], FILTER_VALIDATE_BOOLEAN)
                && !isset($config['imports']['visible'])
                && !isset($config['links']['visible']);
            $clones = [];
            foreach ($viewports as $viewport) {
                $clones[$key . '__' . $viewport] = $this->createClone($child, $key, $scope, $viewport, $mobileOnly);
            }
            if ($mobileOnly) {
                $first = array_key_first($clones);
                $clones[$first]['config']['mobileBadge'] = true;
                foreach ($clones as &$clone) {
                    $clone['config']['mobileShowDevice'] = count($clones) > 1;
                }
                unset($clone);
            } else {
                $child['config']['mobileOverride'] = array_keys($clones);
            }
            $children[$key] = $child;
            $children += $clones;
        }

        // Shown fields that are another field's device row: that field's badge opens them.
        // Without that field in the same container nothing would open the row: it stays a row of its own.
        foreach ($children as $key => $child) {
            $of = $child['config']['mobileOverrideOf'] ?? null;
            if (empty($child['config']['mobileRowOf']) || !$of) {
                continue;
            }
            if (isset($children[$of])) {
                $children[$of]['config']['mobileOverride'][] = $key;
            } else {
                unset($children[$key]['config']['mobileOverrideOf']);
                $children[$key]['config']['mobileOnly'] = true;
                $children[$key]['config']['mobileBadge'] = true;
                $children[$key]['config']['mobileShowDevice'] = true;
            }
        }
        $node['children'] = $children;

        return $node;
    }

    // Like a device-only copy, but the field itself: saved with the desktop values
    private function showForDevices(array $field, string $scope, array $viewports, ?string $after): array
    {
        $labels = array_map(
            fn ($viewport) => mb_strtolower($this->mobileOverrides->getDevices()[$viewport] ?? $viewport),
            $viewports
        );

        $field['config']['visible'] = true;
        $field['config']['disabled'] = false;
        $field['config']['mobileOnly'] = true;
        $field['config']['mobileBadge'] = true;
        $field['config']['mobileShowDevice'] = true;
        $field['config']['mobileViewport'] = $viewports;
        $field['config']['mobileLabel'] = (string) __('on %1', implode(', ', $labels));
        // "mobileRowOf": rendered as that field's device row, opened by its badge
        $rowOf = $field['config']['mobileRowOf'] ?? null;
        if ($rowOf) {
            $field['config']['mobileOverrideOf'] = $rowOf;
            $field['config']['mobileOnly'] = false;
            $field['config']['mobileBadge'] = false;
            $field['config']['mobileShowDevice'] = false;
        } else {
            // Shown after the field before it, which can share its sortOrder
            $field['config']['mobileAfter'] = $after;
        }
        // What the (first) device form changes for this field
        $field['config'] = $this->adopt($field['config'], $viewports[0], $scope, (string) ($field['name'] ?? $scope));

        return $field;
    }

    /**
     * Device form settings for the field. This plugin runs after the template ones (sortOrder in di.xml):
     * a core template the device form brings is replaced again, like in the desktop form.
     */
    private function adopt(array $config, string $viewport, string $scope, string $key): array
    {
        $adopted = $this->adopted[$viewport][$scope] ?? [];
        $config = array_replace($config, $adopted);
        if (isset($adopted['template']) || isset($adopted['elementTmpl'])) {
            $config = $this->visualSelect->processField($this->imagePicker->processField($config), $key);
        }

        return $config;
    }

    private function isField(array $node): bool
    {
        return ($node['type'] ?? '') === 'field'
            || isset($node['config']['formElement'])
            || ($node['config']['componentType'] ?? '') === 'field';
    }

    private function createClone(array $field, string $name, string $scope, string $viewport, bool $mobileOnly): array
    {
        $config = $field['config'];
        unset($config['value'], $config['breakpoints'], $config['mobileOverride'], $config['notice']);

        $config['default'] = null; // like Magento's mobile forms: nothing set, desktop applies
        $config['mobileOverrideOf'] = $name;
        $config['mobileViewport'] = $viewport;
        $config['mobileLabel'] = (string) __('on %1', mb_strtolower($this->mobileOverrides->getDevices()[$viewport] ?? $viewport));
        $config['mobileOnly'] = $mobileOnly;
        if ($mobileOnly) {
            $config['visible'] = true;
        } else {
            // A select without a caption would pick its first option
            $config['placeholder'] = (string) __('Use default value');
            if (($config['formElement'] ?? '') === 'select' || str_ends_with($config['component'] ?? '', '/select')) {
                $config['caption'] = (string) __('Use default value');
                $config['captionValue'] = '';
            }
        }

        // What the device form changes for this field
        $config = $this->adopt($config, $viewport, $scope, $name);

        $field['name'] = ($field['name'] ?? $name) . '__' . $viewport;
        $field['dataScope'] = MobileOverrides::DATA_SCOPE . '.' . $viewport . '.' . $scope;
        $field['config'] = $config;

        return $field;
    }
}
