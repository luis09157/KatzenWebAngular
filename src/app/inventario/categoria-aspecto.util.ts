/** Spec 152 — cada categoría se reconoce por su ícono, su color y su nombre; nunca solo por el color. */
import { CategoriaProducto } from '../shared/inventario.models';

export interface AspectoCategoria {
  icono: string;
  color: string;
  fondo: string;
}

const ASPECTOS: Record<CategoriaProducto, AspectoCategoria> = {
  medicamento: { icono: 'medication', color: '#1d4ed8', fondo: '#e3ecfd' },
  vacuna: { icono: 'vaccines', color: '#6d28d9', fondo: '#eee8fd' },
  alimento: { icono: 'restaurant', color: '#3f6212', fondo: '#e9f4d3' },
  accesorio: { icono: 'shopping_bag', color: '#9a3565', fondo: '#fae5ef' },
  peluqueria: { icono: 'content_cut', color: '#0e6377', fondo: '#d9f2f8' },
  diagnostico: { icono: 'biotech', color: '#7a431d', fondo: '#f6e9dd' },
  quirurgico: { icono: 'medical_services', color: '#334155', fondo: '#e4e9ef' },
};
const OTRA: AspectoCategoria = { icono: 'inventory_2', color: '#51636a', fondo: '#eef2f3' };

/** Acepta también lo importado: «MEDICAMENTOS», «Vacunas», «Peluquería». */
export function aspectoCategoria(categoria: string | null | undefined): AspectoCategoria {
  const clave = String(categoria || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const mapa: Record<string, AspectoCategoria | undefined> = ASPECTOS;
  return mapa[clave] || mapa[clave.replace(/s$/, '')] || OTRA;
}
