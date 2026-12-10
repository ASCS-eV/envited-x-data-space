import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'

import deDE from './common/i18n/de_DE.json'
import enGB from './common/i18n/en_GB.json'

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      'en-GB': { translation: enGB },
      'de-DE': { translation: deDE },
    },
    fallbackLng: 'en-GB',
    interpolation: { escapeValue: false },
  })

export default i18n
