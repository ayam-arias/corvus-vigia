# Corvus Vigía

Centro de mando de Corvus Group para custodiar un sitio: cámaras con su ángulo de visión, puntos ciegos, imágenes satelitales, capas públicas de Chile, rondas de guardias y video en vivo. Es un MVP estático, sin servidor propio.

- Centro de mando: https://ayam-arias.github.io/corvus-vigia/
- Aplicación para guardias (`ronda.html`): rondas y reportes. Se abre con el enlace que entrega la pestaña **Rondas** y se puede instalar en el celular.

El sitio, las cámaras y la ronda de ejemplo son ficticios. Este repositorio es público: no subas aquí ubicaciones, cámaras ni respaldos reales.

## Qué funciona y qué no

| Función | Estado |
|---|---|
| Cámaras: posición, dirección, ángulo, alcance y 360° | Funciona. El alcance sale de la resolución y el ángulo (criterio DORI, IEC 62676-4). |
| Terreno y perímetro sin cobertura | Funciona. Considera los edificios de OpenStreetMap; no considera relieve, árboles ni altura. |
| Entorno: policía, bomberos, hospital, vía pública, límite urbano, industrias, relaves, energía, incendios | Funciona con fuentes públicas. Si un servidor no responde, el panel lo dice. |
| Sentinel-2: color, vegetación y cambios entre dos fechas | Funciona. Son índices espectrales con píxeles de 10 m, no una red neuronal. No se ve una persona ni un corte en un cierre. |
| Radar Sentinel-1: última pasada contra las anteriores de la misma órbita | Funciona, también de noche y con nubes. Marca cambios de 5 dB en zonas de 800 m² o más. En bosques y cultivos da más falsas alarmas. |
| Condiciones para volar: viento, lluvia, clima espacial, sismos y próximas tomas de satélite | Funciona. Las tomas son una estimación por el ciclo de cada satélite. |
| Avisos e informe semanal | Funciona. Pide evidencia, confianza y una segunda persona que aprueba, pero no comprueba identidades. |
| Landsat 8 y 9 | Funciona como capa de fondo, con píxeles de 30 m. |
| Capas de la IDE de Chile | 3.648 capas de 397 servicios que respondieron el 1 de enero de 2027, de 485 revisados. |
| Informe con IA | Conectado a la API de Claude. Probado solo con una respuesta simulada: falta probarlo con una clave real. |
| Reporte del guardia: novedad o incidencia, ronda, tareas, dron y punto en el mapa | Funciona. Abre sin señal y guarda en el celular hasta que el centro de mando esté abierto. No lleva fotos, por el límite de espacio del navegador. |
| Ronda: EPP, dron, bitácora, novedades, punto exacto y ubicación | Funciona. Probada con recorrido simulado en un mismo computador; falta probarla en terreno con GPS. |
| Qué hay cerca | Al abrir un sitio o marcar un lugar consulta por API y dibuja salud, policía, bomberos, servicios públicos, educación, transporte, energía, industria y amenazas. Casi todo cubre solo Chile y hay registros de 2014 a 2024. |
| Cámaras públicas del mundo | Ocho cámaras oficiales de Londres, Hong Kong, Finlandia y Hawái. Son fotos o clips recientes, no video continuo. |
| Video en vivo | Funciona con una fuente simulada y una señal HLS de prueba. Falta probarlo con un dron y una cámara reales. |

## Límites del MVP

- Los datos se guardan en el navegador de cada equipo. El centro de mando tiene que estar abierto para recibir. Si no lo está, el celular guarda el registro y lo envía cuando el centro vuelve. Usa **Exportar respaldo** con frecuencia.
- No hay usuarios ni contraseñas. Quien tenga el enlace de ronda puede enviar registros; se puede cambiar desde **Rondas**.
- El teléfono debe mantener la pantalla encendida: un navegador no entrega la ubicación con el equipo bloqueado. Eso lo resuelve la aplicación futura.
- La conexión entre equipos usa el servidor público de PeerJS para presentarlos. Algunas redes corporativas bloquean la conexión directa y requieren un servidor TURN.
- La clave de la API vive solo en la memoria de la página y se usa desde el navegador. Para operar, conviene moverla a un servidor.

