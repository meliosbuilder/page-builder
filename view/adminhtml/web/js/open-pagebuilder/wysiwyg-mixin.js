define([
    'Magento_Ui/js/lib/view/utils/async',
    'ko',
    'Melios_PageBuilder/js/utils/can-use-hotkeys'
], function ($, ko, canUseHotkeys) {
    'use strict';

    function openAllParents(cmp) {
        cmp.opened?.(true);
        cmp.activate?.();

        if (cmp.containers?.[0]) {
            openAllParents(cmp.containers[0]);
        }
    }

    function isAllParentsVisible(cmp) {
        if (cmp.visible === false || cmp.visible?.() === false) {
            return false;
        }

        if (cmp.containers?.[0]) {
            return isAllParentsVisible(cmp.containers[0]);
        }

        return true;
    }

    return function (target) {
        return target.extend({
            initialize: function () {
                $(document).on('keydown', (e) => {
                    if (!e.altKey || e.code !== 'Digit0') {
                        return;
                    }

                    if (!canUseHotkeys(e, 'select, :radio, :checkbox')) {
                        return;
                    }

                    if (this.pageBuilder && this.pageBuilder.isFullScreen()) {
                        return $('.pagebuilder-stage-wrapper.stage-full-screen .icon-pagebuilder-fullscreen-exit').click();
                    }

                    if (!isAllParentsVisible(this)) {
                        return;
                    }

                    if (this.modal && !this.modal.parent().hasClass('_show')) {
                        return;
                    }

                    var clickOnce = (selector, match = () => true) => {
                        var ran = false;
                        $(document.activeElement).blur();
                        $.async({ component: this, selector }, el => {
                            if (!ran && match(el)) {
                                $(el).click();
                                ran = true;
                            }
                        });
                    };

                    if (this.wysiwygConfigData().pagebuilder_content_snapshot) {
                        this.pageBuilder.stage.afterRenderDeferred.promise.then(() => clickOnce(this.overlaySelector));
                    } else {
                        // Overlay is rendered in snapshot mode only, otherwise use "Edit with Page Builder" button
                        clickOnce('button', el => ko.dataFor(el) === this);
                    }

                    openAllParents(this);
                });

                return this._super();
            }
        });
    };
});
