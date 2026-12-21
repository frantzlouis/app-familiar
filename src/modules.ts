// Catálogo de módulos. Al terminar una fase, se le pone `path` y deja de mostrarse como "Próximamente".
export type ModuleDef = {
  id: string;
  name: string;
  desc: string;
  phase: number;
  path?: string;
};

export const MODULES: ModuleDef[] = [
  { id: 'fertilidad', name: 'Fertilidad (Creighton)', desc: 'Registro diario y gráfica por ciclos', phase: 1, path: '/fertilidad' },
  { id: 'calendario', name: 'Calendario y compromisos', desc: 'Cumpleaños, eventos y avisos', phase: 2, path: '/calendario' },
  { id: 'economia', name: 'Economía', desc: 'Ingresos, deudas, cuentas y metas de ahorro', phase: 3, path: '/economia' },
  { id: 'salud', name: 'Salud', desc: 'Citas médicas y cartillas de vacunación', phase: 4 },
  { id: 'recetas', name: 'Recetas', desc: 'Recetario, plan semanal y lista del súper', phase: 5 },
  { id: 'tareas', name: 'Tareas de la casa', desc: 'Tareas por día y por persona', phase: 6 },
  { id: 'documentos', name: 'Documentos', desc: 'Documentos de la familia por categoría', phase: 7 },
  { id: 'hogar', name: 'Hogar y pertenencias', desc: 'Inventario, garantías, auto y verificación', phase: 7 },
  { id: 'profesional', name: 'Profesional', desc: 'Retos, planes de estudio y simulacros', phase: 8 },
  { id: 'escuela', name: 'Escuela', desc: 'Calendario SEP, juntas, tareas y calificaciones', phase: 9 }
];
