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



// ==========================================================================
// 3. CAPAS DE ZONAS (SUPERVISORES) Y ÁREAS VERDES (JEFES DE GRUPO)
// ==========================================================================

var capaZonasSupervisores = L.layerGroup().addTo(map);
var capaAreasVerdes = L.layerGroup().addTo(map);

// Control de capas (Mapas base + tus capas)
var mapasBase = {
    "Google Satélite": googleSatelite,
    "OpenStreetMap": mapaNormal,
    "Esri Satélite": esriSatelite
};

var capasSuperpuestas = {
    "Zonas (Supervisores)": capaZonasSupervisores,
    "Áreas Verdes (Jefes de Grupo)": capaAreasVerdes,
    "Puntos PUCP": capaPuntosPUCP,
    "Reservas Jardines": capaReservasJardines
};

L.control.layers(mapasBase, capasSuperpuestas, { collapsed: false }).addTo(map);

// Colores por Zona y por Jefe de Grupo
const coloresZona = {
    'Zona1': '#e6194b',
    'Zona2': '#3cb44b',
    'Zona3': '#4363d8',
    'Zona4': '#f58231'
};

const coloresJefe = {
    'Alfonso': '#2ecc71',
    'Óscar': '#27ae60',
    'Andrés': '#16a085',
    'campo depo': '#f1c40f',
    'Bosque húme': '#145a32'
};

// ==========================================================================
// 4. CARGA DE GEOJSON Y CRUCE ESPACIAL INTEGRADO AL MAPA
// ==========================================================================

