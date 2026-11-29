<?php

namespace Melios\PageBuilder\Model;

use Magento\PageBuilder\Model\Config as PageBuilderConfig;
use Magento\PageBuilder\Model\Stage\Config\UiComponentConfig;

/**
 * Mobile values edited in the desktop form, for every content type with a mobile form.
 * Excluded ones (di.xml) and ones whose config doesn't fit keep Magento's separate mobile form.
 */
class MobileOverrides
{
    public const VIEWPORT = 'mobile';
    public const DATA_SCOPE = 'mobile_overrides';

    private ?array $types = null;

    public function __construct(
        private PageBuilderConfig $config,
        private UiComponentConfig $uiComponentConfig,
        private array $excludedContentTypes = []
    ) {
    }

    /**
     * @return array<string, array{form: string, fields: string[]}> by content type name
     */
    public function getContentTypes(): array
    {
        if ($this->types !== null) {
            return $this->types;
        }

        $this->types = [];
        $all = $this->config->getContentTypes();
        $excluded = array_filter($this->excludedContentTypes);
        foreach ($all as $name => $type) {
            $fields = in_array($name, $excluded, true) ? null : $this->getFields($type);
            if ($fields) {
                $this->types[$name] = ['form' => $type['form'], 'fields' => $fields];
            }
        }

        return $this->types;
    }

    /**
     * @return string[]
     */
    public function getFormFields(string $formName): array
    {
        foreach ($this->getContentTypes() as $type) {
            if ($type['form'] === $formName) {
                return $type['fields'];
            }
        }

        return [];
    }

    private function getFields(array $type): ?array
    {
        $mobileForm = $type['breakpoints'][self::VIEWPORT]['form'] ?? null;
        if (empty($type['form']) || !$mobileForm) {
            return null;
        }

        foreach ($type['appearances'] ?? [] as $appearance) {
            if (!empty($appearance['breakpoints']) || !empty($appearance['form'])) {
                return null;
            }
        }

        // getFields() nests dotted data scopes: they can't be told from array defaults
        $mobile = array_keys($this->uiComponentConfig->getFields($mobileForm, self::VIEWPORT));
        $desktop = array_keys($this->uiComponentConfig->getFields($type['form']));
        if (!$mobile || array_diff($mobile, $desktop)) {
            return null;
        }

        return $mobile;
    }
}
