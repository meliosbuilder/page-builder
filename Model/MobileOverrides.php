<?php

namespace Melios\PageBuilder\Model;

use Magento\Framework\Config\DataInterfaceFactory;
use Magento\PageBuilder\Model\Config as PageBuilderConfig;
use Magento\PageBuilder\Model\Stage\Config\UiComponentConfig;
use Magento\PageBuilder\Model\WidgetInitializerConfig;

/**
 * Values of other devices (stage viewports: mobile, and any added in view.xml) edited in the desktop form,
 * for every content type with a form per device. Excluded ones (di.xml) and ones whose config doesn't fit
 * keep Magento's separate forms.
 *
 * "Shown" fields: hidden in the desktop form, shown by a device form, not a device field (saved with the desktop
 * values, like the container's mobile direction). The desktop form shows them as that device's row.
 *
 * A device form may change a field's label, notice, template and validation: its rows take them ("adopt").
 * Any other change (conditions between fields, options, components, containers, added or removed fields)
 * can't be carried to the desktop form: the content type keeps Magento's forms.
 */
class MobileOverrides
{
    public const DATA_SCOPE = 'viewport_overrides';

    // Differences the rows don't need: what makes a device field, the device hints
    private const IGNORED_KEYS = ['breakpoints', 'default', 'caption', 'placeholder', 'tooltip', 'additionalClasses',
        'sortOrder', 'visible', 'disabled'];
    // Field settings the device rows take from the device form
    private const ADOPTED_KEYS = ['label', 'notice', 'elementTmpl', 'template', 'validation'];
    // Templates UiFormVisualSelect renders the same
    private const VISUAL_SELECT_TEMPLATES = [
        'Magento_PageBuilder/form/element/visual-select',
        'Melios_PageBuilderPro/form/element/visual-select-allow-empty',
    ];

    private ?array $types = null;
    private ?array $devices = null;
    private array $nodes = [];

    public function __construct(
        private PageBuilderConfig $config,
        private UiComponentConfig $uiComponentConfig,
        private WidgetInitializerConfig $widgetInitializerConfig,
        private DataInterfaceFactory $configFactory,
        private array $excludedContentTypes = []
    ) {
    }

    /**
     * @return array<string, array{form: string, devices: array<string, string[]>, shown: array<string, string[]>,
     *     adopt: array<string, array<string, array>>}> by content type name, devices: fields by viewport,
     *     in viewport order; shown: viewports by field; adopt: settings by viewport and field
     */
    public function getContentTypes(): array
    {
        if ($this->types !== null) {
            return $this->types;
        }

        $this->types = [];
        $excluded = array_filter($this->excludedContentTypes);
        foreach ($this->config->getContentTypes() as $name => $type) {
            $devices = in_array($name, $excluded, true) ? null : $this->getDeviceFields($type);
            $adopt = $devices ? $this->getAdopted($type, array_keys($devices)) : null;
            if ($devices && $adopt !== null) {
                $this->types[$name] = [
                    'form' => $type['form'],
                    'devices' => $devices,
                    'shown' => $this->getShownFields($type, array_keys($devices)),
                    'adopt' => $adopt,
                ];
            }
        }

        return $this->types;
    }

    /**
     * @return array<string, string[]> fields by viewport
     */
    public function getFormDevices(string $formName): array
    {
        return $this->getFormType($formName)['devices'] ?? [];
    }

    /**
     * @return array<string, string[]> viewports by field
     */
    public function getFormShown(string $formName): array
    {
        return $this->getFormType($formName)['shown'] ?? [];
    }

    /**
     * @return array<string, array<string, array>> settings by viewport and field
     */
    public function getFormAdopted(string $formName): array
    {
        return $this->getFormType($formName)['adopt'] ?? [];
    }

    private function getFormType(string $formName): ?array
    {
        foreach ($this->getContentTypes() as $type) {
            if ($type['form'] === $formName) {
                return $type;
            }
        }

        return null;
    }

    /**
     * Stage viewports other than the default one
     *
     * @return array<string, string> labels by viewport
     */
    public function getDevices(): array
    {
        if ($this->devices === null) {
            $this->devices = [];
            foreach ($this->widgetInitializerConfig->getBreakpoints() ?: [] as $name => $breakpoint) {
                if (!empty($breakpoint['stage']) && empty($breakpoint['default'])) {
                    $this->devices[$name] = (string) ($breakpoint['label'] ?? $name);
                }
            }
        }

        return $this->devices;
    }

