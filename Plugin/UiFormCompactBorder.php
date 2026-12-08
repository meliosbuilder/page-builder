<?php

namespace Melios\PageBuilder\Plugin;

use Magento\Framework\View\Element\UiComponentInterface;
use Magento\Framework\View\Layout\Generator\Structure;

/**
 * Page Builder forms, "Advanced" fieldset:
 *  - Border: width | style | color in one row (existing fields are moved, not redefined)
 *  - Border Radius: range slider
 */
class UiFormCompactBorder
{
    public function afterGenerate(
        Structure $subject,
        $result,
        UiComponentInterface $component
    ) {
        foreach ($result['components'] ?? [] as $name => $form) {
            if (!str_starts_with($name, 'pagebuilder_')) {
                continue;
            }

            $fields = $result['components'][$name]['children'][$name]['children']['advanced']['children'] ?? [];
            if (!$fields) {
                continue;
            }

            $keys = ['border_width', 'border', 'border_color'];
            if ($this->canGroup($fields, $keys)) {
                $fields = $this->group($fields, $keys);
            }

            if (isset($fields['border_radius']) && !$this->isCustom($fields['border_radius'])) {
                $config = $fields['border_radius']['config'];
                $config['unit'] = $config['addafter'] ?? 'px';
                unset($config['addafter']);
                unset($config['additionalClasses']['admin__field-small']);
                $fields['border_radius']['config'] = array_merge($config, [
                    'label' => (string) __('Radius'),
                    'placeholder' => '',
                    'component' => 'Melios_PageBuilder/js/form/element/range',
                    'elementTmpl' => 'Melios_PageBuilder/form/element/range',
                    'min' => 0,
                    'max' => 100,
                    'step' => 1,
                ]);
            }

            $result['components'][$name]['children'][$name]['children']['advanced']['children'] = $fields;
        }

        return $result;
    }

    /**
     * All three fields present, visible and stock: a form that hides one or gives
     * one its own component (e.g. Pro's per-side "sides" input) keeps its layout.
     */
    private function canGroup(array $fields, array $keys): bool
    {
        foreach ($keys as $key) {
            if (!isset($fields[$key])
                || !filter_var($fields[$key]['config']['visible'] ?? true, FILTER_VALIDATE_BOOLEAN)
                || $this->isCustom($fields[$key])
            ) {
                return false;
            }
        }

        return true;
    }

    /**
     * The form set its own JS component on the field (stock fields use Magento_Ui ones)
     */
    private function isCustom(array $field): bool
    {
        $component = $field['config']['component'] ?? '';

        return $component !== '' && !str_starts_with($component, 'Magento_Ui/');
    }

    private function group(array $fields, array $keys): array
    {
        $group = [];
        $sortOrder = min(array_map(fn ($key) => (int) ($fields[$key]['config']['sortOrder'] ?? 0), $keys));
        foreach ($keys as $i => $key) {
            $group[$key] = $fields[$key];
            $group[$key]['config']['sortOrder'] = $sortOrder + $i;
            unset($fields[$key]);
        }
        $group['border_width']['config']['placeholder'] = '';
        $group['border_color']['config']['additionalClasses'] = ['mls-color-swatch' => true];

        $fields['border_group'] = [
            'type' => 'container',
            'name' => 'border_group',
            'children' => $group,
            'config' => [
                'component' => 'Magento_Ui/js/form/components/group',
                'label' => (string) __('Border'),
                'sortOrder' => $sortOrder,
                'breakLine' => false,
            ],
        ];

        return $fields;
    }
}
