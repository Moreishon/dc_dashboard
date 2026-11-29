// =============================================================================
// Importación mensual
// =============================================================================
//
// El camino: elegir archivo → leerlo → clasificar lo que no se reconoce →
// revisar qué se va a reemplazar → subir → resultado.
//
// Dos reglas que no se negocian
// -----------------------------
// 1. Si aparece un modificador o un producto que no está en el catálogo, la
//    importación SE DETIENE. No se adivina. Un guisado nuevo clasificado a ojo
//    contamina el histórico y nadie se entera hasta que los números no cuadran
//    meses después.
//
// 2. Cada mes se sube por separado. Si el archivo trae tres meses y el segundo
//    falla, el primero ya quedó guardado y solo hay que repetir los que falten.
// =============================================================================

import { useState, useEffect, useRef } from 'react';
import { armarCatalogos, procesar, TIPOS_VALIDOS } from '../poster.js';
import {
  traerCatalogos, traerPeriodos, importarMes, traerCobertura,
  guardarModificadores, guardarProductos,
  AGREGADOS, refrescarAgregado, traerFrescura,
} from '../datos.js';
import {
  C, tarjeta, etiqueta, campo, boton, botonSecundario, botonApagado,
  nota, rejilla, pesos, numero, nombreMes, fechaLarga, fechaCorta, rangoLegible,
} from '../estilo.js';

// ─── piezas sueltas, fuera del componente para que React no las remonte ──────

function Dato({ etiqueta: et, valor, ancho }) {
  return (
    <div style={{ flex: ancho || 1, minWidth: '90px' }}>
      <div style={{ fontSize: '10.5px', color: C.tinta4, textTransform: 'uppercase',
                    letterSpacing: '0.07em', fontWeight: 600, marginBottom: '3px' }}>
        {et}
      </div>
      <div style={{ fontSize: '17px', fontWeight: 600, color: C.tinta,
                    fontVariantNumeric: 'tabular-nums' }}>
        {valor}
      </div>
    </div>
  );
}

function Paso({ n, de, texto }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px',
                  marginBottom: '16px' }}>
      <div style={{ flex: 1, height: '4px', background: C.lineaFuerte,
                    borderRadius: '2px', overflow: 'hidden' }}>
        <div style={{ width: `${(n / de) * 100}%`, height: '100%',
                      background: C.terracota, transition: 'width .3s' }} />
      </div>
      <span style={{ fontSize: '12px', color: C.tinta3, whiteSpace: 'nowrap' }}>
        {texto}
      </span>
    </div>
  );
}

/** Cuántos días distintos trae el archivo, contando solo los que tienen ventas. */
function diasEntreFechas(desde, hasta) {
  if (!desde || !hasta) return 0;
  const [a1, m1, d1] = desde.split('-').map(Number);
  const [a2, m2, d2] = hasta.split('-').map(Number);
  // Date a mediodía: en UTC−6 construirlo a medianoche corre la fecha un día.
  const x = new Date(a1, m1 - 1, d1, 12);
  const y = new Date(a2, m2 - 1, d2, 12);
  return Math.round((y - x) / 86400000) + 1;
}

function FilaMes({ mes, yaExiste }) {
  // El rango exacto que trae el archivo para este mes. Importa cuando se sube
  // por semana: no es lo mismo reemplazar el mes entero que tres días.
  const dias = mes.detalle.map((d) => d.fecha).sort();
  const desde = dias[0], hasta = dias[dias.length - 1];
  const mesCompleto = desde?.endsWith('-01') &&
    new Date(+hasta.slice(0, 4), +hasta.slice(5, 7), 0).getDate() === +hasta.slice(8, 10);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px',
                  padding: '11px 0',
                  borderBottom: `1px solid ${C.linea}` }}>
      {/* Manda el RANGO DE FECHAS, no el mes. Octavio sube por día o por
          semana, y encabezar con "Septiembre 2026" hacía pensar que se iba a
          reemplazar el mes entero. Lo que se reemplaza son los días que trae el
          archivo, y eso es lo que tiene que estar en grande. */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: '15px' }}>
          {mesCompleto
            ? nombreMes(mes.periodo)
            : (desde === hasta
                ? fechaLarga(desde)
                : rangoLegible(desde, hasta))}
        </div>
        <div style={{ fontSize: '12.5px', color: C.tinta3 }}>
          {mesCompleto
            ? 'mes completo'
            : `${diasEntreFechas(desde, hasta)} ${diasEntreFechas(desde, hasta) === 1 ? 'día' : 'días'}`}
          {' · '}{numero(mes.detalle.length)} renglones
        </div>
      </div>
      <div style={{ textAlign: 'right', flex: 'none' }}>
        <div style={{ fontWeight: 600, fontSize: '15px',
                      fontVariantNumeric: 'tabular-nums' }}>
          {pesos(mes.ingresos)}
        </div>
        <div style={{ fontSize: '11.5px',
                      color: yaExiste ? C.aviso : C.bien, fontWeight: 600 }}>
          {yaExiste ? 'reemplaza esos días' : 'nuevo'}
        </div>
      </div>
    </div>
  );
}

