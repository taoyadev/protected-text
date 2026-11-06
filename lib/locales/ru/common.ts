/**
 * Общие элементы интерфейса - кнопки, метки, состояния, действия
 */

export const common = {
  // Действия
  actions: {
    save: 'Сохранить',
    saving: 'Сохранение…',
    saved: 'Сохранено!',
    cancel: 'Отмена',
    delete: 'Удалить',
    confirm: 'Подтвердить',
    close: 'Закрыть',
    submit: 'Отправить',
    export: 'Экспорт',
    import: 'Импорт',
    share: 'Поделиться',
    reload: 'Перезагрузить',
    restore: 'Восстановить',
    clear: 'Очистить',
    sending: 'Отправка...',
    add: 'Добавить',
    createNewTab: 'Новая вкладка',
    closeTab: 'Закрыть вкладку',
  },

  // Состояния
  states: {
    legacyWriteWarning:
      'У этой старой заметки нет защиты от записи. Любой, кто знает её адрес, может заменить или удалить зашифрованное содержимое. Храните адрес в тайне.',
    loading: 'Загрузка…',
    loadingNote: 'Загрузка заметки…',
    notSavedYet: 'Еще не сохранено',
    unsavedChanges: 'Несохраненные изменения',
    noChangesToSave: 'Нет изменений для сохранения',
    noTabsOpen: 'Нет открытых вкладок',
  },

  // Связанное со временем
  time: {
    lastSaved: 'Последнее сохранение',
  },

  // Статистика
  stats: {
    words: 'слов',
    characters: 'символов',
    lines: 'строк',
    votes: 'голосов',
    vote: 'голос',
  },

  // Навигация
  navigation: {
    features: 'Возможности',
    security: 'Безопасность',
    securityAndPrivacy: 'Безопасность и конфиденциальность',
    faq: 'Часто задаваемые вопросы',
    roadmap: 'Дорожная карта',
    roadmapAndFeatureRequests: 'Дорожная карта и запросы функций',
    quickLinks: 'Быстрые ссылки',
    getInTouch: 'Связаться с нами',
    openNavigation: 'Открыть навигацию',
  },

  // Бренд
  brand: {
    protectedText: 'Protected Text',
    protectedTextPro: 'Protected Text PRO',
  },

  // Разное
  misc: {
    optional: 'необязательно',
    required: '*',
    characters: 'символов',
  },

  // Заполнители
  placeholders: {
    enterSiteName: 'Введите имя сайта…',
  },
};
