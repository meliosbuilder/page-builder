define([
    'jquery',
    'mage/translate',
    'mage/utils/wrapper',
    'Melios_PageBuilder/js/image-editor/uppy-mixin'
], function ($, $t, wrapper, uppyMixin) {
    'use strict';

    var uploadData = false;

    $(document).on('melios:image-editor:upload-before', (e, data) => {
        uploadData = data;
        setTimeout(() => {
            uploadData = false;
        }, 150);
    });

    return function (target) {
        uppyMixin();

        return target.extend({
            defaults: {
                meliosImageEditorName: 'meliosImageEditor',
                modules: {
                    meliosImageEditor: '${ $.meliosImageEditorName }',
                },
            },

            // Use proper folder if editor is used to save the image
            getTargetFolder: function () {
                var folder = this._super(),
                    editor = this.meliosImageEditor();

                if (folder === '/' && editor?.isActive()) {
                    folder = editor.getFolderPath();
                }

                return folder;
            },

            // Used in Magento < 2.4.7 where Uppy is not used
            initializeFileUpload: function () {
                this._super();

                var input = $(this.imageUploadInputSelector),
                    fileupload = input.data('blueimpFileupload');

                if (!fileupload) {
                    return;
                }

                fileupload.options.formData = wrapper.wrap(
                    fileupload.options.formData,
                    function (o, form) {
                        return o(form).concat(uploadData ? [{
                            name: 'melios_allow_overwrite',
                            value: +!uploadData.isNewImage
                        }] : []);
                    }
                );

                input.off('.meliosImageEditor')
                    .on('fileuploaddone.meliosImageEditor', (e, data) => {
                        $(document).trigger('melios:uppy:upload-success', [
                            data.files[0],
                            {
                                body: data.jqXHR.responseJSON
                            }
                        ]);
                    })
                    .on('fileuploadfail.meliosImageEditor', (e, data) => {
                        var status = data.jqXHR?.status;

                        this.hideLoader();
                        $(document).trigger('melios:uppy:upload-error');
                        require(['Melios_PageBuilder/js/utils/toast'], toast => {
                            toast.error($t('Unable to upload the file.') + (status ? ` (${status})` : ''));
                        });
                    });
            },
        });
    };
});