## Conectar cámaras y drones

Las cámaras IP entregan RTSP, que los navegadores no abren. Un equipo en la red del sitio lo convierte:

1. Instala [MediaMTX](https://github.com/bluenviron/mediamtx) o [go2rtc](https://github.com/AlexxIT/go2rtc) y agrega la dirección RTSP de la cámara.
2. Publícalo con HTTPS y acceso restringido. La página está en HTTPS y no puede abrir video por HTTP.
3. En **Cámaras**, pega la dirección HLS (`.m3u8`), la página WebRTC o la imagen JPG.

Para un dron hay dos caminos: abrir el enlace de ronda en el equipo que muestra su imagen y transmitir la pantalla o una capturadora HDMI, o enviar RTMP desde la aplicación del dron a MediaMTX y pegar aquí la dirección HLS.

## Proyectos similares revisados

Sirvieron de referencia. No se copió código de ninguno. Estrellas al 1 de enero de 2027.

| Proyecto | Qué es | Licencia |
|---|---|---|
| [World Monitor](https://github.com/koala73/worldmonitor) | Tablero mundial con mapa, capas y alertas (96.700) | AGPL-3.0: usar su código obliga a abrir el propio |
| [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) | Globo 3D con fuentes abiertas (71.000) | MIT el código, no los datos |
| [Orodruin](https://github.com/Dev-next-gen/orodruin) | Alternativa a Palantir Gotham (86) | AGPL |
| [OpenTAKServer](https://github.com/brian7704/OpenTAKServer) | Servidor para ATAK, mapa táctico de equipos en terreno (415) | GPL-3.0 |
| [FreeTAKServer](https://github.com/FreeTAKTeam/FreeTakServer) | Otro servidor para ATAK (971) | EPL-2.0 |
| [Frigate](https://github.com/blakeblackshear/frigate) | Grabador de cámaras con detección de personas y vehículos (39.160) | MIT |
| [MediaMTX](https://github.com/bluenviron/mediamtx) | Convierte RTSP y RTMP a HLS y WebRTC (21.059) | MIT |
| [go2rtc](https://github.com/AlexxIT/go2rtc) | Igual, con soporte de muchas marcas de cámara (15.091) | MIT |

## Desarrollo

```sh
python -m http.server 8766            # abrir http://localhost:8766
node --test tests/geo.test.mjs        # geometría, reglas y limpieza de datos recibidos
python scripts/catalogo_ide.py datos/capas-ide.json  # rehace datos/capas-ide.json
```

No hay compilación. Las bibliotecas están en `lib/`: Leaflet 1.9.4 (BSD-2), PeerJS 1.5.5 (MIT), geotiff.js 3.0.5 (MIT) y hls.js 1.7.5 (Apache-2.0). La tipografía Archivo usa la licencia OFL (`fonts/OFL.txt`).

## Fuentes y condiciones de uso

- Contiene datos Copernicus Sentinel modificados, servidos por Earth Search (Element 84).
- Radar Sentinel-1 corregido por relieve (RTC), servido por Microsoft Planetary Computer.
- Cámaras públicas: Transport for London (Powered by TfL Open Data), Transport Department de Hong Kong (data.gov.hk), Fintraffic / digitraffic.fi (CC BY 4.0) y USGS.
- Landsat: USGS, servido por Microsoft Planetary Computer.
- Clima: Open-Meteo (CC BY 4.0; su servicio gratuito es para uso no comercial). Clima espacial: NOAA SWPC. Sismos: USGS.
- © colaboradores de OpenStreetMap, licencia ODbL.
- Foto aérea: Esri World Imagery. Revisa sus condiciones antes de un uso comercial.
- Capas públicas: IDE de Chile, MOP, CIREN, MMA, SMA y los organismos que indica cada capa.

La ubicación de un guardia es un dato personal. Antes de operar, infórmale del registro, define cuánto tiempo se guarda y revisa si la Ley 21.719 ya está vigente, porque se tramitó una postergación.
