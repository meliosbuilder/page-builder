// Text pills (Melios_PageBuilder/form/element/visual-select) turn into a dropdown when they wrap
define([
    'ko'
], function (ko) {
    'use strict';

    if (!ko.bindingHandlers.mlsPillsWrap) {
        ko.bindingHandlers.mlsPillsWrap = {
            init: function (element) {
                const list = element.querySelector('ol');
                // Wrapped pills stay laid out (hidden, full width), so they can be measured again
                const check = () => {
                    const items = list.children;

                    element.classList.toggle('_wraps',
                        items.length > 1 && items[items.length - 1].offsetTop > items[0].offsetTop);
                };
                const observer = new ResizeObserver(() => requestAnimationFrame(check));

                observer.observe(element);
                observer.observe(list);
                ko.utils.domNodeDisposal.addDisposeCallback(element, () => observer.disconnect());
            }
        };
    }

    return function (target) {
        return target;
    };
});
