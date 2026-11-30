// La escena de mision que abre cada pregunta de la leccion. El Impostor no esta: su juego dibuja la propia con los sospechosos.
import { PixelSprite } from './PixelSprite';
import { suspect, type Sprite } from './sprites';
import { BLOCK, CARDS, CHEST, FLASK, GAVEL, HOURGLASS, LINK, LOCK, SCROLL, SIREN } from './icons';

interface Scene {
  mission: string;
  goal: string;
  icon: Sprite;
  hero: number;
}

export const QUESTION_SCENES: Record<string, Scene> = {
  multiple_choice: { mission: 'Misión: elige bien', goal: 'Solo una opción es la correcta.', icon: BLOCK, hero: 0 },
  true_false: { mission: 'Misión: ¿verdad o trampa?', goal: 'Decide si lo que dice es cierto.', icon: BLOCK, hero: 1 },
  fill_blank: { mission: 'Misión: el pergamino', goal: 'Al pergamino le faltan palabras.', icon: SCROLL, hero: 2 },
  short_answer: { mission: 'Misión: el informe', goal: 'Escríbelo con tus propias palabras.', icon: SCROLL, hero: 3 },
  match: { mission: 'Misión: une los cables', goal: 'Conecta cada concepto con lo suyo.', icon: LINK, hero: 1 },
  el_descifrador: { mission: 'Misión: abre el candado', goal: 'Descubre la palabra secreta.', icon: LOCK, hero: 2 },
  linea_del_tiempo: { mission: 'Misión: ordena el tiempo', goal: 'Pon cada paso en su lugar.', icon: HOURGLASS, hero: 3 },
  categorias_rapidas: { mission: 'Misión: los cofres', goal: 'Cada cosa va en su cofre, antes de que se acabe el tiempo.', icon: CHEST, hero: 0 },
  flashcard_rapida: { mission: 'Misión: memoria', goal: 'Encuentra todas las parejas.', icon: CARDS, hero: 1 },
  alquimia_conceptual: { mission: 'Misión: el laboratorio', goal: 'Encuentra el puente que une las dos ideas.', icon: FLASK, hero: 2 },
  cuarto_crisis: { mission: 'Misión: emergencia', goal: 'Elige el protocolo antes de que se acabe el tiempo.', icon: SIREN, hero: 0 },
  juicio_conocimiento: { mission: 'Misión: el juicio', goal: '¡Objeta el párrafo que tiene el error!', icon: GAVEL, hero: 3 },
};

export function QuestionScene({ type, done }: { type: string; done: boolean }) {
  const scene = QUESTION_SCENES[type];
  if (!scene) return null;
  // Franja compacta: las respuestas deben quedar a la vista sin desplazarse.
  return (
    <div className="px-box mb-4 flex items-stretch overflow-hidden">
      <div className="px-scene px-scene-compact flex items-end gap-1 px-2 pt-2 shrink-0">
        <PixelSprite sprite={suspect(scene.hero, done ? 'happy' : 'neutral')} size={44} className={done ? 'px-pop' : 'px-bob'} />
        <PixelSprite sprite={scene.icon} size={32} className="mb-1" />
      </div>
      <div className="flex-1 min-w-0 self-center px-3 py-2">
        <p className="px-title text-primary-text">{scene.mission}</p>
        <p className="text-sm font-semibold text-fg">{scene.goal}</p>
      </div>
    </div>
  );
}
