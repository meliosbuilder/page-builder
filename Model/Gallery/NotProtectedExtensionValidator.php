<?php

namespace Melios\PageBuilder\Model\Gallery;

use Magento\MediaStorage\Model\File\Validator\NotProtectedExtension;

class NotProtectedExtensionValidator extends NotProtectedExtension
{
    public function getProtectedFileExtensions($store = null)
    {
        $result = parent::getProtectedFileExtensions($store);

        $isString = is_string($result);
        if ($isString) {
            $result = explode(',', $result);
        }
        $result = array_map(fn ($ext) => strtolower(trim($ext)), (array) $result);

        if (isset($result['svg'])) {
            unset($result['svg']);
        } elseif (in_array('svg', $result)) {
            $result = array_diff($result, ['svg']);
        }

        return $isString ? implode(',', $result) : $result;
    }
}
