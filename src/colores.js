// =============================================================================
// Colores de las series
// =============================================================================
//
// El color sigue a la COSA, nunca a su lugar en la lista.
//
// El error que esto arregla
// -------------------------
// Antes el color salía del índice: el primero de la gráfica se pintaba naranja,
// el segundo azul, y así. Como las gráficas van ordenadas por ventas, cambiar
// de periodo reordenaba las barras y cada sección cambiaba de color. Mirabas la
// semana y Antojitos era naranja; mirabas el mes y el naranja era Clásicos. El
// color dejaba de significar algo y se volvía decoración que estorba, porque el
// ojo sí lo usa para reconocer.
//
// Cuántos colores caben de verdad
// -------------------------------
// Cinco. No es una elección de gusto: está medido.
//
// En estas gráficas las barras se ordenan por valor, así que cualquier par de
// secciones puede acabar pegado. Eso obliga a que CUALQUIER pareja de colores
// se distinga, no solo las vecinas de la paleta. Probé las 5,985 combinaciones
// de una lista de 21 tonos candidatos contra el validador de color —distancia
// en OKLab, con simulación de daltonismo protan y deutan— y con seis colores
// solo pasan cuatro combinaciones, todas obligando a meter dos rosas casi
// iguales. Con siete no pasa ninguna.
//
// Así que son cinco con identidad y gris para lo demás. Gris es honesto: dice
// "esto no tiene color propio". Repetir la paleta sería peor —dos barras del
// mismo color se leen como la misma cosa— y meter un sexto tono apretado sería
// fingir una distinción que el ojo no hace.
//
// Por qué no está el dorado que había antes
// -----------------------------------------
// Porque contra el naranja de la marca daba ΔE 12.9 a vista normal, por debajo
// del piso de 15. Juntos en la misma gráfica, Clásicos y Postres se veían casi
// iguales. El azul también se movió un paso (#2a78d6 → #257de0) porque mejora
// el peor par del conjunto de 16.3 a 18.0.
//
// El rojo NO entra a la paleta, ni siquiera para "Sin categoría": contra el
// naranja de la marca da ΔE 9.6, y además es el color de los errores y de los
// cambios negativos en toda la app. Una barra roja se leería como una alarma.
// =============================================================================

/**
 * Las cinco ranuras, en orden fijo. Validadas con --pairs all sobre fondo
 * blanco: peor pareja ΔE 18.0 a vista normal, 10.4 con daltonismo.
 *
 * El contraste de verde y rosa contra el blanco queda por debajo de 3:1, lo
 * cual es legal aquí porque toda gráfica de la app trae el nombre escrito al
 * lado y su tabla de números abajo. Si algún día se quita alguna de las dos
 * cosas, hay que subir esos dos tonos.
 */
export const PALETA = ['#ED6B1F', '#257de0', '#1baf7a', '#4a3aa7', '#c2185b'];

/** Para todo lo que no alcanzó ranura. No es un color de serie: es su ausencia. */
export const GRIS = '#BCADA2';

export const colorDeRanura = (i) =>
  (Number.isInteger(i) && i >= 0 && i < PALETA.length ? PALETA[i] : GRIS);

// ─── secciones del menú ──────────────────────────────────────────────────────

/**
 * El orden es el del catálogo (dc_cat_categorias.orden), copiado aquí a
 * propósito en vez de consultarlo.
 *
 * Consultarlo obligaría a esperar a la red para saber de qué color va cada
 * barra, y las gráficas cambiarían de color medio segundo después de aparecer
 * — justo el parpadeo que este archivo existe para quitar.
 *
 * Si algún día se agrega una sección al catálogo, va aquí también. Mientras no
 * esté, sale en gris: se ve, se cuenta y se suma; solo no tiene color propio.
 */
export const ORDEN_SECCIONES = [
  'Clásicos', 'Antojitos', 'Platillos', 'Postres', 'Bebidas',
  'Extras', 'Combos', 'Eventos', 'Servicio',
];

export function colorDeSeccion(nombre) {
  return colorDeRanura(ORDEN_SECCIONES.indexOf(nombre));
}

// ─── guisados ────────────────────────────────────────────────────────────────

/**
 * Los guisados no son una lista cerrada como las secciones —hay 22 y pueden
 * aparecer más—, así que la ranura sale de un ranking.
 *
 * Y el ranking se saca de TODA la historia, no del periodo elegido. Ahí está el
 * detalle: si se calculara con el filtro puesto, elegir otra semana volvería a
 * recorrer los colores y estaríamos en el mismo problema de antes. Con la
 * historia completa, la Deshebrada es naranja en enero, en agosto y en la
 * semana pasada.
 *
 * Devuelve una función para que cada pantalla la arme una vez y la use en todas
 * sus gráficas: así la barra y la línea del mismo guisado van del mismo color.
 */
export function hacerColorDeGuisado(filasPorMes) {
  const total = new Map();
  for (const f of filasPorMes || []) {
    const u = +f.unidades_atribuidas || 0;
    total.set(f.guisado, (total.get(f.guisado) || 0) + u);
  }
  const ranura = new Map(
    [...total.entries()]
      .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'es'))
      .slice(0, PALETA.length)
      .map(([guisado], i) => [guisado, i]));

  return (guisado) => (ranura.has(guisado) ? PALETA[ranura.get(guisado)] : GRIS);
}
