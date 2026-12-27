import type { Text } from './types'

export interface Game {
  id: string
  title: string
  /** Name on GitHub. */
  repo: string
  /** zip: a Windows build in its releases. python: installed with uv. web: runs in a window. */
  how: 'zip' | 'python' | 'web'
  url?: string
  shots: number
  line: Text
  tags: Text
}

const OWNER = 'cxnieto'
const game = (title: string, shots: number, tags: Text, line: Text): Game => ({ id: title.toLowerCase(), title, repo: title, how: 'zip', shots, tags, line })

export const games: Game[] = [
  game('Wickwarden', 3, { es: 'Shooter de hordas', en: 'Horde shooter' }, { es: 'De día compras y pones trampas. De noche defiendes la vela del pueblo de una horda que trepa muros.', en: 'By day you shop and set traps. By night you defend the village candle from a horde that climbs walls.' }),
  game('Emberwisp', 3, { es: 'Un solo botón', en: 'One button' }, { es: 'Teatro de sombras con un solo botón. La llama es tu luz y tu vida.', en: 'A shadow play with a single button. The flame is your light and your life.' }),
  game('Gridflare', 3, { es: 'Carreras', en: 'Racing' }, { es: 'Carreras callejeras con aspecto de cómic: tinta, tramas y cuatro distritos con atajos.', en: 'Street racing that looks like a comic: ink, halftone and four districts full of shortcuts.' }),
  game('Smorcery', 3, { es: 'Acción y plataformas', en: 'Action platformer' }, { es: "Un s'more espadachín. Si saltas dos veces dejas atrás tus piernas, y ellas siguen peleando.", en: "A sword-fighting s'more. Jump twice and you leave your legs behind, and they keep fighting." }),
  game('Parcelbot', 3, { es: 'Carrera sin fin', en: 'Runner' }, { es: 'Un robot repartidor en el turno de noche, con cinco distritos y clientes difíciles.', en: 'A delivery robot on the night shift, with five districts and clients who are hard to please.' }),
  game('Clawbonk', 3, { es: 'Reflejos', en: 'Reflexes' }, { es: 'Un juguete de martillazos a pilas: seis juguetes, treinta rondas y algo demasiado grande para su hoyo.', en: 'A whack-a-critter toy that runs on batteries: six toys, thirty rounds and something too big for its hole.' }),
  game('Moonfletch', 2, { es: 'Tiro con arco', en: 'Archery' }, { es: 'Tiro con arco de noche, dibujado como un grabado. Pocas flechas y un viento con ideas propias.', en: 'Archery at night, drawn like an engraving. Few arrows, and a wind with its own ideas.' }),
  game('Seedsort', 3, { es: 'Puzle', en: 'Puzzle' }, { es: 'Un puzle sobre árboles de búsqueda, dibujado como un herbario antiguo.', en: 'A puzzle about search trees, drawn like an old herbarium.' }),
  game('Moplight', 3, { es: 'Contrarreloj', en: 'Against the clock' }, { es: 'Eres un pan con un trapeador y tienes 60 segundos para dejar todo impecable.', en: "You're a bun with a mop and you have 60 seconds to leave the place spotless." }),
  game('Spinwake', 3, { es: 'Parkour', en: 'Parkour' }, { es: 'Parkour en primera persona contra el reloj, sobre las nubes.', en: 'First-person parkour against the clock, above the clouds.' }),
  game('Boomasaur', 2, { es: 'Clicker', en: 'Idle clicker' }, { es: 'Crías quince especies de dinosaurios y luego apuntas tú el meteorito.', en: 'You raise fifteen species of dinosaurs and then aim the meteor yourself.' })
]

/** Programs to work or study with. */
export const tools: Game[] = [
  { id: 'telar', title: 'Telar', repo: 'telar', how: 'zip', shots: 3, tags: { es: 'IDE de escritorio', en: 'Desktop IDE' }, line: { es: 'Un IDE con depurador, Git, cuadernos de Python y un agente que muestra cada cambio antes de guardarlo.', en: 'An IDE with a debugger, Git, Python notebooks and an agent that shows every change before saving it.' } },
  { id: 'study-tutor', title: 'Study Tutor', repo: 'study-tutor', how: 'python', shots: 1, tags: { es: 'Estudio', en: 'Study' }, line: { es: 'Convierte los PDF de una materia en una guía, tarjetas con su página y un repaso diario. Todo queda en tu PC.', en: 'Turns the PDFs of a course into a guide, cards with their page and a daily review. Everything stays on your PC.' } }
]

/** Experiments to try, not games to finish. */
export const demos: Game[] = [
  { id: 'grounded-npc', title: 'Grounded NPC', repo: 'grounded-npc', how: 'zip', shots: 2, tags: { es: 'Personajes con IA', en: 'AI characters' }, line: { es: 'Habla con los clientes de un restaurante. El modelo corre en tu PC con Ollama y el juego decide qué es posible.', en: 'Talk to the customers of a diner. The model runs on your PC with Ollama, and the game decides what is possible.' } },
  { id: 'dreamcart', title: 'Dreamcart', repo: 'dreamcart', how: 'web', url: 'https://cxnieto.github.io/dreamcart/', shots: 1, tags: { es: 'Red neuronal', en: 'Neural network' }, line: { es: 'Un juego sin código de juego: una red neuronal dibuja cada cuadro mientras juegas.', en: 'A game with no game code: a neural network draws every frame while you play.' } },
  { id: 'agent-arena', title: 'Agent Arena', repo: 'agent-arena', how: 'web', url: 'https://cxnieto.github.io/agent-arena/', shots: 1, tags: { es: 'IA de juegos', en: 'Game AI' }, line: { es: 'Seis tipos de inteligencia juegan el mismo juego táctico, y ves qué estaba pensando cada una.', en: 'Six kinds of AI play the same tactics game, and you see what each one was thinking.' } }
]

export const groups: { name: Text; line: Text; list: Game[] }[] = [
  { name: { es: 'Herramientas', en: 'Tools' }, line: { es: 'Para programar y estudiar.', en: 'To program and to study.' }, list: tools },
  { name: { es: 'Demos de IA', en: 'AI demos' }, line: { es: 'Experimentos para probar unos minutos.', en: 'Experiments to try for a few minutes.' }, list: demos }
]

export const apps = [...tools, ...demos]

export const items = [...games, ...apps]

export const repo = (g: Game) => `https://github.com/${OWNER}/${g.repo}`
export const latest = (g: Game, api = 'https://api.github.com') => (g.how === 'python' ? `${api}/repos/${OWNER}/${g.repo}/commits/main` : `${api}/repos/${OWNER}/${g.repo}/releases/latest`)
export const source = (g: Game, sha: string) => `${repo(g)}/archive/${sha}.zip`
