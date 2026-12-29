define([], function () {
    'use strict';

    /**
     * Size an image gets when it's selected: half of the file size, vectors keep theirs.
     * Current size is kept when the new image has the same aspect ratio.
     *
     * @param {String} url
     * @param {Number|String} [oldWidth]
     * @param {Number|String} [oldHeight]
     * @return {Promise<{width: Number, height: Number}|null>} null when the current size should be kept
     *      or the image can't be loaded
     */
    return function (url, oldWidth, oldHeight) {
        return new Promise(resolve => {
            var img = new Image(),
                isVector = url.toLowerCase().endsWith('.svg');

            img.onload = () => {
                var scale = isVector ? 1 : 0.5,
                    // Within a pixel, as the old size could be rounded
                    isSameRatio = Math.abs(oldWidth * img.height / img.width - oldHeight) <= 1;

                if (oldWidth && oldHeight && isSameRatio) {
                    return resolve(null);
                }

                resolve({ width: img.width * scale, height: img.height * scale });
            };
            img.onerror = () => resolve(null);
            img.src = url;
        });
    };
});
