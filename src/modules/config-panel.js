// SPDX-License-Identifier: MIT
// Clean-room feature controls; host dependencies are resolved only while rendering.

const { DEFAULTS } = require('../store');
const { DICTIONARY } = require('../locales');

const CONFIG_KEY = 'dsh-matrix-theme';
const CONFIG_LOCALE = 'settings.matrix';
const GROUPS = [
  { key: 'sidebarGroup', fields: [
    { key: 'sidebarCollapse', type: 'choice', options: ['rail', 'hidden'] },
    { key: 'startupSidebar', type: 'choice', options: ['open', 'collapsed'] },
  ] },
  { key: 'cursorGroup', fields: [
    { key: 'cursorEnabled', type: 'boolean' },
    { key: 'cursorSmoothness', type: 'number', min: 15, max: 120, unit: 'unitMs', requires: ['cursorEnabled'] },
    { key: 'cursorBlink', type: 'boolean', requires: ['cursorEnabled'] },
    { key: 'cursorSize', type: 'choice', options: ['small', 'medium', 'large'], requires: ['cursorEnabled'] },
  ] },
  { key: 'disclosureGroup', fields: [
    { key: 'thinkEnabled', type: 'boolean' },
    { key: 'thinkAutoExpand', type: 'boolean', requires: ['thinkEnabled'], disabledWhen: { thinkAlwaysExpanded: true } },
    { key: 'thinkAlwaysExpanded', type: 'boolean', requires: ['thinkEnabled'] },
    // Height and completion controls act only on the native reasoning disclosure.
    { key: 'thinkMaxLines', type: 'number', min: 8, max: 40, unit: 'unitLines', requires: ['thinkEnabled'], disabledWhen: { thinkAlwaysExpanded: true } },
    { key: 'thinkCollapseDelayMs', type: 'number', min: 0, max: 5000, step: 100, unit: 'unitMs', requires: ['thinkEnabled'], disabledWhen: { thinkAlwaysExpanded: true } },
    { key: 'thinkCollapseMs', type: 'number', min: 0, max: 400, unit: 'unitMs', requires: ['thinkEnabled'], disabledWhen: { thinkAlwaysExpanded: true } },
    { key: 'toolAlwaysExpanded', type: 'boolean' },
  ] },
  { key: 'performanceGroup', fields: [
    { key: 'smoothScrollEnabled', type: 'boolean' },
    { key: 'turnRecycleEnabled', type: 'boolean' },
    { key: 'turnRecycleKeepTurns', type: 'number', min: 1, max: 50, unit: 'unitTurns', requires: ['turnRecycleEnabled'] },
    { key: 'turnRecycleMinutes', type: 'number', min: 0, max: 120, unit: 'unitMinutes', requires: ['turnRecycleEnabled'] },
  ] },
];

function fallbackTranslation(key) {
  const document = globalThis.document;
  const language = String(document?.documentElement?.lang || document?.lang || 'en').trim().toLowerCase().split(/[-_]/)[0];
  const dictionary = DICTIONARY[language] || DICTIONARY.en;
  return dictionary[key] ?? DICTIONARY.en[key] ?? key;
}

/**
 * Register the Matrix bundle's full-page configuration, never a General row.
 * The caller owns settings persistence, validation and locale registration.
 * @param {object} ctx Context exposing the keyed slot registry.
 * @param {{ getSnapshot: Function, subscribe: Function, setSettings: Function }} store
 * @returns {*} The host slot injection's disposable handle.
 */
