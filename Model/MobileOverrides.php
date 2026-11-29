<?php

namespace Melios\PageBuilder\Model;

use Magento\Framework\Cache\FrontendInterface;
use Magento\Framework\Config\DataInterfaceFactory;
use Magento\Framework\Locale\ResolverInterface;
use Magento\Framework\Serialize\SerializerInterface;
use Magento\PageBuilder\Model\Config as PageBuilderConfig;
use Magento\PageBuilder\Model\Stage\Config\UiComponentConfig;
use Magento\PageBuilder\Model\WidgetInitializerConfig;

/**
 * Values of other devices (stage viewports: mobile, and any added in view.xml) edited in the desktop form,
 * for every content type with a form per device (or per appearance and device). Excluded ones (di.xml) and ones whose config doesn't fit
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
    private const CACHE_ID = 'melios_pagebuilder_viewport_overrides';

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
        private FrontendInterface $cache,
        private SerializerInterface $serializer,
        private ResolverInterface $localeResolver,
        private array $excludedContentTypes = []
    ) {
    }

    /**
     * @return array<string, array{appearances: array<string, array<string, string[]>>,
     *     forms: array<string, array{devices: array<string, string[]>, shown: array<string, string[]>,
     *     adopt: array<string, array<string, array>>}>}> by content type name.
     *     appearances: fields by viewport, per appearance (empty when its form is the same on every device);
     *     forms: by desktop form; devices: fields by viewport, in viewport order; shown: viewports by field;
     *     adopt: settings by viewport and field
     */
    public function getContentTypes(): array
    {
        if ($this->types !== null) {
            return $this->types;
        }

        $cacheId = self::CACHE_ID . '_' . $this->localeResolver->getLocale();
        $cached = $this->cache->load($cacheId);
        if ($cached !== false) {
            return $this->types = $this->serializer->unserialize($cached);
        }

        $this->types = $this->build();
        $this->cache->save($this->serializer->serialize($this->types), $cacheId);

        return $this->types;
    }

    private function build(): array
    {
        $types = [];
        $excluded = array_filter($this->excludedContentTypes);
        foreach ($this->config->getContentTypes() as $name => $type) {
            $forms = in_array($name, $excluded, true) ? null : $this->getAppearanceForms($type);
            if ($forms === null) {
                continue;
            }

            // Every appearance must fit, or the content type keeps Magento's forms
            $result = ['appearances' => [], 'forms' => []];
            foreach ($forms as $appearance => [$form, $deviceForms]) {
                if (!$deviceForms) {
                    $result['appearances'][$appearance] = [];
                    continue;
                }
                if (isset($result['forms'][$form])) {
                    $result['appearances'][$appearance] = $result['forms'][$form]['devices'];
                    continue;
                }

                $devices = $this->getDeviceFields($form, $deviceForms);
                $adopt = $devices ? $this->getAdopted($form, $deviceForms) : null;
                if (!$devices || $adopt === null) {
                    continue 2;
                }
                $result['appearances'][$appearance] = $devices;
                $result['forms'][$form] = [
                    'devices' => $devices,
                    'shown' => $this->getShownFields($form, $deviceForms),
                    'adopt' => $adopt,
                ];
            }

            if ($result['forms']) {
                $types[$name] = $result;
            }
        }

        return $types;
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
            if (isset($type['forms'][$formName])) {
                return $type['forms'][$formName];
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

    /**
     * Like edit.js getFormNamespace(): the desktop form and the device forms of each appearance.
     * Null when a desktop form has different device forms in two appearances.
     *
     * @return array<string, array{0: string, 1: array<string, string>}>|null by appearance
     */
    private function getAppearanceForms(array $type): ?array
    {
        if (empty($type['form'])) {
            return null;
        }

        $result = [];
        $byForm = [];
        foreach ($type['appearances'] ?? [] as $name => $appearance) {
            $form = $appearance['form'] ?? $type['form'];
            $deviceForms = [];
            foreach (array_keys($this->getDevices()) as $viewport) {
                $deviceForm = $appearance['breakpoints'][$viewport]['form']
                    ?? (empty($appearance['form']) ? $type['breakpoints'][$viewport]['form'] ?? null : null);
                if ($deviceForm) {
                    $deviceForms[$viewport] = $deviceForm;
                }
            }

            if (isset($byForm[$form]) && $byForm[$form] !== $deviceForms) {
                return null;
            }
            $byForm[$form] = $deviceForms;
            $result[$name] = [$form, $deviceForms];
        }

        return $result ?: null;
    }

    /**
     * @param array<string, string> $deviceForms by viewport
     */
    private function getDeviceFields(string $form, array $deviceForms): ?array
    {
        // getFields() nests dotted data scopes: they can't be told from array defaults
        $desktop = array_keys($this->uiComponentConfig->getFields($form));
        $result = [];
        foreach ($deviceForms as $viewport => $deviceForm) {
            // Every device form must fit, or the content type keeps Magento's forms
            $fields = array_keys($this->uiComponentConfig->getFields($deviceForm, $viewport));
            if (!$fields || array_diff($fields, $desktop)) {
                return null;
            }
            $result[$viewport] = $fields;
        }

        return $result ?: null;
    }

    /**
     * Settings the device forms change, by viewport and field; null when a change can't be carried over
     *
     * @param array<string, string> $deviceForms by viewport
     */
    private function getAdopted(string $form, array $deviceForms): ?array
    {
        $desktop = $this->getNodes($form);
        $result = [];
        foreach ($deviceForms as $viewport => $deviceForm) {
            $device = $this->getNodes($deviceForm);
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
    private function getShownFields(string $form, array $deviceForms): array
    {
        $desktop = $this->getFields($form);
        $result = [];
        foreach ($deviceForms as $viewport => $deviceForm) {
            $device = $this->getFields($deviceForm);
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
