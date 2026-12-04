(function () {
    // ==========================================================================
    // 1. CARGA SEGURA DE DEPENDENCIAS (LEAFLET Y TURF.JS)
    // ==========================================================================
    function cargarScript(src) {
        return new Promise((resolve, reject) => {
            if (document.querySelector(`script[src="${src}"]`)) return resolve();
            const s = document.createElement('script');
            s.src = src;
            s.onload = resolve;
            s.onerror = () => reject(new Error('No se pudo cargar: ' + src));
            document.head.appendChild(s);
        });
    }

    function cargarCSS(href) {
        if (document.querySelector(`link[href="${href}"]`)) return;
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = href;
        document.head.appendChild(l);
    }

    async function iniciarMapa() {
        // Evita el error "L is not defined" si script.js carga antes que leaflet.js
        if (typeof L === 'undefined') {
            cargarCSS('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css');
            await cargarScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js');
        }
        if (typeof turf === 'undefined') {
            await cargarScript('https://cdn.jsdelivr.net/npm/@turf/turf@7/turf.min.js');
        }
        if (document.readyState === 'loading') {
            await new Promise(r => document.addEventListener('DOMContentLoaded', r));
        }

        // ==========================================================================
        // 2. INICIALIZACIÓN INMEDIATA DEL MAPA Y CAPAS (CON SUPERZOOM HABILITADO)
        // ==========================================================================
        var map = L.map('map', {
            maxZoom: 22
        }).setView([-12.068, -77.08], 15);

        // Capa de satélite por defecto (Google Maps)
        var googleSatelite = L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
            subdomains: ['0', '1', '2', '3'],
            maxNativeZoom: 20,
            maxZoom: 22,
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
        var capaPuntosPUCP = L.layerGroup().addTo(map);
        var capaReservasJardines = L.layerGroup().addTo(map);
        var capaZonasSupervisores = L.layerGroup().addTo(map);
        var capaAreasVerdes = L.layerGroup().addTo(map);

        // Panel flotante personalizado (ya que tu CSS oculta .leaflet-control-layers)
        const panel = document.createElement('div');
        panel.style.cssText = `
            position: absolute; top: 80px; right: 20px; z-index: 1000;
            background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(6px);
            padding: 14px 16px; border-radius: 10px;
            box-shadow: 0 4px 16px rgba(15, 23, 42, 0.14);
            width: 265px; max-height: calc(100vh - 110px); overflow-y: auto;
            font-size: 13px; color: #1e293b;
        `;
        panel.innerHTML = `
            <div style="font-weight:700; margin-bottom:6px; border-bottom:1px solid #e2e8f0; padding-bottom:4px;">MAPA BASE</div>
            <select id="sel-mapa-base" style="width:100%; padding:5px; border-radius:6px; border:1px solid #cbd5e1; margin-bottom:10px;">
                <option value="google" selected>Google Satélite</option>
                <option value="osm">OpenStreetMap</option>
                <option value="esri">Esri Satélite</option>
            </select>

            <div style="font-weight:700; margin-bottom:6px; border-bottom:1px solid #e2e8f0; padding-bottom:4px;">CAPAS</div>
            <label style="display:block; margin:4px 0; cursor:pointer;"><input type="checkbox" id="chk-zonas" checked> Zonas (Supervisores)</label>
            <label style="display:block; margin:4px 0; cursor:pointer;"><input type="checkbox" id="chk-verdes" checked> Áreas Verdes (Jefes)</label>
            <label style="display:block; margin:4px 0; cursor:pointer;"><input type="checkbox" id="chk-puntos" checked> Puntos PUCP</label>
            <label style="display:block; margin:4px 0; cursor:pointer;"><input type="checkbox" id="chk-reservas" checked> Reservas Jardines</label>

            <div style="font-weight:700; margin:12px 0 6px 0; border-bottom:1px solid #e2e8f0; padding-bottom:4px;">RESUMEN POR ZONA</div>
            <div id="panel-resumen-zonas">Calculando...</div>
        `;
        document.body.appendChild(panel);

        const mapasBase = { google: googleSatelite, osm: mapaNormal, esri: esriSatelite };
        document.getElementById('sel-mapa-base').addEventListener('change', (e) => {
            Object.values(mapasBase).forEach(c => map.removeLayer(c));
            mapasBase[e.target.value].addTo(map);
        });

        const vincularCheckbox = (id, capa) => {
            document.getElementById(id).addEventListener('change', (e) => {
                e.target.checked ? map.addLayer(capa) : map.removeLayer(capa);
            });
        };
        vincularCheckbox('chk-zonas', capaZonasSupervisores);
        vincularCheckbox('chk-verdes', capaAreasVerdes);
        vincularCheckbox('chk-puntos', capaPuntosPUCP);
        vincularCheckbox('chk-reservas', capaReservasJardines);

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
        try {
            const [resZonas, resVerdes] = await Promise.all([
                fetch('./supervisoress.geojson'),
                fetch('./jefe_de_grupo.json')
            ]);

            if (!resZonas.ok || !resVerdes.ok) {
                throw new Error(`Error HTTP cargando archivos (${resZonas.status} / ${resVerdes.status})`);
            }

            const zonasGeoJSON = await resZonas.json();
            const verdesGeoJSON = await resVerdes.json();

            const statsPorZona = {};
            const layersPorZona = {};

            zonasGeoJSON.features.forEach((z) => {
                const nombre = z.properties.ZONA;
                statsPorZona[nombre] = {
                    id: z.properties.id,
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
                filter: (feature) => feature.geometry !== null, // Evita el registro sin geometría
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

                                    const jefe = p.jefes || 'Sin asignar';
                                    st.porJefe[jefe] = (st.porJefe[jefe] || 0) + areaAsignada;

                                    const uso = p.Uso || 'Sin especificar';
                                    st.porUso[uso] = (st.porUso[uso] || 0) + areaAsignada;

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

                    const titulo = p.Nombre && p.Nombre.trim() !== '' ? p.Nombre : 'Área Verde sin nombre';
                    layer.bindPopup(`
                        <div style="font-size: 13px; min-width: 210px;">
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
                    layersPorZona[nombreZona] = layer;
                    const st = statsPorZona[nombreZona];
                    const pctVerde = ((st.areaVerde / st.areaTotal) * 100).toFixed(2);
                    const pctSinRiego = st.areaVerde > 0
                        ? ((st.sinRiegoTecnificado / st.areaVerde) * 100).toFixed(1)
                        : 0;

                    const listaJefesHTML = Object.entries(st.porJefe)
                        .sort((a, b) => b[1] - a[1])
                        .map(([jefe, m2]) => `<li><b>${jefe}:</b> ${m2.toFixed(2)} m²</li>`)
                        .join('');

                    const listaUsosHTML = Object.entries(st.porUso)
                        .sort((a, b) => b[1] - a[1])
                        .map(([uso, m2]) => `<li>${uso}: <b>${m2.toFixed(2)} m²</b></li>`)
                        .join('');

                    layer.bindPopup(`
                        <div style="font-size: 13px; max-width: 280px;">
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

                    layer.on({
                        mouseover: (e) => e.target.setStyle({ fillOpacity: 0.3, weight: 4 }),
                        mouseout: (e) => geoJsonZonasLayer.resetStyle(e.target)
                    });
                }
            }).addTo(capaZonasSupervisores);

            capaAreasVerdes.eachLayer((l) => l.bringToFront && l.bringToFront());

            // 3. Renderizar tarjetas clicables en el panel derecho
            const contenedor = document.getElementById('panel-resumen-zonas');
            contenedor.innerHTML = Object.entries(statsPorZona)
                .sort((a, b) => a[1].id - b[1].id)
                .map(([nombre, st]) => {
                    const pct = ((st.areaVerde / st.areaTotal) * 100).toFixed(1);
                    return `
                        <div data-zona="${nombre}" style="background:#f8fafc; border-left:4px solid ${coloresZona[nombre]}; padding:6px 8px; margin-top:6px; border-radius:4px; cursor:pointer;">
                            <strong>${nombre}</strong> · ${pct}% verde<br>
                            <span style="color:#475569; font-size:12px;">
                                Verde: <b>${st.areaVerde.toFixed(0)} m²</b> / ${st.areaTotal.toFixed(0)} m²
                            </span>
                        </div>
                    `;
                })
                .join('');

            contenedor.querySelectorAll('[data-zona]').forEach(card => {
                card.addEventListener('click', () => {
                    const layer = layersPorZona[card.dataset.zona];
                    if (layer) {
                        map.fitBounds(layer.getBounds(), { padding: [40, 40] });
                        layer.openPopup();
                    }
                });
            });

        } catch (error) {
            console.error('Error cargando las capas GeoJSON:', error);
            document.getElementById('panel-resumen-zonas').innerHTML =
                `<span style="color:#dc2626;">Error al cargar archivos. Revisa la consola (F12).</span>`;
        }
    }

    iniciarMapa().catch(err => console.error('Error crítico al iniciar el mapa:', err));
})();

    iniciarMapa().catch(err => console.error('Error crítico al iniciar el mapa:', err));
})();
