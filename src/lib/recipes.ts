// Recetas: lectura de ingredientes, escala de porciones y lista del súper.

export type Recipe = {
  id: string;
  name: string;
  description: string | null;
  servings: number;
  minutes: number | null;
  tags: string[];
  ingredients: string[];
  steps: string | null;
  notes: string | null;
  source: string | null;
};

export const TAGS = ['Desayuno', 'Comida', 'Cena', 'Colación', 'Apta para 1 año', 'Sin sal añadida', 'Vegetariana', 'Rápida', 'Para congelar', 'Con verduras'];
export const MEALS: [string, string][] = [['desayuno', 'Desayuno'], ['comida', 'Comida'], ['cena', 'Cena'], ['colacion', 'Colación']];

const UNITS = ['tazas', 'taza', 'cucharadas', 'cucharada', 'cdas', 'cda', 'cucharaditas', 'cucharadita', 'cditas', 'cdita', 'kg', 'g', 'gr', 'ml', 'l', 'litros', 'litro', 'piezas', 'pieza', 'pzas', 'pza', 'dientes', 'diente', 'latas', 'lata', 'paquetes', 'paquete', 'rebanadas', 'rebanada', 'manojos', 'manojo', 'ramas', 'rama', 'pizcas', 'pizca'];
const UNIT_CANON: Record<string, string> = {
  tazas: 'taza', cucharadas: 'cda', cucharada: 'cda', cdas: 'cda', cucharaditas: 'cdita', cucharadita: 'cdita', cditas: 'cdita',
  gr: 'g', litros: 'l', litro: 'l', piezas: 'pza', pieza: 'pza', pzas: 'pza', dientes: 'diente', latas: 'lata', paquetes: 'paquete',
  rebanadas: 'rebanada', manojos: 'manojo', ramas: 'rama', pizcas: 'pizca'
};
const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

export type Parsed = { qty: number | null; unit: string | null; item: string };

// "1 1/2 tazas de arroz" → { qty: 1.5, unit: 'taza', item: 'arroz' }
export function parseLine(line: string): Parsed {
  let s = line.trim().replace(/\s+/g, ' ');
  let qty: number | null = null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)\s*/))) qty = Number(m[1]) + Number(m[2]) / Number(m[3]);
  else if ((m = s.match(/^(\d+)\/(\d+)\s*/))) qty = Number(m[1]) / Number(m[2]);
  else if ((m = s.match(/^(\d+(?:[.,]\d+)?)?\s*([½¼¾⅓⅔])\s*/))) qty = (m[1] ? Number(m[1].replace(',', '.')) : 0) + FRACTIONS[m[2]];
  else if ((m = s.match(/^(\d+(?:[.,]\d+)?)\s*/))) qty = Number(m[1].replace(',', '.'));
  if (m) s = s.slice(m[0].length);
  let unit: string | null = null;
  const first = s.split(' ')[0]?.toLowerCase().replace(/[.,]$/, '');
  if (qty != null && first && UNITS.includes(first)) {
    unit = UNIT_CANON[first] ?? first;
    s = s.slice(s.split(' ')[0].length).trim();
  }
  s = s.replace(/^de\s+/i, '');
  return { qty, unit, item: s };
}

export function fmtQty(n: number): string {
  const r = Math.round(n * 100) / 100;
  const whole = Math.floor(r);
  const frac = r - whole;
  const f = Math.abs(frac - 0.5) < 0.02 ? '½' : Math.abs(frac - 0.25) < 0.02 ? '¼' : Math.abs(frac - 0.75) < 0.02 ? '¾' : Math.abs(frac - 1 / 3) < 0.02 ? '⅓' : Math.abs(frac - 2 / 3) < 0.02 ? '⅔' : frac > 0.01 ? String(frac).slice(1, 4) : '';
  if (f.startsWith('.')) return String(r);
  return whole ? `${whole}${f ? ' ' + f : ''}` : f || '0';
}

export function scaleLine(line: string, factor: number): string {
  if (factor === 1) return line;
  const p = parseLine(line);
  if (p.qty == null) return line;
  return [fmtQty(p.qty * factor), p.unit, p.item].filter(Boolean).join(' ');
}

const SECTIONS: [string, string[]][] = [
  ['Frutas y verduras', ['jitomate', 'tomate', 'cebolla', 'ajo', 'zanahoria', 'calabac', 'papa', 'chayote', 'espinaca', 'brócoli', 'brocoli', 'chile', 'cilantro', 'perejil', 'aguacate', 'limón', 'limon', 'plátano', 'platano', 'manzana', 'pera', 'naranja', 'fresa', 'mango', 'papaya', 'pepino', 'lechuga', 'elote', 'ejote', 'apio', 'betabel', 'camote', 'champiñ', 'pimiento', 'nopal', 'guayaba', 'melón', 'sandía', 'chícharo', 'chicharo', 'verdura']],
  ['Carnes, pollo y pescado', ['pollo', 'res', 'carne', 'cerdo', 'pescado', 'filete', 'atún', 'atun', 'salmón', 'camarón', 'jamón', 'pavo', 'molida']],
  ['Lácteos y huevo', ['leche', 'queso', 'yogur', 'crema', 'mantequilla', 'huevo', 'requesón', 'panela']],
  ['Tortillas y pan', ['tortilla', 'pan ', 'pan', 'bolillo', 'tostada']],
  ['Abarrotes', ['arroz', 'frijol', 'lenteja', 'garbanzo', 'avena', 'pasta', 'fideo', 'harina', 'aceite', 'sal', 'azúcar', 'azucar', 'canela', 'orégano', 'oregano', 'comino', 'pimienta', 'consomé', 'caldo', 'vinagre', 'miel', 'amaranto', 'chía', 'linaza', 'nuez', 'cacahuate', 'almendra', 'pasas', 'galleta', 'cereal', 'puré', 'salsa', 'mayonesa', 'vainilla', 'polvo para hornear']]
];
export const SECTION_ORDER = ['Frutas y verduras', 'Carnes, pollo y pescado', 'Lácteos y huevo', 'Tortillas y pan', 'Abarrotes', 'Otros'];

export function sectionOf(item: string): string {
  const s = item.toLowerCase();
  for (const [sec, words] of SECTIONS) if (words.some(w => s.includes(w))) return sec;
  return 'Otros';
}

// Junta ingredientes iguales (mismo nombre y unidad) sumando cantidades
export function aggregate(lines: { line: string; factor: number }[]): { name: string; qty: string; section: string }[] {
  const map = new Map<string, { name: string; unit: string | null; qty: number | null; count: number }>();
  for (const { line, factor } of lines) {
    const p = parseLine(line);
    if (!p.item) continue;
    const name = p.item.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    const key = `${name.toLowerCase()}|${p.unit ?? ''}`;
    const cur = map.get(key) ?? { name, unit: p.unit, qty: p.qty == null ? null : 0, count: 0 };
    if (p.qty != null && cur.qty != null) cur.qty += p.qty * factor;
    cur.count++;
    map.set(key, cur);
  }
  return [...map.values()].map(v => ({
    name: v.name,
    qty: v.qty != null && v.qty > 0 ? [fmtQty(v.qty), v.unit].filter(Boolean).join(' ') : '',
    section: sectionOf(v.name)
  }));
}

// ¿Qué ingredientes de esta receta están en la lista de "evitar"?
export function conflicts(recipe: Recipe, avoid: { person: string; ingredient: string }[]) {
  const text = recipe.ingredients.join('\n').toLowerCase();
  return avoid.filter(a => a.ingredient.trim() && text.includes(a.ingredient.trim().toLowerCase()));
}
