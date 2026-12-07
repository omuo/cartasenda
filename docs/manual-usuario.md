# Manual de usuario de Cartasenda

Esta guía explica cómo planificar, revisar y guardar rutas con la aplicación publicada en [cartasenda.amorenogomez.com](https://cartasenda.amorenogomez.com/).

## 1. Abrir la aplicación y guardar el trabajo

La aplicación funciona en el navegador y no requiere crear una cuenta. El proyecto se guarda automáticamente en el navegador actual. Para conservar una copia o continuar en otro navegador o dispositivo, usa **Guardar proyecto** y guarda el archivo JSON. Para recuperarlo después, selecciona **Abrir proyecto**.

Los proyectos, mapas locales y preferencias del mapa no se sincronizan entre dispositivos. Mantén una copia descargada del proyecto si quieres conservarla fuera del navegador. Los datos guardados en este navegador y los mapas locales se migran al almacenamiento de Cartasenda; los proyectos JSON exportados con versiones anteriores siguen siendo compatibles.

![Vista de Cartasenda con el mapa topográfico y las herramientas de planificación](images/cartasenda-vista-general.jpg)

*En la pantalla se ven la selección de cartografía base, las herramientas para dibujar o calcular rutas y el listado de tramos.*

## 2. Elegir y mover el mapa

En **Cartografía base** puedes seleccionar:

- **IGN · Mapa Topográfico Nacional**: mapa topográfico oficial en línea.
- **IGN · PNOA Máxima Actualidad**: ortofoto del PNOA disponible para la zona.
- **IGN · Mapa vectorial topográfico**: cartografía vectorial del IGN/CNIG.
- **OpenStreetMap · Mapa vectorial de caminos**: mapa vectorial basado en OpenStreetMap.

La casilla **Mostrar senderos oficiales GR, PR y SL** añade una superposición de senderos homologados. La capa es una referencia visual y conserva la simbología del servicio oficial.

Arrastra el mapa para desplazarte y usa la rueda del ratón o los controles **+ / −** para cambiar el zoom. También puedes centrarlo en unas coordenadas decimales escribiendo **latitud, longitud** (por ejemplo, `40.4, -3.7`) y pulsando **Ir**. **Mi ubicación** centra el mapa en tu posición si concedes permiso de ubicación al navegador.

Con **Añadir servicio** puedes incorporar un servicio XYZ/TMS o WMS externo. La URL debe ser HTTPS y el proveedor debe permitir solicitudes desde el navegador (CORS). En WMS también se necesita el nombre exacto de la capa.

## 3. Calcular una ruta automáticamente

1. Pulsa **Ruta automática**.
2. Haz clic en el mapa para marcar el inicio, el destino y, si hace falta, puntos intermedios en el orden que quieras recorrerlos.
3. Selecciona un perfil de senderismo.
4. Pulsa **Calcular ruta**. Si el servicio encuentra una ruta, se añadirá como un tramo automático.

El cálculo lo realiza BRouter sobre caminos de OpenStreetMap. Cambiar el mapa de fondo no cambia los datos de caminos empleados por el cálculo. La petición envía las coordenadas seleccionadas al servicio en línea de BRouter, por lo que necesitas conexión a Internet. Un camino visible en el mapa del IGN puede no existir en OpenStreetMap y, por tanto, no estar disponible para el cálculo.

Si el resultado no sigue el camino que quieres, ajusta los puntos, añade un punto intermedio o crea un tramo manual. Revisa siempre sobre el mapa la ruta propuesta y comprueba cierres, permisos y condiciones del camino antes de salir.

## 4. Dibujar tramos manuales

1. Pulsa **Dibujar tramo**.
2. Haz clic sucesivamente en el mapa para marcar los puntos que describen el trazado.
3. Usa **Deshacer punto** si quieres retirar el último punto.
4. Pulsa **Guardar tramo** para añadirlo al proyecto.

Cada tramo se gestiona por separado. En su fila puedes centrar el mapa en su trazado, cambiar el color, ocultarlo temporalmente, cambiarle el nombre, exportarlo individualmente como GPX, moverlo arriba o abajo y eliminarlo. El botón de centrar está disponible también para los tramos importados, por lo que puedes localizarlos en el mapa aunque la vista esté en otra zona. **Deshacer** y **Rehacer** permiten revertir cambios recientes.

Puedes dibujar un tramo manual para completar una ruta automática o representar un camino que falte en los datos de OpenStreetMap. La aplicación no conecta por su cuenta dos extremos separados.

## 5. Ordenar y revisar varios tramos

La lista indica el orden de los tramos. Puedes cambiarlo con las flechas de cada fila o pulsar **Ordenar por continuidad**:

- Mantiene como inicio el primer tramo de la lista.
- Busca el extremo más cercano de los tramos restantes y puede invertir su sentido para acercarlos.
- Ordena los tramos por proximidad, pero no modifica el trazado para salvar huecos.

Si quedan extremos a más de 25 metros, la aplicación muestra un aviso. Puedes dibujar un tramo manual que una los extremos y volver a ordenar. Antes de exportar, revisa el orden y las separaciones en el mapa.

## 6. Añadir puntos de interés

1. Pulsa **Añadir punto**.
2. Elige un símbolo: punto genérico, fuente, cima, refugio, mirador, camping, aparcamiento, cruce o árbol.
3. Escribe un nombre si quieres; si lo dejas vacío, Cartasenda crea uno según el símbolo elegido.
4. Haz clic en el mapa para colocarlo. Puedes seguir haciendo clic para añadir más puntos, cada uno independiente.

En **Puntos de interés**, cada fila permite cambiar el símbolo y su color, ocultarlo o mostrarlo en el mapa, renombrarlo y eliminarlo. Los puntos se guardan con el proyecto y se incluyen al exportar el GPX conjunto.

## 7. Importar rutas y tracks

Pulsa **Importar ruta o track** y selecciona un archivo **GPX**, **KML** o **GeoJSON**. La aplicación convierte las líneas encontradas en tramos editables. Conserva los archivos originales como copia de seguridad si son importantes.

La aplicación no carga directamente mapas Garmin **IMG**, archivos **GeoPackage (GPKG)** ni **MBTiles**. Para añadir datos vectoriales desde un GeoPackage o un Shapefile, conviértelos primero en QGIS como se explica en la sección siguiente.

## 8. Añadir un mapa vectorial local

Pulsa **Cargar mapa vectorial local** y selecciona un archivo GeoJSON (`.geojson` o `.json`) o KML (`.kml`) de hasta 100 MB. Se guarda en el almacenamiento local de este navegador (IndexedDB) para volver a mostrarlo en esta aplicación.

Para convertir un GeoPackage o Shapefile en QGIS:

1. Abre la capa en QGIS.
2. Haz clic derecho en ella y selecciona **Exportar → Guardar objetos como…**.
3. Elige **GeoJSON** y el sistema de referencia **EPSG:4326**.
4. Si el archivo es grande, exporta solo la zona necesaria.
5. Carga el GeoJSON resultante en la aplicación.

Los mapas locales solo se muestran como capas de referencia; no se usan como red para calcular rutas. No se cargan al repositorio de GitHub.

## 9. Exportar y compartir

- **Unir y exportar GPX** crea un archivo GPX con los tramos en el orden actual y los puntos de interés.
- El botón de descarga de una fila exporta solo ese tramo.
- **Guardar proyecto** descarga una copia JSON editable que puedes abrir más adelante con **Abrir proyecto**.

En la exportación conjunta, los tramos se guardan como segmentos GPX separados. Si hay un hueco, no se dibuja una línea recta ficticia para ocultarlo.

## 10. Perfil de elevación y comprobaciones

El perfil de elevación aparece cuando los datos de un tramo contienen altitudes. No todos los GPX/KML incluyen elevación. La distancia y la elevación son estimaciones derivadas de los datos importados o del servicio utilizado.

El trazado automático y la cartografía son ayudas de planificación, no una confirmación de que un camino esté abierto o sea transitable. Verifica la ruta con información local actualizada y prepara una alternativa.

## Privacidad y almacenamiento

El proyecto y los mapas locales se guardan en el almacenamiento del navegador. La aplicación no tiene una cuenta ni sincronización en servidor. Las coordenadas de las rutas automáticas se envían a BRouter para el cálculo. Las teselas se solicitan directamente a los proveedores cartográficos correspondientes.
