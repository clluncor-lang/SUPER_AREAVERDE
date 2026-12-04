// ==========================================================================
// 2. INICIALIZACIÓN INMEDIATA DEL MAPA Y CAPAS (CON SUPERZOOM HABILITAD
// ==========================================================================

// 1. Agregamos maxZoom: 22 al mapa base
var map = L.map('map', {
    maxZoom: 22 // Permite al usuario hacer zoom hasta nivel 22
}).setView([-12.068, -77.08], 15);

// Capa de satélite por defecto (Google Maps)
var googleSatelite = L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
    subdomains: ['0', '1', '2', '3'],
    maxNativeZoom: 20, // Nivel máximo de imágenes reales que tiene Google
    maxZoom: 22,       // Forzamos a estirar digitalmente la imagen más allá del límite
    attribution: '© Google Maps'
}).addTo(map);

// Capas alternativas secundarias
var mapaNormal = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxNativeZoom: 19,
    maxZoom: 22,
    attribution: '© OpenStreetMap'
}); 

var esriSatelite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxNativeZoom: 18,
    maxZoom: 22,
    attribution: '© Esri'
});

// Inicializamos las capas de forma estándar
var capaPuntosPUCP = L.layerGroup().addTo(map); 
var capaReservasJardines = L.layerGroup().addTo(map);



async function calcularAreaVerdePorZona() {
  // 1. Cargar los archivos GeoJSON
  const [resZonas, resVerdes] = await Promise.all([
    fetch('./supervisoress (2).geojson'),
    fetch('./jefe_de_grupo (1).json')
  ]);

  const zonasGeoJSON = await resZonas.json();
  const verdesGeoJSON = await resVerdes.json();

  // 2. Inicializar estructura de resultados por Zona
  const resumenZonas = {};
  zonasGeoJSON.features.forEach((zona) => {
    const nombreZona = zona.properties.ZONA;
    resumenZonas[nombreZona] = {
      id: zona.properties.id,
      zona: nombreZona,
      areaTotalZona: zona.properties.Area,
      areaVerde: 0,
      porcentajeVerde: 0,
      cantidadPoligonos: 0,
      porJefe: {},
      sinRiegoTecnificado: 0
    };
  });

  const sinGeometria = [];

  // 3. Cruzar cada polígono de área verde con las zonas
  verdesGeoJSON.features.forEach((parche, index) => {
    const props = parche.properties;
    const areaOficial = Number(props['Área']) || 0;

    // Validar que el feature tenga geometría (hay 1 registro null en el JSON)
    if (!parche.geometry) {
      sinGeometria.push({ index, ...props });
      return;
    }

    const areaGeomTotal = turf.area(parche);
    if (areaGeomTotal === 0) return;

    zonasGeoJSON.features.forEach((zona) => {
      const nombreZona = zona.properties.ZONA;

      // Verificar si hay intersección entre el área verde y la zona
      const interseccion = turf.intersect(
        turf.featureCollection([zona, parche])
      );

      if (interseccion) {
        const areaInterGeom = turf.area(interseccion);
        const proporcion = areaInterGeom / areaGeomTotal;

        // Se multiplica la proporción espacial por el atributo 'Área' oficial
        const areaAsignada = areaOficial * proporcion;

        if (areaAsignada > 0.01) {
          const z = resumenZonas[nombreZona];
          z.areaVerde += areaAsignada;
          z.cantidadPoligonos += 1;

          // Desglose adicional por jefe de grupo
          const jefe = props.jefes || 'Sin asignar';
          z.porJefe[jefe] = (z.porJefe[jefe] || 0) + areaAsignada;

          // Desglose de área sin riego tecnificado
          if (props['Riego act'] === 'Sin riego tecnificado') {
            z.sinRiegoTecnificado += areaAsignada;
          }
        }
      }
    });
  });

  // 4. Calcular porcentajes finales y formatear
  const resultadoFinal = Object.values(resumenZonas)
    .sort((a, b) => a.id - b.id)
    .map((z) => ({
      ...z,
      areaVerde: Number(z.areaVerde.toFixed(2)),
      porcentajeVerde: Number(((z.areaVerde / z.areaTotalZona) * 100).toFixed(2)),
      sinRiegoTecnificado: Number(z.sinRiegoTecnificado.toFixed(2))
    }));

  console.table(
    resultadoFinal.map(({ zona, areaTotalZona, areaVerde, porcentajeVerde, cantidadPoligonos }) => ({
      Zona: zona,
      'Área Total (m²)': areaTotalZona,
      'Área Verde (m²)': areaVerde,
      '% Área Verde': `${porcentajeVerde}%`,
      'Polígonos': cantidadPoligonos
    }))
  );

  if (sinGeometria.length > 0) {
    console.warn('Registros sin geometría omitidos del cruce:', sinGeometria);
  }

  return resultadoFinal;
}

// Ejecutar
calcularAreaVerdePorZona();
