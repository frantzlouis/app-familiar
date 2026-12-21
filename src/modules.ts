// Catálogo de módulos. Al terminar una fase, se le pone `path` y deja de mostrarse como "Pronto".
export type ModuleDef = {
  id: string;
  name: string;      // nombre largo (encabezados)
  short: string;     // nombre corto (cuadrícula de Inicio)
  desc: string;
  phase: number;
  icon: string;
  fg: string;
  bg: string;
  path?: string;
};

export const MODULES: ModuleDef[] = [
  { id: 'fertilidad', name: 'Fertilidad (Creighton)', short: 'Fertilidad', desc: 'Registro diario y gráfica por ciclos', phase: 1, icon: 'heart', fg: '#B4235A', bg: '#FBE4EC', path: '/fertilidad' },
  { id: 'calendario', name: 'Calendario y compromisos', short: 'Calendario', desc: 'Cumpleaños, eventos y avisos', phase: 2, icon: 'cal', fg: '#2D5B8A', bg: '#E2ECF6', path: '/calendario' },
  { id: 'economia', name: 'Economía', short: 'Economía', desc: 'Gastos, ingresos, deudas, cuentas y metas', phase: 3, icon: 'wallet', fg: '#1F6B4F', bg: '#DFF1E8', path: '/economia' },
  { id: 'salud', name: 'Salud', short: 'Salud', desc: 'Citas médicas, vacunas y fichas de salud', phase: 4, icon: 'cross', fg: '#B3261E', bg: '#FBE3E1', path: '/salud' },
  { id: 'recetas', name: 'Recetas', short: 'Recetas', desc: 'Recetario, plan semanal y lista del súper', phase: 5, icon: 'pot', fg: '#9A5B00', bg: '#FBEBD2', path: '/recetas' },
  { id: 'tareas', name: 'Tareas de la casa', short: 'Tareas', desc: 'Tareas por día y por persona', phase: 6, icon: 'check', fg: '#5B3E8F', bg: '#ECE5F6', path: '/tareas' },
  { id: 'documentos', name: 'Documentos', short: 'Documentos', desc: 'Documentos de la familia por categoría', phase: 7, icon: 'doc', fg: '#37474F', bg: '#E6EBEE', path: '/documentos' },
  { id: 'hogar', name: 'Hogar y pertenencias', short: 'Hogar', desc: 'Inventario, garantías, auto y verificación', phase: 7, icon: 'house', fg: '#7A4A1E', bg: '#F3E7DA', path: '/hogar' },
  { id: 'profesional', name: 'Profesional', short: 'Profesional', desc: 'Retos, planes de estudio y simulacros', phase: 8, icon: 'cap', fg: '#1D5E7A', bg: '#DDEFF6', path: '/profesional' },
  { id: 'escuela', name: 'Escuela', short: 'Escuela', desc: 'Calendario SEP, juntas, tareas y calificaciones', phase: 9, icon: 'book', fg: '#8A5A00', bg: '#FFF1C9' }
];