    private function getDeviceFields(array $type): ?array
    {
        if (empty($type['form'])) {
            return null;
        }

        foreach ($type['appearances'] ?? [] as $appearance) {
            if (!empty($appearance['breakpoints']) || !empty($appearance['form'])) {
                return null;
            }
        }

        // getFields() nests dotted data scopes: they can't be told from array defaults
        $desktop = array_keys($this->uiComponentConfig->getFields($type['form']));
        $result = [];
        foreach (array_keys($this->getDevices()) as $viewport) {
            $form = $type['breakpoints'][$viewport]['form'] ?? null;
            if (!$form) {
                continue;
            }

            // Every device form must fit, or the content type keeps Magento's forms
            $fields = array_keys($this->uiComponentConfig->getFields($form, $viewport));
            if (!$fields || array_diff($fields, $desktop)) {
                return null;
            }
            $result[$viewport] = $fields;
        }

        return $result ?: null;
    }

    /**
     * Settings the device forms change, by viewport and field; null when a change can't be carried over
     */
    private function getAdopted(array $type, array $viewports): ?array
    {
        $desktop = $this->getNodes($type['form']);
        $result = [];
        foreach ($viewports as $viewport) {
            $device = $this->getNodes($type['breakpoints'][$viewport]['form']);
            if (array_diff_key($device, $desktop) || array_diff_key($desktop, $device)) {
                return null;
            }

            foreach ($device as $path => $node) {
                $before = $desktop[$path]['config'];
                $after = $node['config'];
                foreach (array_keys($before + $after) as $key) {
                    if (in_array($key, self::IGNORED_KEYS, true) || ($before[$key] ?? null) == ($after[$key] ?? null)) {
                        continue;
                    }
                    if (!$node['field'] || !in_array($key, self::ADOPTED_KEYS, true)) {
                        return null;
                    }
                    if ($key === 'elementTmpl' && in_array($before[$key] ?? '', self::VISUAL_SELECT_TEMPLATES, true)
                        && in_array($after[$key] ?? '', self::VISUAL_SELECT_TEMPLATES, true)
                    ) {
                        continue;
                    }
                    $result[$viewport][$node['scope']][$key] = $after[$key] ?? null;
                }

                // Containers show what the desktop form shows: a device can't bring back a hidden fieldset
                if (!$node['field'] && ($before['visible'] ?? true) != ($after['visible'] ?? true)) {
                    return null;
                }
            }
        }

        return $result;
    }

    /**
     * @return array<string, string[]> viewports by field
     */
    private function getShownFields(array $type, array $viewports): array
    {
        $desktop = $this->getFields($type['form']);
        $result = [];
        foreach ($viewports as $viewport) {
            $device = $this->getFields($type['breakpoints'][$viewport]['form']);
            foreach ($device as $field => $config) {
                if (isset($desktop[$field]) && $this->isHidden($desktop[$field])
                    && filter_var($config['visible'] ?? true, FILTER_VALIDATE_BOOLEAN)
                    && empty($config['breakpoints'][$viewport])
                ) {
                    $result[$field][] = $viewport;
                }
            }
        }

        return $result;
    }

    // Hidden for good: not shown by another field (imports: {visible: ...})
    private function isHidden(array $config): bool
    {
        return isset($config['visible'])
            && !filter_var($config['visible'], FILTER_VALIDATE_BOOLEAN)
            && !isset($config['imports']['visible'])
            && !isset($config['links']['visible']);
    }

    /**
     * @return array<string, array> field configs by data scope
     */
    private function getFields(string $form): array
    {
        $result = [];
        foreach ($this->getNodes($form) as $node) {
            if ($node['field']) {
                $result[$node['scope']] = $node['config'];
            }
        }

        return $result;
    }

    /**
     * Form components by path, without the form itself and its data sources (named after the form)
     *
     * @return array<string, array{config: array, field: bool, scope: string}>
     */
    private function getNodes(string $form): array
    {
        if (isset($this->nodes[$form])) {
            return $this->nodes[$form];
        }

        $result = [];
        $walk = function (array $node, string $path, string $name) use (&$walk, &$result) {
            $config = $node['arguments']['data']['config'] ?? [];
            $field = isset($config['formElement']);
            $result[$path] = ['config' => $config, 'field' => $field, 'scope' => $config['dataScope'] ?? $name];
            // Like UiComponentConfig: records of dynamic rows aren't the form's fields
            if (($config['componentType'] ?? '') === 'dynamicRows') {
                return;
            }
            foreach ($node['children'] ?? [] as $key => $child) {
                if (is_array($child)) {
                    $walk($child, $path . '/' . $key, (string) $key);
                }
            }
        };
        $root = $this->configFactory->create(['componentName' => $form])->get($form) ?: [];
        foreach ($root['children'] ?? [] as $key => $child) {
            if (is_array($child) && !str_ends_with((string) $key, '_data_source')) {
                $walk($child, (string) $key, (string) $key);
            }
        }

        return $this->nodes[$form] = $result;
    }
}
