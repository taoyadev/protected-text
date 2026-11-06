/**
 * Gemeinsame UI-Elemente - Schaltflächen, Beschriftungen, Zustände, Aktionen
 */

export const common = {
  // Aktionen
  actions: {
    save: 'Speichern',
    saving: 'Speichern…',
    saved: 'Gespeichert!',
    cancel: 'Abbrechen',
    delete: 'Löschen',
    confirm: 'Bestätigen',
    close: 'Schließen',
    submit: 'Absenden',
    export: 'Exportieren',
    import: 'Importieren',
    share: 'Teilen',
    reload: 'Neu laden',
    restore: 'Wiederherstellen',
    clear: 'Löschen',
    sending: 'Senden...',
    add: 'Hinzufügen',
    createNewTab: 'Neuer Tab',
    closeTab: 'Tab schließen',
  },

  // Zustände
  states: {
    legacyWriteWarning:
      'Diese ältere Notiz hat keinen Schreibschutz. Wer ihre Adresse kennt, kann den verschlüsselten Inhalt ersetzen oder löschen. Halten Sie die Adresse privat.',
    loading: 'Laden…',
    loadingNote: 'Notiz wird geladen…',
    notSavedYet: 'Noch nicht gespeichert',
    unsavedChanges: 'Nicht gespeicherte Änderungen',
    noChangesToSave: 'Keine Änderungen zum Speichern',
    noTabsOpen: 'Keine Tabs offen',
  },

  // Zeitbezogen
  time: {
    lastSaved: 'Zuletzt gespeichert',
  },

  // Statistiken
  stats: {
    words: 'Wörter',
    characters: 'Zeichen',
    lines: 'Zeilen',
    votes: 'Stimmen',
    vote: 'Stimme',
  },

  // Navigation
  navigation: {
    features: 'Funktionen',
    security: 'Sicherheit',
    securityAndPrivacy: 'Sicherheit & Datenschutz',
    faq: 'FAQ',
    roadmap: 'Roadmap',
    roadmapAndFeatureRequests: 'Roadmap & Feature-Anfragen',
    quickLinks: 'Quick Links',
    getInTouch: 'Kontakt',
    openNavigation: 'Navigation öffnen',
  },

  // Marke
  brand: {
    protectedText: 'Protected Text',
    protectedTextPro: 'Protected Text PRO',
  },

  // Sonstiges
  misc: {
    optional: 'optional',
    required: '*',
    characters: 'Zeichen',
  },

  // Platzhalter
  placeholders: {
    enterSiteName: 'Sitename eingeben…',
  },
};
