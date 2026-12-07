# Cartasenda

Cartasenda es una aplicación web gratuita para planificar, dibujar y revisar rutas de senderismo sobre cartografía topográfica. Funciona en el navegador y se publica en GitHub Pages, sin servidor propio. [Abrir Cartasenda](https://cartasenda.amorenogomez.com/).

Consulta el [manual de usuario de Cartasenda](docs/manual-usuario.md) para ver cómo planificar, importar y exportar rutas.

## Capturas de la aplicación

![Vista general de Cartasenda con el mapa topográfico del IGN y las herramientas de planificación](docs/images/cartasenda-vista-general.jpg)

*La vista muestra el mapa topográfico cargado, las herramientas para dibujar o calcular recorridos y el panel de tramos.*

## Funciones de esta primera versión

- Cartografía en línea del IGN/CNIG: Mapa Topográfico Nacional ráster, PNOA Máxima Actualidad y topográfico vectorial.
- Mapa vectorial alternativo de OpenStreetMap servido por OpenFreeMap.
- Capa opcional de senderos homologados GR, PR y SL del servicio de teselas IGN/CNIG-FEDME, superpuesta al mapa elegido.
- Cálculo de rutas entre dos o más puntos mediante BRouter, con perfil de senderismo y datos de caminos de OpenStreetMap.
- Dibujo manual, guardado y eliminación de tramos independientes.
- Centrado del mapa en cualquier tramo desde su fila, incluidos los tracks importados.
- Color personalizable por tramo, conservado con el proyecto local.
- Reordenación manual y automática de tramos por proximidad de extremos. La ordenación automática puede invertir el sentido de los tramos para encadenarlos y el GPX conserva los tramos separados; no dibuja conexiones falsas cuando hay huecos.
- Puntos de interés independientes con símbolos SVG seleccionables (fuente, cima, refugio, mirador, camping, aparcamiento, cruce y árbol), nombre y color editables.
- Importación de recorridos GPX, KML y GeoJSON; exportación GPX.
- Carga local de mapas vectoriales GeoJSON y KML. Se guardan en IndexedDB del navegador y no se envían al repositorio.
- Para usar datos locales que tengas en GeoPackage o Shapefile, expórtalos desde QGIS como GeoJSON (EPSG:4326); conviene recortar primero la zona de interés.
- Servicios XYZ/TMS y WMS añadidos por el usuario.
- Guardado del proyecto en el navegador y exportación/importación de una copia JSON.
- Interfaz adaptable a escritorio y móvil.

## Mapas vectoriales

La opción **IGN · Mapa vectorial topográfico** se conecta al servicio en línea del IGN/CNIG y dibuja su cartografía topográfica vectorial. También está disponible **OpenStreetMap · Mapa vectorial de caminos**, servido por OpenFreeMap y basado en datos de OpenStreetMap. Son capas en línea: no hace falta buscar archivos en el ordenador.

La carga de mapas locales es independiente. Para esta versión admite GeoJSON y KML. Si los datos que quieres usar están en GeoPackage (.gpkg) o Shapefile (.shp), ábrelos en QGIS y expórtalos como GeoJSON con CRS EPSG:4326. Recorta antes el área si el fichero es grande.

## Cálculo automático y cartografía

BRouter calcula las rutas sobre una red de caminos derivada de OpenStreetMap y aplica un perfil de actividad (por ejemplo, senderismo). El mapa base elegido en la aplicación solo sirve para visualizar el resultado: cambiar entre IGN vectorial, MTN, PNOA u OpenStreetMap no modifica la red que consulta BRouter. Por eso un camino visible en el mapa del IGN puede no formar parte de la ruta calculable si no está recogido en OpenStreetMap. Las peticiones se envían al servicio en línea de BRouter. La nueva capa opcional de senderos GR/PR/SL muestra itinerarios homologados suministrados por FEDME; es una referencia visual y no cambia la red de cálculo.

## Alcance y límites

- Los mapas Garmin IMG, MBTiles y GeoPackage todavía no se pueden cargar en esta versión. Los formatos locales admitidos actualmente son GeoJSON y KML; GeoPackage y Shapefile requieren conversión previa con QGIS.
- El cálculo automático depende de la disponibilidad de BRouter y de que existan caminos en OpenStreetMap. Las coordenadas seleccionadas se envían a `brouter.de` para calcular el recorrido.
- Las capas oficiales se consultan en los servicios en línea del IGN/CNIG; PNOA Máxima Actualidad depende de las fechas de vuelo y publicación disponibles por zona.
- Los mapas y proyectos locales se guardan en el navegador actual. No se sincronizan entre dispositivos. Conviene exportar copias de seguridad.
- Un trazado calculado o importado no confirma que el camino siga abierto ni que sea transitable. Comprueba permisos, cierres y condiciones sobre el terreno.

## Desarrollo local

Requiere Node.js 22.12 o posterior.

```bash
npm install
npm run dev
```

Para generar la aplicación estática:

```bash
npm run build
```

El resultado se crea en `dist/`.

## Publicación en GitHub Pages

El flujo `.github/workflows/pages.yml` construye la aplicación y despliega `dist/` cada vez que se actualiza `main`. La primera vez, el propietario del repositorio debe abrir **Settings → Pages** y seleccionar **GitHub Actions** como fuente de publicación. Después de esa configuración, el flujo publicará las actualizaciones automáticamente.

## Licencia

El código propio de este proyecto se distribuye bajo la [PolyForm Noncommercial License 1.0.0](LICENSE). Permite usarlo, modificarlo y redistribuirlo con fines no comerciales; la licencia no concede permisos para usos comerciales. Consulta el texto oficial y sus definiciones antes de redistribuir el proyecto.

El código está disponible públicamente, pero la licencia no es una licencia Open Source aprobada por OSI: la definición de Open Source exige que no se restrinja el uso comercial. Las bibliotecas, los datos cartográficos y los servicios externos conservan sus propias licencias y condiciones.

## Fuentes cartográficas y atribución

- IGN/CNIG: Mapa Topográfico Nacional, PNOA y mapa vectorial topográfico.
- OpenStreetMap: datos del mapa vectorial y del servicio de cálculo BRouter, servidos por OpenFreeMap para la cartografía vectorial.

Los servicios conservan sus condiciones de acceso y atribución. No se copian sus teselas al repositorio.
