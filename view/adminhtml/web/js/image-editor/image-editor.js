define([
    'jquery',
    'knockout',
    'underscore',
    'mage/translate',
    'uiRegistry',
    'Magento_MediaGalleryUi/js/image/image-details',
    'Melios_PageBuilder/js/utils/can-use-hotkeys',
    'Melios_PageBuilder/js/utils/scrub'
], function ($, ko, _, $t, uiRegistry, ImageDetails, canUseHotkeys, scrub) {
    'use strict';

    var isMac = /Mac|iP(hone|ad)/.test(navigator.platform),
        ratios = [
            { key: 'free', label: $t('Freeform') },
            { key: 'original', label: $t('Original') },
            { key: 'square', label: $t('Square'), value: 1 },
            { key: '3:2', value: 3 / 2 },
            { key: '4:3', value: 4 / 3 },
            { key: '16:9', value: 16 / 9 }
        ];

    function historyStep(e) {
        var key;

        if (!(e.metaKey || e.ctrlKey) || e.altKey || !e.key) {
            return;
        }

        key = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : (e.code || '').replace('Key', '').toLowerCase();

        if (key === 'z') {
            return e.shiftKey ? 'redo' : 'undo';
        }

        if (key === 'y' && !isMac && !e.shiftKey) {
            return 'redo';
        }
    }

    function drawCanvas(width, height, draw) {
        var canvas = document.createElement('canvas');

        canvas.width = width;
        canvas.height = height;
        draw(canvas.getContext('2d'));

        return canvas;
    }

    function toBlob(canvas, type, quality) {
        return new Promise(resolve => canvas.toBlob(resolve, type, quality));
    }

    function formatBytes(bytes) {
        return bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
    }

    return ImageDetails.extend({
        defaults: {
            template: 'Melios_PageBuilder/image-editor/panel',
            aiTemplate: 'Melios_PageBuilder/image-editor/ai',
            aiUpsell: true,
            target: '#melios-image-editor-canvas',
            undoTitle: $t('Undo') + (isMac ? ' (⌘Z)' : ' (Ctrl+Z)'),
            redoTitle: $t('Redo') + (isMac ? ' (⇧⌘Z)' : ' (Ctrl+Y)'),
            history: [],
            historyIndex: 0,
            section: 'crop',
            ratio: 'free',
            portrait: false,
            straighten: 0,
            zoom: 1,
            cropChanged: false,
            naturalWidth: 0,
            naturalHeight: 0,
            resizeMode: 'scale',
            resizeWidth: 0,
            resizeHeight: 0,
            resizeLocked: true,
            outputSize: null,
        },

        initObservable: function () {
            this._super()
                .observe([
                    'imageWidth',
                    'imageHeight',
                    'history',
                    'historyIndex',
                    'section',
                    'ratio',
                    'portrait',
                    'straighten',
                    'zoom',
                    'cropChanged',
                    'naturalWidth',
                    'naturalHeight',
                    'resizeMode',
                    'resizeWidth',
                    'resizeHeight',
                    'resizeLocked',
                    'outputSize'
                ]);

            this.canUndo = ko.pureComputed(() => this.historyIndex() > 0);
            this.canRedo = ko.pureComputed(() => this.historyIndex() < this.history().length - 1);
            this.outputSizeLabel = ko.pureComputed(() => this.outputSize() ? formatBytes(this.outputSize()) : '…');
            ko.pureComputed(() => this.history()[this.historyIndex()]).subscribe(this.updateOutputSize, this);

            this.ratioOptions = ko.pureComputed(() => ratios.map(ratio => {
                var value = this.ratioValue(ratio),
                    icon = !value ? [16, 16] : value > 1 ? [18, 18 / value] : [18 * value, 18];

                return {
                    key: ratio.key,
                    label: ratio.label || (this.portrait() ? ratio.key.split(':').reverse().join(':') : ratio.key),
                    free: !value,
                    iconStyle: { width: icon[0] + 'px', height: icon[1] + 'px' }
                };
            }));
            this.aspectRatio = ko.pureComputed(() => this.ratioValue(_.findWhere(ratios, { key: this.ratio() })));
            this.aspectRatio.subscribe(value => {
                this.getCropper().then(cropper => cropper.setAspectRatio(value));
            });

            this.straightenLabel = ko.pureComputed(() => +this.straighten() + '°');
            this.zoomLevel = ko.pureComputed({
                read: () => Math.log2(this.zoom()),
                write: value => this.zoom(Math.abs(value) < 0.1 ? 1 : 2 ** +value)
            });
            this.zoomLabel = ko.pureComputed(() => Math.round(this.zoom() * 100) + '%');
            this.section.subscribe(this.syncCropBox, this);
            this.straighten.subscribe(this.updateView, this);
            this.zoom.subscribe(this.updateView, this);

            this.resizeWidthField = this.resizeField('resizeWidth', 'resizeHeight', () => {
                return this.imageHeight() / this.imageWidth();
            });
            this.resizeHeightField = this.resizeField('resizeHeight', 'resizeWidth', () => {
                return this.imageWidth() / this.imageHeight();
            });
            this.canResize = ko.pureComputed(() => {
                var width = this.resizeWidth(),
                    height = this.resizeHeight();

                return Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 &&
                    (width !== this.imageWidth() || height !== this.imageHeight());
            });

            $(document).on('ready', this.target, async () => {
                var cropper = await this.getCropper(),
                    image = cropper.getImageData();

                this.naturalWidth(image.naturalWidth);
                this.naturalHeight(image.naturalHeight);
                this.imageWidth(image.naturalWidth);
                this.imageHeight(image.naturalHeight);
                this.fitRatio = cropper.getCanvasData().width / image.naturalWidth;
                this.updateView();
                cropper.setAspectRatio(this.aspectRatio());
                this.seedResize();
                this.syncCropBox();
            });
            $(document).on('crop', this.target, async () => {
                var cropper = await this.getCropper(),
                    image = cropper.getImageData(),
                    data = cropper.getData(true),
                    width = data.width || image.naturalWidth,
                    height = data.height || image.naturalHeight;

                this.imageWidth(width);
                this.imageHeight(height);
                this.cropChanged(!!(data.x || data.y || data.rotate) ||
                    width !== image.naturalWidth ||
                    height !== image.naturalHeight);
            });

            $(document).on('keydown', (e) => {
                var step = historyStep(e),
                    modal;

                if (!this.isActive() || !canUseHotkeys(e, step && '[type="range"]')) {
                    return;
                }

                modal = $('.modals-wrapper > ._show').sort((a, b) => {
                    return b.style.zIndex - a.style.zIndex;
                })[0];

                if (!$(modal).hasClass('melios-image-editor')) {
                    return;
                }

                if (step) {
                    e.preventDefault();
                    this[step]();
                    return;
                }

                if (e.code === 'Escape' &&
                    e.target && !modal.contains(e.target) && !e.target.contains(modal)
                ) {
                    return;
                }

                switch (e.code) {
                    case 'Escape':
                        this.getCropper().then(cropper => cropper.clear());
                        break;

                    case 'Enter':
                    case 'NumpadEnter':
                        if ($(e.target).is('button, a') || !this.cropChanged()) {
                            break;
                        }

                        e.preventDefault();
                        this.applyCrop();
                        break;

                    case 'KeyA':
                        if (!e.metaKey && !e.ctrlKey) {
                            break;
                        }

                        e.preventDefault();

                        this.getCropper().then(cropper => {
                            cropper.crop();
                            cropper.setCropBoxData(cropper.getCanvasData());
                        });
                        break;

                    case 'ArrowDown':
                    case 'ArrowUp':
                    case 'ArrowRight':
                    case 'ArrowLeft':
                        if (!require.defined('Melios_PageBuilderPro/js/image-editor/image-editor-mixin')) {
                            require(['Melios_PageBuilder/js/utils/toast'], toast => {
                                toast.show('Melios Page Builder Pro version is required for precise cropping.');
                            });
                        }

                        $(document).trigger('melios:image-editor:crop', { event: e });
                        break;
                }
            });

            return this;
        },

        getCropper: async function () {
            return (await this.getUppy()).getPlugin('ImageEditor').cropper;
        },

        getFolderPath: function () {
            return this.image().path.split('/').slice(0, -1).join('/') || 'wysiwyg';
        },

        getFileName: function () {
            return this.image().path.split('/').at(-1);
        },

        getFileSize: function () {
            return this.image().melios_size;
        },

        getFileExt: function () {
            var ext = this.image().path.includes('.')
                    ? this.image().path.split('.').at(-1)
                    : false,
                trueExt = this.image().content_type.toLowerCase();

            if (trueExt.includes('+')) {
                trueExt = trueExt.split('+').at(0);
            }

            if (!ext || ext === trueExt) {
                return trueExt;
            }

            if (['jpg', 'jpeg'].includes(ext)) {
                return ext;
            }

            return trueExt;
        },

        showImageEditorByData: function (data) {
            this.image(data);
            this.openImageDetailsModal();
        },

        openImageDetailsModal: function () {
            var modalElement = $(this.modalSelector);

            if (!modalElement.length || _.isUndefined(modalElement.modal)) {
                return;
            }

            this.history([]);
            this.historyIndex(0);
            this.section('crop');
            this.ratio('free');
            this.portrait(false);
            this.resizeMode('scale');
            this.straighten(0);
            this.zoom(1);

            $(this.target).css('opacity', 0);
            modalElement.modal('openModal');

            (async () => {
                const res = await fetch(this.image().image_url);
                const blob = await res.blob();
                const type = res.headers.get('content-type');

                $(this.target).css('opacity', '');
                this.image().content_type = type.split('/').at(-1).replace('jpeg', 'jpg');
                this.image().melios_size = blob.size;
                this.history([blob]);
                this.setBlob(blob);
            })();
        },

        copyImageDimensions: function () {
            require([
                'Melios_PageBuilder/js/utils/clipboard',
                'Melios_PageBuilder/js/utils/toast'
            ], (clipboard, toast) => {
                clipboard.writeText(this.imageWidth() + 'x' + this.imageHeight())
                    .then(() => {
                        toast.show('Copied');
                    }).catch(e => {
                        toast.error(e.message);
                    });
            });
        },

        commit: function (blob) {
            if (this.busy) {
                return;
            }

            this.history.splice(this.historyIndex() + 1, Infinity, blob);

            return this.show(this.historyIndex() + 1);
        },

        reset: function () {
            return this.canUndo() && this.show(0);
        },

        undo: function () {
            return this.canUndo() && this.show(this.historyIndex() - 1);
        },

        redo: function () {
            return this.canRedo() && this.show(this.historyIndex() + 1);
        },

        show: async function (index) {
            if (this.busy) {
                return;
            }

            this.busy = true;
            this.historyIndex(index);

            try {
                await this.setBlob(this.history()[index]);
            } finally {
                this.busy = false;
            }
        },

        applyCrop: async function () {
            var blob = await toBlob((await this.getCropper()).getCroppedCanvas());

            this.straighten(0);
            this.zoom(1);

            return this.commit(blob);
        },

        rotate: function (degrees) {
            return this.transform((ctx, image) => {
                ctx.translate(ctx.canvas.width / 2, ctx.canvas.height / 2);
                ctx.rotate(degrees * Math.PI / 180);
                ctx.drawImage(image, -image.width / 2, -image.height / 2);
            }, true);
        },

        flip: function (axis) {
            this.straighten(-this.straighten());

            return this.transform((ctx, image) => {
                ctx.translate(axis === 'x' ? image.width : 0, axis === 'y' ? image.height : 0);
                ctx.scale(axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1);
                ctx.drawImage(image, 0, 0);
            });
        },

        transform: async function (draw, swapSides) {
            var image = await createImageBitmap(this.history()[this.historyIndex()]);

            return this.commit(await toBlob(drawCanvas(
                swapSides ? image.height : image.width,
                swapSides ? image.width : image.height,
                ctx => draw(ctx, image)
            )));
        },

        updateView: async function () {
            var cropper = await this.getCropper(),
                degrees = +this.straighten(),
                angle = Math.abs(degrees) * Math.PI / 180,
                image = cropper.getImageData(),
                sides = image.naturalWidth / image.naturalHeight;

            cropper.rotateTo(degrees);
            cropper.scale(Math.cos(angle) + Math.sin(angle) * Math.max(sides, 1 / sides));
            cropper.zoomTo(this.fitRatio * this.zoom());
        },

        ratioValue: function (ratio) {
            if (ratio.key === 'original') {
                return this.naturalWidth() / this.naturalHeight();
            }

            if (!ratio.value) {
                return NaN;
            }

            return this.portrait() ? 1 / ratio.value : ratio.value;
        },

        zoomBy: function (step) {
            this.zoomLevel(Math.min(2, Math.max(-2, this.zoomLevel() + step)));
        },

        syncCropBox: async function () {
            var cropper = await this.getCropper();

            if (!cropper) {
                return;
            }

            if (this.section() === 'crop') {
                cropper.enable();
                cropper.crop();
                return;
            }

            cropper.reset();
            cropper.clear();
            cropper.disable();
            this.straighten(0);
            this.zoom(1);
        },

        toggleSection: function (name) {
            this.section(this.section() === name ? null : name);

            if (name === 'resize') {
                this.seedResize();
            }
        },

        resizeField: function (own, other, ratio) {
            return ko.pureComputed({
                read: this[own],
                write: value => {
                    this[own](+value);

                    if (this.resizeLocked()) {
                        this[other](Math.round(value * ratio()));
                    }
                }
            });
        },

        scrubSize: function (name, data, event) {
            var start = this[name]() || 0;

            scrub(event.currentTarget, event, delta => this[name + 'Field'](Math.max(1, start + delta)));
        },

        seedResize: function () {
            this.resizeWidth(this.imageWidth());
            this.resizeHeight(this.imageHeight());
        },

        applyResize: function () {
            if (!this.canResize()) {
                return;
            }

            if (this.resizeMode() === 'scale') {
                return this.setImageSize(this.resizeWidth(), this.resizeHeight());
            }

            return this.setCanvasSize(this.resizeWidth(), this.resizeHeight());
        },

        setCanvasSize: async function (width, height) {
            var source = (await this.getCropper()).getCroppedCanvas();

            return this.commit(await toBlob(drawCanvas(width, height, ctx => {
                ctx.drawImage(source, (width - source.width) / 2, (height - source.height) / 2);
            })));
        },

        setImageSize: async function (width, height) {
            var source = (await this.getCropper()).getCroppedCanvas();

            return this.commit(await toBlob(drawCanvas(width, height, ctx => {
                ctx.drawImage(source, 0, 0, width, height);
            })));
        },

        getOutputType: function (ext) {
            return 'image/' + (ext === 'svg' ? 'webp' : ext).replace('jpg', 'jpeg');
        },

        encode: async function (source, type) {
            var canvas = drawCanvas(source.width, source.height, ctx => {
                    if (type === 'image/jpeg') {
                        ctx.fillStyle = '#fff';
                        ctx.fillRect(0, 0, source.width, source.height);
                    }

                    ctx.drawImage(source, 0, 0);
                }),
                blob;

            for (const quality of [0.92, 0.85, 0.8]) {
                blob = await toBlob(canvas, type, quality);

                if (blob.size <= this.getFileSize()) {
                    break;
                }
            }

            return blob;
        },

        updateOutputSize: async function (blob) {
            var current = blob;

            if (!blob || !this.historyIndex()) {
                return this.outputSize(blob ? this.getFileSize() : null);
            }

            this.outputSize(null);
            blob = await this.encode(await createImageBitmap(blob), this.getOutputType(this.getFileExt() || 'webp'));

            if (current === this.history()[this.historyIndex()]) {
                this.outputSize(blob.size);
            }
        },

        getOutputCanvas: async function () {
            var source = (await this.getCropper()).getCroppedCanvas(),
                width = this.imageWidth(),
                height = this.imageHeight();

            return drawCanvas(width, height, ctx => {
                ctx.drawImage(source, (width - source.width) / 2, (height - source.height) / 2);
            });
        },

        setBlob: async function (blob) {
            return new Promise(resolve => {
                $(this.target).css('opacity', 0);
                this.getUppy().then(async uppy => {
                    uppy.getPlugin('Dashboard').closeFileEditor();
                    uppy.clear();
                    uppy.addFile({
                        name: this.image().image_url.split('/').at(-1),
                        type: blob.type,
                        data: blob
                    });
                    setTimeout(() => {
                        $(this.target).one('ready', () => {
                            $(this.target).css('opacity', '');
                            resolve();
                        });
                        uppy.getPlugin('Dashboard').openFileEditor(uppy.getFiles().at(-1));
                    });
                });
            });
        },

        getUppy: function () {
            if (this.uppyDeferred) {
                return this.uppyDeferred;
            }

            this.uppyDeferred = $.Deferred();

            var prepare = (Uppy) => {
                this.uppy = new Uppy.Uppy();
                this.uppy.use(Uppy.Dashboard, {
                    inline: true,
                    target: this.target,
                    width: '100%',
                    height: 'calc(100vh - 97px)',
                    disableStatusBar: true,
                });
                this.uppy.use(Uppy.ImageEditor, {
                    actions: {
                        revert: false,
                        rotate: false,
                        granularRotate: false,
                        flip: false,
                        zoomIn: false,
                        zoomOut: false,
                        cropSquare: false,
                        cropWidescreen: false,
                        cropWidescreenVertical: false,
                    },
                    cropperOptions: {
                        zoomOnWheel: false,
                        toggleDragModeOnDblclick: false,
                        minCropBoxWidth: 0,
                        minCropBoxHeight: 0,
                    },
                });
                this.uppyDeferred.resolve(this.uppy);
            }

            if (require.defined('jquery/uppy-core')) {
                require(['jquery/uppy-core'], () => {
                    /* global Uppy */
                    if (Uppy.Uppy.prototype.clear) {
                        prepare(Uppy);
                    } else {
                        // Magento < 2.4.8
                        (async () => {
                            var Uppy5 = await import('./uppy-5.2.1.js');
                            prepare(Uppy5);
                        })();
                    }
                });
            } else {
                // Magento < 2.4.7
                (async () => {
                    var Uppy5 = await import('./uppy-5.2.1.js');
                    prepare(Uppy5);
                })();
            }

            return this.uppyDeferred;
        },

        setInputField: function (input) {
            this.inputField = input[0];
            this.saveHandler = null;
            return this;
        },

        /**
         * Saving uploads the image itself and passes it to the handler, instead of an upload field
         * (images of AI Composer markup in Live view): see image-editor-actions.meliosUpload
         */
        setSaveHandler: function (handler) {
            this.saveHandler = handler;
            this.inputField = null;
            return this;
        },

        setGalleryModel: function (model) {
            this.messages = model.messages;
            uiRegistry.get('meliosImageEditorActions').gallery = model;
            return this;
        },

        addMediaGridMessage: function (code, message) {
            this.messages?.().add(code, message);
            this.messages?.().scheduleCleanup();
        },
    });
});
