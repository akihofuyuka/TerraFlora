/*! @license AGPL-3.0 | Author: akihofuyuka */
import './polyfills';
import { createApp } from 'vue';
import './style.css';
import App from './App.vue';
import { i18n, initLocale, t } from './i18n';
import { translateNativeErrorMessage } from './i18n/nativeErrors';
import { registerErrorDefaultsProvider, registerErrorMessageTranslator } from './core/errors';
import { reportError, store } from './store';
import { initTheme } from './utils/theme';

initTheme();

registerErrorMessageTranslator(translateNativeErrorMessage);
registerErrorDefaultsProvider(() => ({
  unknownError: t('errors.runtime.unknownError'),
  operationFailed: t('errors.runtime.operationFailed'),
  defaultSuggestion: t('errors.runtime.defaultSuggestion'),
  reportHeader: t('errors.runtime.reportHeader'),
  reportVersion: t('errors.runtime.reportVersion'),
  reportTime: t('errors.runtime.reportTime'),
  reportCode: t('errors.runtime.reportCode'),
  reportTitle: t('errors.runtime.reportTitle'),
  reportDetail: t('errors.runtime.reportDetail'),
  reportContext: t('errors.runtime.reportContext'),
  reportEnv: t('errors.runtime.reportEnv'),
  reportStack: t('errors.runtime.reportStack'),
}));

const app = createApp(App);
app.use(i18n);

app.config.errorHandler = (err, _instance, info) => {
  reportError(err, {
    code: 'UNEXPECTED',
    title: t('errors.runtime.renderError'),
    context: { vueHook: info },
  });
};

window.addEventListener('unhandledrejection', (event) => {
  reportError(event.reason, {
    code: 'UNEXPECTED',
    title: t('errors.runtime.unhandledRejection'),
  });
});

window.addEventListener('error', (event) => {
  if (event.error) {
    reportError(event.error, {
      code: 'UNEXPECTED',
      title: t('errors.runtime.uncaughtError'),
      context: { filename: event.filename, lineno: event.lineno, colno: event.colno },
    });
  }
});

void initLocale().finally(() => {
  app.mount('#app');
});

if ('serviceWorker' in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshing && !store.isModified && !store.player) {
      refreshing = true;
      window.location.reload();
    }
  });
}
