<?php

namespace Melios\PageBuilder\Block\Adminhtml;

use Magento\Backend\Block\Template;
use Magento\Directory\Helper\Data as DirectoryHelper;
use Magento\Framework\AuthorizationInterface;
use Magento\Framework\Json\Helper\Data as JsonHelper;
use Magento\Framework\Serialize\Serializer\Json;
use Magento\Store\Model\StoreManagerInterface;

class ImageEditor extends Template
{
    public function __construct(
        Template\Context $context,
        private AuthorizationInterface $authorization,
        private StoreManagerInterface $storeManager,
        private Json $json,
        array $data = [],
        ?JsonHelper $jsonHelper = null,
        ?DirectoryHelper $directoryHelper = null
    ) {
        parent::__construct($context, $data, $jsonHelper, $directoryHelper);
    }

    public function getConfigJson(): string
    {
        $selectors = [
            'modalSelector' => '.melios-image-editor-modal',
            'modalWindowSelector' => '.melios-image-editor',
        ];

        return $this->json->serialize([
            'modal' => [
                'type' => 'slide',
                'buttons' => [],
                'modalClass' => 'melios-image-editor',
                'title' => __('Image Editor'),
            ],
            'components' => [
                'meliosImageEditor' => $selectors + [
                    'component' => 'Melios_PageBuilder/js/image-editor/image-editor',
                    'imageDetailsUrl' => $this->getData('imageDetailsUrl'),
                ],
                'meliosImageEditorActions' => $selectors + [
                    'component' => 'Melios_PageBuilder/js/image-editor/image-editor-actions',
                    'mediaGalleryImageDetailsName' => 'mediaGalleryImageDetails',
                    'editorImageName' => 'meliosImageEditor',
                    'onInsertUrl' => $this->getUrl('media_gallery/image/oninsert'),
                    'storeId' => $this->storeManager->getStore()->getId(),
                    'actionsList' => $this->getActions(),
                ],
            ],
        ]);
    }

    private function getActions(): array
    {
        $actions = [
            [
                'title' => __('Cancel'),
                'handler' => 'meliosCancel',
                'name' => 'cancel',
                'classes' => 'action-default scalable cancel action-quaternary'
            ]
        ];

        if ($this->authorization->isAllowed('Magento_MediaGalleryUiApi::edit_assets')) {
            $actions[] = [
                'title' => __('Save As...'),
                'handler' => 'meliosSaveImageAs',
                'name' => 'save_as',
                'classes' => 'action-default scalable save'
            ];
            $actions[] = [
                'title' => __('Save'),
                'handler' => 'meliosSaveImage',
                'name' => 'save',
                'classes' => 'scalable save action-primary'
            ];
        }

        return $actions;
    }
}
