define([
    'jquery',
    'knockout',
    'Magento_PageBuilder/js/events'
], function ($, ko, events) {
    'use strict';

    // Safety net: an uploader that never ends (e.g. disabled) doesn't hold undo/redo forever
    const UPLOAD_TIMEOUT = 60000;

    var uploads = 0;

    function requireAsync(deps) {
        return new Promise(resolve => require(deps, (...modules) => resolve(modules)));
    }

    function setInputFiles(input, files) {
        var dt = new DataTransfer();
        files.forEach(file => dt.items.add(file));
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function hasUploader(config) {
        return !!config?.additional_data?.uploaderConfig;
    }

    // Eg: Slide in Slider, Marquee Item in Marquee
    function isChildOf(config, parentName) {
        return hasUploader(config) &&
            config.allowed_parents?.length === 1 &&
            config.allowed_parents[0] === parentName;
    }

    function getInput(contentType) {
        return $('#' + contentType.id).find('input[type="file"]')[0];
    }

    // Upload into the uploader of an item: resolves when it's done, the file saved or not (image-uploader-mixin.js)
    function upload(item, input, file) {
        var ns = 'melios-paste-image-' + ++uploads;

        return new Promise(resolve => {
            var timer = setTimeout(done, UPLOAD_TIMEOUT);

            function done() {
                clearTimeout(timer);
                events.off(ns);
                resolve();
            }

            events.on('image:' + item.id + ':uploadStop', done, ns);
            setInputFiles(input, [file]);
        });
    }

    // Wait for uploader of newly created item
    function waitForInput(contentType, timeout = 5000) {
        var start = Date.now();

        return new Promise(resolve => {
            (function check() {
                var input = getInput(contentType);

                if (input || Date.now() - start > timeout) {
                    return resolve(input);
                }

                setTimeout(check, 50);
            })();
        });
    }

    async function createItem(parent, config, index) {
        var [createContentType] = await requireAsync(['Magento_PageBuilder/js/content-type-factory']),
            item = await createContentType(config, parent, parent.stageId);

        parent.addChild(item, index);

        return item;
    }

    /**
     * Replace image in target item (if any), create new items for the rest. done: called with the first item.
     * Undo/redo history records it all as one step: melios:pasteImage:before and after (Pro).
     */
    async function uploadItems(target, files, done) {
        var stageId = target.parent.stageId;

        events.trigger('melios:pasteImage:before', { stageId });

        try {
            await createAndUpload(target, files, done);
        } finally {
            events.trigger('melios:pasteImage:after', { stageId });
        }
    }

    async function createAndUpload(target, files, done) {
        var index = target.index,
            uploading = [];

        if (target.parentConfig) {
            target.parent = await createItem(target.parent, target.parentConfig, target.parent.children().length);
        }

        for (var i = 0; i < files.length; i++) {
            var item = i === 0 && target.item || await createItem(target.parent, target.itemConfig, index++),
                input = await waitForInput(item);

            if (i === 0) {
                $('#' + item.id)[0]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                done?.(item);
            }

            if (input) {
                uploading.push(upload(item, input, files[i]));
            }
        }

        await Promise.all(uploading);
    }

    /**
     * @returns {{parent: Object, itemConfig: Object, item: Object|undefined, index: Number}|undefined}
     */
    function resolveItemsTarget(preview) {
        var contentType = preview.contentType,
            parent = contentType.parentContentType,
            contentTypes, itemConfig, item;

        // Image, Banner, Slide, etc.: replace it, insert the rest after it
        if (parent && hasUploader(contentType.config) && getInput(contentType)) {
            return {
                parent,
                itemConfig: contentType.config,
                item: contentType,
                index: parent.children().indexOf(contentType) + 1
            };
        }

        contentTypes = require('Magento_PageBuilder/js/config').getConfig('content_types');

        // Slider: same as hovering active slide. Marquee: append
        itemConfig = Object.values(contentTypes).find(config => isChildOf(config, contentType.config.name));

        if (itemConfig) {
            item = contentType.children()[preview.activeSlide?.()];

            return {
                parent: contentType,
                itemConfig,
                item,
                index: item ? contentType.children().indexOf(item) + 1 : contentType.children().length
            };
        }

        // Column, Row, Tab Item: append images
        itemConfig = contentTypes.image;

        if (itemConfig.allowed_parents.includes(contentType.config.name)) {
            return {
                parent: contentType,
                itemConfig,
                index: contentType.children().length
            };
        }

        // Text, Buttons, etc.: insert images after it
        for (item = contentType; item.parentContentType; item = item.parentContentType) {
            parent = item.parentContentType;

            if (itemConfig.allowed_parents.includes(parent.config.name)) {
                return {
                    parent,
                    itemConfig,
                    index: parent.children().indexOf(item) + 1
                };
            }
        }
    }

    // Empty stage or no hovered element: append images wrapped into new row
    function resolveStageTarget(root) {
        var el = $('.pagebuilder-wysiwyg-overlay._hover').add(
                $('.pagebuilder-stage-wrapper.stage-full-screen').parent()
            ),
            contentTypes;

        root = root || (el.length ? ko.dataFor(el[0])?.pageBuilder?.stage?.rootContainer : null);

        if (!root) {
            return;
        }

        contentTypes = require('Magento_PageBuilder/js/config').getConfig('content_types');

        return {
            parent: root,
            parentConfig: contentTypes.row,
            itemConfig: contentTypes.image,
            index: 0
        };
    }

    /**
     * Upload images into opened media gallery, hovered element, or the end of the stage
     *
     * @param {File[]} files
     * @param {{target: Object, done: Function}} [options] target: content type to use instead of the hovered one
     *      (Live mode), the root container to append to the stage; done: called with the first uploaded item
     * @returns {Boolean} false if there is no target
     */
    return function (files, options = {}) {
        var el, preview, target, fileUploadInput;

        // search for opened gallery
        fileUploadInput = $('.media-gallery-image-uploader-container:visible').filter((i, container) => {
            var modal = $(container).closest('.modal-slide, .modal-popup');
            return !modal.length || modal.hasClass('_show');
        }).last().find('#image-uploader-form [type="file"]')[0];

        if (fileUploadInput) {
            setInputFiles(fileUploadInput, files);
            return true;
        }

        if (options.target) {
            target = options.target.parentContentType ?
                resolveItemsTarget(options.target.preview) :
                resolveStageTarget(options.target);
        } else {
            // get hovered element
            el = $('.pagebuilder-content-type-active');
            preview = el.length ? ko.dataFor(el[0]) : null;
            target = preview?.contentType ? resolveItemsTarget(preview) : resolveStageTarget();
        }

        if (target) {
            uploadItems(target, files, options.done);
            return true;
        }

        return false;
    };
});
