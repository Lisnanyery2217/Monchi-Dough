MONCHI DOUGH - ACTUALIZACIÓN DE ENTREGAS, NOTIFICACIONES Y USUARIOS

Esta versión parte del ZIP Monchi_Dough_historial_clientes_profesional(1).zip enviado en esta conversación.

CAMBIOS INCLUIDOS
1. Entregas: el repartidor autenticado solo puede marcar como entregados los pedidos a domicilio asignados a su propia cuenta. Al confirmar la entrega, el estado del pedido se actualiza, se registra la entrega y se crea una notificación para el cliente.
2. Avisos: al registrar un pedido se guarda una notificación interna de pedido recibido. Al entregar, se guarda otra notificación y se intenta enviar un correo de aviso al correo del cliente. El envío de factura por correo que ya tenía el proyecto se conserva.
3. Usuarios: se añadió la sección “Usuarios y permisos” al panel. Solo la cuenta con rol Administrador puede consultar y gestionar todas las cuentas, editar nombre/apellido/correo, cambiar rol, activar/desactivar y asignar una foto de perfil. El servidor vuelve a validar el rol para cada acción.
4. Fotos de perfil: administradores, empleados y repartidores pueden cambiar su foto desde el avatar del panel (doble clic). El administrador también puede asignar/cambiar la foto de cualquier usuario desde “Usuarios y permisos”. Formatos PNG/JPG/WEBP, máximo 2 MB.
5. Reportes: se añadió pie de página con logo, nombre comercial y fecha/hora de generación.
6. Protección: la acción “Eliminar” de usuarios se implementa como desactivación para conservar pedidos, facturas y pagos históricos. No se permite eliminar la cuenta de administrador que inició sesión.

BASE DE DATOS
Al primer inicio de sesión o primer pedido, el servidor crea la tabla `notificaciones` y agrega la columna `usuarios.foto_perfil` si todavía no existen. No borres tus tablas actuales.

CORREO
Para recibir avisos de entrega por email, conserva/configura las variables SMTP en Monchi_Web/backend/.env: MAIL_HOST, MAIL_PORT, MAIL_USER, MAIL_PASSWORD y opcional MAIL_FROM. Si SMTP no está configurado, la notificación queda guardada en la base de datos, pero el correo no se enviará.

PAGOS CON TARJETA
El proyecto no contiene una pasarela bancaria real. Por seguridad, no se marca un pago como “Verificado” solo porque el cliente seleccionó “Tarjeta”; se mantiene “Pendiente” hasta que el pago sea confirmado de verdad por el flujo de pago o por el administrador. La recogida en tienda también permanece pendiente hasta confirmar el cobro.

PERFILES DE CLIENTES
Los registros de clientes pueden tener foto_perfil y el administrador puede asignarla/cambiarla desde Usuarios y permisos. El sitio actual registra al cliente durante el checkout, pero no tiene un inicio de sesión/portal autenticado de clientes. Por eso esta versión no permite todavía que el propio cliente cambie su foto desde una cuenta personal; eso requiere implementar primero el acceso seguro de clientes.

EJECUCIÓN
1. Descomprime el ZIP.
2. En la carpeta raíz del proyecto, configura Monchi_Web/backend/.env con los datos reales de MySQL y SMTP (no compartas contraseñas).
3. Abre PowerShell en la carpeta raíz y ejecuta:
   npm.cmd install
   npm.cmd start
4. Abre http://localhost:3000 y el panel en http://localhost:3000/admin.html
5. Inicia sesión con una cuenta Administrador para ver “Usuarios y permisos”.

NOTA: se validó la sintaxis de los archivos JavaScript con node --check. No se pudo probar la conexión con tu MySQL ni el envío SMTP porque dependen de las credenciales y servicios de tu computadora.


ACTUALIZACIÓN DE PERMISOS, FACTURAS Y PÁGINAS PÚBLICAS

Cambios incluidos en esta versión:
- Cada repartidor puede abrir e imprimir la factura de cada pedido que esté asignado a su propia cuenta.
- La factura del repartidor se consulta en el servidor y el servidor comprueba que el pedido realmente esté asignado a ese repartidor.
- Todos los repartidores activos pueden marcar como entregado cualquier pedido a domicilio que tengan asignado.
- El empleado ya no tiene acceso al módulo/directorio de historial de clientes. El administrador conserva ese módulo.
- Las sesiones del panel se validan contra MySQL. Si el administrador desactiva una cuenta, sus siguientes peticiones protegidas son rechazadas y no podrá volver a entrar al panel hasta que el administrador la active.
- Si el administrador vuelve a cambiar el estado a Activo, la persona podrá iniciar sesión de nuevo con sus credenciales.
- La tienda tiene páginas de entrada separadas: inicio.html, productos.html, nosotros.html y contacto.html. index.html redirige a inicio.html.
- admin.html continúa siendo el archivo independiente del panel.

IMPORTANTE:
- No se agregó ninguna tabla ni columna nueva para estos cambios; no hace falta ejecutar una migración SQL adicional.
- Sustituye los archivos del proyecto por los de esta versión conservando tu backend/.env actual.
- Reinicia el servidor Node después de reemplazar los archivos.
- Prueba con cuentas distintas: Administrador, Empleado y al menos dos Repartidores.
- Asigna pedidos diferentes a los repartidores y confirma que cada uno solo vea sus propios pedidos y facturas.