function registerConfigPanel(ctx, store) {
  let runtime;
  const subscribe = (listener) => store.subscribe(listener);
  const getSnapshot = () => store.getSnapshot();

  function getRuntime() {
    if (runtime) return runtime;
    const React = require('react');
    const { jsx, jsxs } = require('react/jsx-runtime');
    let Switch = null;
    try {
      ({ Switch } = require('@deepseek-ai/dsh-client-ui-primitives'));
    } catch {
      // Older hosts can still expose every setting through an accessible button.
    }
    runtime = { React, jsx, jsxs, Switch };
    return runtime;
  }

  function ConfigPage({ t: translate }) {
    const { React, jsx, jsxs, Switch } = getRuntime();
    const snapshot = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const settings = snapshot?.settings || snapshot || {};
    const prefix = React.useId();
    // The keyed slot injects t; the locale service is only a registration API.
    const t = (key) => {
      const translated = typeof translate === 'function' ? translate(key) : undefined;
      return translated == null || translated === key ? fallbackTranslation(key) : translated;
    };

    const readValue = (field) => {
      const value = settings[field.key];
      if (field.type === 'boolean') return typeof value === 'boolean' ? value : DEFAULTS[field.key];
      if (field.type === 'choice') return field.options.includes(value) ? value : DEFAULTS[field.key];
      return Number.isFinite(value)
        ? Math.min(field.max, Math.max(field.min, Math.round(value))) : DEFAULTS[field.key];
    };

    const values = Object.fromEntries(GROUPS.flatMap((group) => group.fields.map((field) => [field.key, readValue(field)])));

    const renderControl = (field, value, id, descriptionId, disabled) => {
      const set = (next) => { if (!disabled) store.setSettings({ [field.key]: next }); };
      const accessible = { id, 'aria-labelledby': id + '-label', 'aria-describedby': descriptionId, 'aria-disabled': disabled };
      if (field.type === 'boolean') {
        const change = (next) => {
          const checked = typeof next === 'boolean' ? next : next?.target?.checked;
          if (typeof checked === 'boolean') set(checked);
        };
        return Switch ? jsx(Switch, {
          ...accessible,
          checked: value,
          disabled,
          onCheckedChange: change,
          onChange: change,
        }) : jsx('button', {
          ...accessible,
          className: 'mx-config-switch',
          type: 'button',
          role: 'switch',
          disabled,
          'aria-checked': value,
          onClick: () => set(!value),
          children: jsx('span', { className: 'mx-config-switch-thumb', 'aria-hidden': true }),
        });
      }
      if (field.type === 'choice') {
        return jsx('div', {
          ...accessible,
          className: 'mx-config-segments',
          role: 'radiogroup',
          children: field.options.map((option, index) => jsx('button', {
            className: 'mx-config-segment',
            type: 'button',
            role: 'radio',
            'aria-checked': value === option,
            disabled,
            tabIndex: !disabled && value === option ? 0 : -1,
            onClick: () => set(option),
            onKeyDown: (event) => {
              if (disabled) return;
              let next;
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % field.options.length;
              else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + field.options.length - 1) % field.options.length;
              else if (event.key === 'Home') next = 0;
              else if (event.key === 'End') next = field.options.length - 1;
              else return;
              event.preventDefault();
              set(field.options[next]);
              event.currentTarget.parentElement?.children[next]?.focus();
            },
            children: t(option),
          }, option)),
        });
      }
      return jsxs('div', {
        className: 'mx-config-range',
        children: [
          jsx('input', {
            ...accessible,
            type: 'range',
            disabled,
            'aria-valuetext': value + ' ' + t(field.unit),
            min: field.min,
            max: field.max,
            step: field.step ?? 1,
            value,
            onChange: (event) => {
              const next = Number(event.currentTarget.value);
              if (Number.isFinite(next)) set(Math.min(field.max, Math.max(field.min, Math.round(next))));
            },
          }),
          jsx('output', { htmlFor: id, className: 'mx-config-value', children: value + ' ' + t(field.unit) }),
        ],
      });
    };

    return jsxs('section', {
      className: 'mx-config',
      'data-mx-config-panel': '',
      'aria-labelledby': prefix + '-title',
      children: [
        jsxs('header', {
          className: 'mx-config-header',
          children: [
            jsxs('div', {
              className: 'mx-config-heading',
              children: [
                jsx('h2', { id: prefix + '-title', children: t('title') }),
                jsx('p', { children: t('description') }),
              ],
            }),
            jsx('button', {
              className: 'mx-config-reset mx-config-button--secondary',
              type: 'button',
              onClick: () => store.setSettings({ ...DEFAULTS }),
              children: t('resetDefaults'),
            }),
          ],
        }),
        ...GROUPS.map((group) => jsxs('fieldset', {
          className: 'mx-config-group',
          children: [
            jsx('legend', { children: t(group.key) }),
            ...group.fields.map((field) => {
              const id = prefix + '-' + field.key;
              const descriptionId = id + '-desc';
              const disabled = (field.requires?.some((key) => !values[key]) || false)
                || Object.entries(field.disabledWhen ?? {}).some(([key, value]) => values[key] === value);
              return jsxs('div', {
                className: 'mx-config-row' + (disabled ? ' mx-config-row--disabled' : ''),
                'data-mx-setting': field.key,
                'data-disabled': disabled ? 'true' : undefined,
                'aria-disabled': disabled,
                children: [
                  jsxs('div', {
                    className: 'mx-config-copy',
                    children: [
                      jsx(field.type === 'choice' ? 'span' : 'label', {
                        id: id + '-label', className: 'mx-config-label',
                        htmlFor: field.type === 'choice' ? undefined : id, children: t(field.key),
                      }),
                      jsx('p', { id: descriptionId, children: t(field.key + 'Desc') }),
                    ],
                  }),
                  jsx('div', {
                    className: 'mx-config-control',
                    children: renderControl(field, values[field.key], id, descriptionId, disabled),
                  }),
                ],
              }, field.key);
            }),
          ],
        }, group.key)),
      ],
    });
  }

  function MatrixConfigPanel(props) {
    if (props?.view !== 'page') return null;
    const { jsx } = getRuntime();
    return jsx(ConfigPage, props);
  }

  return ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: CONFIG_KEY,
    locale: CONFIG_LOCALE,
  }, MatrixConfigPanel));
}

module.exports = { registerConfigPanel };
