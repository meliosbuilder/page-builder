define([], function () {
    'use strict';

    /**
     * Size an image gets when it's selected: half of the file size, vectors keep theirs.
     * Current size is kept when the new image has the same aspect ratio.
     *
     * @param {{width: Number, height: Number, isVector: Boolean}} file
     * @param {Number|String} [oldWidth]
     * @param {Number|String} [oldHeight]
     * @return {{width: Number, height: Number}|null} null when the current size should be kept
     */
    function calculate(file, oldWidth, oldHeight) {
        var scale = file.isVector ? 1 : 0.5,
            // Within a pixel, as the old size could be rounded
            isSameRatio = Math.abs(oldWidth * file.height / file.width - oldHeight) <= 1;

        if (oldWidth && oldHeight && isSameRatio) {
            return null;
        }

        return { width: file.width * scale, height: file.height * scale };
    }

    function defaultSize(url, oldWidth, oldHeight) {
        return new Promise(resolve => {
            var img = new Image(),
                isVector = url.toLowerCase().endsWith('.svg');

            img.onload = () => resolve(calculate({ width: img.width, height: img.height, isVector }, oldWidth, oldHeight));
            img.onerror = () => resolve(null);
            img.src = url;
        });
    }

    defaultSize.calculate = calculate;

    return defaultSize;
});
