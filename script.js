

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
