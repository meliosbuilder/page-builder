<?php

namespace Melios\PageBuilder\Plugin;

use Magento\Framework\View\Element\UiComponentInterface;
use Magento\Framework\View\Layout\Generator\Structure;
use Melios\PageBuilder\Model\MobileOverrides;

/**
 * Adds a copy of each mobile field that edits "mobile_overrides.<field>".
 * A field hidden in the desktop form is mobile-only: its copy takes its place.
 */
class UiFormMobileOverrides
{
    private const SUFFIX = '__mobile';

    public function __construct(
        private MobileOverrides $mobileOverrides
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

            $fields = $this->mobileOverrides->getFormFields($name);
            if ($fields) {
                $result['components'][$name]['children'][$name] = $this->process($form['children'][$name], $fields);
            }
        }

        return $result;
    }

    private function process(array $node, array $fields): array
    {
        if (empty($node['children'])) {
            return $node;
        }

        $children = [];
        foreach ($node['children'] as $key => $child) {
            $config = $child['config'] ?? [];
            // The generator moves dataScope from config to the node
            $scope = $child['dataScope'] ?? $config['dataScope'] ?? $key;

            if (!$this->isField($child) || !in_array($scope, $fields, true)) {
                $children[$key] = $this->process($child, $fields);
                continue;
            }

            // Not hidden until another field shows it (imports: {visible: ...})
            $mobileOnly = isset($config['visible'])
                && !filter_var($config['visible'], FILTER_VALIDATE_BOOLEAN)
                && !isset($config['imports']['visible'])
                && !isset($config['links']['visible']);
            $cloneName = $key . self::SUFFIX;

            if (!$mobileOnly) {
                $child['config']['mobileOverride'] = $cloneName;
            }
            $children[$key] = $child;
            $children[$cloneName] = $this->createClone($child, $key, $scope, $mobileOnly);
        }
        $node['children'] = $children;

        return $node;
    }

    private function isField(array $node): bool
    {
        return ($node['type'] ?? '') === 'field'
            || isset($node['config']['formElement'])
            || ($node['config']['componentType'] ?? '') === 'field';
    }

    private function createClone(array $field, string $name, string $scope, bool $mobileOnly): array
    {
        $config = $field['config'];
        unset($config['value'], $config['breakpoints'], $config['mobileOverride'], $config['notice']);

        $config['default'] = null; // like Magento's mobile forms: nothing set, desktop applies
        $config['mobileOverrideOf'] = $name;
        $config['mobileOnly'] = $mobileOnly;
        if ($mobileOnly) {
            $config['visible'] = true;
        } else {
            // A select without a caption would pick its first option
            $config['placeholder'] = (string) __('Use desktop value');
            if (($config['formElement'] ?? '') === 'select' || str_ends_with($config['component'] ?? '', '/select')) {
                $config['caption'] = (string) __('Use desktop value');
                $config['captionValue'] = '';
            }
        }

        $field['name'] = ($field['name'] ?? $name) . self::SUFFIX;
        $field['dataScope'] = MobileOverrides::DATA_SCOPE . '.' . $scope;
        $field['config'] = $config;

        return $field;
    }
}
