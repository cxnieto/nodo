import type { Fault, Lang, Text } from '../../shared/types'

const t = (es: string, en: string): Text => ({ es, en })

export const text = {
  install: t('Instalar', 'Install'), play: t('Jugar', 'Play'), playing: t('En juego', 'Playing'), update: t('Actualizar', 'Update'),
  pause: t('Pausar', 'Pause'), resume: t('Continuar', 'Resume'), cancel: t('Cancelar', 'Cancel'), retry: t('Reintentar', 'Try again'), repair: t('Instalar de nuevo', 'Install again'),
  queued: t('En espera', 'Waiting'), download: t('Descargando', 'Downloading'), paused: t('En pausa', 'Paused'), verify: t('Comprobando el archivo', 'Checking the file'), unpack: t('Instalando', 'Installing'),
  prepare: t('Preparando Python', 'Getting Python ready'), setup: t('Instalando', 'Installing'), open: t('Abrir', 'Open'), inUse: t('Abierto', 'Open now'), stop: t('Cerrar app', 'Close app'),
  appsTab: t('Programas', 'Programs'), mapTab: t('Mapa', 'Map'), mapHint: t('Elige un nodo o muévete con las flechas. Las líneas entre proyectos son reales: uno usa, corre o revisa al otro.', 'Pick a node or move with the arrow keys. The lines between projects are real: one uses, runs or reviews the other.'), mapLabel: t('Mapa de proyectos', 'Map of projects'),
  code: t('Ver el código', 'See the code'), private: t('Código privado', 'Private code'), command: t('Se usa en la terminal. Con uv instalado:', 'It is used in the terminal. With uv installed:'), copy: t('Copiar', 'Copy'), copied: t('Copiado', 'Copied'),
  askTitle: t('Tu asistente quiere instalar', 'Your assistant wants to install'), askText: t('Nadie más puede aceptar por ti. Si no lo pediste, elige No.', 'Nobody else can accept for you. If you did not ask for it, choose No.'), yes: t('Sí, instalar', 'Yes, install'), no: t('No', 'No'),
  assistant: t('Control por voz o por un asistente', 'Control by voice or by an assistant'), assistantText: t('NEO y cualquier programa compatible con MCP pueden abrir y actualizar tus juegos y programas. Para instalar, siempre te preguntan aquí.', 'NEO and any program that speaks MCP can open and update your games and programs. To install, they always ask you here.'), assistantCopy: t('Copiar configuración MCP', 'Copy MCP settings'),
  left: t('faltan', 'left'), of: t('de', 'of'),
  manage: t('Opciones', 'Options'), close: t('Cerrar', 'Close'), settings: t('Ajustes', 'Settings'), news: t('Novedades', "What's new"),
  folder: t('Abrir carpeta', 'Open folder'), shortcut: t('Acceso directo en el escritorio', 'Desktop shortcut'), shortcutDone: t('Acceso directo creado', 'Shortcut created'), page: t('Ver el código en GitHub', 'See the code on GitHub'),
  uninstall: t('Desinstalar', 'Uninstall'), sure: t('¿Desinstalar? Tu partida guardada no se borra.', 'Uninstall? Your saved game is kept.'),
  version: t('Versión', 'Version'), played: t('Jugado', 'Played'), used: t('Usado', 'Used'), last: t('Última vez', 'Last time'), never: t('Aún no', 'Not yet'), size: t('Espacio', 'Size'),
  check: t('Buscar actualizaciones', 'Check for updates'), checking: t('Buscando', 'Checking'), updateAll: t('Actualizar todo', 'Update all'), offline: t('Sin conexión. Puedes jugar lo que ya instalaste.', "You're offline. You can play what is already installed."),
  offlineApps: t('Sin conexión. Puedes abrir lo que ya instalaste.', "You're offline. You can open what is already installed."), sureApp: t('¿Desinstalar? Lo que guardaste no se borra.', 'Uninstall? What you saved is kept.'),
  library: t('Carpeta de instalación', 'Install folder'), change: t('Cambiar', 'Change'), folderNote: t('Vale para lo próximo que instales. Lo instalado se queda donde está.', 'For what you install next. What is installed stays where it is.'), free: t('libres', 'free'),
  language: t('Idioma', 'Language'), auto: t('Actualizar todo al abrir Nodo', 'Update everything when Nodo opens'), minimize: t('Minimizar Nodo mientras juegas', 'Minimize Nodo while you play'),
  games: t('Juegos', 'Games'), windowsOnly: t('Los juegos son para Windows.', 'The games are for Windows.')
} satisfies Record<string, Text>

export const faults: Record<Fault, Text> = {
  offline: t('No hay conexión con GitHub. Lo descargado se conserva.', "Can't reach GitHub. What was downloaded is kept."),
  limit: t('GitHub pide esperar un poco. Prueba otra vez en una hora.', 'GitHub asks to wait a little. Try again in an hour.'),
  missing: t('No encuentro la versión para Windows en GitHub.', "Can't find the Windows version on GitHub."),
  space: t('No hay espacio en el disco. Libera un poco o cambia la carpeta en Ajustes.', 'The disk is full. Free some space or change the folder in Settings.'),
  damaged: t('El archivo llegó dañado y lo borré. Descárgalo otra vez.', 'The file arrived damaged, so I deleted it. Download it again.'),
  unsafe: t('El archivo intenta escribir fuera de su carpeta. No lo instalé.', "The file tries to write outside its folder. I didn't install it."),
  noexe: t('El archivo no trae el programa.', "The file doesn't contain the program."),
  running: t('Ciérralo primero.', 'Close it first.'),
  write: t('Windows no me deja escribir en esa carpeta. Cambia la carpeta en Ajustes.', "Windows won't let me write to that folder. Change it in Settings."),
  launch: t('No abrió. Instálalo de nuevo.', "It didn't open. Install it again."),
  unknown: t('Algo falló. Prueba otra vez.', 'Something failed. Try again.')
}

export const bytes = (n: number, lang: Lang) => (n >= 1 << 30 ? `${(n / (1 << 30)).toLocaleString(lang, { maximumFractionDigits: 1 })} GB` : `${Math.round(n / (1 << 20)).toLocaleString(lang)} MB`)

export function time(ms: number) {
  const min = Math.round(ms / 60000)
  return min < 60 ? `${Math.max(min, ms > 0 ? 1 : 0)} min` : `${Math.floor(min / 60)} h ${min % 60} min`
}

export function ago(at: number, lang: Lang) {
  const min = (at - Date.now()) / 60000
  const say = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (min > -60) return say.format(Math.min(0, Math.round(min)), 'minute')
  if (min > -1440) return say.format(Math.round(min / 60), 'hour')
  return say.format(Math.round(min / 1440), 'day')
}