// ─── pantalla ────────────────────────────────────────────────────────────────

const TIPOS_ELEGIBLES = TIPOS_VALIDOS.filter((t) => t !== 'AMBIGUO')
  .concat(['AMBIGUO']);

const AYUDA_TIPO = {
  GUISADO: 'El relleno principal: deshebrada, chicharrón, papa con chorizo.',
  EXTRA: 'Algo que se agrega y se cobra aparte.',
  PETICION: 'Una indicación sin costo: sin crema, poca salsa.',
  VARIANTE: 'Una forma del mismo producto: de maíz, integral.',
  COMPOSICION: 'Cómo se arma el pedido, no qué lleva.',
  CANT_SURTIDO: 'Un número que dice cuántas piezas trae.',
  AMBIGUO: 'Es guisado si va primero y extra si va después. Úsalo solo si de verdad depende del lugar.',
};

// =============================================================================
// Los agregados mensuales
// =============================================================================
//
// Va FUERA de Importar, como todo lo demás en este proyecto: un componente
// definido adentro es un componente distinto en cada render, y React desmonta
// lo que había. Aquí eso se vería como una barra de avance que se reinicia
// sola.
//
// Lo que hace es el arreglo de un error de fondo: hasta hoy nada refrescaba las
// vistas materializadas. Ni dc_importar_mes, ni la app. Corrieron el día de la
// instalación y nunca más, así que cada importación dejaba la mitad del tablero
// un mes más atrás que la otra, en silencio.
// =============================================================================

