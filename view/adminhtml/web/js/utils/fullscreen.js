define([
    'jquery'
], function ($) {
    'use strict';

    var state = {};

    // The modal's scrolling part: its content in the Live form (_instant-preview.less), else the whole modal
    function scroller(el) {
        var content = el.closest('.modal-content');

        return content.length && content.css('overflow-y') === 'auto' ? content : el.closest('.modal-inner-wrap');
    }

    return {
        enter(modalEl) {
            modalEl.closest('.modal-slide').css({
                left: 0,
                right: 0,
                width: 'auto',
            });

            var el = scroller(modalEl);

            state.el = el;
            state.scrollTop = el.prop('scrollTop');
            el.css('overflow', 'hidden').prop('scrollTop', 0);
        },

        exit(modalEl) {
            modalEl.closest('.modal-slide').css({
                left: '',
                right: '',
                width: '',
            });

            (state.el || scroller(modalEl))
                .css('overflow', '')
                .prop('scrollTop', state.scrollTop || 0);
        }
    }
});
