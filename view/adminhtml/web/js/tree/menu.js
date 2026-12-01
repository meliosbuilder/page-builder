define([
    'jquery'
], function ($) {
    'use strict';

    var menu = null,
        overlay = null,
        opener = null,
        onClose = null;

    function items() {
        return menu.find('[role="menuitem"]:not(:disabled)');
    }

    function move(step) {
        var all = items(),
            index = all.index(document.activeElement);

        all.eq(index < 0 && step < 0 ? -1 : (index + step) % all.length).trigger('focus');
    }

    function close() {
        var closed = onClose;

        if (!menu) {
            return;
        }

        menu.remove();
        overlay?.remove();
        opener?.setAttribute('aria-expanded', 'false');
        menu = null;
        overlay = null;
        opener = null;
        onClose = null;
        $(document).add(window).off('.mlsTreeMenu');
        closed?.();
    }

    function open(entries, at, closed, button, keyboard) {
        var rect;

        close();

        // Transparent layer between the page and the menu: a click outside only closes the menu and
        // never reaches the tree or the stage beneath it (no accidental select, drag or link click).
        overlay = $('<div class="mls-tree-menu-overlay">').on('mousedown', e => {
            var layer = overlay;

            e.preventDefault();
            overlay = null;
            close();

            if (e.button !== 0) {
                // Right/middle click: drop the layer now so the following contextmenu reaches the
                // element under the cursor (a tree row reopens its own menu there).
                layer.remove();

                return;
            }

            // Keep the layer until the button is released so the click lands on it, not on the page.
            // Mousemove with no buttons pressed is the fallback for a mouseup the window never saw.
            function release(event) {
                if (event.type === 'mousemove' && event.buttons) {
                    return;
                }

                window.removeEventListener('mouseup', release, true);
                window.removeEventListener('mousemove', release, true);
                setTimeout(() => layer.remove());
            }

            window.addEventListener('mouseup', release, true);
            window.addEventListener('mousemove', release, true);
        }).on('click', e => e.stopPropagation())
            // Scrolling is blocked while the menu is open (as macOS menus do), so it stays next to its element.
            // The listener is on this element, not window/document/body, so it isn't passive and can cancel.
            .on('wheel', e => e.preventDefault())
            .appendTo('body');

        menu = $('<div class="mls-tree-menu" role="menu" tabindex="-1">').append(entries.map(entry => {
            if (entry === '-') {
                return $('<div class="mls-tree-menu-separator" role="separator">');
            }

            return $('<button type="button" role="menuitem">')
                .addClass('mls-tree-menu-' + entry.id)
                .toggleClass('mls-danger', !!entry.danger)
                .prop('disabled', !!entry.disabled)
                .append($('<span>').text(entry.label))
                .append(entry.pro ? $('<span class="mls-tree-menu-pro">').text('PRO') : [])
                .on('click', () => {
                    close();
                    entry.action();
                });
        })).appendTo('body');

        onClose = closed;
        opener = button || null;
        opener?.setAttribute('aria-expanded', 'true');

        rect = menu[0].getBoundingClientRect();
        menu.css({
            left: at.x + rect.width > window.innerWidth ? Math.max(4, at.x - rect.width) : at.x,
            top: at.y + rect.height > window.innerHeight ? Math.max(4, at.y - rect.height) : at.y,
        });

        menu.on('keydown', e => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                move(e.key === 'ArrowDown' ? 1 : -1);
            } else if (e.key === 'Escape' || e.key === 'Tab') {
                close();
            } else {
                return;
            }

            e.preventDefault();
            e.stopPropagation();
        });

        $(window).on('blur.mlsTreeMenu resize.mlsTreeMenu', close);

        (keyboard ? items().first() : menu).trigger('focus');
    }

    return {
        open,
        close,
        isOpenFor: button => !!menu && opener === button,
    };
});
