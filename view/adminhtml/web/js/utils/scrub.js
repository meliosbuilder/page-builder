/**
 * Horizontal drag that changes a value: right increases, 1 per 2px (Shift: 10).
 * apply(delta) gets the change since the drag started. Used by the margins and padding field
 * and the vertical/horizontal inputs of Melios_PageBuilderPro.
 */
define([], function () {
    'use strict';

    return function (handle, event, apply) {
        const x = event.clientX;
        const move = e => apply(Math.round((e.clientX - x) / 2) * (e.shiftKey ? 10 : 1));
        // Captured pointer keeps sending events (and the release) outside the window
        const stop = () => {
            handle.removeEventListener('pointermove', move);
            handle.removeEventListener('lostpointercapture', stop);
            document.body.classList.remove('_mls-scrubbing');
        };

        handle.setPointerCapture(event.pointerId);
        handle.addEventListener('pointermove', move);
        handle.addEventListener('lostpointercapture', stop);
        document.body.classList.add('_mls-scrubbing');
    };
});
