/**
 * Four values edited as All, V/H or Each (template Melios_PageBuilder/form/element/spacing-group):
 * margins and padding, border width and radius (Melios_PageBuilderPro/js/form/element/sides).
 *
 * Drag to change a value: the left edge of the input in All, the icons in V/H, an edge (or the centre
 * for all sides) of the Each box. Double click on it clears the value. Arrows step 1 (Shift: 10).
 * CSS shorthand ("10px 15px") fills the sides: pasted at once, typed when typing stops, on Enter or blur.
 *
 * options:
 *   label, placeholder, disabled (observable)
 *   observables: four read/write functions, top, right, bottom, left (corners: top-left, top-right...)
 *   write(sides, list): writes list[i] to observables[sides[i]] as one value update
 *   clean(value): value as shown and written ("10px" => "10" for margins)
 *   isValid(value): false marks the input
 *   min: lowest value a drag or arrow gives
 *   unit: of a dragged value that has none ("" for margins: plain numbers)
 *   modes: of 'all', 'axis', 'sides'
 *   corners: Each inputs on the corners of the box (border radius)
 *   finish(): after leaving an input
 */
define([
    'underscore',
    'ko',
    'mage/translate',
    'Melios_PageBuilder/js/utils/scrub'
], function (_, ko, $t, scrub) {
    'use strict';

    const MODES = ['all', 'axis', 'sides'];
    const TOKEN = /^(-?\d*\.?\d+)([a-z%]*)$/i;

    // Which sides an input writes, the first one is shown
    const INPUTS = {
        all: { sides: [0, 1, 2, 3], label: $t('all sides') },
        vertical: { sides: [0, 2], label: $t('top and bottom') },
        horizontal: { sides: [1, 3], label: $t('left and right') },
        top: { sides: [0], label: $t('top') },
        right: { sides: [1], label: $t('right') },
        bottom: { sides: [2], label: $t('bottom') },
        left: { sides: [3], label: $t('left') },
        'top-left': { sides: [0], label: $t('top left') },
        'top-right': { sides: [1], label: $t('top right') },
        'bottom-right': { sides: [2], label: $t('bottom right') },
        'bottom-left': { sides: [3], label: $t('bottom left') }
    };
    const MODE_INPUTS = {
        all: ['all'],
        axis: ['vertical', 'horizontal'],
        sides: ['top', 'right', 'bottom', 'left'],
        corners: ['top-left', 'top-right', 'bottom-right', 'bottom-left']
    };

    // Drag handles of the V/H inputs. All has no icon (the label drags), Each uses the box edges.
    const arrow = path => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
    const ICONS = {
        vertical: arrow('<path d="M12 3v18"/><path d="m8 7 4-4 4 4"/><path d="m8 17 4 4 4-4"/>'),
        horizontal: arrow('<path d="M3 12h18"/><path d="m7 8-4 4 4 4"/><path d="m17 8 4 4-4 4"/>')
    };

    function modeOf(values) {
        if (values.every(v => v === values[0])) {
            return 'all';
        }

        return values[0] === values[2] && values[1] === values[3] ? 'axis' : 'sides';
    }

    return function (options) {
        const { label, observables, clean, isValid, disabled, placeholder } = options;
        const write = options.write;
        const min = options.min ?? 0;
        const unit = options.unit ?? '';
        const finish = options.finish || (() => {});
        const allowed = options.modes || MODES;
        // Mode for the values, or the most inputs this group has (radius, no V/H: Each; gap, no Each: V/H)
        const fit = id => allowed.includes(id) ? id : allowed[allowed.length - 1];
        const eachInputs = options.corners ? MODE_INPUTS.corners : MODE_INPUTS.sides;
        const inputsOf = id => id === 'sides' ? eachInputs : MODE_INPUTS[id];
        const values = () => observables.map(o => clean(o()));
        const set = list => write([0, 1, 2, 3], list);
        const mode = ko.observable('all');
        // Values before switching to fewer inputs, see setMode
        let stash = null;
        const collapse = ([t, r, b, l], to) => {
            if (to === 'all') {
                return [t, t, t, t];
            }

            return to === 'axis' ? [t, r, t, r] : [t, r, b, l];
        };

        // A number keeps its unit: "6" => "7", "6px" => "7px", "" => "1" + unit
        const nudge = (from, delta) => {
            const match = String(from || '0').match(TOKEN);

            if (!delta || !match) {
                return from;
            }

            const number = Math.round((parseFloat(match[1]) + delta) * 100) / 100;

            return Math.min(999, Math.max(min, number)) + (match[2] || unit);
        };

        const canNudge = v => v === '' || TOKEN.test(v);

        // Double click on a drag handle: back to default (empty), like the range slider
        const unset = sides => {
            if (!disabled()) {
                write(sides, sides.map(() => ''));
            }
        };

        // Horizontal drag from a handle (false: no default action for the Knockout event binding)
        const drag = (event, apply) => {
            scrub(event.currentTarget, event, apply);

            return false;
        };

        // All sides at once: the centre of the Each box. Zero (or empty) sides stay
        // as they are, unless every side is zero.
        const scrubAll = (data, event) => {
            const start = values();

            if (disabled() || !start.every(canNudge)) {
                return true;
            }

            const moving = start.map(v => !!parseFloat(v));
            const all = !moving.includes(true);

            return drag(event, delta => set(start.map((v, i) => all || moving[i] ? nudge(v, delta) : v)));
        };

        const grow = to => {
            to = fit(to);
            if (MODES.indexOf(to) > MODES.indexOf(mode())) {
                mode(to);
            }
        };

        // Mode change re-renders the inputs: find the container first, focus after render
        const focusInput = (container, index) => setTimeout(() => {
            const input = container?.querySelectorAll('input')[index];

            input?.focus();
            // Caret at the end, nothing selected
            input?.setSelectionRange(input.value.length, input.value.length);
        });

        // Returns the index of the input to focus.
        // All, or top in Each: CSS shorthand, "10px 15px" => top/bottom 10, left/right 15.
        // V/H, two values: the input's own sides, "10 20" in V => top 10, bottom 20; "5 8" in H => left 5, right 8.
        // V/H, more values: CSS shorthand.
        // Later side in Each: values go on side by side from it, "15 9" in right => right 15, bottom 9.
        const split = (text, key) => {
            const parts = text.trim().split(/\s+/).map(clean);
            const start = INPUTS[key].sides[0];

            if (mode() === 'axis' && parts.length === 2 && allowed.includes('sides')) {
                const pair = key === 'vertical' ? [0, 2] : [3, 1];
                const list = values();

                list[pair[0]] = parts[0];
                list[pair[1]] = parts[1];
                set(list);
                mode('sides');

                return pair[1];
            }

            if (mode() !== 'sides' || start === 0) {
                const [t, r = t, b = t, l = r] = parts.slice(0, 4);

                set([t, r, b, l]);
                grow(parts.length === 2 ? 'axis' : 'sides');

                return inputsOf(mode()).length - 1;
            }

            const list = values();
            const count = Math.min(parts.length, 4 - start);

            parts.slice(0, count).forEach((v, i) => {
                list[start + i] = v;
            });
            set(list);
            mode('sides');

            return start + count - 1;
        };

        const createInput = key => {
            const { sides, label: sideLabel } = INPUTS[key];
            // Text with spaces stays in the input only (no half-typed preview),
            // split when typing stops, on Enter or blur
            let shorthand = null;
            let timer;
            const value = ko.pureComputed({
                read: () => clean(observables[sides[0]]()),
                write: raw => {
                    shorthand = /\s/.test(String(raw).trim()) ? raw : null;
                    if (shorthand === null) {
                        write(sides, sides.map(() => clean(raw)));
                    }
                }
            });
            const containerOf = event => event.target.closest('.mls-spacing-inputs');
            // Splits typed shorthand, returns where to focus: {container, index}
            const commit = event => {
                clearTimeout(timer);
                if (shorthand === null) {
                    return null;
                }

                const container = containerOf(event);
                const index = split(shorthand, key);

                shorthand = null;
                // Same mode keeps the inputs: refresh the one holding the typed text
                value.notifySubscribers(value());

                return { container, index };
            };

            return {
                side: key,
                value: value,
                icon: ICONS[key] || '',
                ariaLabel: `${label} ${sideLabel}`,
                // V/H and Each inputs are narrow: a dash says "not set"
                placeholder: key === 'all' ? placeholder : '–',
                scrubTitle: $t('Drag to change, double-click to clear'),
                invalid: ko.pureComputed(() => !isValid(value())),

                // Pasted shorthand splits at once, focus goes to the last input
                paste: (data, event) => {
                    const text = (event.originalEvent || event).clipboardData.getData('text');

                    if (!/\s/.test(text.trim())) {
                        return true;
                    }

                    const container = containerOf(event);

                    focusInput(container, split(text, key));

                    return false;
                },

                // Pause in typing splits like Enter; focus moves on only if it's still here
                input: (data, event) => {
                    const target = event.target;

                    clearTimeout(timer);
                    timer = setTimeout(() => {
                        const focused = document.activeElement === target;
                        const next = commit({ target });

                        if (next && focused) {
                            focusInput(next.container, next.index);
                        }
                    }, 400);

                    return true;
                },

                // Leaving the input splits typed shorthand, focus stays where the user went.
                // Not "change": instant preview triggers it on every input event.
                blur: (data, event) => {
                    commit(event);
                    finish();

                    return true;
                },

                keydown: (data, event) => {
                    if (event.key === 'Enter') {
                        const next = commit(event);

                        if (next) {
                            focusInput(next.container, next.index);

                            return false;
                        }

                        return true;
                    }

                    const direction = { ArrowUp: 1, ArrowDown: -1 }[event.key];

                    if (!direction || !canNudge(value())) {
                        return true;
                    }

                    value(nudge(value(), direction * (event.shiftKey ? 10 : 1)));

                    return false;
                },

                // Double click on the drag handle: back to default
                reset: () => unset(sides),

                // V/H icon, Each box edge
                scrub: (data, event) => {
                    if (disabled() || !canNudge(value())) {
                        return true;
                    }

                    const start = value();

                    return drag(event, delta => value(nudge(start, delta)));
                }
            };
        };

        const inputs = _.mapObject(INPUTS, (config, key) => createInput(key));

        return {
            label: label,
            setValues: set,
            modesLabel: $t('%1 input mode').replace('%1', label),
            sidesLabel: $t('%1 per side').replace('%1', label),
            scrubTitle: $t('Drag to change, double-click to clear'),
            scrubAll: scrubAll,
            resetAll: () => unset([0, 1, 2, 3]),
            disabled: disabled,
            mode: mode,
            values: values,
            modes: [
                { id: 'all', label: $t('All') },
                { id: 'axis', label: 'V/H' },
                { id: 'sides', label: $t('Each') }
            ].filter(m => allowed.includes(m.id)),
            inputs: ko.pureComputed(() => inputsOf(mode()).map(key => inputs[key])),

            // Fewer inputs keep the first value of what they merge. The values before that are kept,
            // so switching back restores them, until the values change (typing, drag, undo...)
            setMode: ({ id }) => {
                if (stash && !_.isEqual(values(), collapse(stash, mode()))) {
                    stash = null;
                }

                const base = stash || values();
                const keep = stash || (MODES.indexOf(id) < MODES.indexOf(mode()) ? values() : null);

                set(collapse(base, id));
                stash = keep;
                mode(id);
            },

            // Mode for the current values (initial value)
            resetMode: () => mode(fit(modeOf(values()))),

            // Values from outside (undo, other inputs) may need more inputs, never fewer
            expandMode: () => grow(modeOf(values()))
        };
    };
});
