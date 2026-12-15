define([], function () {
    'use strict';

    /**
     * Polls fn while it returns false. Resolves with its result, or undefined on timeout.
     */
    return function waitFor(fn, timeout = 5000, interval = 50) {
        var start = Date.now();

        return new Promise(resolve => {
            (function check() {
                var result = fn();

                if (result !== false) {
                    return resolve(result);
                }

                if (Date.now() - start > timeout) {
                    return resolve();
                }

                setTimeout(check, interval);
            })();
        });
    };
});
