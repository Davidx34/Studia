'use client';

// Mejora 3: biblioteca de materiales interactiva para el estudiante.
// Cada material se ve tal como es (archivo, video o enlace), se puede escuchar si tiene texto y admite notas personales.
// Reusa el RLS que ya deja leer teaching_materials/material_chunks a estudiantes inscritos.
// La «lectura guiada» (texto por trozos con resumen de IA) se retiro el 2026-11-30: el profesor la encontro rara de leer.

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { BookOpen, Search, Sparkles } from 'lucide-react';
import { MaterialViewer } from './MaterialViewer';
import { ListenPanel } from './ListenPanel';
import { viewerKind, KIND_LABEL } from '@/lib/materials/viewer';

interface MaterialSummary {
  id: string;
  display_name: string;
  chunk_count: number | null;
  topics_detected: string[] | null;
  created_at: string;
  source_type: 'file' | 'link' | 'youtube' | 'notebooklm';
  filename?: string | null;
  mime_type: string | null;
  storage_path: string | null;
  external_url: string | null;
  external_title: string | null;
  external_favicon: string | null;
}

interface Chunk {
  id: string;
  chunk_index: number;
  content: string;
}

interface RelatedModule {
  id: string;
  title: string;
  difficulty_level: number | null;
}

export function LibraryClient({
  classroomId,
  classroomName,
  materials,
}: {
  classroomId: string;
  classroomName: string;
  materials: MaterialSummary[];
}) {
  const supabase = createClient();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<MaterialSummary | null>(null);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [notes, setNotes] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [relatedModules, setRelatedModules] = useState<RelatedModule[]>([]);
  // 'original': el archivo o video tal como es. 'audio': su texto leido en voz alta.
  const [tab, setTab] = useState<'original' | 'audio'>('original');

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.display_name.toLowerCase().includes(q) ||
        (m.topics_detected || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [materials, search]);

  const selectMaterial = async (m: MaterialSummary) => {
    setSelected(m);
    // Los apuntes no tienen archivo que mostrar: abren directo en «Escuchar».
    setTab(viewerKind(m) === 'apuntes' ? 'audio' : 'original');
    setChunks([]);
    setLoadingChunks(true);
    setNotesSaved(false);

    const [{ data: chunkRows }, { data: noteRow }, { data: moduleRows }] = await Promise.all([
      supabase
        .from('material_chunks')
        .select('id, chunk_index, content')
        .eq('material_id', m.id)
        .order('chunk_index'),
      supabase
        .from('study_notes')
        .select('notes_content')
        .eq('material_id', m.id)
        .maybeSingle(),
      supabase
        .from('content_modules')
        .select('id, title, difficulty_level')
        .eq('classroom_id', classroomId)
        .contains('source_material_ids', [m.id])
        .limit(5),
    ]);

    setChunks((chunkRows as Chunk[]) || []);
    setNotes((noteRow as any)?.notes_content || '');
    setRelatedModules((moduleRows as RelatedModule[]) || []);
    setLoadingChunks(false);
  };

  const saveNotes = async () => {
    if (!selected) return;
    setNotesSaving(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await supabase.from('study_notes').upsert(
        { student_id: user.id, material_id: selected.id, notes_content: notes, updated_at: new Date().toISOString() },
        { onConflict: 'student_id,material_id' }
      );
      setNotesSaved(true);
      setTimeout(() => setNotesSaved(false), 2000);
    }
    setNotesSaving(false);
  };

  return (
    <div className="theme-scope space-y-4">
      <div>
        <Link href={`/my-classes/${classroomId}`} className="inline-flex items-center min-h-[44px] text-sm text-fg-muted hover:text-fg transition motion-reduce:transition-none">
          ← {classroomName}
        </Link>
        <h1 className="text-2xl font-bold text-fg mt-1 flex items-center gap-2">
          <BookOpen aria-hidden="true" className="w-6 h-6 text-primary-text" /> Biblioteca de Clase
        </h1>
        <p className="text-fg-muted text-sm mt-1">{materials.length} materiales disponibles</p>
        {materials.length > 0 && (
          <Link
            href={`/my-classes/${classroomId}/study${selected ? `?m=${selected.id}` : ''}`}
            className="inline-flex items-center gap-2 mt-3 min-h-[44px] px-4 rounded-xl bg-primary text-on-primary hover:brightness-110 text-sm font-semibold transition motion-reduce:transition-none"
          >
            <Sparkles aria-hidden="true" className="w-4 h-4" /> Estudiar con fichas y flashcards
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr_260px] gap-4">
        {/* Sidebar */}
        <aside className="bg-surface rounded-lg border border-line p-4 space-y-3 lg:max-h-[70vh] lg:overflow-y-auto">
          <div className="relative">
            <Search aria-hidden="true" className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Buscar en materiales"
              placeholder="Buscar en materiales..."
              className="w-full min-h-[44px] pl-8 pr-2 py-2 rounded-lg bg-surface-2 border border-line text-base text-fg placeholder:text-fg-muted focus:outline-none focus:border-primary"
            />
          </div>

          {filteredMaterials.length === 0 && (
            <p className="text-sm text-fg-muted text-center py-6">
              {materials.length === 0 ? 'Aún no hay materiales disponibles.' : 'Ningún material coincide.'}
            </p>
          )}

          <div className="space-y-2">
            {filteredMaterials.map((m) => (
              <button
                key={m.id}
                onClick={() => selectMaterial(m)}
                aria-pressed={selected?.id === m.id}
                className={`w-full min-h-[44px] text-left p-3 rounded-lg border-2 transition motion-reduce:transition-none ${
                  selected?.id === m.id
                    ? 'bg-primary/15 border-primary'
                    : 'bg-surface-2 border-line hover:border-line-strong'
                }`}
              >
                <div className="text-sm font-medium text-fg truncate">{m.display_name}</div>
                <div className="text-xs text-fg-muted mt-0.5">{KIND_LABEL[viewerKind(m)]}</div>
              </button>
            ))}
          </div>
        </aside>

        {/* Viewer */}
        <main className="bg-surface rounded-lg border border-line p-5 min-h-[50vh]">
          {!selected ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16 text-fg-muted">
              <BookOpen aria-hidden="true" className="w-10 h-10 mb-3" />
              <p>Elige un material de la izquierda para verlo.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <h2 className="text-lg text-fg font-bold break-words">{selected.display_name}</h2>

              <div role="tablist" aria-label="Formas de ver el material" className="flex gap-1 border-b border-line">
                {([['original', viewerKind(selected) === 'video' ? 'Video' : 'Original'], ['audio', 'Escuchar']] as const)
                  .filter(([id]) => (id === 'original' ? viewerKind(selected) !== 'apuntes' : loadingChunks || chunks.length > 0))
                  .map(([id, label]) => (
                    <button
                      key={id}
                      role="tab"
                      aria-selected={tab === id}
                      onClick={() => setTab(id)}
                      className={`min-h-[44px] px-4 text-sm font-semibold border-b-2 -mb-px transition motion-reduce:transition-none ${
                        tab === id ? 'border-primary text-primary-text' : 'border-transparent text-fg-muted hover:text-fg'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
              </div>

              {tab === 'original' && viewerKind(selected) !== 'apuntes' && <MaterialViewer key={selected.id} material={selected} />}

              {tab === 'audio' && loadingChunks && <p className="text-fg-muted text-sm">Cargando contenido…</p>}
              {tab === 'audio' && !loadingChunks && chunks.length === 0 && <p className="text-fg-muted text-sm">Este material no tiene texto para escuchar.</p>}
              {tab === 'audio' && !loadingChunks && chunks.length > 0 && <ListenPanel key={selected.id} materialId={selected.id} chunks={chunks} />}

              {relatedModules.length > 0 && (
                <div className="pt-3 border-t border-line">
                  <h3 className="text-xs font-semibold text-fg-muted uppercase mb-2">Módulos que usan este material</h3>
                  <div className="flex flex-wrap gap-2">
                    {relatedModules.map((mod) => (
                      <Link
                        key={mod.id}
                        href={`/lesson/${mod.id}`}
                        className="inline-flex items-center min-h-[44px] text-xs px-3 rounded-lg bg-primary/10 border border-primary/30 text-primary-text hover:bg-primary/20 transition motion-reduce:transition-none"
                      >
                        {mod.title} →
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Notes panel */}
        <aside className="bg-surface rounded-lg border border-line p-4 space-y-2 lg:max-h-[70vh]">
          <h3 className="text-sm font-bold text-fg">Mis notas</h3>
          {!selected ? (
            <p className="text-xs text-fg-muted">Elige un material para tomar notas.</p>
          ) : (
            <>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                aria-label="Mis notas de este material"
                placeholder="Escribe tus notas aquí..."
                className="w-full h-40 resize-none rounded-lg bg-surface-2 border border-line text-base text-fg p-2.5 focus:outline-none focus:border-primary"
              />
              <button
                onClick={saveNotes}
                disabled={notesSaving}
                className={`w-full min-h-[44px] text-sm font-semibold rounded-lg transition motion-reduce:transition-none ${
                  notesSaved
                    ? 'bg-success/15 text-success border border-success/40'
                    : 'bg-primary text-on-primary hover:brightness-110'
                }`}
              >
                {notesSaved ? 'Guardado' : notesSaving ? 'Guardando…' : 'Guardar notas'}
              </button>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
