define([
    'jquery',
    'mage/utils/wrapper',
    'Melios_PageBuilder/js/utils/fullscreen'
], ($, wrapper, fullscreen) => {
    'use strict';

    const primaryGroups = [
        ['styles', 'styleselect', 'formatselect'],
        ['bold', 'italic', 'link'],
    ];

    function isInSidebar(id) {
        return !!document.getElementById(id)?.closest('.pagebuilder_modal_form_pagebuilder_modal_form_modal');
    }

    function sortToolbar(toolbar) {
        var primary = primaryGroups.flat(),
            groups = toolbar.split('|').map(group => group.split(' ').filter(Boolean)),
            buttons = groups.flat();

        return [
            ...primaryGroups.map(group => group.filter(button => buttons.includes(button))),
            ...groups.map(group => group.filter(button => !primary.includes(button))),
        ].filter(group => group.length).map(group => group.join(' ')).join(' | ');
    }

    function refreshToolbarOnResize(editor) {
        var width,
            observer = new ResizeObserver(([entry]) => {
                if (width !== entry.contentRect.width) {
                    width = entry.contentRect.width;
                    editor.fire('ResizeWindow');
                }
            });

        editor.on('init', () => observer.observe(editor.getContainer()));
        editor.on('remove', () => observer.disconnect());
    }

    return function (target) {
        target.getSettings = wrapper.wrap(target.getSettings, function(getSettings) {
            var settings = getSettings(),
                inSidebar = isInSidebar(this.getId());

            if (typeof settings.plugins === 'string') {
                settings.plugins += ' fullscreen';
            } else {
                settings.plugins.push('fullscreen');
            }

            if (inSidebar) {
                settings.toolbar_mode = 'floating';
                settings.toolbar = sortToolbar(settings.toolbar);
            }

            settings.toolbar = 'fullscreen | ' + settings.toolbar;

            settings.setup = wrapper.wrap(settings.setup, (o, editor) => {
                o(editor);

                if (inSidebar) {
                    refreshToolbarOnResize(editor);
                }

                editor.on('ExecCommand', (e) => {
                    if (!e.isDefaultPrevented() && e.command === 'mceFullScreen') {
                        var el = $(e.target.container);

                        if (el.hasClass('tox-fullscreen')) {
                            fullscreen.enter(el);
                        } else {
                            fullscreen.exit(el);
                        }
                    }
                });
            });

            return settings;
        });

        return target;
    };
});
