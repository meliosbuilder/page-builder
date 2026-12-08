<?php

namespace Melios\PageBuilder\Plugin;

use Magento\Framework\View\Element\UiComponentInterface;
use Magento\Framework\View\Layout\Generator\Structure;

class UiFormImagePicker
{
    private const CORE_TEMPLATES = [
        'ui/form/element/uploader/image',
        'Magento_PageBuilder/form/element/uploader/image', // video fallback image
    ];
    private const TEMPLATE = 'Melios_PageBuilder/form/element/uploader/image-picker';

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
                $child['config'] = $this->processField($child['config']);
            }

            $node['children'][$key] = $this->process($child);
        }

        return $node;
    }

    /**
     * One field's config, also used by UiFormMobileOverrides on device copies that take a device form's template
     */
    public function processField(array $config): array
    {
        if (in_array($config['template'] ?? '', self::CORE_TEMPLATES, true)) {
            $config['template'] = self::TEMPLATE;
        }

        return $config;
    }
}
