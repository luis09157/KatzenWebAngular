export interface VideoTemporada {
  id: string;
  titulo: string;
  descripcion: string;
  src: string;
  poster: string;
}

const NAVIDAD: VideoTemporada = {
  id: 'navidad-2026',
  titulo: '¡Feliz Navidad!',
  descripcion: 'Los mejores regalos no vienen envueltos: ya están en casa.',
  src: 'assets/videos/navidad-2026.mp4',
  poster: 'assets/videos/navidad-2026.jpg',
};

const ANIO_NUEVO: VideoTemporada = {
  id: 'feliz-2027',
  titulo: '¡Feliz 2027!',
  descripcion: 'Con consejos para cuidarlos de la pirotecnia en Año Nuevo.',
  src: 'assets/videos/feliz-2027.mp4',
  poster: 'assets/videos/feliz-2027.jpg',
};

/** Desde el 26 de diciembre el video de Año Nuevo pasa al primer lugar. */
const ANIO_NUEVO_PRIMERO = new Date(2026, 11, 26);
/** Primer día sin videos: el 6 de enero (Reyes) todavía se ven. */
const FIN_TEMPORADA = new Date(2027, 0, 7);

/** Videos de fiestas que tocan en la fecha dada; lista vacía = la sección no se muestra. */
export function videosDeTemporada(hoy: Date): VideoTemporada[] {
  if (hoy >= FIN_TEMPORADA) {
    return [];
  }
  return hoy >= ANIO_NUEVO_PRIMERO ? [ANIO_NUEVO, NAVIDAD] : [NAVIDAD, ANIO_NUEVO];
}
