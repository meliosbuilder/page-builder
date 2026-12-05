<?php

namespace Melios\PageBuilder\Plugin;

use Magento\Framework\View\Element\UiComponentInterface;
use Magento\Framework\View\Layout\Generator\Structure;

/**
 * Page Builder forms: visual selects with text options (Top | Center | Bottom, Appearance)
 * and short plain and dependent selects (Never | On Hover | Always) render as pills, plus a dropdown
 * that replaces them in a narrow panel when the options' text is too long to fit
 * (counted in the template).
 */
class UiFormVisualSelect
{
    private const CORE_TEMPLATE = 'Magento_PageBuilder/form/element/visual-select';
    private const CORE_COMPONENT = 'Magento_PageBuilder/js/form/element/visual-select';
    // Shown only when it has more than one option (Block: Template), keeps its component
    private const DEPENDENT_COMPONENT = 'Magento_PageBuilder/js/form/element/dependent-select';
    private const TEMPLATE = 'Melios_PageBuilder/form/element/visual-select';
    private const PRO_ALLOW_EMPTY_TEMPLATE = 'Melios_PageBuilderPro/form/element/visual-select-allow-empty';

    public function afterGenerate(
        Structure $subject,
        $result,
        UiComponentInterface $component
    ) {
        foreach ($result['components'] ?? [] as $name => $form) {
            if (!str_starts_with($name, 'pagebuilder_') || !isset($form['children'][$name])) {
                continue;
            }

            $result['components'][$name]['children'][$name] = $this->process($form['children'][$name]);
        }

        return $result;
    }

    private function process(array $node): array
    {
        foreach ($node['children'] ?? [] as $key => $child) {
            if (isset($child['config'])) {
                $child['config'] = $this->processField($child['config'], (string) $key);
            }

            $node['children'][$key] = $this->process($child);
        }

        return $node;
    }

    /**
     * One field's config, also used by UiFormMobileOverrides on device copies that take a device form's template
     */
    public function processField(array $config, string $key): array
    {
        if ($this->isShortSelect($config)) {
            // Core visual select keeps the '' option (Default) as a pill,
            // plain select turns it into a caption
            if ($config['component'] === self::DEPENDENT_COMPONENT) {
                // Pills template reads the notice of the visual select component
                $config['noticeMessage'] ??= '';
            } else {
                $config['component'] = self::CORE_COMPONENT;
            }
            $config['elementTmpl'] = self::CORE_TEMPLATE;
            foreach ($config['options'] as &$option) {
                $option['title'] ??= (string) $option['label'];
            }
            unset($option);
        }

        if ($this->isTextSelect($config)) {
            $config['elementTmpl'] = self::TEMPLATE;
            // Options defined inline in xml have no size (core source model defaults to 'small')
            foreach ($config['options'] as &$option) {
                $option['size'] ??= 'small';
            }
            unset($option);
            // Row label like other fields: instant preview only, the classic form has the fieldset title
            if ($key === 'appearance' && empty($config['label'])) {
                $config['label'] = (string) __('Appearance');
            }
        }

        return $config;
    }

    private function isTextSelect(array $config): bool
    {
        if (!in_array($config['elementTmpl'] ?? '', [self::CORE_TEMPLATE, self::PRO_ALLOW_EMPTY_TEMPLATE], true)
            || empty($config['options'])
        ) {
            return false;
        }

        foreach ($config['options'] as $option) {
            if ((string) ($option['title'] ?? '') === '') {
                return false;
            }
        }

        return true;
    }

    private function isShortSelect(array $config): bool
    {
        if (!in_array($config['component'] ?? '', ['Magento_Ui/js/form/element/select', self::DEPENDENT_COMPONENT], true)
            || ($config['elementTmpl'] ?? 'ui/form/element/select') !== 'ui/form/element/select'
            || !empty($config['caption'])
            || !empty($config['customEntry'])
            || empty($config['options'])
            || count($config['options']) > 6
        ) {
            return false;
        }

        $width = 0;
        foreach ($config['options'] as $option) {
            $label = trim((string) ($option['label'] ?? ''));
            if ($label === ''
                || !is_scalar($option['value'] ?? null) // optgroup
                || str_starts_with($label, '-')
                || stripos($label, 'please select') !== false
            ) {
                return false;
            }
            $width += mb_strlen($label) + 4;
        }

        return $width <= 48;
    }
}
