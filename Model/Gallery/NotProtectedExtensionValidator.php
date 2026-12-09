<?php

namespace Melios\PageBuilder\Model\Gallery;

use Magento\MediaStorage\Model\File\Validator\NotProtectedExtension;

class NotProtectedExtensionValidator extends NotProtectedExtension
{
    public function getProtectedFileExtensions($store = null)
    {
        $result = parent::getProtectedFileExtensions($store);

        if (isset($result['svg'])) {
            unset($result['svg']);
        }
        else if (in_array('svg', $result)) {
            $result = array_diff($result, ['svg']);
        }

        return $result;
    }
}
