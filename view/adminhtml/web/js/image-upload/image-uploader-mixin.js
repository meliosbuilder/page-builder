define([
    'jquery',
    'knockout',
    'uiRegistry',
    'mage/translate'
], function ($, ko, uiRegistry, $t) {
    'use strict';

    var extensions = [
        'avif',
        'svg',
        'webp',
    ];

    function isFileNamed(file, name) {
        try {
            return decodeURIComponent(new URL(file.url, window.location.href).pathname).endsWith('/' + name);
        } catch (e) {
            return false;
        }
    }

    function isEditable(url) {
        return !!url && !/\.svg(\?|$)/i.test(url);
    }

    function isImage(type) {
        return type.startsWith('image/');
    }

    /**
     * Browsers copy images as png, that is much bigger than the original jpg or webp and may exceed the upload limit.
     * Html of the copied image has its url: get the original file if it's from the media folder of this store.
     */
    async function getOriginalFile(html) {
        try {
            var src = new DOMParser().parseFromString(html, 'text/html').images[0]?.src,
                response, blob;

            // Image picker is used in Page Builder forms only, config is loaded there
            if (!src?.startsWith(require('Magento_PageBuilder/js/config').getConfig('media_url'))) {
                return;
            }

            response = await fetch(src);
            blob = await response.blob();

            if (response.ok && isImage(blob.type)) {
                return new File([blob], decodeURIComponent(new URL(src).pathname).split('/').pop(), {
                    type: blob.type
                });
            }
        } catch (e) {
            // use png from the clipboard
        }
    }

    // Ctrl+V in the focused picker. Window: before the document listeners, that paste into the stage.
    window.addEventListener('paste', e => {
        var picker = document.activeElement?.closest('.mls-image-picker'),
            file = [...e.clipboardData?.files || []].find(({ type }) => isImage(type));

        if (!picker || $('.melios-image-editor._show').length) {
            return;
        }

        if (ko.dataFor(picker)?.mlsPasteImage(picker, file, e.clipboardData.getData('text/html'))) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }, true);

    return function (target) {
        return target.extend({
            defaults: {
                mlsMenuOpened: false,
                mlsFileInfo: null,
                mlsPreviewVersion: 0,
                mlsStyles: {},
                mlsTemplates: []
            },

            initialize: function () {
                this._super();

                $(document).on(`melios:image-editor:overwrite-after.${this.uid}`, (e, data) => {
                    if (isFileNamed(this.value()?.[0], data.fileName)) {
                        this.mlsPreviewVersion(Date.now());
                    }
                });

                if (!this.allowedExtensions?.includes) {
                    return;
                }

                extensions.forEach(extension => {
                    if (!this.allowedExtensions.includes(extension)) {
                        this.allowedExtensions += ' ' + extension;
                    }
                });
            },

            destroy: function () {
                $(document).off(`.${this.uid}`);

                return this._super.apply(this, arguments);
            },

            initObservable: function () {
                this._super();
                this.observe('mlsMenuOpened mlsFileInfo mlsPreviewVersion');

                return this;
            },

            getFilePreview: function (file) {
                var url = this._super(file),
                    version = this.mlsPreviewVersion();

                return url && version ? url + (url.includes('?') ? '&' : '?') + 'mls=' + version : url;
            },

            onPreviewLoad: function (file, event) {
                var img = event.currentTarget;

                this._super(file, event);

                if (img.complete && img.closest('.mls-image-picker')) {
                    this.mlsUpdateFileInfo(file, img);
                }
            },

            mlsUpdateFileInfo: async function (file, img) {
                var src = img.src,
                    width = img.naturalWidth,
                    height = img.naturalHeight,
                    response = await fetch(src).catch(() => null),
                    blob = response?.ok ? await response.blob().catch(() => null) : null;

                if (img.src !== src || this.value()[0] !== file) {
                    return;
                }

                file.size = blob?.size || file.size;
                this.mlsFileInfo({ file, width, height, size: file.size });
            },

            mlsGetFileName: function (file) {
                return file.file?.split('/').pop() || file.name;
            },

            mlsGetFileMeta: function (file) {
                var info = this.mlsFileInfo(),
                    { width, height, size } = info?.file === file ?
                        info :
                        { width: file.previewWidth, height: file.previewHeight, size: file.size };

                return [
                    width && `${width}×${height}`,
                    size && this.formatSize(size)
                ].filter(Boolean);
            },

            /**
             * Media gallery triggers "change" right after closing the dialog,
             * before the insert request returns the image url. Ignore it,
             * otherwise an empty file is added (broken preview, /media/undefined request).
             */
            addFileFromMediaGallery: function (imageUploader, e) {
                var result;

                if (!$(e.target).val()) {
                    return;
                }

                result = this._super(imageUploader, e);
                // Next gallery pick must not re-add this file on the early "change"
                $(e.target).val('');

                return result;
            },

            /**
             * Image picker (Melios_PageBuilder/form/element/uploader/image-picker)
             */
            mlsGetTitle: function () {
                var file = this.value()[0],
                    lines = [];

                if (file) {
                    lines.push([this.mlsGetFileName(file), ...this.mlsGetFileMeta(file)].filter(Boolean).join(', '));
                }
                if (this.maxFileSize) {
                    lines.push($t('Maximum file size') + ': ' + this.formatSize(this.maxFileSize));
                }
                if (this.allowedExtensions) {
                    lines.push($t('Allowed file types') + ': ' + this.getAllowedFileExtensionsInCommaDelimitedFormat());
                }

                return lines.join('\n');
            },

            mlsToggleMenu: function () {
                this.mlsMenuOpened(!this.mlsMenuOpened());
            },

            mlsCloseMenu: function () {
                this.mlsMenuOpened(false);

                return true;
            },

            // Clicked item gets hidden: keep the focus in the picker, so Ctrl+V pastes into it
            mlsOnMenuClick: function (component, event) {
                $(event.currentTarget).siblings('.mls-image-picker-trigger').trigger('focus');
                this.mlsCloseMenu();
            },

            mlsOnFocusout: function (component, event) {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                    this.mlsCloseMenu();
                }
            },

            mlsOnKeydown: function (component, event) {
                if (event.key !== 'Escape' || !this.mlsMenuOpened()) {
                    return true;
                }

                // Close the menu only, not the whole form
                event.stopPropagation();
                this.mlsCloseMenu();
            },

            mlsUpload: function (component, event) {
                // Core binds uppy "browse" to the first button (2.4.7+), older versions use label[for=input]
                $(event.currentTarget).closest('.mls-image-picker')
                    .find('.file-uploader-area .file-uploader-button').first().trigger('click');
            },

            mlsSelectFromGallery: function () {
                $('#' + this.mediaGalleryUid).trigger('click');
            },

            /**
             * @returns {Boolean} false if there is nothing to paste
             */
            mlsPasteImage: function (picker, file, html) {
                // Uppy input or legacy file input
                var input = $(picker).find('.file-uploader-area input[type="file"]').last()[0];

                if (this.disabled() || !input || !file) {
                    return false;
                }

                this.mlsCloseMenu();

                getOriginalFile(html).then(original => {
                    var data = new DataTransfer();

                    data.items.add(original || file);
                    input.files = data.files;
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                });

                return true;
            },

            mlsCanEdit: function () {
                return isEditable(this.value()[0]?.url);
            },

            mlsEditImage: function (component, event) {
                this.mlsOpenEditor(event.currentTarget, this.value()[0].url);
            },

            mlsGetDesktopUrl: function () {
                if (this.index !== 'mobile_image') {
                    return;
                }

                return ['image', 'background_image']
                    .map(index => uiRegistry.get(`${this.parentName}.${index}`)?.value?.()?.[0]?.url)
                    .find(Boolean);
            },

            mlsCanEditDesktopCopy: function () {
                return this.mlsMenuOpened() && !this.hasData() && isEditable(this.mlsGetDesktopUrl());
            },

            mlsEditDesktopCopy: function (component, event) {
                this.mlsOpenEditor(event.currentTarget, this.mlsGetDesktopUrl(), true);
            },

            mlsOpenEditor: function (element, url, saveAsNew = false) {
                var root = $(element).closest('.mls-image-picker'),
                    pathname = new URL(url, window.location.href).pathname,
                    path = pathname.includes('/.renditions/')
                        ? pathname.split('/.renditions/').at(-1)
                        : pathname.split('/media/').at(-1);

                if (saveAsNew) {
                    path = path.replace(/(\.[^./]+)?$/, '_mobile$1');
                }

                this.mlsCloseMenu();

                require(['Melios_PageBuilder/js/image-editor/load-editor'], loadEditor => {
                    loadEditor().then(editor => {
                        // Saved image goes through this field's uploader (uppy input or legacy file input)
                        editor
                            .setInputField(root.find('.file-uploader-area input[type="file"]').last())
                            .setGalleryModel(false)
                            .showImageEditorByData({
                                image_url: url,
                                path: decodeURIComponent(path),
                                save_as_new: saveAsNew,
                            });
                    });
                });
            }
        });
    };
});
