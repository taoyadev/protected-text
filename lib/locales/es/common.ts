/**
 * Elementos comunes de la interfaz - botones, etiquetas, estados, acciones
 */

export const common = {
  // Acciones
  actions: {
    save: 'Guardar',
    saving: 'Guardando…',
    saved: '¡Guardado!',
    cancel: 'Cancelar',
    delete: 'Eliminar',
    confirm: 'Confirmar',
    close: 'Cerrar',
    submit: 'Enviar',
    export: 'Exportar',
    import: 'Importar',
    share: 'Compartir',
    reload: 'Recargar',
    restore: 'Restaurar',
    clear: 'Limpiar',
    sending: 'Enviando...',
    add: 'Añadir',
    createNewTab: 'Nueva pestaña',
    closeTab: 'Cerrar pestaña',
  },

  // Estados
  states: {
    legacyWriteWarning:
      'Esta nota antigua no tiene protección de escritura. Quien conozca su dirección puede reemplazar o eliminar su contenido cifrado. Mantén la dirección privada.',
    loading: 'Cargando…',
    loadingNote: 'Cargando nota…',
    notSavedYet: 'Aún no guardado',
    unsavedChanges: 'Cambios sin guardar',
    noChangesToSave: 'No hay cambios para guardar',
    noTabsOpen: 'Ninguna pestaña abierta',
  },

  // Relacionado con el tiempo
  time: {
    lastSaved: 'Último guardado',
  },

  // Estadísticas
  stats: {
    words: 'palabras',
    characters: 'caracteres',
    lines: 'líneas',
    votes: 'votos',
    vote: 'voto',
  },

  // Navegación
  navigation: {
    features: 'Características',
    security: 'Seguridad',
    securityAndPrivacy: 'Seguridad y Privacidad',
    faq: 'Preguntas Frecuentes',
    roadmap: 'Hoja de Ruta',
    roadmapAndFeatureRequests: 'Hoja de Ruta y Solicitudes de Características',
    quickLinks: 'Enlaces Rápidos',
    getInTouch: 'Contáctanos',
    openNavigation: 'Abrir navegación',
  },

  // Marca
  brand: {
    protectedText: 'Protected Text',
    protectedTextPro: 'Protected Text PRO',
  },

  // Varios
  misc: {
    optional: 'opcional',
    required: '*',
    characters: 'caracteres',
  },

  // Marcadores de posición
  placeholders: {
    enterSiteName: 'Ingrese el nombre del sitio…',
  },
};