function Agregados({ estado, onRefrescar }) {
  const { corriendo, hechos, actual, fallos, hecho, frescura } = estado;
  const atrasados = (frescura || []).filter(
    (f) => f.mes_en_ventas && f.mes_en_agregado && f.mes_en_agregado < f.mes_en_ventas);

  return (
    <div style={tarjeta()}>
      <h2 style={{ fontSize: '17px', fontWeight: 600, marginBottom: '4px' }}>
        Agregados mensuales
      </h2>
      <p style={{ fontSize: '13px', color: C.tinta3, marginBottom: '14px',
                  lineHeight: 1.55 }}>
        Las gráficas de mes a mes —la evolución de guisados, los precios
        estimados de los extras— no leen de las ventas directamente, sino de un
        resumen que hay que recalcular. Desde ahora se recalcula solo al
        terminar de importar; este botón es para hacerlo a mano.
      </p>

      {atrasados.length > 0 && !corriendo && (
        <div style={{ ...nota('aviso'), marginBottom: '14px' }}>
          <b>Van atrasados.</b> Hay ventas hasta{' '}
          {nombreMes(atrasados[0].mes_en_ventas)} y el resumen llega a{' '}
          {nombreMes(atrasados[0].mes_en_agregado)}. Las cifras del periodo
          elegido están bien; lo que se queda corto son las gráficas por mes.
        </div>
      )}

      {corriendo && (
        <div style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '13.5px', color: C.tinta2, marginBottom: '8px' }}>
            {actual} · {hechos} de {AGREGADOS.length}
          </div>
          <div style={{ height: '6px', background: C.papelHondo,
                        borderRadius: '3px', overflow: 'hidden' }}>
            <div style={{ width: `${(hechos / AGREGADOS.length) * 100}%`,
                          height: '100%', background: C.naranja,
                          transition: 'width .25s' }} />
          </div>
        </div>
      )}

      {/* Un fallo aquí NUNCA se pinta como error rojo: la importación ya quedó
          bien y los datos están completos. Lo único que pasa es que una vista
          de resumen no se recalculó, y se puede reintentar sin consecuencias. */}
      {!corriendo && fallos.length > 0 && (
        <div style={{ ...nota('aviso'), marginBottom: '14px' }}>
          <b>{fallos.length === 1 ? 'Un resumen no se recalculó'
                                  : `${fallos.length} resúmenes no se recalcularon`}.</b>{' '}
          Tus ventas están completas y guardadas — esto es solo el recálculo.
          Puedes volver a darle sin ningún riesgo.
          <ul style={{ margin: '8px 0 0 18px', padding: 0 }}>
            {fallos.map((f) => (
              <li key={f.nombre} style={{ fontSize: '12.5px', marginBottom: '2px' }}>
                {f.nombre} — {f.error}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!corriendo && hecho && fallos.length === 0 && (
        <div style={{ ...nota('bien'), marginBottom: '14px' }}>
          Listo, los {AGREGADOS.length} resúmenes quedaron al día.
        </div>
      )}

      <button onClick={onRefrescar} disabled={corriendo}
              style={{ ...botonSecundario(), ...(corriendo ? botonApagado : {}) }}>
        {corriendo ? 'Recalculando…' : 'Recalcular ahora'}
      </button>
    </div>
  );
}

export default function Importar({ perfil, esAncho, cobertura, alImportar }) {
  const [etapa, setEtapa] = useState('elegir');
  const [error, setError] = useState('');
  const [catalogos, setCatalogos] = useState(null);
  const [periodosBD, setPeriodosBD] = useState([]);
  const [lectura, setLectura] = useState(null);
  const [avance, setAvance] = useState({ hechos: 0, total: 0, mes: '' });
  const [resultados, setResultados] = useState([]);
  const [tiposElegidos, setTiposElegidos] = useState({});
  const [prodsElegidos, setProdsElegidos] = useState({});
  const [guardandoCat, setGuardandoCat] = useState(false);
  const [agregados, setAgregados] = useState({
    corriendo: false, hechos: 0, actual: '', fallos: [], hecho: false, frescura: [],
  });

  const archivoProductos = useRef(null);
  const archivoVentas = useRef(null);
  const [nombreProductos, setNombreProductos] = useState('');
  const [nombreVentas, setNombreVentas] = useState('');
  // Los archivos viven en el ESTADO, no solo en la ref del <input>.
  //
  // Las refs apuntan a elementos que solo existen mientras etapa === 'elegir'.
  // En cuanto se pasa a 'leyendo' o a 'clasificar', React los desmonta y las
  // refs quedan en null. Leerlas después de ese momento —aunque sea un
  // milisegundo después, al otro lado de un await— devuelve nada.
  //
  // Eso causó dos errores distintos: el de ventas se descartaba en silencio, y
  // volver de la pantalla de clasificar moría con "Falta el archivo de
  // productos". Guardar el File en el estado los mata a los dos de raíz: un
  // objeto File es válido mientras alguien lo tenga, sin importar si el campo
  // que lo produjo sigue en pantalla.
  const [fileProductos, setFileProductos] = useState(null);
  const [fileVentas, setFileVentas] = useState(null);

  const puedeImportar = perfil && (perfil.rol === 'admin' || perfil.rol === 'gerente');

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        // La frescura va aparte y no puede tumbar lo demás: si 12_refrescar.sql
        // no se ha corrido, la vista no existe y devuelve lista vacía. No
        // saberlo es una molestia, no un error.
        const [cat, per, fre] = await Promise.all([
          traerCatalogos(), traerPeriodos(), traerFrescura().catch(() => []),
        ]);
        if (!vivo) return;
        setCatalogos(armarCatalogos(cat.filasMods, cat.filasProds));
        setPeriodosBD(per);
        setAgregados((a) => ({ ...a, frescura: fre }));
      } catch (e) {
        if (vivo) setError(e.message);
      }
    })();
    return () => { vivo = false; };
  }, []);

  // La librería que lee xlsx pesa medio megabyte y solo hace falta aquí. Se
  // carga cuando se elige un archivo, no al abrir la app: así entrar es rápido
  // incluso con datos móviles.
  async function matrizDe(archivo) {
    const XLSX = await import('xlsx');
    const buffer = await archivo.arrayBuffer();
    const wb = XLSX.read(buffer, { raw: true, cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  }

  /**
   * `cat` se recibe como argumento a propósito. Después de clasificar hay que
   * volver a leer con el catálogo recién guardado, y el estado de React todavía
   * no se ha actualizado en ese momento: leerlo de `catalogos` daría el catálogo
   * viejo y el archivo volvería a salir "sin clasificar" para siempre.
   */
  async function leerArchivos(cat) {
    const usar = cat || catalogos;

    // LOS DOS ARCHIVOS SE TOMAN AQUÍ, ANTES DE CAMBIAR DE ETAPA.
    //
    // Esto no es estilo: es el arreglo de un error que estuvo meses vivo. Los
    // <input type=file> solo existen mientras etapa === 'elegir'. En cuanto se
    // llama setEtapa('leyendo'), React desmonta ese pedazo de pantalla y las
    // dos refs quedan en null.
    //
    // La versión anterior tomaba el de productos antes del cambio —por eso ese
    // sí funcionaba— y el de ventas DESPUÉS del primer 'await', cuando el
    // <input> ya no existía. Resultado: elegías los dos archivos, veías los dos
    // nombres en verde, y el de ventas se descartaba sin decir nada. Los días
    // entraban sin recibos, sin clientes y con ticket promedio en $0.
    //
    // No se notó antes porque los tres años de historia se cargaron por CSV
    // directo a la base, no por esta pantalla.
    const fp = fileProductos;
    const fv = fileVentas;

    if (!fp) { setError('Falta el archivo de productos.'); return; }
    if (!usar) { setError('Todavía no cargan los catálogos.'); return; }
    setError(''); setEtapa('leyendo');

    try {
      const matrizProductos = await matrizDe(fp);
      const matrizVentas = fv ? await matrizDe(fv) : null;

      const r = procesar({ matrizProductos, matrizVentas, catalogos: usar, archivo: fp.name });
      if (r.error) { setError(r.error); setEtapa('elegir'); return; }

      setLectura(r);
      // Para las pruebas: lo que se leyó, tal cual, antes de tocar nada.
      if (typeof window !== 'undefined') window.__lecturaDePrueba = r;
      const faltanMods = Object.keys(r.sinClasificar).length > 0;
      const faltanProds = Object.keys(r.productosNuevos).length > 0;
      setEtapa(faltanMods || faltanProds ? 'clasificar' : 'revisar');
    } catch (e) {
      setError(`No se pudo leer el archivo: ${e.message}`);
      setEtapa('elegir');
    }
  }

  async function guardarClasificacion() {
    const mods = Object.entries(lectura.sinClasificar);
    const prods = Object.entries(lectura.productosNuevos);

    const sinTipo = mods.filter(([t]) => !tiposElegidos[t]);
    const sinFamilia = prods.filter(([p]) => !prodsElegidos[p]?.familia);
    if (sinTipo.length || sinFamilia.length) {
      setError('Falta clasificar todo antes de seguir.');
      return;
    }

    setError(''); setGuardandoCat(true);
    try {
      if (mods.length) {
        await guardarModificadores(mods.map(([token]) => ({
          modificador_original: token,
          valor_normalizado: token,
          tipo: tiposElegidos[token],
          activo: true,
          nota: 'Clasificado desde la app',
        })));
      }
      if (prods.length) {
        await guardarProductos(prods.map(([producto]) => {
          const p = prodsElegidos[producto];
          return {
            producto,
            familia: p.familia,
            unidad_venta: p.unidad_venta || 'ORDEN',
            piezas_por_orden: parseInt(p.piezas_por_orden, 10) || 1,
            lleva_guisado: !!p.lleva_guisado,
            activo: true,
          };
        }));
      }
      // Se vuelve a leer el archivo con el catálogo ya completo, para que los
      // renglones queden clasificados de verdad y no solo "aceptados".
      const cat = await traerCatalogos();
      const nuevos = armarCatalogos(cat.filasMods, cat.filasProds);
      setCatalogos(nuevos);
      setGuardandoCat(false);
      setTiposElegidos({}); setProdsElegidos({});
      await leerArchivos(nuevos);
    } catch (e) {
      setError(e.message);
      setGuardandoCat(false);
    }
  }

  async function subir() {
    setError(''); setEtapa('subiendo');
    const salida = [];
    setAvance({ hechos: 0, total: lectura.meses.length, mes: '' });

    for (let i = 0; i < lectura.meses.length; i++) {
      const mes = lectura.meses[i];
      setAvance({ hechos: i, total: lectura.meses.length, mes: nombreMes(mes.periodo) });
      try {
        const r = await importarMes({
          periodo: mes.periodo,
          archivo: lectura.archivo,
          detalle: mes.detalle,
          mods: mes.mods,
          dia: mes.dia,
          qa: { incidencias: lectura.incidencias, origen: 'app' },
        });
        salida.push({ periodo: mes.periodo, ok: true, ...r });
      } catch (e) {
        salida.push({ periodo: mes.periodo, ok: false, error: e.message });
      }
      setResultados([...salida]);
    }
    setAvance({ hechos: lectura.meses.length, total: lectura.meses.length, mes: '' });

    try { setPeriodosBD(await traerPeriodos()); } catch { /* no es grave */ }

    // Se pasa a 'hecho' ANTES de recalcular los resúmenes, no después. La
    // importación ya terminó y es lo que el usuario está esperando ver; dejarlo
    // mirando "subiendo…" otro minuto por un trabajo que ya no es la subida
    // sería mentirle sobre qué está pasando. El recálculo se enseña aparte, con
    // su propia barra, en la misma pantalla.
    setEtapa('hecho');
    if (salida.some((r) => r.ok)) await recalcular();

    // Hasta aquí no se recarga el tablero: así cuando vuelva a Resumen ya
    // encuentra tanto las ventas nuevas como los resúmenes al día.
    alImportar?.();
  }

  /**
   * Recalcula los resúmenes mensuales, de uno en uno.
   *
   * Si uno falla, los demás SIGUEN. Antes de esto no había recálculo ninguno,
   * así que dejar nueve al día y reportar el décimo es estrictamente mejor que
   * abortar en el primer tropiezo y dejarlos todos viejos.
   */
  async function recalcular() {
    setAgregados((a) => ({ ...a, corriendo: true, hechos: 0, actual: '',
                           fallos: [], hecho: false }));
    const fallos = [];
    for (let i = 0; i < AGREGADOS.length; i++) {
      const ag = AGREGADOS[i];
      setAgregados((a) => ({ ...a, actual: ag.nombre, hechos: i }));
      try {
        await refrescarAgregado(ag.id);
      } catch (e) {
        fallos.push({ nombre: ag.nombre, error: e.message });
        // Si falta la función, no tiene caso intentar las otras nueve: todas
        // van a fallar igual y serían nueve renglones diciendo lo mismo.
        if (e.faltaInstalar) {
          setAgregados((a) => ({ ...a, corriendo: false, hechos: AGREGADOS.length,
                                 actual: '', fallos, hecho: true }));
          return;
        }
      }
    }
    let frescura = [];
    try { frescura = await traerFrescura(); } catch { /* no es grave */ }
    setAgregados({ corriendo: false, hechos: AGREGADOS.length, actual: '',
                   fallos, hecho: true, frescura });
  }

  function reiniciar() {
    setLectura(null); setResultados([]); setError('');
    setTiposElegidos({}); setProdsElegidos({});
    setNombreProductos(''); setNombreVentas('');
    setFileProductos(null); setFileVentas(null);
    if (archivoProductos.current) archivoProductos.current.value = '';
    if (archivoVentas.current) archivoVentas.current.value = '';
    setEtapa('elegir');
  }

  const existentes = new Set(periodosBD.map((p) => p.periodo));

  // ─── vistas ────────────────────────────────────────────────────────────────

  if (!puedeImportar) {
    return (
      <div style={{ padding: '20px' }}>
        <div style={nota('aviso')}>
          Tu usuario tiene rol <b>{perfil?.rol || 'sin rol'}</b>, que puede consultar
          pero no importar. Para subir ventas se necesita rol de administrador o gerente.
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', paddingBottom: 'calc(40px + env(safe-area-inset-bottom))' }}>

      {error && <div style={nota('error')}>{error}</div>}

      {/* ── elegir ── */}
      {etapa === 'elegir' && (
        <div style={rejilla(esAncho, '340px')}>
          <Agregados estado={agregados} onRefrescar={recalcular} />
          <div style={tarjeta()}>
            <h2 style={{ fontSize: '17px', fontWeight: 600, marginBottom: '4px' }}>
              Subir ventas
            </h2>
            <p style={{ fontSize: '13.5px', color: C.tinta3, marginBottom: '14px',
                        lineHeight: 1.55 }}>
              Exporta de Poster el reporte de productos con “Mostrar días” activado.
              Puede ser una semana, un mes o un año: se reemplazan
              <b> solo los días que trae el archivo</b>, lo demás no se toca.
            </p>

            <label style={etiqueta}>Reporte de productos · obligatorio</label>
            <input
              ref={archivoProductos} type="file" accept=".xlsx,.xls"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setFileProductos(f);
                setNombreProductos(f?.name || '');
              }}
              style={{ ...campo(false), padding: '10px', marginBottom: '4px' }}
            />
            {nombreProductos && (
              <p style={{ fontSize: '12.5px', color: C.bien, marginBottom: '14px' }}>
                {nombreProductos}
              </p>
            )}

            <label style={{ ...etiqueta, marginTop: '14px' }}>
              Reporte de ventas · muy recomendable
            </label>
            <input
              ref={archivoVentas} type="file" accept=".xlsx,.xls"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setFileVentas(f);
                setNombreVentas(f?.name || '');
              }}
              style={{ ...campo(false), padding: '10px', marginBottom: '4px' }}
            />
            <p style={{ fontSize: '12.5px', color: nombreVentas ? C.bien : C.tinta4,
                        marginBottom: '18px', lineHeight: 1.5 }}>
              {nombreVentas || 'Sin este archivo no hay recibos, clientes ni ticket ' +
                'promedio, y el envío cobrado por el campo de Poster no se puede separar.'}
            </p>

            <button
              // Sin la flecha, React pasaría el evento del clic como si fuera
              // el catálogo.
              onClick={() => leerArchivos()}
              disabled={!catalogos || !nombreProductos}
              style={{ ...boton(), ...((!catalogos || !nombreProductos) ? botonApagado : {}) }}
            >
              {catalogos ? 'Leer el archivo' : 'Cargando catálogos…'}
            </button>
          </div>

          {cobertura && (
            <div style={tarjeta()}>
              <h3 style={{ fontSize: '13px', fontWeight: 600, color: C.tinta4,
                           textTransform: 'uppercase', letterSpacing: '0.07em',
                           marginBottom: '10px' }}>
                Lo que ya está cargado
              </h3>
              <div style={{ display: 'flex', gap: '16px', marginBottom: '12px',
                            flexWrap: 'wrap' }}>
                <Dato etiqueta="Datos hasta"
                      valor={fechaLarga(cobertura.datos_hasta)} ancho={2.4} />
                <Dato etiqueta="Días" valor={numero(cobertura.dias_con_ventas)} />
              </div>

              {/* Dos fechas distintas que conviene no confundir. Solo se explica
                  cuando de verdad difieren, para no ensuciar la pantalla. */}
              {cobertura.ultima_venta &&
               cobertura.ultima_venta !== cobertura.datos_hasta && (
                <p style={{ fontSize: '12.5px', color: C.tinta3, lineHeight: 1.5,
                            marginBottom: '8px' }}>
                  La última venta registrada es del {fechaLarga(cobertura.ultima_venta)}.
                  La diferencia son días sin ventas, normalmente de cierre.
                </p>
              )}

              <p style={{ fontSize: '12.5px', color: C.tinta3, lineHeight: 1.5 }}>
                Desde el {fechaLarga(cobertura.desde)} · {numero(periodosBD.length)}
                {periodosBD.length === 1 ? ' mes' : ' meses'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── leyendo ── */}
      {etapa === 'leyendo' && (
        <div style={{ ...tarjeta(), textAlign: 'center', padding: '40px 20px' }}>
          <p style={{ fontSize: '15px', color: C.tinta2 }}>Leyendo el archivo…</p>
          <p style={{ fontSize: '13px', color: C.tinta4, marginTop: '6px' }}>
            Un mes tarda un segundo; un año entero, unos cuantos.
          </p>
        </div>
      )}

      {/* ── clasificar ── */}
      {etapa === 'clasificar' && lectura && (
        <>
          <div style={nota('aviso')}>
            El archivo trae cosas que el catálogo no conoce. <b>La importación se
            detiene aquí a propósito</b>: clasificarlas a ojo metería datos que no
            cuadran con el histórico y no habría cómo darse cuenta después.
          </div>

          {Object.keys(lectura.sinClasificar).length > 0 && (
            <div style={tarjeta()}>
              <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '12px' }}>
                Modificadores nuevos ({Object.keys(lectura.sinClasificar).length})
              </h3>
              {Object.entries(lectura.sinClasificar)
                .sort((a, b) => b[1] - a[1])
                .map(([token, veces]) => (
                  <div key={token} style={{ marginBottom: '16px',
                                            paddingBottom: '16px',
                                            borderBottom: `1px solid ${C.linea}` }}>
                    <div style={{ fontWeight: 600, fontSize: '15px' }}>{token}</div>
                    <div style={{ fontSize: '12.5px', color: C.tinta3,
                                  marginBottom: '9px' }}>
                      aparece {numero(veces)} {veces === 1 ? 'vez' : 'veces'}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {TIPOS_ELEGIBLES.map((t) => (
                        <button
                          key={t}
                          onClick={() => setTiposElegidos((x) => ({ ...x, [token]: t }))}
                          title={AYUDA_TIPO[t]}
                          style={{
                            padding: '6px 12px', borderRadius: '18px',
                            fontSize: '12.5px', fontWeight: 500, cursor: 'pointer',
                            fontFamily: 'inherit',
                            border: tiposElegidos[token] === t
                              ? 'none' : `1.5px solid ${C.lineaFuerte}`,
                            background: tiposElegidos[token] === t ? C.terracota : 'white',
                            color: tiposElegidos[token] === t ? 'white' : C.tinta3,
                          }}
                        >{t}</button>
                      ))}
                    </div>
                    {tiposElegidos[token] && (
                      <p style={{ fontSize: '12px', color: C.tinta4, marginTop: '7px' }}>
                        {AYUDA_TIPO[tiposElegidos[token]]}
                      </p>
                    )}
                  </div>
                ))}
            </div>
          )}

          {Object.keys(lectura.productosNuevos).length > 0 && (
            <div style={tarjeta()}>
              <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '12px' }}>
                Productos nuevos ({Object.keys(lectura.productosNuevos).length})
              </h3>
              {Object.entries(lectura.productosNuevos)
                .sort((a, b) => b[1] - a[1])
                .map(([producto, veces]) => {
                  const p = prodsElegidos[producto] || {};
                  const set = (k, v) => setProdsElegidos((x) => ({
                    ...x, [producto]: { ...(x[producto] || {}), [k]: v },
                  }));
                  return (
                    <div key={producto} style={{ marginBottom: '16px',
                                                 paddingBottom: '16px',
                                                 borderBottom: `1px solid ${C.linea}` }}>
                      <div style={{ fontWeight: 600, fontSize: '15px' }}>{producto}</div>
                      <div style={{ fontSize: '12.5px', color: C.tinta3,
                                    marginBottom: '10px' }}>
                        aparece {numero(veces)} {veces === 1 ? 'vez' : 'veces'}
                      </div>

                      <label style={etiqueta}>Familia</label>
                      <input
                        value={p.familia || ''}
                        onChange={(e) => set('familia', e.target.value)}
                        placeholder="Gordita, Enchilada, Bebida…"
                        style={{ ...campo(false), marginBottom: '10px' }}
                      />

                      <label style={etiqueta}>Se vende por</label>
                      <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
                        {['ORDEN', 'PIEZA'].map((u) => (
                          <button
                            key={u}
                            onClick={() => set('unidad_venta', u)}
                            style={{
                              padding: '8px 16px', borderRadius: '18px',
                              fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit',
                              border: (p.unidad_venta || 'ORDEN') === u
                                ? 'none' : `1.5px solid ${C.lineaFuerte}`,
                              background: (p.unidad_venta || 'ORDEN') === u
                                ? C.terracota : 'white',
                              color: (p.unidad_venta || 'ORDEN') === u ? 'white' : C.tinta3,
                            }}
                          >{u === 'ORDEN' ? 'Orden' : 'Pieza'}</button>
                        ))}
                      </div>

                      <label style={etiqueta}>Piezas por orden</label>
                      <input
                        type="number" min="1" inputMode="numeric"
                        value={p.piezas_por_orden ?? ''}
                        onChange={(e) => set('piezas_por_orden', e.target.value)}
                        placeholder="1"
                        style={{ ...campo(false), marginBottom: '10px' }}
                      />

                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px',
                                      fontSize: '14px', color: C.tinta2 }}>
                        <input
                          type="checkbox" checked={!!p.lleva_guisado}
                          onChange={(e) => set('lleva_guisado', e.target.checked)}
                          style={{ width: '18px', height: '18px' }}
                        />
                        Lleva guisado
                      </label>
                    </div>
                  );
                })}
            </div>
          )}

          <button
            onClick={guardarClasificacion}
            disabled={guardandoCat}
            style={{ ...boton(), ...(guardandoCat ? botonApagado : {}) }}
          >
            {guardandoCat ? 'Guardando…' : 'Guardar en el catálogo y volver a leer'}
          </button>
          <button onClick={reiniciar}
                  style={{ ...botonSecundario(), marginTop: '10px' }}>
            Cancelar
          </button>
        </>
      )}

      {/* ── revisar ── */}
      {etapa === 'revisar' && lectura && (
        <>
          <div style={tarjeta()}>
            <h2 style={{ fontSize: '17px', fontWeight: 600, marginBottom: '14px' }}>
              Esto es lo que trae el archivo
            </h2>
            <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap',
                          marginBottom: '4px' }}>
              <Dato etiqueta="Renglones" valor={numero(lectura.totales.renglones)} />
              <Dato etiqueta="Unidades" valor={numero(lectura.totales.unidades)} />
              <Dato etiqueta="Ingresos" valor={pesos(lectura.totales.ingresos)} ancho={1.4} />
            </div>
          </div>

          <div style={tarjeta()}>
            <h3 style={{ fontSize: '13px', fontWeight: 600, color: C.tinta4,
                         textTransform: 'uppercase', letterSpacing: '0.07em',
                         marginBottom: '4px' }}>
              {lectura.meses.length === 1 ? 'Lo que se va a guardar'
                                          : `${lectura.meses.length} periodos`}
            </h3>
            {lectura.meses.map((m) => (
              <FilaMes key={m.periodo} mes={m} yaExiste={existentes.has(m.periodo)} />
            ))}
          </div>

          {lectura.meses.some((m) => existentes.has(m.periodo)) && (
            <div style={nota('aviso')}>
              Los periodos marcados en café ya tienen datos. Se reemplazan
              <b> solo los días que trae el archivo</b>: primero se borran esos
              días y luego entran los nuevos, todo en un solo movimiento. Los
              demás días del mes se quedan como están. Si algo falla a media
              carga, no se pierde nada.
            </div>
          )}

          {lectura.diasSoloVentas?.length > 0 && (
            <div style={nota('aviso')}>
              El reporte de ventas llega hasta el{' '}
              <b>{fechaLarga(lectura.diasSoloVentas[lectura.diasSoloVentas.length - 1])}</b>
              {lectura.diasSoloVentas.length > 1
                ? `, ${lectura.diasSoloVentas.length} días más allá del de productos.`
                : ', un día más allá del de productos.'}
              {' '}Esos días se van a ignorar: traen el total del día pero ningún
              platillo, y guardarlos pondría todo ese dinero como si fuera envío.
              Vuelve a exportar los dos reportes con el mismo rango de fechas si
              quieres incluirlos.
            </div>
          )}

          {(lectura.incidencias.sinFecha > 0 || lectura.incidencias.sinNumero > 0) && (
            <div style={nota('aviso')}>
              Se saltaron renglones ilegibles:{' '}
              {lectura.incidencias.sinFecha > 0 &&
                `${lectura.incidencias.sinFecha} sin fecha`}
              {lectura.incidencias.sinFecha > 0 && lectura.incidencias.sinNumero > 0 && ', '}
              {lectura.incidencias.sinNumero > 0 &&
                `${lectura.incidencias.sinNumero} sin cantidad`}.
              {' '}Suele ser el renglón de totales que Poster pone al final.
            </div>
          )}

          {/* Este aviso va aquí y no junto al selector de archivo porque aquí
              es donde se decide. Cuando estaba arriba, en letra chica y en
              gris, se pasó por alto: una carga de solo productos dejó una
              semana con 0 recibos y ticket promedio en $0. */}
          {!nombreVentas && (
            <div style={nota('error')}>
              <b>Falta el reporte de ventas.</b> Recibos, clientes y ticket
              promedio <b>solo vienen en ese archivo</b>. Sin él, esos días van a
              quedar sin recibos y el ticket promedio va a salir en $0 — y las
              comparaciones contra otros periodos van a decir −100%.
              <div style={{ marginTop: '8px' }}>
                Lo que ya estaba guardado <b>no se borra</b>: un dato que no
                viene en el archivo no vale cero, así que los recibos que ya
                tenías se quedan. Pero los días nuevos entran sin ellos.
              </div>
              <div style={{ marginTop: '8px' }}>
                En Poster es el reporte de <b>Ventas</b>, exportado con el mismo
                rango de fechas. Puedes subirlo después: vuelve a cargar los dos
                archivos del mismo rango y se completa.
              </div>
            </div>
          )}

          <button onClick={subir} style={boton()}>
            {(() => {
              // El botón dice lo que de verdad va a pasar. "Subir septiembre
              // 2026" con un archivo de cuatro días se lee como si fuera a
              // tocar el mes completo.
              if (lectura.meses.length !== 1) return `Subir los ${lectura.meses.length} periodos`;
              const f = lectura.meses[0].detalle.map((d) => d.fecha).sort();
              const de = f[0], a = f[f.length - 1];
              const n = diasEntreFechas(de, a);
              return de === a
                ? `Subir el ${fechaLarga(de)}`
                : `Subir del ${fechaCorta(de)} al ${fechaCorta(a)} · ${n} días`;
            })()}
          </button>
          <button onClick={reiniciar}
                  style={{ ...botonSecundario(), marginTop: '10px' }}>
            Elegir otro archivo
          </button>
        </>
      )}

      {/* ── subiendo ── */}
      {etapa === 'subiendo' && (
        <div style={tarjeta()}>
          <h2 style={{ fontSize: '17px', fontWeight: 600, marginBottom: '14px' }}>
            Subiendo
          </h2>
          <Paso n={avance.hechos} de={avance.total || 1}
                texto={`${avance.hechos} de ${avance.total}`} />
          {avance.mes && (
            <p style={{ fontSize: '14px', color: C.tinta2 }}>
              Guardando {avance.mes}…
            </p>
          )}
          <p style={{ fontSize: '12.5px', color: C.tinta4, marginTop: '10px',
                      lineHeight: 1.5 }}>
            No cierres la pestaña. Cada mes entra completo o no entra:
            si se corta, nada queda a medias.
          </p>
        </div>
      )}

      {/* ── hecho ── */}
      {etapa === 'hecho' && (
        <>
          {resultados.every((r) => r.ok) ? (
            <div style={nota('bien')}>
              Listo. {resultados.length === 1 ? 'El mes quedó guardado.'
                : `Los ${resultados.length} meses quedaron guardados.`}
            </div>
          ) : (
            <div style={nota('error')}>
              Algunos meses no se pudieron guardar. Los que sí, ya están.
              Puedes volver a subir el mismo archivo: los que ya entraron se
              reemplazan por lo mismo y no se duplican.
            </div>
          )}

          <div style={tarjeta()}>
            {resultados.map((r) => (
              <div key={r.periodo} style={{ padding: '11px 0',
                                            borderBottom: `1px solid ${C.linea}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between',
                              alignItems: 'center' }}>
                  <span style={{ fontWeight: 600 }}>{nombreMes(r.periodo)}</span>
                  <span style={{ fontSize: '13px', fontWeight: 600,
                                 color: r.ok ? C.bien : C.error }}>
                    {r.ok ? 'guardado' : 'falló'}
                  </span>
                </div>
                {r.ok ? (
                  <div style={{ fontSize: '12.5px', color: C.tinta3, marginTop: '3px' }}>
                    {r.desde && r.hasta && `${fechaCorta(r.desde)} al ${fechaCorta(r.hasta)} · `}
                    {numero(r.renglones)} renglones · {pesos(r.ingresos)}
                    {r.renglones_antes > 0 &&
                      ` · reemplazó ${numero(r.renglones_antes)}`}
                  </div>
                ) : (
                  <div style={{ fontSize: '12.5px', color: C.error, marginTop: '3px' }}>
                    {r.error}
                  </div>
                )}
              </div>
            ))}
          </div>

          <Agregados estado={agregados} onRefrescar={recalcular} />

          <button onClick={reiniciar} disabled={agregados.corriendo}
                  style={{ ...boton(), ...(agregados.corriendo ? botonApagado : {}) }}>
            {agregados.corriendo ? 'Recalculando resúmenes…' : 'Subir otro archivo'}
          </button>
        </>
      )}
    </div>
  );
}
