MONCHI — PROTOTIPO DE TIENDA WEB
================================

Cómo abrirlo en Visual Studio Code:
1. Descarga y extrae Monchi_Web.zip.
2. Abre Visual Studio Code.
3. Selecciona Archivo > Abrir carpeta y elige la carpeta Monchi_Web.
4. Abre index.html. Puedes hacer doble clic para verlo en el navegador o usar la extensión Live Server.
5. El panel de administración ya NO aparece en la tienda: se entra escribiendo la dirección admin.html (por ejemplo http://127.0.0.1:5500/admin.html).

Archivos:
- index.html: estructura de las pantallas.
- css/styles.css: diseño adaptable en blanco, marrón y beige.
- js/app.js: catálogo, categorías, carrito, formulario de compra, seguimiento y panel administrativo.

Funcionalidades demostrativas:
- Categorías: panes, dulces, bizcochos, galletas, croissants y bebidas.
- Búsqueda, filtros y ordenamiento de productos.
- Carrito con cantidades, subtotal, entrega estimada y total.
- Formulario de compra con entrega a domicilio o recogida.
- Registro local de pedidos y consulta de seguimiento.
- Panel admin: resumen, productos, categorías, pedidos, pagos, entregas, clientes, reportes y configuración.
- Los datos se guardan en localStorage del navegador.

IMPORTANTE:
Este proyecto es un prototipo front-end. No incluye servidor ni base de datos MySQL.
Los datos se guardan solo en el navegador donde lo pruebas. La opción de tarjeta es demostrativa y NO cobra dinero real.
Para una tienda real necesitas un backend (por ejemplo Node.js/Express o Python), base de datos, autenticación segura,
permisos validados en el servidor, HTTPS y una pasarela de pago compatible. No almacenes contraseñas ni datos de tarjetas en localStorage.
Las fotografías están enlazadas desde Unsplash y requieren conexión a internet.

IMÁGENES:
- Cada foto del catálogo y de las categorías tiene un respaldo ilustrado local (carpeta img/). Si un enlace de internet falla, se muestra la ilustración en vez de un hueco vacío.
- Para usar tus propias fotos: guarda el archivo en la carpeta img/ (por ejemplo img/pan-campesino.jpg) y, en el panel admin, escribe esa ruta en el campo "URL de la fotografía".


MEJORAS INCORPORADAS:
- Contacto: formulario con nombre, correo y comentario. Los mensajes se guardan en localStorage de ese navegador.
- Productos: personalización de sabor, extras y cantidad. En galletas se ofrecen opciones iniciales de chocolate/vainilla y extras.
- Panel admin > Productos: permite editar los sabores y extras, ajustar existencias y marcar productos agotados/disponibles.
- El catálogo muestra los productos agotados y desactiva el botón para agregarlos.
- Al confirmar un pedido, se descuentan las unidades del inventario; se comprueba la disponibilidad antes de confirmar.
- Pago con tarjeta: formulario visual de demostración. No se procesa ningún cobro ni se guardan los datos de tarjeta.
- Mi cuenta conserva perfil, historial y consulta de pedidos en el navegador.

NOTA: sigue siendo un prototipo front-end sin servidor ni base de datos compartida. Los mensajes y pedidos solo están disponibles en el navegador donde se registran. Para aceptar pagos reales, integra una pasarela segura desde un backend; no solicites ni almacenes datos reales de tarjetas en este formulario.

PERSONALIZACIÓN DE PRODUCTOS (actualización):
- Al seleccionar una dona aparecen sabores como vainilla, chocolate, red velvet, fresa, caramelo y canela.
- El cliente puede elegir con/sin glaseado, con/sin chispas y extras como rellenos, azúcar o decoración.
- En el panel admin > Productos > Editar/Registrar puedes configurar sabores, extras y existencias independientes por sabor.
- Para configurar inventario por variedad, escribe una línea por sabor con el formato: Vainilla: 8
- Si un sabor tiene 0 unidades, aparecerá como no disponible en el selector; los demás sabores podrán seguir vendiéndose.

PERSONALIZACIÓN EN TODOS LOS PRODUCTOS + REGISTRO AL COMPRAR (actualización):
- Todos los productos (panes, croissants, bizcochos, galletas, dulces y bebidas) ahora se personalizan: variedad, opciones para elegir, extras y una nota opcional.
- En el panel admin > Productos > Editar puedes cambiar las variedades, los extras y las "Opciones para elegir" (una por línea: Glaseado: Con glaseado, Sin glaseado).
- Registro/inicio de sesión: la página se navega normal. Solo cuando el cliente pulsa "Continuar con la compra" en el carrito y no tiene sesión, aparece el registro (nombre, teléfono, correo, contraseña). Al terminar sigue directo al formulario del pedido, ya con sus datos.
- Prototipo: las cuentas viven en localStorage (contraseña con hash + sal). Para una tienda real la autenticación debe hacerse en un servidor.

MONCHI (actualización):
- Nombre corregido a Monchi (con N), nuevo logo en img/logo.png y paleta rojo vino.
- Tarjetas de producto: el botón "+" agrega directo al carrito; "Personalizar pedido" abre las opciones.
- Pie de página rediseñado (marca, navegación, pedido, contacto).


PRECIO DE PERSONALIZACIÓN (actualización):
- Cada extra que el cliente seleccione al personalizar un producto suma RD$25 al precio unitario.
- El formulario muestra el costo adicional antes de agregar el producto al carrito.
- El carrito, el resumen de compra y el pedido registrado usan el precio con personalización incluida.
- Para cambiar el costo, abre js/app.js y modifica CUSTOM_ADDON_FEE (actualmente 25).
- Las opciones normales (por ejemplo, con/sin glaseado) y las notas no tienen costo adicional por defecto.


NOMBRE, WHATSAPP Y UBICACIÓN (actualización):
- Nombre del sitio en todas partes: Monchi Dough Coffee & Bakery (título de la pestaña, logo, pie de página, textos y panel admin).
- WhatsApp 1-849-763-8008 (enlace https://wa.me/18497638008, con mensaje inicial de pedido): barra superior, sección Contacto (botón verde) y pie de página.
- Pie de página: "Esta es nuestra ubicación 📍" con enlace a Google Maps (https://maps.app.goo.gl/tUzoEAGuQJsVvbiv5?g_st=ic).


EMPANADAS Y NUEVA FOTO PRINCIPAL (actualización):
- Nueva categoría "Empanadas" con 4 productos a RD$125: pollo y queso, pizza, jamón y queso, tres quesos (fotos en img/emp_*.jpg, recortadas del menú). Se personalizan igual que los demás (Calentado + extras de RD$25).
- Si el navegador ya tenía el catálogo guardado, las empanadas se agregan solas al abrir la página.
- Foto principal del inicio: cinnamon rolls (Biscoff, pistacho y chocolate) recortados sobre fondo blanco: img/hero_rolls.png. Para cambiarla, reemplaza ese archivo (PNG con fondo transparente).

FOTO DEL INICIO (ajuste): la foto de los cinnamon rolls va dentro del marco en arco (img/hero_rolls.jpg, con su fondo rojo). La versión recortada sin fondo sigue disponible en img/hero_rolls.png por si se quiere usar.


ACTUALIZACIÓN: PANEL SEPARADO Y NUEVOS PRODUCTOS
- La tienda es index.html y el panel de administración es admin.html (con js/admin.js y css/admin.css). Desde la tienda se llega con "Panel admin" o "Administración" en el pie; desde el panel, con "Volver a la tienda".
- js/data.js contiene los datos compartidos (productos, categorías, pedidos, configuración). Tienda y panel leen y guardan en las mismas claves de localStorage, así que lo que cambias en el panel se ve en la tienda y los pedidos de la tienda aparecen en el panel. Si tienes ambas abiertas en pestañas distintas, se actualizan solas.
- IMPORTANTE: abre el proyecto con Live Server (VS Code) o un servidor local. Con doble clic sobre los archivos, algunos navegadores no comparten localStorage entre index.html y admin.html.
- Panel > Mensajes: muestra los comentarios del formulario de contacto.
- Panel > Configuración: el teléfono (enlaces de WhatsApp), el costo de entrega y el horario se aplican en la tienda.
- Nuevas bebidas: Café latte, Capuchino, Chocolate caliente, Malteada de Oreo.
- Nuevas categorías y productos: Churros (4 sabores), Cinnamon Rolls (4), Donas (5 + Dona glaseada), Cheesecake (4) y Postres (Choco flan). Los precios son iniciales: ajústalos en el panel.
- Las imágenes nuevas son ilustraciones (img/p_*.svg). Para usar fotos reales: guárdalas en img/ y escribe la ruta en Panel > Productos > Editar > URL de la fotografía.
- Fotos de empanadas: se quitó el fondo rojo oscuro y ahora tienen fondo crema claro.
- Si ya tenías la tienda guardada en el navegador, los productos nuevos se agregan una sola vez al abrirla; tus cambios y pedidos se conservan.


ACCESO AL PANEL ADMIN (actualización):
- La tienda (index.html) ya no muestra enlaces al panel (se quitaron "Panel admin" y "Administración").
- admin.html pide USUARIO y CONTRASEÑA antes de cargar el panel (js/auth.js). Acceso inicial: usuario admin / contraseña Monchi2026!
- Dentro del panel, botón "Cambiar acceso" para poner tu propio usuario y contraseña, y "Cerrar sesión".
- Tras 5 intentos fallidos se bloquea 30 segundos.
- AVISO: sigue siendo un prototipo sin servidor; esta protección no es segura de verdad. Para una tienda real, valida el login en un servidor contra la tabla usuarios (rol Administrador) de la base de datos.

BASE DE DATOS: ver monchi_panaderia.sql (MySQL 8.0.16+). Incluye las 12 categorías y 39 productos de la tienda, opciones de personalización, usuario admin, estados de pedido del panel, configuración y mensajes de contacto.


FOTOS NUEVAS Y CERRAR SESIÓN (actualización):
- Se agregaron 19 fotos reales (img/f_*.jpg) a churros, cinnamon rolls, donas, cheesecakes (fresa, Oreo y chinola), choco flan, malteada de Oreo y chocolate caliente. También se usan en las categorías Churros, Cinnamon Rolls, Donas, Cheesecake y Postres.
- Si la tienda ya estaba guardada en el navegador, las fotos se actualizan solas al abrirla.
- Aún con ilustración (sin foto): Café latte, Capuchino y Cheesecake clásico. img/f_bebida_frappe_caramelo.jpg está guardada pero sin asignar a ningún producto.
- Panel admin: al tocar el usuario (barra lateral) o el avatar (arriba a la derecha) se abre un menú con "Cambiar usuario y contraseña" y "Cerrar sesión". Al cerrar sesión vuelve a aparecer el formulario de inicio de sesión.


ACTUALIZACIÓN DE FACTURACIÓN, REPORTES Y CORREO (2026):
- Al confirmar un pedido, el backend registra el pedido en MySQL y devuelve un número único de factura MNC-000000.
- La pantalla de confirmación permite imprimir la factura o guardarla como PDF desde el navegador.
- Panel > Pedidos incluye la acción “Ver / imprimir” para volver a consultar una factura guardada en MySQL.
- La factura incluye cliente, fecha, productos, cantidades, precio unitario, subtotal, envío y total.
- Panel > Reportes calcula ingresos, pedidos, ticket promedio, pedidos entregados, ventas mensuales, estados y productos más vendidos a partir de MySQL.
- Panel > Mensajes permite redactar una respuesta. El sistema solo confirma el envío si el servidor SMTP confirma el correo; si no está configurado, mostrará un aviso en lugar de decir que se envió.

CONFIGURAR CORREO GRATIS CON GMAIL:
1. Abre backend/.env.example y crea una copia llamada .env (si ya existe .env, edítalo sin compartirlo).
2. Completa DB_HOST, DB_USER, DB_PASSWORD y DB_NAME con tus datos locales de MySQL.
3. En tu cuenta Gmail activa la verificación en dos pasos y genera una “contraseña de aplicación”. No uses la contraseña normal de Gmail.
4. Coloca tu Gmail en MAIL_USER y la contraseña de aplicación en MAIL_PASSWORD. Completa MAIL_FROM con ese mismo correo.
5. Guarda .env y reinicia el servidor Node.js. No subas .env a internet ni compartas sus claves.
6. Haz una compra de prueba con un correo tuyo y verifica que llegue la factura. Luego prueba responder desde Panel > Mensajes.

INICIAR EL PROYECTO:
- Abre la carpeta Monchi_Web_empleado_permisos en VS Code.
- En la terminal ejecuta: npm install (si las dependencias no están instaladas).
- Asegúrate de que MySQL esté encendido y la base de datos indicada en .env exista.
- Ejecuta: node Monchi_Web/backend/server.js (desde la carpeta superior del proyecto).
- Abre http://localhost:3000/ para la tienda y http://localhost:3000/admin.html para el panel.
- No abras index.html con doble clic ni uses Live Server para esta versión con backend: usa la dirección localhost:3000.

SEGURIDAD:
- Las credenciales de backend/.env son privadas y no deben subirse a repositorios ni compartirse.
- Este proyecto es una base escolar/local; antes de publicarlo en internet se debe usar HTTPS, sesiones persistentes y seguras, validación de roles y protección contra abuso.
