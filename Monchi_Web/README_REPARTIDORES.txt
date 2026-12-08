MONCHI DOUGH - PANEL DE REPARTIDORES

Esta versión incorpora:
- Registro de repartidores desde Administración > Entregas.
- Asignación y retiro de pedidos a repartidores.
- Acceso separado para el rol Repartidor.
- El repartidor solo consulta los pedidos asociados a su usuario.

IMPORTANTE PARA ESTA BASE DE DATOS:
Ya ejecutaste la configuración SQL en monchi_coffee_bakerypnd y confirmaste que existen:
- roles: Repartidor (id 4)
- tabla repartidores
- pedidos.id_repartidor

Por eso NO vuelvas a ejecutar migracion_repartidores.sql en esa misma base de datos. El archivo se conserva como referencia de la estructura.

USO:
1. Inicia el servidor normalmente.
2. Entra a admin.html con una cuenta Administrador.
3. Abre Entregas.
4. Registra un repartidor con nombre, usuario, correo, teléfono y contraseña (mínimo 8 caracteres).
5. En la tabla de pedidos a domicilio, elige el repartidor en la lista desplegable.
6. El repartidor entra por admin.html con su propio usuario y contraseña. Solo verá "Mis pedidos".

SEGURIDAD:
- El servidor valida el rol en cada endpoint; ocultar opciones en pantalla no es la única protección.
- El endpoint de listado de pedidos del repartidor filtra por el usuario autenticado y por su id_repartidor.
- No compartas el archivo .env ni publiques contraseñas.

INICIAR EL PROYECTO:
1. Abre en VS Code la carpeta principal que contiene package.json.
2. En Monchi_Web/backend, copia .env.example y renombra la copia a .env.
3. Completa DB_HOST, DB_USER, DB_PASSWORD, DB_NAME y DB_PORT con tu conexión local.
4. En PowerShell ejecuta: npm.cmd install
5. Después ejecuta: npm.cmd start
6. Abre http://localhost:3000/admin.html

No compartas el contenido de backend/.env.
