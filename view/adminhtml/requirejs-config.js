var config = {
    map: {
        '*': {
            'htmlhint': 'Melios_PageBuilder/js/lib/htmlhint',
            '@floating-ui/core': 'Melios_PageBuilder/js/lib/floating-ui/core',
            '@floating-ui/dom': 'Melios_PageBuilder/js/lib/floating-ui/dom',
            // UPNG calls require('pako') and needs only deflate
            'pako': 'Melios_PageBuilder/js/lib/pako_deflate.min',
        },
    },
    shim: {
        'Melios_PageBuilder/js/lib/upng': {
            deps: ['pako'],
            exports: 'UPNG',
        },
    },
    config: {
        mixins: {
            'Magento_MediaGalleryUi/js/grid/columns/image/actions': {
                'Melios_PageBuilder/js/image-editor/media-gallery-image-actions-mixin': true,
            },
            'Magento_MediaGalleryUi/js/image-uploader': {
                'Melios_PageBuilder/js/image-editor/media-gallery-image-uploader-mixin': true,
            },
            'Magento_PageBuilder/js/content-type/preview': {
                'Melios_PageBuilder/js/image-editor/content-type-preview-mixin': true,
                'Melios_PageBuilder/js/mobile-overrides/preview-mixin': true,
            },

            // Hide/Show: per-breakpoint visibility dropdown on the eye icon
            'Magento_PageBuilder/js/content-type-menu/hide-show-option': {
                'Melios_PageBuilder/js/hide-show/hide-show-option-mixin': true,
            },

            'Magento_MediaGalleryUi/js/grid/columns/image/insertImageAction': {
                'Melios_PageBuilder/js/editor/insert-image-mixin': true,
            },

            'Magento_Ui/js/form/element/abstract': {
                'Melios_PageBuilder/js/instant-preview/abstract-element-mixin': true,
                'Melios_PageBuilder/js/mobile-overrides/field-mixin': true,
            },
            'Magento_Ui/js/dynamic-rows/dynamic-rows': {
                'Melios_PageBuilder/js/instant-preview/dynamic-rows-mixin': true,
            },
            'Magento_PageBuilder/js/modal/modal': {
                'Melios_PageBuilder/js/instant-preview/modal-mixin': true,
            },
            'Magento_PageBuilder/js/form/element/visual-select': {
                'Melios_PageBuilder/js/form/element/visual-select-mixin': true,
            },
            'Magento_PageBuilder/js/form/element/margins-and-padding': {
                'Melios_PageBuilder/js/instant-preview/margins-and-padding-mixin': true,
            },
            'Magento_PageBuilder/js/content-type-menu/edit': {
                'Melios_PageBuilder/js/instant-preview/edit-content-mixin': true,
                'Melios_PageBuilder/js/mobile-overrides/edit-mixin': true,
            },
            'Magento_Ui/js/form/element/wysiwyg': {
                'Melios_PageBuilder/js/instant-preview/wysiwyg-mixin': true,
            },

            'Magento_PageBuilder/js/wysiwyg/tinymce': {
                'Melios_PageBuilder/js/wysiwyg/wysiwyg-tinymce-mixin': true,
            },

            'Magento_PageBuilder/js/page-builder': {
                // Spotlight: Hotkeys, focus-trap
                'Melios_PageBuilder/js/spotlight/page-builder-mixin': true,
                // Spotlight: Toggle sidebar panel
                'Melios_PageBuilder/js/spotlight/page-builder-header-mixin': true,
                // Simple Save: Add save button, hide template buttons
                'Melios_PageBuilder/js/simple-save/page-builder-mixin': true,
                // Instant Preview
                'Melios_PageBuilder/js/instant-preview/page-builder-mixin': true,
                // Tree
                'Melios_PageBuilder/js/tree/page-builder-mixin': true,
                'Melios_PageBuilder/js/mixins/page-builder-mixin': true,
            },

            'Magento_PageBuilder/js/form/element/conditions-loader': {
                // Instant Preview: apply conditions tree edits live, reload it on outside changes (undo/redo)
                'Melios_PageBuilder/js/instant-preview/conditions-loader-mixin': true,
            },

            'Magento_PageBuilder/js/form/element/html-code': {
                // Html Editor
                'Melios_PageBuilder/js/editor/html-code-mixin': true,
            },

            'Magento_PageBuilder/js/form/element/wysiwyg': {
                // Open pagebuilder using Alt+0 hotkey
                'Melios_PageBuilder/js/open-pagebuilder/wysiwyg-mixin': true,
            },

            'Magento_PageBuilder/js/uploader': {
                // Apply dimensions when uploading/selecting image without opening the form
                'Melios_PageBuilder/js/image/uploader-mixin': true,
            },

            'mage/adminhtml/wysiwyg/tiny_mce/tinymce5Adapter': {
                // Do not paste raw data from copy-paste buffer
                'Melios_PageBuilder/js/copy-paste/tinymceAdapter-mixin': true,
                // Enable menubar
                'Melios_PageBuilder/js/wysiwyg/tinymceAdapter-mixin': true,
                // Codemirror
                'Melios_PageBuilder/js/editor/tinymceAdapter-mixin': true,
                // Fullscreen
                'Melios_PageBuilder/js/instant-preview/tinymceAdapter-mixin': true,
            },
            'mage/adminhtml/wysiwyg/tiny_mce/tinymceAdapter': {
                // Do not paste raw data from copy-paste buffer
                'Melios_PageBuilder/js/copy-paste/tinymceAdapter-mixin': true,
                // Enable menubar
                'Melios_PageBuilder/js/wysiwyg/tinymceAdapter-mixin': true,
                // Codemirror
                'Melios_PageBuilder/js/editor/tinymceAdapter-mixin': true,
                // Fullscreen
                'Melios_PageBuilder/js/instant-preview/tinymceAdapter-mixin': true,
            },

            'Magento_PageBuilder/js/form/element/image-uploader': {
                // Pasted images: end of upload
                'Melios_PageBuilder/js/copy-paste/image-uploader-mixin': true,
            },
            'Magento_Ui/js/form/element/image-uploader': {
                // Allow modern images upload
                'Melios_PageBuilder/js/image-upload/image-uploader-mixin': true,
                // Image Editor - allow overwrite, target_folder
                'Melios_PageBuilder/js/image-editor/image-uploader-mixin': true,
            },
            'Magento_Backend/js/media-uploader': {
                'Melios_PageBuilder/js/image-upload/media-uploader-mixin': true,
            },

            // Wrap dropppable into RowContentType
            'Magento_PageBuilder/js/drag-drop/matrix': {
                'Melios_PageBuilder/js/make-droppable/matrix-mixin': true,
            },
            'Magento_PageBuilder/js/drag-drop/sortable': {
                'Melios_PageBuilder/js/make-droppable/sortable-mixin': true,
                // Spotlight: drop an element with its preset. Listed last: its receive runs first
                'Melios_PageBuilder/js/spotlight/sortable-mixin': true,
            },

            // Spotlight: presets of Magento elements
            'Melios_PageBuilder/js/spotlight/presets': {
                'Melios_PageBuilder/js/spotlight/presets-mixin': true,
            },

            // Tailwind
            // allow > inside css class: [&>div]:pt-0
            'Magento_Ui/js/lib/validation/validator': {
                'Melios_PageBuilder/js/tailwind/validator-mixin': true,
            },

            // Allow saving css properties as styles (--mls-*)
            'Magento_PageBuilder/js/property/style-property-reader': {
                'Melios_PageBuilder/js/content-type/style-property-reader-mixin': true,
            },
            // Allow "auto" margin (margins and padding field)
            'Magento_PageBuilder/js/converter/style/margins': {
                'Melios_PageBuilder/js/content-type/margins-converter-mixin': true,
            },
            'Magento_PageBuilder/js/utils/string': {
                'Melios_PageBuilder/js/content-type/string-utils-mixin': true,
            },

            'Magento_PageBuilder/js/content-type/column/preview': {
                'Melios_PageBuilder/js/column-sort-order/column-preview-mixin': true,
                // Duplicating one of equal columns keeps them equal
                'Melios_PageBuilder/js/equal-columns/duplicate-mixin': true
            },
            // Removing one of equal columns keeps the rest equal
            'Magento_PageBuilder/js/content-type/column-line/preview': {
                'Melios_PageBuilder/js/equal-columns/remove-mixin': true
            },

            // BUGFIXES
            // Fixed incorrectly added 'no-column-line' class when pagebuilder is slowly rendered
            'Magento_PageBuilder/js/content-type/column-group/preview': {
                'Melios_PageBuilder/js/bugfixes/column-group-preview-mixin': true,
                // Removing one of equal columns keeps the rest equal (old Magento has columns right in the group)
                'Melios_PageBuilder/js/equal-columns/remove-mixin': true
            },
            // Fixed error when min height is empty, but other mobile values are not
            'Magento_PageBuilder/js/converter/style/min-height': {
                'Melios_PageBuilder/js/bugfixes/converter-style-min-height-mixin': true
            },
            // Fixed hidden banner/slide button and overlay on mobile when only some mobile values are set (e.g. min height)
            'Magento_PageBuilder/js/content-type/banner/converter/style/button-visibility': {
                'Melios_PageBuilder/js/bugfixes/converter-style-viewport-inherit-mixin': true
            },
            'Magento_PageBuilder/js/content-type/banner/converter/style/button-opacity': {
                'Melios_PageBuilder/js/bugfixes/converter-style-viewport-inherit-mixin': true
            },
            'Magento_PageBuilder/js/content-type/banner/converter/style/overlay-background-color': {
                'Melios_PageBuilder/js/bugfixes/converter-style-viewport-inherit-mixin': true
            },
            'Magento_PageBuilder/js/content-type/slide/converter/style/button-visibility': {
                'Melios_PageBuilder/js/bugfixes/converter-style-viewport-inherit-mixin': true
            },
            'Magento_PageBuilder/js/content-type/slide/converter/style/button-opacity': {
                'Melios_PageBuilder/js/bugfixes/converter-style-viewport-inherit-mixin': true
            },
            'Magento_PageBuilder/js/content-type/slide/converter/style/overlay-background-color': {
                'Melios_PageBuilder/js/bugfixes/converter-style-viewport-inherit-mixin': true
            },
            // Do not close modal on Escape, if nested pagebuilder is opened
            'Magento_Ui/js/modal/modal': {
                'Melios_PageBuilder/js/bugfixes/modal-mixin': true
            },
        }
    },
    deps: [
        'Melios_PageBuilder/js/copy-paste/paste-guard',
    ]
};
