define([
    'jquery',
    'knockout',
    'mage/translate',
    'Magento_PageBuilder/js/events',
    'Melios_PageBuilder/js/utils/add',
    'Melios_PageBuilder/js/utils/open-edit',
    'Melios_PageBuilder/js/tree/content-types',
    'Melios_PageBuilder/js/tree/commands',
    'Melios_PageBuilder/js/tree/menu',
    'Melios_PageBuilder/js/tree/stage-scroll',
    'Melios_PageBuilder/js/utils/can-use-hotkeys'
], function ($, ko, $t, events, add, openEdit, types, Commands, menu, scrollIntoStage, canUseHotkeys) {
    'use strict';

    // Distance from the line between two rows where the pointer shows the inserter. The zone takes in the
    // edges of the rows, which are not highlighted there: a click selects a row only where it is highlighted.
    const INSERT_GAP = 4;
    // Rest on that line before the inserter appears: a move restarts the wait, so passing over it shows nothing
    const INSERT_DELAY = 150;
    // A move shorter than this, a hand resting on the mouse, doesn't restart the wait
    const INSERT_JITTER = 3;
    // Pause on a stage element before its row is highlighted, passing over it shows nothing
    const STAGE_HOVER_DELAY = 150;

    function Tree(pageBuilder, panel) {
        var edited = openEdit.currentEl();

        this.pageBuilder = pageBuilder;
        this.panel = panel;
        this.commands = new Commands(this);
        this.el = null;
        this.selected = edited?.stageId === pageBuilder.id ? edited.id : null;
        this.hovered = null;
        this.stageHovered = null;
        this.stagePointer = null;
        this.stageHoverTimer = null;
        this.focused = null;
        this.collapsed = new Set();
        this.search = null;
        this.inserter = null;
        this.insertAt = null;
        this.insertTimer = null;
        this.query = '';
        this.signature = null;
        this.renderTimer = null;

        events.on('stage:updateAfter', data => {
            if (data.stageId === pageBuilder.id) {
                this.schedule();
            }
        });
        events.on(`stage:${pageBuilder.id}:viewportChangeAfter`, () => this.schedule());

        events.on('contentType:editBefore', data => {
            if (data.contentType.stageId === pageBuilder.id) {
                this.select(data.contentType);
            }
        });
        $(document).on('modalclosed', '.pagebuilder_modal_form_pagebuilder_modal_form_modal', () => {
            this.selected = null;
            this.updateStates();
        });

        events.on('melios:add:after', data => {
            if (data.stageId === pageBuilder.id) {
                this.scrollStageWhenRendered(data.contentType);
            }
        });

        // Element under the pointer in a frame that replaces the stage
        events.on('melios:stage:hover', data => {
            if (data.stageId === pageBuilder.id) {
                this.setStageHovered(data.id);
            }
        });
    }

    Tree.prototype.mount = function (container) {
        this.mountSearch(container);
        this.el = $('<div class="mls-tree" role="tree">')
            .attr('aria-label', $t('Layers'))
            .appendTo(container)
            .on('click', '.mls-tree-eye', e => {
                var contentType = this.rowContentType(e.currentTarget);

                e.stopPropagation();

                if (contentType) {
                    this.commands.toggleHidden(contentType);
                }
            })
            .on('click', '.mls-tree-more', e => {
                var button = e.currentTarget,
                    rect = button.getBoundingClientRect();

                e.stopPropagation();

                if (menu.isOpenFor(button)) {
                    menu.close();
                } else {
                    this.openMenu(button.closest('.mls-tree-row'), { x: rect.left, y: rect.bottom + 2 }, button, e.detail === 0);
                }
            })
            .on('click', '.mls-tree-row', e => this.onClick(e))
            .on('contextmenu', '.mls-tree-row', e => {
                e.preventDefault();
                this.openMenu(e.currentTarget, { x: e.clientX, y: e.clientY });
            })
            .on('keydown', e => this.onKey(e))
            .on('focusin', '.mls-tree-row', e => {
                this.focused = e.currentTarget.dataset.id;
                this.updateStates();
            })
            .on('mouseover', '.mls-tree-row', e => {
                if (!this.inserterVisible()) {
                    this.hover(e.currentTarget.dataset.id);
                }
            })
            .on('mousemove', e => this.onMouseMove(e))
            .on('mouseleave', () => {
                this.showInserter(null);

                if (!this.el.children('.mls-menu-open').length) {
                    this.hover(null);
                }
            });

        this.inserter = $('<button type="button" class="mls-tree-insert" tabindex="-1">')
            .attr({ title: $t('Add'), 'aria-label': $t('Add') })
            .on('click', e => {
                var action = this.insertAt?.action;

                e.stopPropagation();
                this.showInserter(null);
                action?.();
            })[0];

        ['copy', 'cut', 'paste'].forEach(type => document.addEventListener(type, e => this.onClipboard(e), true));

        // Captured: previews stop the mouseover from bubbling
        document.addEventListener('mouseover', e => this.onStageMouseOver(e), true);
        document.addEventListener('mousemove', () => {
            if (this.stagePointer && this.stagePointer !== this.stageHovered) {
                this.waitForStageHover();
            }
        }, { capture: true, passive: true });
        document.addEventListener('mouseout', e => {
            if (!e.relatedTarget) {
                this.setStagePointer(null);
            }
        }, true);
    };

    Tree.prototype.mountSearch = function (container) {
        var id = `mls-tree-search-${this.pageBuilder.id}`,
            input,
            clear;

        this.search = $(`
            <div class="search-content-types mls-tree-search">
                <label></label>
                <a href="" class="close"></a>
                <input type="text" autocomplete="off">
            </div>
        `).appendTo(container);
        input = this.search.find('input').attr({
            id,
            placeholder: $t('Find items'),
            'aria-label': $t('Find items'),
        });
        clear = this.search.find('.close').attr('title', $t('Clear search')).hide();
        this.search.find('label').attr('for', id);

        input
            .on('input', () => this.setQuery(input.val()))
            .on('keydown', e => {
                if (e.key === 'Escape' && input.val()) {
                    this.setQuery('');
                } else if (e.key === 'ArrowDown') {
                    this.focusRow(this.el.children('.mls-tree-row')[0]);
                } else {
                    return;
                }

                e.preventDefault();
                e.stopPropagation();
            });
        clear.on('click', e => {
            e.preventDefault();
            this.setQuery('');
            input.trigger('focus');
        });
    };

    Tree.prototype.setQuery = function (value) {
        var input = this.search.find('input');

        if (input.val() !== value) {
            input.val(value);
        }

        this.search.find('.close').toggle(!!value);
        this.query = value.trim().toLowerCase();
        this.render();
    };

    Tree.prototype.schedule = function () {
        clearTimeout(this.renderTimer);
        this.renderTimer = setTimeout(() => this.render(), 50);
    };

    Tree.prototype.rows = function (all) {
        var rows = [],
            query = this.query,
            viewport = this.pageBuilder.viewport(),
            collect = (container, depth, parentDimmed) => {
                container.getChildren()().forEach(contentType => {
                    var hidden, row, start;

                    if (!contentType.config.form) {
                        if (contentType.getChildren) {
                            collect(contentType, depth, parentDimmed);
                        }
                        return;
                    }

                    hidden = types.hidden(contentType, viewport);
                    row = {
                        id: contentType.id,
                        depth,
                        label: contentType.config.label,
                        preview: types.preview(contentType),
                        empty: types.empty(contentType),
                        icon: contentType.config.icon || '',
                        thumb: types.thumbnail(contentType, viewport),
                        hidden,
                        dimmed: !!hidden || parentDimmed,
                        parent: false,
                        collapsed: !query && this.collapsed.has(contentType.id),
                        canHide: !!contentType.preview.getOptions?.()?.getOption('hideShow'),
                    };
                    rows.push(row);

                    if (contentType.getChildren) {
                        start = rows.length;
                        collect(contentType, depth + 1, row.dimmed);
                        row.parent = rows.length > start;

                        if (row.collapsed && !all) {
                            rows.length = start;
                        }
                    }

                    if (query && !row.parent && ![
                        row.label.toLowerCase(),
                        types.searchText(contentType),
                        row.empty ? $t('Empty').toLowerCase() : '',
                    ].join(' ').includes(query)) {
                        rows.pop();
                    }
                });
            };

        collect(this.pageBuilder.stage.rootContainer, 0, false);

        return rows;
    };

    Tree.prototype.render = function () {
        var rows, signature, focusedIndex, empty;

        clearTimeout(this.renderTimer);

        if (!this.el || this.panel.tab !== 'layers' || !this.pageBuilder.stage) {
            return;
        }

        rows = this.rows();
        signature = JSON.stringify({ searched: !!this.query, rows });

        if (signature !== this.signature) {
            this.signature = signature;
            focusedIndex = this.el.children('.mls-tree-row').index(document.activeElement);
            this.el.toggleClass('mls-searched', !!this.query);

            this.showInserter(null);

            if (rows.length) {
                this.el[0].replaceChildren(...rows.map(row => this.renderRow(row)), this.inserter);
            } else {
                empty = document.createElement('div');
                empty.className = 'mls-tree-empty';
                empty.textContent = this.query ? $t('No matching elements') : $t('No elements yet');
                this.el[0].replaceChildren(empty);

                // No rows to show the inserter between: its line is under the text, while the pointer is on the panel
                if (!this.query) {
                    $('<button type="button" class="mls-tree-insert mls-tree-empty-add" tabindex="-1">')
                        .attr({ title: $t('Add'), 'aria-label': $t('Add') })
                        .css({ '--mls-insert-y': empty.offsetTop + empty.offsetHeight + 'px', '--mls-depth': 0 })
                        .on('click', () => {
                            add.openSpotlight(this.pageBuilder, add.target(this.pageBuilder.stage.rootContainer, 'inside'));
                        })
                        .appendTo(this.el);
                }
            }

            if (focusedIndex !== -1) {
                this.focusRow(this.row(this.focused) ||
                    this.el.children('.mls-tree-row')[Math.min(focusedIndex, rows.length - 1)]);
            }
        }

        this.updateStates();
    };

    Tree.prototype.renderRow = function (row) {
        var el = document.createElement('div'),
            toggle = document.createElement('span'),
            typeIcon = document.createElement(row.thumb ? 'img' : 'i'),
            label = document.createElement('span'),
            preview,
            empty;

        el.className = 'mls-tree-row';
        el.classList.toggle('mls-dimmed', row.dimmed);
        el.dataset.id = row.id;
        el.title = row.preview ? `${row.label}: ${row.preview}` : row.label;
        el.tabIndex = -1;
        el.setAttribute('role', 'treeitem');
        el.setAttribute('aria-level', row.depth + 1);
        el.style.setProperty('--mls-depth', row.depth);

        toggle.className = 'mls-tree-toggle';

        if (row.parent) {
            el.setAttribute('aria-expanded', !row.collapsed);
        }

        if (row.thumb) {
            typeIcon.className = 'mls-tree-thumb';
            typeIcon.src = row.thumb;
            typeIcon.alt = '';
            typeIcon.loading = 'lazy';
        } else {
            typeIcon.className = row.icon;
        }
        label.className = 'mls-tree-label';
        label.textContent = row.label;

        if (row.preview) {
            preview = document.createElement('span');
            preview.className = 'mls-tree-preview';
            preview.textContent = row.preview;
            label.append(' ', preview);
        }

        if (row.empty) {
            empty = document.createElement('span');
            empty.className = 'mls-tree-preview mls-blank';
            empty.textContent = $t('Empty');
            label.append(' ', empty);
            el.title += ` (${empty.textContent})`;
        }

        el.append(toggle, typeIcon, label, this.renderActions(row));

        return el;
    };

    Tree.prototype.renderActions = function (row) {
        var actions = document.createElement('span'),
            eye = document.createElement(row.canHide ? 'button' : 'span'),
            more = document.createElement('button');

        actions.className = 'mls-tree-actions';

        if (row.canHide || row.hidden) {
            eye.className = 'mls-tree-eye';
            eye.classList.toggle('mls-on', !!row.hidden);
            eye.title = row.hidden ? this.hiddenTitle(row.hidden) : $t('Hide');
            eye.setAttribute('aria-label', eye.title);

            if (row.canHide) {
                eye.type = 'button';
                eye.tabIndex = -1;
            }

            actions.append(eye);
        }

        more.type = 'button';
        more.className = 'mls-tree-more';
        more.tabIndex = -1;
        more.title = $t('More actions');
        more.setAttribute('aria-label', more.title);
        more.setAttribute('aria-haspopup', 'menu');
        actions.append(more);

        return actions;
    };

    Tree.prototype.hiddenTitle = function (hidden) {
        var viewport = this.pageBuilder.viewports?.[hidden];

        return hidden === 'all' ? $t('Hidden') : $t('Hidden on %1').replace('%1', viewport?.label || hidden);
    };

    Tree.prototype.updateStates = function () {
        var rows = this.el?.children('.mls-tree-row'),
            stop = rows && (this.row(this.focused) || this.row(this.selected) || rows[0]),
            stageHovered = rows?.length ? this.stageHoveredRow() : null;

        rows?.each((i, row) => {
            var selected = row.dataset.id === this.selected;

            row.classList.toggle('mls-selected', selected);
            row.setAttribute('aria-selected', selected);
            row.classList.toggle('mls-hovered', row.dataset.id === this.hovered || row === stageHovered);
            row.tabIndex = row === stop ? 0 : -1;
        });
    };

    // Inside a collapsed parent the element has no row: that parent stands for it. A search ignores collapsing,
    // the element has no row there because it doesn't match.
    Tree.prototype.stageHoveredRow = function () {
        var row = this.row(this.stageHovered),
            contentType = !row && !this.query && this.stageHovered &&
                types.find(this.pageBuilder.stage.rootContainer, this.stageHovered);

        while (contentType && !row) {
            row = this.row(contentType.id);
            contentType = contentType.parentContentType;
        }

        return row;
    };

    Tree.prototype.row = function (id) {
        return id ? this.el.children(`[data-id="${CSS.escape(id)}"]`)[0] || null : null;
    };

    Tree.prototype.rowContentType = function (node) {
        var row = node.closest('.mls-tree-row');

        return row ? types.find(this.pageBuilder.stage.rootContainer, row.dataset.id) : null;
    };

    Tree.prototype.focusRow = function (row) {
        if (!row) {
            return;
        }

        row.focus({ preventScroll: true });
        this.scrollToRow(row);
    };

    Tree.prototype.setCollapsed = function (id, flag) {
        if (flag) {
            this.collapsed.add(id);
        } else {
            this.collapsed.delete(id);
        }

        this.render();
    };

    Tree.prototype.setCollapsedAtDepth = function (row, flag) {
        var depth = +row.getAttribute('aria-level') - 1;

        this.rows(true).forEach(r => {
            if (!r.parent || r.depth !== depth) {
                return;
            }

            if (flag) {
                this.collapsed.add(r.id);
            } else {
                this.collapsed.delete(r.id);
            }
        });

        this.render();
    };

    Tree.prototype.onClick = function (e) {
        var row = e.currentTarget,
            contentType = this.rowContentType(row);

        if (!contentType) {
            return;
        }

        if ($(e.target).closest('.mls-tree-toggle').length && row.hasAttribute('aria-expanded')) {
            if (this.query) {
                return;
            }

            if (e.metaKey || e.ctrlKey) {
                this.setCollapsedAtDepth(row, !this.collapsed.has(row.dataset.id));
            } else {
                this.setCollapsed(row.dataset.id, !this.collapsed.has(row.dataset.id));
            }
            return;
        }

        this.commands.edit(contentType);
    };

    Tree.prototype.onMouseMove = function (e) {
        var wasVisible = this.inserterVisible(),
            gap = this.query || e.buttons ? null : this.gapAt(e.clientY);

        if (e.target !== this.inserter) {
            this.showInserter(gap, e);
        }

        // No row is highlighted in the inserter's zone, so the inserter never takes a highlighted row's click
        if (gap || this.inserterVisible()) {
            this.hover(null);
        } else if (wasVisible || e.target.closest('.mls-tree-row')) {
            this.hover(e.target.closest('.mls-tree-row')?.dataset.id);
        }
    };

    Tree.prototype.inserterVisible = function () {
        return !!this.inserter?.classList.contains('mls-on');
    };

    /**
     * The line between two rows adds before the lower one, the line under the last row after the last
     * top level element.
     *
     * @return {{row, edge: 'top'|'bottom', contentType, where: 'before'|'after', depth}|null}
     */
    Tree.prototype.gapAt = function (y) {
        var rows = this.el.children('.mls-tree-row').get(),
            last = rows[rows.length - 1],
            gap = last ? this.rowGap(last) : 0,
            row,
            top;

        row = rows.find(el => Math.abs(y - el.getBoundingClientRect().top + gap / 2) <= INSERT_GAP);

        if (row) {
            return {
                row,
                edge: 'top',
                contentType: this.rowContentType(row),
                where: 'before',
                depth: +row.getAttribute('aria-level') - 1,
            };
        }

        if (last && Math.abs(y - last.getBoundingClientRect().bottom - gap / 2) <= INSERT_GAP) {
            top = rows.filter(el => el.getAttribute('aria-level') === '1').pop();

            return top ? { row: last, edge: 'bottom', contentType: this.rowContentType(top), where: 'after', depth: 0 } :
                null;
        }

        return null;
    };

    Tree.prototype.rowGap = function (row) {
        return parseFloat(getComputedStyle(row).marginTop);
    };

    // Drop line and inserter: in the middle of the gap above or under the row
    Tree.prototype.lineY = function (row, edge) {
        var gap = this.rowGap(row);

        return edge === 'top' ? row.offsetTop - gap / 2 : row.offsetTop + row.offsetHeight + gap / 2;
    };

    Tree.prototype.showInserter = function (gap, pointer) {
        var key = gap?.contentType && `${gap.contentType.id}:${gap.where}`,
            action;

        if (key !== this.insertAt?.key) {
            clearTimeout(this.insertTimer);
            this.insertTimer = null;
            action = key && this.commands.addAction(gap.contentType, gap.where);
            this.insertAt = action ? { key, action: action.action } : null;

            if (action) {
                this.inserter.style.setProperty('--mls-insert-y', this.lineY(gap.row, gap.edge) + 'px');
                this.inserter.style.setProperty('--mls-depth', gap.depth);
            }
        }

        if (!this.insertAt) {
            clearTimeout(this.insertTimer);
            this.insertTimer = null;
            this.inserter?.classList.remove('mls-on');
        } else if (!this.inserterVisible() && (!this.insertTimer || !pointer || !this.insertFrom ||
            Math.hypot(pointer.clientX - this.insertFrom.x, pointer.clientY - this.insertFrom.y) > INSERT_JITTER)) {
            clearTimeout(this.insertTimer);
            this.insertFrom = pointer && { x: pointer.clientX, y: pointer.clientY };
            this.insertTimer = setTimeout(() => {
                this.insertTimer = null;
                this.inserter.classList.add('mls-on');
                this.hover(null);
            }, INSERT_DELAY);
        }
    };

    Tree.prototype.openMenu = function (row, at, button, keyboard) {
        var contentType = this.rowContentType(row);

        if (!contentType) {
            return;
        }

        row.classList.add('mls-menu-open');
        menu.open(this.commands.menu(contentType), at, () => {
            row.classList.remove('mls-menu-open');
            this.hover(this.el[0].querySelector(':scope > .mls-tree-row:hover')?.dataset.id);

            if (row.isConnected) {
                row.focus({ preventScroll: true });
            }
        }, button, keyboard);
    };

    Tree.prototype.onKey = function (e) {
        var row = e.target.closest?.('.mls-tree-row'),
            rows = this.el.children('.mls-tree-row'),
            index = rows.index(row),
            contentType = row && this.rowContentType(row),
            expanded = row?.getAttribute('aria-expanded'),
            key = e.key,
            level,
            rect;

        if (!contentType || e.target !== row) {
            return;
        }

        if (key === 'ArrowUp' && index === 0) {
            this.search.find('input').trigger('focus');
        } else if (key === 'ArrowDown' || key === 'ArrowUp') {
            this.focusRow(rows[index + (key === 'ArrowDown' ? 1 : -1)]);
        } else if (key === 'Home' || key === 'End') {
            this.focusRow(key === 'Home' ? rows[0] : rows[rows.length - 1]);
        } else if (key === 'ArrowRight') {
            if (expanded === 'false') {
                this.setCollapsed(row.dataset.id, false);
            } else if (expanded === 'true') {
                this.focusRow(rows[index + 1]);
            }
        } else if (key === 'ArrowLeft') {
            if (expanded === 'true' && !this.query) {
                this.setCollapsed(row.dataset.id, true);
            } else {
                level = +row.getAttribute('aria-level');
                this.focusRow(rows.slice(0, index).get().reverse()
                    .find(previous => +previous.getAttribute('aria-level') < level));
            }
        } else if (key === 'ContextMenu' || (key === 'F10' && e.shiftKey)) {
            rect = row.getBoundingClientRect();
            this.openMenu(row, { x: rect.left + 24, y: rect.bottom }, null, true);
        } else if (!this.commands.onKey(e, contentType)) {
            return;
        }

        e.preventDefault();
        e.stopPropagation();
    };

    Tree.prototype.hoveredContentType = function () {
        var row = this.el?.[0].querySelector(':scope > .mls-tree-row:hover');

        return row ? this.rowContentType(row) : null;
    };

    // The row under the pointer, unless a field is being typed into or a text is selected, or the focused row
    Tree.prototype.onClipboard = function (e) {
        var row = this.el[0].contains(document.activeElement) && document.activeElement.closest('.mls-tree-row'),
            hovered = canUseHotkeys(e) && (e.type === 'paste' || !window.getSelection().toString()) && this.hoveredContentType(),
            contentType = hovered || (row && this.rowContentType(row));

        if (contentType && this.commands.clipboard(e, contentType)) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    };

    function outlined(contentType) {
        var element = contentType && types.stageElement(contentType);

        if (element && !element.classList.contains('pagebuilder-content-type')) {
            return element.querySelector(':scope > .pagebuilder-content-type') || element;
        }

        return element;
    }

    Tree.prototype.hover = function (id) {
        var root = this.pageBuilder.stage.rootContainer,
            previous,
            contentType;

        id = id || null;

        if (id === this.hovered) {
            return;
        }

        previous = this.hovered && types.find(root, this.hovered);
        contentType = id && types.find(root, id);
        $(outlined(previous)).removeClass('mls-tree-hover');
        $(outlined(contentType)).addClass('mls-tree-hover');
        this.hovered = id;
        events.trigger('melios:tree:hover', { stageId: this.pageBuilder.id, id });
        this.updateStates();
    };

    Tree.prototype.onStageMouseOver = function (e) {
        var el = e.target.closest?.('.pagebuilder-content-type'),
            contentType = el && !e.buttons && ko.dataFor(el)?.contentType;

        // A frame outside the stage reports its own elements: melios:stage:hover
        if (!el && e.target.tagName === 'IFRAME') {
            return;
        }

        while (contentType && !contentType.config.form) {
            contentType = contentType.parentContentType;
        }

        this.setStagePointer(contentType?.stageId === this.pageBuilder.id ? contentType.id : null);
    };

    // The row loses its highlight as soon as the pointer leaves the element
    Tree.prototype.setStagePointer = function (id) {
        this.stagePointer = id;
        clearTimeout(this.stageHoverTimer);

        if (id !== this.stageHovered) {
            this.setStageHovered(null);

            if (id) {
                this.waitForStageHover();
            }
        }
    };

    Tree.prototype.waitForStageHover = function () {
        clearTimeout(this.stageHoverTimer);
        this.stageHoverTimer = setTimeout(() => this.setStageHovered(this.stagePointer), STAGE_HOVER_DELAY);
    };

    Tree.prototype.setStageHovered = function (id) {
        if (id !== this.stageHovered) {
            this.stageHovered = id;
            this.updateStates();
        }
    };

    Tree.prototype.reveal = function (contentType) {
        this.scrollStageWhenRendered(contentType);
        events.trigger('melios:tree:reveal', { stageId: this.pageBuilder.id, contentType });
    };

    function showInParents(contentType) {
        var child = contentType,
            parent = child.parentContentType,
            tabs = [],
            index,
            preview;

        while (parent) {
            index = parent.getChildren?.()().indexOf(child);
            preview = parent.preview;

            if (child.config.name === 'slide' && preview.navigateToSlide && preview.activeSlide() !== index) {
                preview.navigateToSlide(index);
            } else if (child.config.name === 'tab-item' && preview.setActiveTab && preview.activeTab() !== index) {
                preview.setActiveTab(index);
                tabs.push(parent.id);
            }

            child = parent;
            parent = child.parentContentType;
        }

        return tabs;
    }

    Tree.prototype.scrollStage = function (contentType) {
        var tabs = showInParents(contentType),
            scroll = () => {
                var el = types.stageElement(contentType);

                if (el) {
                    scrollIntoStage(el);
                }
            };

        this.cancelStageScroll();

        if (!tabs.length) {
            scroll();
            return;
        }

        events.on('contentType:redrawAfter', data => {
            tabs = tabs.filter(id => id !== data.id);

            if (!tabs.length) {
                this.cancelStageScroll();
                scroll();
            }
        }, this.revealKey());
    };

    Tree.prototype.scrollStageWhenRendered = function (contentType) {
        if (types.stageElement(contentType)?.isConnected) {
            this.scrollStage(contentType);
            return;
        }

        this.cancelStageScroll();
        events.on('contentType:renderAfter', data => {
            if (data.id === contentType.id) {
                this.scrollStage(contentType);
            }
        }, this.revealKey());
    };

    Tree.prototype.cancelStageScroll = function () {
        events.off(this.revealKey());
    };

    Tree.prototype.revealKey = function () {
        return `melios-tree:${this.pageBuilder.id}:reveal`;
    };

    Tree.prototype.select = function (contentType) {
        var parent = contentType.parentContentType;

        this.selected = contentType.id;
        // Picked on the stage, not in the tree (a clicked row has the focus): center it, now and when
        // the panel resizes (the docked form opens)
        this.centerSelected = !this.el?.[0].contains(document.activeElement);

        while (parent) {
            this.collapsed.delete(parent.id);
            parent = parent.parentContentType;
        }

        this.render();
        this.scrollToSelected();
    };

    Tree.prototype.scrollToSelected = function () {
        this.scrollToRow(this.el?.children('.mls-selected')[0], this.centerSelected);
    };

    Tree.prototype.scrollToRow = function (row, center) {
        var rect, visible;

        if (!row || this.panel.tab !== 'layers') {
            return;
        }

        rect = row.getBoundingClientRect();
        visible = this.panel.visibleRect();

        if (rect.top >= visible.top && rect.bottom <= visible.bottom) {
            return;
        }

        if (center) {
            this.animateScroll(this.panel.body[0].scrollTop + (rect.top + rect.bottom) / 2 - (visible.top + visible.bottom) / 2);
        } else if (rect.top < visible.top) {
            this.panel.body[0].scrollTop -= visible.top - rect.top;
        } else if (rect.bottom > visible.bottom) {
            this.panel.body[0].scrollTop += rect.bottom - visible.bottom;
        }
    };

    /**
     * Animated, so the eye follows the row from where it was. Not the browser's smooth scroll: something
     * stops that one here. A call meanwhile retargets it.
     */
    Tree.prototype.animateScroll = function (top) {
        var body = this.panel.body[0],
            from = body.scrollTop,
            start = performance.now(),
            step;

        top = Math.max(0, Math.min(top, body.scrollHeight - body.clientHeight));
        cancelAnimationFrame(this.scrollFrame);

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(top - from) < 1) {
            body.scrollTop = top;
            return;
        }

        step = (now) => {
            var t = Math.min(1, (now - start) / 250);

            body.scrollTop = from + (top - from) * (1 - Math.pow(1 - t, 3)); // ease-out

            if (t < 1) {
                this.scrollFrame = requestAnimationFrame(step);
            }
        };
        this.scrollFrame = requestAnimationFrame(step);
    };

    return Tree;
});