async function cargarCapasYEstadisticas() {
    try {
        const [resZonas, resVerdes] = await Promise.all([
            fetch('./supervisoress (2).geojson'),
            fetch('./jefe_de_grupo (1).json')
        ]);

        const zonasGeoJSON = await resZonas.json();
        const verdesGeoJSON = await resVerdes.json();

        // Objeto para acumular métricas completas por Zona
        const statsPorZona = {};
        zonasGeoJSON.features.forEach((z) => {
            const nombre = z.properties.ZONA;
            statsPorZona[nombre] = {
                areaTotal: Number(z.properties.Area) || 0,
                areaVerde: 0,
                poligonos: 0,
                sinRiegoTecnificado: 0,
                conAspersion: 0,
                conGoteo: 0,
                porJefe: {},
                porUso: {}
            };
        });

        // 1. Procesar y dibujar Áreas Verdes + calcular cruce con Zonas
        L.geoJSON(verdesGeoJSON, {
            filter: (feature) => feature.geometry !== null, // Evita el registro null (índice 532)
            style: (feature) => {
                const jefe = feature.properties.jefes;
                return {
                    color: '#1b4f72',
                    weight: 1,
                    fillColor: coloresJefe[jefe] || '#58d68d',
                    fillOpacity: 0.65
                };
            },
            onEachFeature: (feature, layer) => {
                const p = feature.properties;
                const areaOficial = Number(p['Área']) || 0;
                const areaGeomTotal = turf.area(feature);

                // Cruzar espacialmente este jardín contra cada Zona
                if (areaGeomTotal > 0) {
                    zonasGeoJSON.features.forEach((zonaFeat) => {
                        const nombreZona = zonaFeat.properties.ZONA;
                        const inter = turf.intersect(turf.featureCollection([zonaFeat, feature]));

                        if (inter) {
                            const proporcion = turf.area(inter) / areaGeomTotal;
                            const areaAsignada = areaOficial * proporcion;

                            if (areaAsignada > 0.01) {
                                const st = statsPorZona[nombreZona];
                                st.areaVerde += areaAsignada;
                                st.poligonos += 1;

                                // Desglose por jefe
                                const jefe = p.jefes || 'Sin asignar';
                                st.porJefe[jefe] = (st.porJefe[jefe] || 0) + areaAsignada;

                                // Desglose por uso
                                const uso = p.Uso || 'Sin especificar';
                                st.porUso[uso] = (st.porUso[uso] || 0) + areaAsignada;

                                // Desglose por riego actual
                                if (p['Riego act'] === 'Sin riego tecnificado') {
                                    st.sinRiegoTecnificado += areaAsignada;
                                } else if (p['Riego act'] === 'Riego por aspersión') {
                                    st.conAspersion += areaAsignada;
                                } else if (p['Riego act'] === 'Riego por goteo') {
                                    st.conGoteo += areaAsignada;
                                }
                            }
                        }
                    });
                }

                // Popup individual al hacer clic en un jardín/área verde
                const titulo = p.Nombre && p.Nombre.trim() !== '' ? p.Nombre : 'Área Verde sin nombre';
                layer.bindPopup(`
                    <div style="font-family: sans-serif; font-size: 13px; min-width: 210px;">
                        <strong style="font-size: 14px; color: #1e8449;">${titulo}</strong>
                        <hr style="margin: 5px 0;">
                        <b>Jefe de grupo:</b> ${p.jefes}<br>
                        <b>Área:</b> ${areaOficial.toFixed(2)} m²<br>
                        <b>Perímetro:</b> ${Number(p.Perimetro).toFixed(2)} m<br>
                        <b>Uso:</b> ${p.Uso}<br>
                        <b>Riego actual:</b> ${p['Riego act']}<br>
                        <b>Proyecto riego:</b> ${p['Proy riego']}
                        ${p.Referenc_1 ? `<br><b>Ref:</b> ${p.Referenc_1}` : ''}
                    </div>
                `);
            }
        }).addTo(capaAreasVerdes);

        // 2. Dibujar Zonas de Supervisores con los totales ya calculados
        const geoJsonZonasLayer = L.geoJSON(zonasGeoJSON, {
            style: (feature) => {
                const z = feature.properties.ZONA;
                return {
                    color: coloresZona[z] || '#ffffff',
                    weight: 3,
                    dashArray: '6, 4',
                    fillColor: coloresZona[z] || '#cccccc',
                    fillOpacity: 0.15
                };
            },
            onEachFeature: (feature, layer) => {
                const nombreZona = feature.properties.ZONA;
                const st = statsPorZona[nombreZona];
                const pctVerde = ((st.areaVerde / st.areaTotal) * 100).toFixed(2);
                const pctSinRiego = st.areaVerde > 0 
                    ? ((st.sinRiegoTecnificado / st.areaVerde) * 100).toFixed(1) 
                    : 0;

                // Construir lista HTML por jefe dentro de esta zona
                const listaJefesHTML = Object.entries(st.porJefe)
                    .sort((a, b) => b[1] - a[1])
                    .map(([jefe, m2]) => `<li><b>${jefe}:</b> ${m2.toFixed(2)} m²</li>`)
                    .join('');

                // Construir lista HTML por uso dentro de esta zona
                const listaUsosHTML = Object.entries(st.porUso)
                    .sort((a, b) => b[1] - a[1])
                    .map(([uso, m2]) => `<li>${uso}: <b>${m2.toFixed(2)} m²</b></li>`)
                    .join('');

                layer.bindPopup(`
                    <div style="font-family: sans-serif; font-size: 13px; max-width: 280px;">
                        <h4 style="margin: 0 0 6px 0; color: ${coloresZona[nombreZona] || '#333'};">
                            ${nombreZona} (ID: ${feature.properties.id})
                        </h4>
                        <b>Área Total Zona:</b> ${st.areaTotal.toLocaleString('es-PE', { maximumFractionDigits: 2 })} m²<br>
                        <b>Área Verde:</b> ${st.areaVerde.toLocaleString('es-PE', { maximumFractionDigits: 2 })} m² (<b>${pctVerde}%</b>)<br>
                        <b>Polígonos verdes:</b> ${st.poligonos}<br>
                        <b>Sin riego tecnificado:</b> ${st.sinRiegoTecnificado.toFixed(2)} m² (${pctSinRiego}%)
                        <hr style="margin: 6px 0;">
                        <b>Desglose por Jefe de Grupo:</b>
                        <ul style="margin: 4px 0; padding-left: 18px;">${listaJefesHTML}</ul>
                        <b>Desglose por Uso:</b>
                        <ul style="margin: 4px 0; padding-left: 18px;">${listaUsosHTML}</ul>
                    </div>
                `);

                // Efecto hover en la zona
                layer.on({
                    mouseover: (e) => e.target.setStyle({ fillOpacity: 0.3, weight: 4 }),
                    mouseout: (e) => geoJsonZonasLayer.resetStyle(e.target)
                });
            }
        }).addTo(capaZonasSupervisores);

        // Asegurar que los polígonos verdes queden por encima de las zonas para poder clicarlos
        capaAreasVerdes.eachLayer((l) => l.bringToFront && l.bringToFront());

    } catch (error) {
        console.error('Error cargando las capas GeoJSON:', error);
    }
}

cargarCapasYEstadisticas();
