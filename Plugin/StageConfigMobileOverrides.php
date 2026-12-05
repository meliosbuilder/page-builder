<?php

namespace Melios\PageBuilder\Plugin;

use Magento\PageBuilder\Model\Stage\Config;
use Melios\PageBuilder\Model\MobileOverrides;

/**
 * Tells the stage which content types edit other devices' values in the desktop form: fields by viewport, per appearance
 */
class StageConfigMobileOverrides
{
    public function __construct(
        private MobileOverrides $mobileOverrides
    ) {
    }

    public function afterGetConfig(Config $subject, $result)
    {
        foreach ($this->mobileOverrides->getContentTypes() as $name => $type) {
            if (isset($result['content_types'][$name])) {
                $result['content_types'][$name]['viewport_overrides'] = $type['appearances'];
            }
        }

        return $result;
    }
}
