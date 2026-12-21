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

    function topModal() {
        return $('.modals-wrapper > ._show').sort((a, b) => b.style.zIndex - a.style.zIndex)[0];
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

    async function withBitmap(blob, callback) {
        var image = await createImageBitmap(blob);

        try {
            return await callback(image);
        } finally {
            image.close();
        }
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
            maxSize: 16384,
            historyLimit: 20,
            canEncodeWebp: drawCanvas(1, 1, () => {}).toDataURL('image/webp').startsWith('data:image/webp'),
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
            fileExt: null,
            outputFormat: 'original',
            quality: null,
            reduceColors: false,
            preview: null,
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
                    'outputSize',
                    'fileExt',
                    'outputFormat',
                    'quality',
                    'reduceColors',
                    'preview'
                ]);

            this.canUndo = ko.pureComputed(() => this.historyIndex() > 0);
            this.canReset = ko.pureComputed(() => this.canUndo() || !!+this.straighten() || this.zoom() !== 1);
            this.canRedo = ko.pureComputed(() => this.historyIndex() < this.history().length - 1);
            this.outputSizeLabel = ko.pureComputed(() => this.outputSize() ? formatBytes(this.outputSize()) : '…');
            this.sizeChangeLabel = ko.pureComputed(() => {
                return formatBytes(this.getFileSize() || 0) + ' → ' + this.outputSizeLabel();
            });
            this.saveExt = ko.pureComputed(() => {
                return this.outputFormat() === 'webp' ? 'webp' : this.getSaveExt(this.fileExt());
            });
            // Settings of another format (quality of a PNG) change nothing
            this.isOptimized = ko.pureComputed(() => {
                return this.outputFormat() !== 'original' ||
                    this.isLossy() && this.quality() !== null ||
                    this.saveExt() === 'png' && this.reduceColors();
            });
            this.isLossy = ko.pureComputed(() => ['jpg', 'jpeg', 'webp'].includes(this.saveExt()));
            this.isSlow = ko.pureComputed(() => this.saveExt() === 'png' && this.reduceColors());
            this.qualityField = ko.pureComputed({
                read: () => this.quality() ?? 92,
                write: value => this.quality(+value)
            });
            this.qualityLabel = ko.pureComputed(() => this.quality() === null ? $t('Auto') : this.quality() + '%');
            this.encoded = new WeakMap();
            ko.pureComputed(() => [
                this.history()[this.historyIndex()],
                this.fileExt(),
                this.outputFormat(),
                this.quality(),
                this.reduceColors(),
                this.isSlow() && this.section() === 'optimize'
            ]).extend({ deferred: true }).subscribe(this.updatePreview, this);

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
                this.getCropper().then(cropper => {
                    cropper.setAspectRatio(value);
                    this.fitCropBox(cropper);
                });
            });

            this.straightenLabel = ko.pureComputed(() => +this.straighten() + '°');
            this.zoomLevel = ko.pureComputed({
                read: () => Math.log2(this.zoom()),
                write: value => this.zoom(Math.abs(value) < 0.1 ? 1 : 2 ** +value)
            });
            this.zoomLabel = ko.pureComputed(() => Math.round(this.zoom() * 100) + '%');
            this.section.subscribe(this.syncCropBox, this);
            this.section.subscribe(this.syncPicture, this);
            // Press and hold the image to compare with the uncompressed one, like in photo apps
            $(document).on('pointerdown', this.target, e => {
                if (e.button === 0 && this.section() === 'optimize' && this.preview()) {
                    this.compareOriginal(true);
                    $(document).on('pointerup.mlsCompare pointercancel.mlsCompare', () => {
                        $(document).off('.mlsCompare');
                        this.compareOriginal(false);
                    });
                }
            });
            this.straighten.subscribe(this.updateView, this);
            this.zoom.subscribe(this.updateView, this);

            this.resizeWidthField = this.resizeField('resizeWidth', 'resizeHeight', () => {
                return this.naturalHeight() / this.naturalWidth();
            });
            this.resizeHeightField = this.resizeField('resizeHeight', 'resizeWidth', () => {
                return this.naturalWidth() / this.naturalHeight();
            });
            this.canResize = ko.pureComputed(() => {
                var width = this.resizeWidth(),
                    height = this.resizeHeight();

                return Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 &&
                    width <= this.maxSize && height <= this.maxSize &&
                    (width !== this.naturalWidth() || height !== this.naturalHeight());
            });
            this.resizeMode.subscribe(this.seedResize, this);
            this.resizePending = ko.pureComputed(() => this.section() === 'resize' && this.canResize());
            this.hasChanges = ko.pureComputed(() => {
                return !!this.history().length &&
                    (this.canUndo() || this.cropChanged() || this.isOptimized() || this.resizePending());
            });
            this.dimensions = ko.pureComputed(() => this.resizePending()
                ? [this.resizeWidth(), this.resizeHeight()]
                : [this.imageWidth(), this.imageHeight()]);
            this.canvasPreview = ko.pureComputed(() => {
                return this.resizePending() && this.resizeMode() === 'canvas'
                    ? { width: this.resizeWidth(), height: this.resizeHeight() }
                    : null;
            }).extend({ deferred: true });
            this.canvasPreview.subscribe(this.renderCanvasPreview, this);

            $(document).on('ready', this.target, async () => {
                var cropper = await this.getCropper(),
                    image = cropper.getImageData();

                this.naturalWidth(image.naturalWidth);
                this.naturalHeight(image.naturalHeight);

                if (image.naturalWidth !== image.naturalHeight) {
                    this.portrait(image.naturalHeight > image.naturalWidth);
                }

                this.imageWidth(image.naturalWidth);
                this.imageHeight(image.naturalHeight);
                this.fitRatio = cropper.getCanvasData().width / image.naturalWidth;
                this.updateView();
                this.seedResize();
                this.syncCropBox();

                if (this.canvasPreview()) {
                    this.renderCanvasPreview();
                }
            });
            $(document).on('crop', this.target, async () => {
                if (this.canvasPreview()) {
                    return;
                }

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

            $(document).on('modalclosed', this.modalSelector, () => {
                if (!this.isActive()) {
                    this.release();
                }
            });
            window.addEventListener('paste', e => this.onPaste(e), true);
            $(document).on('keydown', (e) => {
                var step = historyStep(e),
                    modal;

                if (!this.isActive() || !canUseHotkeys(e, step && '[type="range"]')) {
                    return;
                }

                modal = topModal();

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
                            this.fitCropBox(cropper);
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
            await this.pictureLoaded;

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

            this.release();
            this.section('crop');
            this.ratio('free');
            this.portrait(false);
            this.resizeMode('scale');
            this.fileExt(null);
            this.resetOptimization();
            this.straighten(0);
            this.zoom(1);

            $(this.target).css('opacity', 0);
            modalElement.modal('openModal');
            document.activeElement?.blur();
            window.focus();

            (async () => {
                var session = this.session,
                    url = this.image().image_url.replace('/.renditions/', '/'),
                    res = await fetch(url, { cache: 'no-cache' }).catch(() => null),
                    blob, type;

                if (!res?.ok && url !== this.image().image_url) {
                    res = await fetch(this.image().image_url, { cache: 'no-cache' }).catch(() => null);
                }

                type = res?.ok && res.headers.get('content-type') || '';
                blob = type.startsWith('image/') && await res.blob().catch(() => null);

                if (this.session !== session) {
                    return;
                }

                if (!blob) {
                    this.closeImageDetailsModal();
                    require(['Melios_PageBuilder/js/utils/toast'], toast => {
                        toast.error($t('Unable to load the image.'));
                    });

                    return;
                }

                $(this.target).css('opacity', '');
                this.image().content_type = type.split('/').at(-1).replace('jpeg', 'jpg');
                this.image().melios_size = blob.size;
                this.fileExt(this.getFileExt());
                this.history([blob]);
                this.setBlob(blob);
            })();
        },

        release: function () {
            this.session = {};
            this.busy = false;
            this.history([]);
            this.historyIndex(0);
            this.preview(null);
            this.shownBlob = null;
            URL.revokeObjectURL(this.pictureUrl);

            if (this.uppy) {
                this.closePicture();
            }
        },

        closePicture: function () {
            var image = $(this.target).find('.uppy-ImageCropper-image')[0];

            this.uppy.getPlugin('Dashboard').closeFileEditor();
            this.uppy.clear();
            setTimeout(() => {
                [image?.src, ...this.staleUrls.splice(0)].forEach(url => URL.revokeObjectURL(url));
            });
        },

        copyImageDimensions: function () {
            require([
                'Melios_PageBuilder/js/utils/clipboard',
                'Melios_PageBuilder/js/utils/toast'
            ], (clipboard, toast) => {
                clipboard.writeText(this.dimensions().join('x'))
                    .then(() => {
                        toast.show('Copied');
                    }).catch(e => {
                        toast.error(e.message);
                    });
            });
        },

        edit: async function (render, resetView) {
            var session = this.session,
                blob;

            if (this.busy || !this.history().length) {
                return;
            }

            this.busy = true;

            try {
                blob = await render();
            } finally {
                if (this.session === session) {
                    this.busy = false;
                }
            }

            if (this.session !== session) {
                return;
            }

            if (resetView && blob) {
                this.ratio('free');
                this.straighten(0);
                this.zoom(1);
            }

            return this.commit(blob);
        },

        commit: function (blob) {
            if (this.busy || !this.history().length) {
                return;
            }

            if (!blob) {
                require(['Melios_PageBuilder/js/utils/toast'], toast => {
                    toast.error($t('The image is too large to process.'));
                });

                return;
            }

            var history = this.history().slice(0, this.historyIndex() + 1).concat(blob);

            if (history.length > this.historyLimit + 1) {
                history.splice(1, 1);
            }

            this.history(history);

            return this.show(history.length - 1).then(() => true);
        },

        reset: function () {
            if (this.busy) {
                return;
            }

            this.ratio('free');
            this.straighten(0);
            this.zoom(1);

            if (this.canUndo()) {
                return this.show(0);
            }

            this.seedResize();

            return this.syncCropBox();
        },

        undo: function () {
            return this.canUndo() && this.show(this.historyIndex() - 1);
        },

        redo: function () {
            return this.canRedo() && this.show(this.historyIndex() + 1);
        },

        show: async function (index) {
            var session = this.session;

            if (this.busy) {
                return;
            }

            this.busy = true;
            this.historyIndex(index);

            try {
                await this.setBlob(this.history()[index]);
                await this.updateView();
            } finally {
                if (this.session === session) {
                    this.busy = false;
                }
            }
        },

        onPaste: function (e) {
            var files;

            if (!this.isActive() || !$(topModal()).hasClass('melios-image-editor') ||
                !canUseHotkeys(e, '[type="range"]')
            ) {
                return;
            }

            e.preventDefault();
            e.stopImmediatePropagation();
            files = [...e.clipboardData?.files || []].filter(file => file.type.startsWith('image/'));

            if (files.length) {
                this.pasteImages(files);
            }
        },

        pasteImages: async function (files) {
            var message = $t('Image replaced'),
                type = 'show';

            if (this.busy || !this.history().length) {
                return;
            }

            try {
                if (!await this.edit(() => withBitmap(files[0], image => {
                    return toBlob(drawCanvas(image.width, image.height, ctx => ctx.drawImage(image, 0, 0)));
                }), true)) {
                    return;
                }
            } catch (e) {
                message = $t('Couldn’t read the image: %1').replace('%1', files[0].name);
                type = 'error';
            }

            require(['Melios_PageBuilder/js/utils/toast'], toast => toast[type](message));
        },

        applyCrop: function () {
            return this.edit(async () => toBlob((await this.getCropper()).getCroppedCanvas()), true);
        },

        rotate: function (degrees) {
            return this.transform((ctx, image) => {
                ctx.translate(ctx.canvas.width / 2, ctx.canvas.height / 2);
                ctx.rotate(degrees * Math.PI / 180);
                ctx.drawImage(image, -image.width / 2, -image.height / 2);
            }, true);
        },

        flip: function (axis) {
            return this.transform((ctx, image) => {
                this.straighten(-this.straighten());
                ctx.translate(axis === 'x' ? image.width : 0, axis === 'y' ? image.height : 0);
                ctx.scale(axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1);
                ctx.drawImage(image, 0, 0);
            });
        },

        transform: function (draw, swapSides) {
            return this.edit(() => withBitmap(this.history()[this.historyIndex()], image => toBlob(drawCanvas(
                swapSides ? image.height : image.width,
                swapSides ? image.width : image.height,
                ctx => draw(ctx, image)
            ))));
        },

        updateView: async function () {
            var cropper = await this.getCropper(),
                degrees = +this.straighten(),
                angle = Math.abs(degrees) * Math.PI / 180,
                image = cropper.getImageData(),
                sides = image.naturalWidth / image.naturalHeight,
                disabled = cropper.disabled;

            cropper.enable();
            cropper.rotateTo(degrees);
            cropper.scale(Math.cos(angle) + Math.sin(angle) * Math.max(sides, 1 / sides));
            cropper.zoomTo(this.fitRatio * this.zoom());

            if (disabled) {
                cropper.disable();
            }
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

            cropper.enable();

            if (this.section() === 'crop') {
                cropper.clear();
                cropper.setAspectRatio(this.aspectRatio());
                cropper.crop();
                this.fitCropBox(cropper);
                return;
            }

            cropper.reset();
            cropper.clear();
            cropper.disable();
            this.straighten(0);
            this.zoom(1);
        },

        fitCropBox: function (cropper) {
            var scale = this.fitRatio * this.zoom(),
                canvas = cropper.getCanvasData(),
                width = this.naturalWidth() * scale,
                height = this.naturalHeight() * scale,
                ratio = this.aspectRatio();

            if (!+this.straighten()) {
                return;
            }

            if (ratio) {
                width = Math.min(width, height * ratio);
                height = width / ratio;
            }

            cropper.setCropBoxData({
                left: canvas.left + (canvas.width - width) / 2,
                top: canvas.top + (canvas.height - height) / 2,
                width,
                height
            });
        },

        renderCanvasPreview: async function () {
            var cropper = await this.getCropper(),
                size = this.canvasPreview(),
                box,
                scale;

            if (!size) {
                this.zoom(1);

                return this.syncCropBox();
            }

            box = cropper.getContainerData();
            scale = Math.min(this.fitRatio, (box.width - 1) / size.width, (box.height - 1) / size.height);

            cropper.enable();
            cropper.setAspectRatio(size.width / size.height);
            cropper.crop();
            cropper.setCropBoxData({
                left: (box.width - size.width * scale) / 2,
                top: (box.height - size.height * scale) / 2,
                width: size.width * scale,
                height: size.height * scale
            });
            cropper.disable();
            this.zoom(scale / this.fitRatio);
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

        resetSize: function (name) {
            this[name + 'Field'](this[name.replace('resize', 'natural')]());
        },

        seedResize: function () {
            this.resizeWidth(this.naturalWidth());
            this.resizeHeight(this.naturalHeight());
        },

        applyResize: async function () {
            if (!this.canResize()) {
                return;
            }

            return this.edit(async () => toBlob(await this.getResizedCanvas()));
        },

        getResizedCanvas: async function () {
            var cropper = await this.getCropper(),
                width = this.resizeWidth(),
                height = this.resizeHeight(),
                source;

            if (this.resizeMode() === 'canvas') {
                return cropper.getCroppedCanvas({ width, height });
            }

            source = cropper.getCroppedCanvas();

            return drawCanvas(width, height, ctx => ctx.drawImage(source, 0, 0, width, height));
        },

        getSaveExt: function (ext) {
            return !ext || ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'webp';
        },

        getOutputType: function (ext) {
            return 'image/' + ext.replace('jpg', 'jpeg');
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

            if (type === 'image/png') {
                blob = await toBlob(canvas, type);

                if (!this.reduceColors()) {
                    return blob;
                }

                // Smooth gradients can get bigger with a palette
                return [blob, await this.quantizePng(canvas)].sort((a, b) => a.size - b.size)[0];
            }

            if (this.quality() !== null) {
                return toBlob(canvas, type, this.quality() / 100);
            }

            for (const quality of [0.92, 0.85, 0.8]) {
                blob = await toBlob(canvas, type, quality);

                if (blob.size <= this.getFileSize()) {
                    break;
                }
            }

            return blob;
        },

        // 256-color palette PNG, like TinyPNG
        // ponytail: runs on the main thread, move to a worker if big images freeze the UI
        quantizePng: async function (canvas) {
            var UPNG = await new Promise(resolve => require(['Melios_PageBuilder/js/lib/upng'], resolve)),
                data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.buffer;

            return new Blob([UPNG.encode([data], canvas.width, canvas.height, 256)], { type: 'image/png' });
        },

        resetOptimization: function () {
            this.outputFormat('original');
            this.quality(null);
            this.reduceColors(false);
        },

        // Encodes the image as it will be saved. The history keeps the uncompressed image
        updatePreview: async function () {
            var current = this.history()[this.historyIndex()],
                optimized = this.isOptimized(),
                slow = this.isSlow(),
                key = [this.saveExt(), this.quality(), this.reduceColors()].join(),
                cached = this.encoded.get(current),
                token = {},
                blob;

            this.previewToken = token;
            this.preview(null);

            if (!current || !this.fileExt() ||
                !optimized && !this.historyIndex() && this.saveExt() === this.fileExt()
            ) {
                this.outputSize(current ? this.getFileSize() : null);

                return this.syncPicture();
            }

            if (cached?.key === key) {
                blob = cached.blob;
            } else if (!optimized && this.saveExt() === 'png') {
                blob = current;
            } else {
                this.outputSize(null);

                if (slow && this.section() !== 'optimize') {
                    return this.syncPicture();
                }

                if (slow) {
                    $('body').trigger('processStart');
                }

                try {
                    if (slow) {
                        // Let the loader paint: color reduction blocks the page
                        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));
                    }

                    blob = await withBitmap(current, image => {
                        return this.encode(image, this.getOutputType(this.saveExt()));
                    });
                } finally {
                    if (slow) {
                        $('body').trigger('processStop');
                    }
                }

                if (this.previewToken !== token) {
                    return;
                }

                this.encoded.set(current, { key, blob });
            }

            this.outputSize(blob.size);

            if (optimized) {
                this.preview(blob);
            }

            this.syncPicture();
        },

        compareOriginal: function (show) {
            this.comparing = show;
            this.syncPicture();
        },

        // Cropper reads pixels of the shown picture: the compressed one is shown in its section only
        syncPicture: function () {
            var blob = this.section() === 'optimize' && !this.comparing && this.preview() ||
                this.history()[this.historyIndex()];

            if (blob && this.shownBlob && blob !== this.shownBlob) {
                this.showPicture(blob);
            }
        },

        // Swaps a picture of the same size without reloading the editor, which flashes the crop box
        showPicture: function (blob) {
            var images = $(this.target).find('.cropper-canvas img, .cropper-view-box img');

            URL.revokeObjectURL(this.pictureUrl);
            this.shownBlob = blob;
            this.pictureUrl = URL.createObjectURL(blob);
            images.attr('src', this.pictureUrl);
            this.pictureLoaded = images[0]?.decode().catch(() => {});
        },

        getOutputBlob: async function (type) {
            var blob;

            while (this.busy && !this.aiGenerating?.()) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }

            blob = this.preview();

            if (!this.isOptimized() || this.cropChanged() || this.resizePending()) {
                return this.encode(await this.getOutputCanvas(), type);
            }

            return blob?.type === type ? blob :
                withBitmap(this.history()[this.historyIndex()], image => this.encode(image, type));
        },

        getOutputCanvas: async function () {
            if (this.resizePending()) {
                return this.getResizedCanvas();
            }

            var source = (await this.getCropper()).getCroppedCanvas(),
                width = this.imageWidth(),
                height = this.imageHeight();

            return drawCanvas(width, height, ctx => {
                ctx.drawImage(source, (width - source.width) / 2, (height - source.height) / 2);
            });
        },

        setBlob: async function (blob) {
            this.shownBlob = null;

            return new Promise(resolve => {
                $(this.target).css('opacity', 0);
                this.getUppy().then(async uppy => {
                    this.closePicture();
                    uppy.addFile({
                        name: this.image().image_url.split('/').at(-1),
                        type: blob.type,
                        data: blob
                    });
                    setTimeout(() => {
                        $(this.target).off('ready.mlsPicture').one('ready.mlsPicture', () => {
                            $(this.target).css('opacity', '');
                            this.shownBlob = blob;
                            this.syncPicture();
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
                    height: 'calc(100vh - 87px)',
                    disableStatusBar: true,
                    disableThumbnailGenerator: true,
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
                        checkOrientation: false,
                    },
                });
                this.staleUrls = [];
                new MutationObserver(records => this.staleUrls.push(...records.map(record => record.oldValue)))
                    .observe($(this.target)[0], {
                        subtree: true,
                        attributeFilter: ['src'],
                        attributeOldValue: true,
                    });
                $(this.target)[0].addEventListener('cropend', () => {
                    var cropper = this.uppy.getPlugin('ImageEditor').cropper,
                        box = this.zoom() < 1 && cropper.getCropBoxData();

                    if (box) {
                        queueMicrotask(() => cropper.setCropBoxData(box));
                    }
                }, true);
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
