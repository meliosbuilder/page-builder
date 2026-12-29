define([
    'jquery',
    'knockout',
    'underscore',
    'mage/translate',
    'Magento_MediaGalleryUi/js/image/image-actions',
    'Magento_Ui/js/modal/prompt',
    'Magento_Ui/js/modal/confirm',
    'Magento_PageBuilder/js/config'
], function ($, ko, _, $t, ImageActions, prompt, confirm, Config) {
    'use strict';

    var bgWatchers = new WeakMap();

    // Id of a media file as the media gallery encodes it
    function encodeId(path) {
        return btoa(new TextEncoder().encode(path).reduce((data, byte) => data + String.fromCharCode(byte), ''))
            .replace(/\+/g, ':')
            .replace(/\//g, '_')
            .replace(/=/g, '-');
    }

    function isDirectiveOf(src, imageName) {
        var directive = src.match(/\/___directive\/([^/?]+)/)?.[1];

        try {
            return !!directive && atob(
                decodeURIComponent(directive)
                    .replace(/-/g, '+')
                    .replace(/_/g, '/')
                    .replace(/[,~]/g, '=')
            ).includes('/' + imageName);
        } catch (e) {
            return false;
        }
    }

    return ImageActions.extend({
        defaults: {
            template: 'Melios_PageBuilder/image-editor/actions',
            meliosImageEditorName: 'meliosImageEditor',
            editor: null,
            modules: {
                meliosEditor: '${ $.meliosImageEditorName }',
            },
        },

        initialize: function () {
            this._super();
            this.meliosEditor(editor => this.editor(editor));
            // Any close: Cancel, Save, Esc, X
            $(document).on('modalclosed', this.modalSelector, () => this.clearUploadErrors());

            return this;
        },

        initObservable: function () {
            return this._super().observe(['editor']);
        },

        meliosCancel: function () {
            if (!this.meliosEditor().hasChanges()) {
                return this.closeModal();
            }

            confirm({
                content: $t('Discard unsaved changes to this image?'),
                actions: {
                    confirm: () => this.closeModal()
                }
            });
        },

        meliosSaveImageAs: function () {
            var name = this.meliosEditor().getFileName(),
                ext = this.meliosEditor().getFileExt(),
                extWithDot = '.' + ext;

            if (name.toLowerCase().endsWith(extWithDot)) {
                name = name.slice(0, -extWithDot.length);
                name = name.replace(/_copy_.*/, '');
                name += '_copy_' + Math.random().toString(36).slice(2, 7);
            }

            prompt({
                content: $t('Enter file name'),
                value: name,
                actions: {
                    confirm: (val) => {
                        val = val.trim();

                        if (val) {
                            this.meliosSave(val);
                        }
                    }
                }
            });
        },

        actionTitle: function (action) {
            if (action.name === 'save' && this.editor()?.saveExt() === 'webp' && this.editor().fileExt() !== 'webp') {
                return $t('Save as WebP');
            }

            return $t(action.title);
        },

        isActionEnabled: function (action) {
            return !['save', 'save_as'].includes(action.name) || !!this.editor()?.history().length;
        },

        meliosSaveImage: function () {
            this.meliosSave();
        },

        meliosSave: async function (imageName) {
            var editor = this.meliosEditor(),
                isNewImage = !!imageName,
                typedExt, ext, type, blob;

            if (imageName && imageName.includes('.')) {
                var maybeExt = imageName.split('.').at(-1);

                if (['jpg', 'jpeg', 'avif', 'webp', 'svg', 'png', 'gif', 'tiff', 'bmp'].includes(maybeExt)) {
                    typedExt = maybeExt;
                }
            }

            ext = editor.getSaveExt(typedExt || editor.saveExt() || 'webp');
            imageName = imageName || editor.getFileName();
            if (ext !== (isNewImage ? typedExt || ext : editor.fileExt())) {
                imageName = imageName.replace(/\.[^.]+$/, '');
            }
            type = editor.getOutputType(ext);

            if (!imageName.toLowerCase().endsWith('.' + ext)) {
                imageName += '.' + ext;
            }

            // Converted to another format, or opened from a rendition: a new file, the original stays
            isNewImage = isNewImage ||
                imageName !== editor.getFileName() ||
                editor.image().save_as_new ||
                editor.image().image_url.includes('/.renditions/');

            this.clearUploadErrors();
            $('body').trigger('processStart');

            try {
                blob = await editor.getOutputBlob(type);
            } catch (e) {
                console.error(e);
            }

            if (!blob) {
                $('body').trigger('processStop');
                require(['Melios_PageBuilder/js/utils/toast'], toast => {
                    toast.error($t('Unable to save the image.'));
                });

                return;
            }

            this.triggerFileSubmit(blob, imageName, isNewImage);
        },

        triggerFileSubmit: function (blob, imageName, isNewImage) {
            var editor = this.meliosEditor(),
                file = new File([blob], imageName, { type: blob.type }),
                dt = new DataTransfer(),
                input = editor.inputField,
                parent = input?.parentElement,
                index = $(input).index();

            if (editor.saveHandler) {
                this.meliosUpload(file, isNewImage, editor.saveHandler);
                return;
            }

            $(document).trigger('melios:image-editor:upload-before', {
                isNewImage,
                file,
                target_folder: editor.getFolderPath(),
            });

            const onError = () => {
                $(document).off('.meliosImageEditorSave');
                if (this.gallery) {
                    this.gallery.provider().off('meliosSaveImage');
                }
                $('body').trigger('processStop');
            };

            $(document).one('melios:uppy:upload-error.meliosImageEditorSave', (e, f, error) => {
                onError();

                if (this.gallery && error?.isRestriction) {
                    require(['Melios_PageBuilder/js/utils/toast'], toast => {
                        toast.error(editor.messages?.().get().at(-1)?.message || $t('Unable to save the image.'));
                    });
                }
            });
            $(document).one('melios:uppy:upload-success.meliosImageEditorSave', (e, f, response) => {
                var fileName = response?.body?.file || response?.body?.name;

                if (response?.body?.error || !fileName && !response?.body?.success) {
                    if (this.gallery) {
                        require(['Melios_PageBuilder/js/utils/toast'], toast => {
                            toast.error(response?.body?.message || $t('Unable to save the image.'));
                        });
                    }

                    return onError();
                }

                $(document).off('.meliosImageEditorSave');
                this.closeModal();

                if (!fileName) {
                    return;
                }

                this.meliosSaveAfter(isNewImage, fileName, encodeId(editor.getFolderPath() + '/' + fileName)).then(() => {
                    $('body').trigger('processStop');
                });
            });

            if (this.gallery) {
                var selected = this.gallery.getSelected(),
                    provider = this.gallery.provider();

                this.mediaGalleryImageDetails().removeCached(selected.id);
                this.mediaGalleryEditDetails().removeCached(selected.id);

                provider.on('reloaded', () => {
                    provider.off('meliosSaveImage');

                    // New image is always the first one, because
                    // Magento silently changes "Sort by" to newest after upload.
                    // See Magento_MediaGalleryUi/js/image-uploader@openNewestImages
                    if (isNewImage) {
                        require(['Melios_PageBuilder/js/utils/is-in-viewport'], isInViewport => {
                            var el = $('.masonry-image-grid img')[0];

                            if (!isInViewport(el, { sideToCheck: 'top' })) {
                                el.scrollIntoView({
                                    behavior: 'smooth'
                                });
                            }
                        });
                        $('body').trigger('processStop');
                        return this.gallery.select(provider.data.items[0]);
                    }

                    var item = provider.data.items.find(item => item.id == selected.id);

                    if (item) {
                        this.gallery.select(item);
                    }

                    this.meliosSaveAfter(isNewImage, file.name, selected.encoded_id).then(() => {
                        $('body').trigger('processStop');
                    });
                }, 'meliosSaveImage');
            }

            dt.items.add(file);
            input.files = dt.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));

            if (parent && !parent.contains(input)) {
                editor.inputField = parent.children[index];
            }
        },

        /**
         * Without an upload field (setSaveHandler): uploaded with the Image content type uploader,
         * then the handler gets {path, url, isNewImage}. path: of the saved file in the media folder.
         */
        meliosUpload: function (file, isNewImage, handler) {
            var editor = this.meliosEditor(),
                folder = editor.getFolderPath(),
                url = Config.getContentTypeConfig('image')?.additional_data?.uploaderConfig?.uploaderConfig?.url,
                data = new FormData();

            data.append('image', file);
            data.append('param_name', 'image');
            data.append('form_key', window.FORM_KEY);
            data.append('isAjax', 'true');
            data.append('melios_allow_overwrite', +!isNewImage);
            data.append('target_folder', folder);

            $.ajax({
                url,
                type: 'POST',
                data,
                processData: false,
                contentType: false,
                dataType: 'json',
            }).then(body => {
                var fileName = body.file || body.name;

                if (body.error || !fileName) {
                    return $.Deferred().reject(body.error);
                }

                this.closeModal();

                return this.meliosSaveAfter(isNewImage, fileName, encodeId(folder + '/' + fileName)).then(() => {
                    handler({ path: folder + '/' + fileName, url: body.url, isNewImage });
                });
            }).fail(error => {
                require(['Melios_PageBuilder/js/utils/toast'], toast => {
                    toast.error(typeof error === 'string' ? error : $t('Unable to upload the file.'));
                });
            }).always(() => {
                $('body').trigger('processStop');
            });
        },

        meliosSaveAfter: function (isNewImage, imageName, encodedFilename) {
            // trigger '/.renditions/' image rendering without pressing "Add selected"
            return $.ajax({
                url: this.onInsertUrl,
                data: {
                    filename: encodedFilename,
                    store_id: this.storeId,
                    as_is: 0,
                    force_static_path: 1,
                    form_key: window.FORM_KEY,
                },
                showLoader: true,
                complete: () => {
                    if (!isNewImage) {
                        this.reloadStageImagesByName(imageName);
                    }
                }
            });
        },

        reloadStageImagesByName: function (imageName) {
            var re = new RegExp(`(${imageName})(\\?[^)"']*)?`, 'g');

            $(document).trigger('melios:image-editor:overwrite-after', { fileName: imageName });

            $('.pagebuilder-stage').add($('.tox-edit-area__iframe').contents()).find('[src]').filter(function () {
                return this.src?.includes('/' + imageName) || isDirectiveOf(this.src || '', imageName);
            }).each(function () {
                var url = new URL(this.src);

                url.searchParams.set('mls', Math.random());
                this.src = url.toString();
            });

            $('.pagebuilder-stage').find(`[data-background-images*="/${imageName}"]`).each(function () {
                var newBgImage = $(this).css('background-image').replace(re, (match, name, query) => {
                    query = query || '';
                    query = query.replace(/mls=0\.\d+/g, '').replace(/&$/, '').replace(/\?$/, '');

                    return `${name}${query || ''}${query ? '&' : '?'}mls=${Math.random()}`;
                });

                $(this).css('background-image', newBgImage);

                // We just inlined bg style.
                // Need to remove it as soon as user changes the image to another.
                bgWatchers.get(this)?.dispose();
                bgWatchers.set(
                    this,
                    ko.dataFor(this).previewData.background_image.subscribe(_.debounce(v => {
                        if (!newBgImage.includes(v[0].url)) {
                            bgWatchers.get(this)?.dispose();
                            $(this).css('background-image', '');
                        }
                    }, 300))
                );
            });
        },

        // Magento_MediaGalleryUi/js/image-uploader@showUploadErrorMessage adds them with no timeout
        clearUploadErrors: function () {
            $('.melios-image-editor [data-role=messages]').parent().remove();
        },

        closeModal: function () {
            var modalElement = $(this.modalSelector),
                modalWindow = $(this.modalWindowSelector);

            if (!modalWindow.hasClass('_show') || !modalElement.length || _.isUndefined(modalElement.modal)) {
                return;
            }

            modalElement.modal('closeModal');
        }
    });
});
