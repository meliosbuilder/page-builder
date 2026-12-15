define([
    'jquery',
    'mage/utils/wrapper',
    'Melios_PageBuilder/js/utils/wait-for'
], function ($, wrapper, waitFor) {
    'use strict';

    function initEditor(textarea) {
        if ($(textarea).nextAll('.CodeMirror').length) {
            return;
        }

        require([
            'Melios_PageBuilder/js/lib/codemirror/lib/codemirror',
            'Melios_PageBuilder/js/editor/codemirror-config',
            'Melios_PageBuilder/js/editor/codemirror-control-panel',
            'Melios_PageBuilder/js/editor/codemirror-text-marks',
        ], (CodeMirror, config, controlPanel, textMarks) => {
            var cm = CodeMirror.fromTextArea(textarea, config());

            cm.on('changes', cm => {
                textarea.value = cm.getValue();
            });

            controlPanel(cm);
            textMarks(cm);
        });
    }

    return function (target) {
        target.getSettings = wrapper.wrap(target.getSettings, function(o) {
            var settings = o();

            settings.setup = wrapper.wrap(settings.setup, (o, editor) => {
                o(editor);
                editor.on('ExecCommand', (e) => {
                    if (!e.isDefaultPrevented() && e.command === 'mceCodeEditor') {
                        waitFor(() => $('.tox-textarea')[0] || false).then(el => el && initEditor(el));
                    }
                });
            });

            return settings;
        });

        return target;
    };
});
