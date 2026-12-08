
const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const conexion = require('./db');
const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json({ limit: '4mb' }));

const sesiones = new Map();

app.use(express.static(path.join(__dirname, '..')));


function escaparHTML(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
}

function obtenerTransportadorCorreo() {
    const { MAIL_HOST, MAIL_PORT, MAIL_USER, MAIL_PASSWORD } = process.env;
    if (!MAIL_HOST || !MAIL_USER || !MAIL_PASSWORD) return null;
    return nodemailer.createTransport({
        host: MAIL_HOST,
        port: Number(MAIL_PORT || 587),
        secure: String(MAIL_PORT || '587') === '465',
        auth: { user: MAIL_USER, pass: MAIL_PASSWORD }
    });
}

async function enviarCorreo({ to, subject, html, text, attachments = [] }) {
    const transportador = obtenerTransportadorCorreo();
    if (!transportador) return { enviado: false, motivo: 'SMTP no configurado' };
    await transportador.sendMail({
        from: process.env.MAIL_FROM || process.env.MAIL_USER,
        to, subject, html, text, attachments
    });
    return { enviado: true };
}

let tablaMensajesLista = null;
async function asegurarTablaMensajes() {
    if (!tablaMensajesLista) {
        tablaMensajesLista = conexion.query(`
            CREATE TABLE IF NOT EXISTS mensajes_contacto (
                id_mensaje INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                nombre VARCHAR(150) NOT NULL,
                correo VARCHAR(190) NOT NULL,
                comentario TEXT NOT NULL,
                fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_mensajes_fecha (fecha)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `).catch(error => {
            tablaMensajesLista = null;
            throw error;
        });
    }
    return tablaMensajesLista;
}

// ==========================================
// FUNCIONES GENERALES
// ==========================================

async function validarSesionActiva(req, res, next, rolesPermitidos) {
    const autorizacion = req.headers.authorization || '';
    const token = autorizacion.startsWith('Bearer ') ? autorizacion.slice(7) : '';
    const sesion = sesiones.get(token);

    if (!sesion) {
        return res.status(401).json({ error: 'Sesión no válida. Inicia sesión nuevamente.' });
    }

    try {
        // La sesión nunca se considera válida solo porque el token siga en memoria:
        // se consulta el estado y el rol actuales en MySQL en cada petición protegida.
        const [usuarios] = await conexion.query(`
            SELECT u.estado, r.nombre AS rol
            FROM usuarios u
            INNER JOIN roles r ON r.id_rol = u.id_rol
            WHERE u.id_usuario = ?
            LIMIT 1
        `, [sesion.id_usuario]);

        if (!usuarios.length || usuarios[0].estado !== 'Activo') {
            sesiones.delete(token);
            return res.status(401).json({ error: 'Tu cuenta está desactivada. Contacta al administrador.' });
        }

        sesion.rol = usuarios[0].rol;
        if (!rolesPermitidos.includes(String(sesion.rol).toLowerCase())) {
            return res.status(403).json({ error: 'No tienes permiso para acceder a esta sección.' });
        }

        req.sesion = sesion;
        req.tokenSesion = token;
        next();
    } catch (error) {
        console.error('[AUTH] No se pudo validar el estado de la cuenta:', error);
        return res.status(503).json({ error: 'No se pudo verificar tu cuenta. Intenta nuevamente.' });
    }
}

function verificarSesion(req, res, next) {
    return validarSesionActiva(req, res, next, ['administrador', 'empleado']);
}

function verificarSesionPanel(req, res, next) {
    return validarSesionActiva(req, res, next, ['administrador', 'empleado', 'repartidor']);
}

function verificarAdministrador(req, res, next) {
    verificarSesion(req, res, () => {
        if (String(req.sesion.rol || '').toLowerCase() !== 'administrador') {
            return res.status(403).json({ error: 'Solo el administrador puede gestionar usuarios y permisos.' });
        }
        next();
    });
}

let tablasNuevasLista = null;
async function asegurarTablasNuevas() {
    if (!tablasNuevasLista) {
        tablasNuevasLista = (async () => {
            await conexion.query(`CREATE TABLE IF NOT EXISTS notificaciones (
                id_notificacion INT AUTO_INCREMENT PRIMARY KEY,
                id_usuario INT NOT NULL,
                id_pedido INT NULL,
                titulo VARCHAR(180) NOT NULL,
                mensaje VARCHAR(500) NOT NULL,
                tipo VARCHAR(40) NOT NULL DEFAULT 'general',
                leida TINYINT(1) NOT NULL DEFAULT 0,
                fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_notificaciones_usuario (id_usuario, leida, fecha),
                CONSTRAINT fk_notificaciones_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
            await conexion.query(`ALTER TABLE usuarios ADD COLUMN foto_perfil LONGTEXT NULL`)
                .catch(error => { if (error.code !== 'ER_DUP_FIELDNAME') throw error; });
        })().catch(error => { tablasNuevasLista = null; throw error; });
    }
    return tablasNuevasLista;
}

function verificarRepartidor(req, res, next) {
    return validarSesionActiva(req, res, next, ['repartidor']);
}

function texto(valor) {
    return typeof valor === 'string' ? valor.trim() : '';
}

function numeroValido(valor) {
    return Number.isFinite(Number(valor)) && Number(valor) >= 0;
}

function normalizarMetodoPago(valor) {
    const metodo = texto(valor).toLowerCase();

    if (metodo.includes('efectivo')) {
        return 'Efectivo contra entrega';
    }

    if (metodo.includes('transferencia')) {
        return 'Transferencia bancaria';
    }

    if (metodo.includes('tarjeta')) {
        return 'Tarjeta';
    }

    return '';
}

function generarUsuario(correo) {
    const base = correo
        .split('@')[0]
        .replace(/[^a-zA-Z0-9_]/g, '')
        .slice(0, 35) || 'cliente';

    return `${base}_${crypto.randomBytes(4).toString('hex')}`;
}

function responderError(res, error, mensaje) {
    console.error(mensaje, error);

    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
        return res.status(400).json({
            error: 'La referencia utilizada no corresponde a un registro válido de la base de datos.'
        });
    }

    if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
            error: 'Ya existe un registro con esos datos.'
        });
    }

    if (error.code === 'ER_BAD_NULL_ERROR') {
        return res.status(400).json({
            error: 'Falta un dato obligatorio para registrar la operación.'
        });
    }

    return res.status(500).json({
        error: error.message || mensaje
    });
}

// ==========================================
// 1. CONEXIÓN MYSQL
// ==========================================

app.get('/api/conexion', async (req, res) => {
    try {
        await conexion.query('SELECT 1');

        res.json({
            mensaje: '¡Conexión con MySQL exitosa!'
        });
    } catch (error) {
        responderError(res, error, 'Error de conexión');
    }
});

// ==========================================
// 2. DIAGNÓSTICO
// ==========================================

app.get('/api/diagnostico', async (req, res) => {
    try {
        const [resultado] = await conexion.query(`
            SELECT
                DATABASE() AS baseDatos,
                @@hostname AS servidor,
                @@port AS puerto
        `);

        res.json({
            conexion: 'Correcta',
            baseDatos: resultado[0].baseDatos,
            servidor: resultado[0].servidor,
            puerto: resultado[0].puerto,
            archivoServidor: __filename
        });
    } catch (error) {
        responderError(res, error, 'Error en diagnóstico');
    }
});

// ==========================================
// 3. PRODUCTOS
// ==========================================

app.get('/api/productos', async (req, res) => {
    try {
        const [productos] = await conexion.query(`
            SELECT
                id_producto,
                id_categoria,
                nombre,
                descripcion,
                precio,
                existencia,
                imagen,
                etiqueta,
                estado
            FROM productos
            WHERE estado = 'Disponible'
            ORDER BY nombre ASC
        `);

        res.json(productos);
    } catch (error) {
        responderError(res, error, 'Error al consultar productos');
    }
});

app.get('/api/productos/:id', async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                error: 'ID de producto inválido.'
            });
        }

        const [productos] = await conexion.query(
            'SELECT * FROM productos WHERE id_producto = ?',
            [id]
        );

        if (!productos.length) {
            return res.status(404).json({
                error: 'Producto no encontrado.'
            });
        }

        res.json(productos[0]);
    } catch (error) {
        responderError(res, error, 'Error al consultar producto');
    }
});

// ==========================================
// 4. BUSCAR PRODUCTOS
// ==========================================

app.get('/api/buscar', async (req, res) => {
    try {
        const busqueda = texto(req.query.q);

        if (!busqueda) {
            return res.status(400).json({
                error: 'Debes escribir un término de búsqueda.'
            });
        }

        const termino = `%${busqueda}%`;

        const [productos] = await conexion.query(`
            SELECT *
            FROM productos
            WHERE estado = 'Disponible'
            AND (nombre LIKE ? OR descripcion LIKE ?)
            ORDER BY nombre ASC
        `, [termino, termino]);

        res.json(productos);
    } catch (error) {
        responderError(res, error, 'Error al buscar productos');
    }
});

// ==========================================
// 5. CATEGORÍAS
// ==========================================

app.get('/api/categorias', async (req, res) => {
    try {
        const [categorias] = await conexion.query(
            'SELECT * FROM categorias'
        );

        res.json(categorias);
    } catch (error) {
        responderError(res, error, 'Error al consultar categorías');
    }
});

// Validar la sesión guardada antes de volver a mostrar el panel.
app.get('/api/auth/session', verificarSesionPanel, (req, res) => {
    res.json({ valido: true, rol: req.sesion.rol, id_usuario: req.sesion.id_usuario });
});

// ==========================================
// 6. LOGIN ADMINISTRADOR Y EMPLEADO
// ==========================================

app.post('/api/auth/login', async (req, res) => {
    try {
        await asegurarTablasNuevas();
        const { usuario, contrasena } = req.body;

        if (
            typeof usuario !== 'string' ||
            typeof contrasena !== 'string' ||
            !usuario.trim() ||
            !contrasena
        ) {
            return res.status(400).json({
                error: 'Debes completar usuario y contraseña.'
            });
        }

        const [usuarios] = await conexion.query(`
            SELECT
                u.id_usuario,
                u.usuario,
                u.nombre,
                u.apellido,
                u.correo,
                u.foto_perfil,
                u.id_rol,
                r.nombre AS rol,
                a.id_admin
            FROM usuarios u
            INNER JOIN roles r
                ON u.id_rol = r.id_rol
            LEFT JOIN administradores a
                ON u.id_usuario = a.id_usuario
            WHERE u.usuario = ?
            AND u.contrasena = SHA2(CONCAT('monchi_sal_', ?), 256)
            AND u.estado = 'Activo'
            LIMIT 1
        `, [usuario.trim(), contrasena]);

        if (!usuarios.length) {
            return res.status(401).json({
                error: 'Usuario o contraseña incorrectos.'
            });
        }

        const u = usuarios[0];

        if (u.rol === 'Administrador' && !u.id_admin) {
            return res.status(403).json({
                error: 'La cuenta no tiene permisos de administrador.'
            });
        }

        if (!['Administrador', 'Empleado', 'Repartidor'].includes(u.rol)) {
            return res.status(403).json({
                error: 'Esta cuenta no tiene acceso al panel.'
            });
        }

        const token = crypto.randomBytes(32).toString('hex');

        sesiones.set(token, {
            id_usuario: u.id_usuario,
            usuario: u.usuario,
            rol: u.rol
        });

        await conexion.query(`
            UPDATE usuarios
            SET ultimo_acceso = NOW()
            WHERE id_usuario = ?
        `, [u.id_usuario]);

        res.json({
            mensaje: 'Inicio de sesión exitoso',
            token,
            usuario: {
                id: u.id_usuario,
                usuario: u.usuario,
                nombre: u.nombre,
                apellido: u.apellido,
                correo: u.correo,
                foto_perfil: u.foto_perfil || null,
                rol: u.rol
            }
        });
    } catch (error) {
        responderError(res, error, 'Error al iniciar sesión');
    }
});

// ==========================================
// 7. REGISTRAR PEDIDO EN MYSQL
// ==========================================

app.post('/api/pedidos', async (req, res) => {
    let db;
    let transaccionIniciada = false;

    try {
        console.log('[PEDIDOS] Solicitud recibida:', new Date().toISOString());
        await asegurarTablasNuevas();

        const {
            nombre,
            telefono,
            correo,
            direccion,
            referencia,
            tipoEntrega,
            metodoPago,
            observaciones,
            items
        } = req.body || {};

        const nombreCliente = texto(nombre);
        const telefonoCliente = texto(telefono);
        const correoCliente = texto(correo).toLowerCase();
        const direccionCliente = texto(direccion);
        const referenciaCliente = texto(referencia);

        // VALIDAR CLIENTE

        if (!nombreCliente || nombreCliente.split(/\s+/).length < 2) {
            return res.status(400).json({
                error: 'Debes indicar el nombre y apellido del cliente.'
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoCliente)) {
            return res.status(400).json({
                error: 'El correo electrónico no es válido.'
            });
        }

        if (telefonoCliente.replace(/\D/g, '').length < 10) {
            return res.status(400).json({
                error: 'El teléfono debe tener al menos 10 dígitos.'
            });
        }

        const entrega = texto(tipoEntrega).toLowerCase();

        if (!['domicilio', 'recogida'].includes(entrega)) {
            return res.status(400).json({
                error: 'Selecciona un tipo de entrega válido.'
            });
        }

        if (entrega === 'domicilio' && !direccionCliente) {
            return res.status(400).json({
                error: 'Debes indicar la dirección de entrega.'
            });
        }

        const metodo = normalizarMetodoPago(metodoPago);

        if (!metodo) {
            return res.status(400).json({
                error: 'El método de pago no es válido.'
            });
        }

        if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
            return res.status(400).json({
                error: 'El carrito está vacío o contiene demasiados artículos.'
            });
        }

        // VALIDAR ARTÍCULOS ANTES DE ABRIR TRANSACCIÓN

        for (const item of items) {
            if (
                !Number.isInteger(Number(item.id)) ||
                Number(item.id) <= 0 ||
                !Number.isInteger(Number(item.qty)) ||
                Number(item.qty) <= 0
            ) {
                return res.status(400).json({
                    error: 'Hay un producto o cantidad inválida en el carrito.'
                });
            }

            if (
                item.choices !== undefined &&
                (typeof item.choices !== 'object' ||
                    item.choices === null ||
                    Array.isArray(item.choices))
            ) {
                return res.status(400).json({
                    error: 'Las opciones de personalización no son válidas.'
                });
            }

            if (
                item.addons !== undefined &&
                !Array.isArray(item.addons)
            ) {
                return res.status(400).json({
                    error: 'Los extras del producto no son válidos.'
                });
            }
        }

        // TRANSACCIÓN

        db = await conexion.getConnection();
        await db.beginTransaction();
        transaccionIniciada = true;

        // BUSCAR CLIENTE

        const [clientes] = await db.query(`
            SELECT
                u.id_usuario,
                r.nombre AS rol
            FROM usuarios u
            INNER JOIN roles r
                ON u.id_rol = r.id_rol
            WHERE u.correo = ?
            LIMIT 1
            FOR UPDATE
        `, [correoCliente]);

        let idUsuario;

        const partesNombre = nombreCliente.split(/\s+/);
        const primerNombre = partesNombre.shift();
        const apellido = partesNombre.join(' ');

        if (clientes.length) {
            if (clientes[0].rol !== 'Cliente') {
                throw new Error(
                    'Este correo pertenece a una cuenta que no es de cliente.'
                );
            }

            idUsuario = clientes[0].id_usuario;

            await db.query(`
                UPDATE usuarios
                SET nombre = ?, apellido = ?, telefono = ?
                WHERE id_usuario = ?
            `, [
                primerNombre,
                apellido,
                telefonoCliente,
                idUsuario
            ]);
        } else {
            const [roles] = await db.query(`
                SELECT id_rol
                FROM roles
                WHERE nombre = 'Cliente'
                LIMIT 1
            `);

            if (!roles.length) {
                throw new Error('No existe el rol Cliente en la tabla roles.');
            }

            const usuarioNuevo = generarUsuario(correoCliente);
            const claveAleatoria = crypto.randomBytes(32).toString('hex');

            const hash = crypto
                .createHash('sha256')
                .update('monchi_sal_' + claveAleatoria)
                .digest('hex');

            const [nuevoCliente] = await db.query(`
                INSERT INTO usuarios (
                    id_rol,
                    usuario,
                    nombre,
                    apellido,
                    correo,
                    telefono,
                    contrasena,
                    estado
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, 'Activo')
            `, [
                roles[0].id_rol,
                usuarioNuevo,
                primerNombre,
                apellido,
                correoCliente,
                telefonoCliente,
                hash
            ]);

            idUsuario = nuevoCliente.insertId;
        }

        // VALIDAR MÉTODO DE PAGO

        const [metodos] = await db.query(`
            SELECT id_metodo
            FROM metodos_pago
            WHERE nombre = ?
            AND estado = 'Activo'
            LIMIT 1
        `, [metodo]);

        if (!metodos.length) {
            throw new Error(
                `El método de pago "${metodo}" no está activo en MySQL.`
            );
        }

        const idMetodo = metodos[0].id_metodo;

        // VALIDAR ESTADO INICIAL

        const [estados] = await db.query(`
            SELECT id_estado
            FROM estados_pedidos
            WHERE nombre = 'Recibido'
            LIMIT 1
        `);

        if (!estados.length) {
            throw new Error(
                'No existe el estado Recibido en estados_pedidos.'
            );
        }

        const idEstado = estados[0].id_estado;

        // REGISTRAR DIRECCIÓN

        let idDireccion = null;

        if (entrega === 'domicilio') {
            const [nuevaDireccion] = await db.query(`
                INSERT INTO direcciones (
                    id_usuario,
                    calle,
                    referencia
                )
                VALUES (?, ?, ?)
            `, [
                idUsuario,
                direccionCliente,
                referenciaCliente || null
            ]);

            idDireccion = nuevaDireccion.insertId;
        }

        // AGRUPAR CANTIDADES

        const cantidades = new Map();

        for (const item of items) {
            const id = Number(item.id);
            const cantidad = Number(item.qty);

            cantidades.set(
                id,
                (cantidades.get(id) || 0) + cantidad
            );
        }

        // BLOQUEAR Y VALIDAR PRODUCTOS

        const productosDB = new Map();

        for (const [idProducto, cantidad] of cantidades) {
            const [productos] = await db.query(`
                SELECT
                    id_producto,
                    nombre,
                    precio,
                    existencia,
                    estado
                FROM productos
                WHERE id_producto = ?
                FOR UPDATE
            `, [idProducto]);

            if (!productos.length) {
                throw new Error(`El producto ${idProducto} no existe.`);
            }

            const producto = productos[0];

            if (producto.estado !== 'Disponible') {
                throw new Error(
                    `El producto "${producto.nombre}" no está disponible.`
                );
            }

            if (Number(producto.existencia) < cantidad) {
                throw new Error(
                    `Existencias insuficientes para "${producto.nombre}".`
                );
            }

            productosDB.set(idProducto, producto);
        }

        // CALCULAR DETALLES

        let subtotalCalculado = 0;
        const detallesPreparados = [];

        for (const item of items) {
            const idProducto = Number(item.id);
            const cantidad = Number(item.qty);
            const producto = productosDB.get(idProducto);

            const precioBase = Number(producto.precio);

            const costoPersonalizacion = Number(
                item.customizationPrice ?? 0
            );

            if (
                !numeroValido(costoPersonalizacion) ||
                costoPersonalizacion > 100000
            ) {
                throw new Error(
                    'El costo de personalización no es válido.'
                );
            }

            const precioUnitario = precioBase + costoPersonalizacion;
            const subtotalDetalle = precioUnitario * cantidad;

            subtotalCalculado += subtotalDetalle;

            const personalizacion = {
                opciones: item.choices || {},
                extras: item.addons || []
            };

            detallesPreparados.push({
                idProducto,
                cantidad,
                precioUnitario,
                subtotalDetalle,
                costoPersonalizacion,
                sabor: texto(item.flavor),
                personalizacion: JSON.stringify(personalizacion),
                nota: texto(item.note)
            });
        }

        // ENVÍO

        const envioRecibido = Number(req.body.costoEnvio ?? 0);

        if (!numeroValido(envioRecibido)) {
            throw new Error('El costo de envío no es válido.');
        }

        const costoEnvio = entrega === 'recogida'
            ? 0
            : envioRecibido;

        const totalCalculado = subtotalCalculado + costoEnvio;

        // CREAR PEDIDO

        const [nuevoPedido] = await db.query(`
            INSERT INTO pedidos (
                id_usuario,
                id_direccion,
                id_estado,
                tipo_entrega,
                subtotal,
                costo_envio,
                total,
                observaciones
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            idUsuario,
            idDireccion,
            idEstado,
            entrega === 'domicilio' ? 'Domicilio' : 'Recogida',
            subtotalCalculado,
            costoEnvio,
            totalCalculado,
            texto(observaciones) || null
        ]);

        const idPedido = nuevoPedido.insertId;

        // INSERTAR DETALLES

        for (const detalle of detallesPreparados) {
            await db.query(`
                INSERT INTO detalle_pedidos (
                    id_pedido,
                    id_producto,
                    cantidad,
                    precio_unitario,
                    subtotal,
                    sabor,
                    personalizacion,
                    nota,
                    costo_personalizacion
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                idPedido,
                detalle.idProducto,
                detalle.cantidad,
                detalle.precioUnitario,
                detalle.subtotalDetalle,
                detalle.sabor || null,
                detalle.personalizacion,
                detalle.nota || null,
                detalle.costoPersonalizacion
            ]);
        }

        // INSERTAR PAGO PENDIENTE
        // La referencia se deja NULL porque todavía no existe
        // una referencia de transferencia o comprobante.

        await db.query(`
            INSERT INTO pagos (
                id_pedido,
                id_metodo,
                monto,
                referencia,
                comprobante,
                estado
            )
            VALUES (?, ?, ?, NULL, NULL, 'Pendiente')
        `, [
            idPedido,
            idMetodo,
            totalCalculado
        ]);

        // DESCONTAR EXISTENCIAS

        for (const [idProducto, cantidad] of cantidades) {
            await db.query(`
                UPDATE productos
                SET
                    existencia = existencia - ?,
                    estado = CASE
                        WHEN existencia - ? <= 0 THEN 'Agotado'
                        ELSE 'Disponible'
                    END
                WHERE id_producto = ?
            `, [
                cantidad,
                cantidad,
                idProducto
            ]);
        }

        // Crear aviso interno para que el cliente pueda consultar que su pedido fue recibido.
        await db.query(`INSERT INTO notificaciones (id_usuario,id_pedido,titulo,mensaje,tipo) VALUES (?,?, 'Pedido recibido', ?, 'pedido')`, [idUsuario, idPedido, `Recibimos tu pedido MNC-${String(idPedido).padStart(6,'0')}. Tu factura se enviará a tu correo si el servicio de correo está configurado.`]);

        // CONFIRMAR TRANSACCIÓN

        await db.commit();
        transaccionIniciada = false;

        // Enviar comprobante al correo del cliente. Un fallo de correo no revierte
        // un pedido que ya quedó guardado correctamente en MySQL.
        let correoFacturaEnviado = false;
        try {
            const filasFactura = detallesPreparados.map(d => {
                let personalizacion = {};
                try { personalizacion = JSON.parse(d.personalizacion || '{}'); } catch { personalizacion = {}; }
                const opciones = personalizacion.opciones && typeof personalizacion.opciones === 'object'
                    ? Object.entries(personalizacion.opciones).filter(([, value]) => value).map(([key, value]) => `${key}: ${value}`)
                    : [];
                const extras = Array.isArray(personalizacion.extras)
                    ? personalizacion.extras.filter(Boolean).map(value => `Extra: ${typeof value === 'object' ? (value.nombre || value.name || JSON.stringify(value)) : value}`)
                    : [];
                const lineas = [
                    d.sabor ? `Sabor: ${d.sabor}` : '',
                    ...opciones,
                    ...extras,
                    d.nota ? `Nota: ${d.nota}` : ''
                ].filter(Boolean).map(value => `<br><small>${escaparHTML(value)}</small>`).join('');
                const costoExtra = Number(d.costoPersonalizacion || 0);
                const costoHTML = costoExtra > 0
                    ? `<br><small><strong>Personalización: +RD$ ${costoExtra.toFixed(2)} por unidad (RD$ ${(costoExtra * d.cantidad).toFixed(2)} en total)</strong></small>`
                    : '';
                return `<tr>
                    <td>${escaparHTML(productosDB.get(d.idProducto)?.nombre || 'Producto')}${lineas}${costoHTML}</td>
                    <td>${d.cantidad}</td>
                    <td>RD$ ${Number(d.precioUnitario).toFixed(2)}</td>
                    <td>RD$ ${Number(d.subtotalDetalle).toFixed(2)}</td>
                </tr>`;
            }).join('');
            const numeroFactura = `MNC-${String(idPedido).padStart(6, '0')}`;
            const facturaHTML = `
                <div style="font-family:Arial,sans-serif;color:#302326;max-width:680px;margin:auto;padding:28px">
                  <div style="display:flex;align-items:center;gap:18px;border-bottom:2px dashed #e7dddd;padding-bottom:18px">
                    <img src="cid:monchi-logo" alt="Monchi Dough" style="width:95px;height:95px;object-fit:contain">
                    <div><small style="letter-spacing:2px;color:#8a6b60">MONCHI DOUGH COFFEE &amp; BAKERY</small>
                    <h1 style="color:#6d1724;margin:8px 0">Recibo de compra</h1>
                    <strong>${numeroFactura}</strong> · ${new Date().toLocaleString('es-DO')}</div>
                  </div>
                  <p>Hola ${escaparHTML(nombreCliente)}, gracias por comprar en Monchi.</p>
                  <p><b>Correo:</b> ${escaparHTML(correoCliente)}<br><b>Entrega:</b> ${escaparHTML(entrega)}<br><b>Pago:</b> ${escaparHTML(metodo)}</p>
                  <table style="width:100%;border-collapse:collapse" cellpadding="10">
                    <thead style="background:#6d1724;color:white"><tr><th align="left">Producto</th><th>Cant.</th><th>Precio</th><th>Importe</th></tr></thead>
                    <tbody>${filasFactura}</tbody>
                  </table>
                  <div style="text-align:right;line-height:1.9;margin-top:18px">
                    Subtotal: RD$ ${subtotalCalculado.toFixed(2)}<br>
                    Envío: RD$ ${costoEnvio.toFixed(2)}<br>
                    <h2 style="color:#6d1724">Total: RD$ ${totalCalculado.toFixed(2)}</h2>
                  </div>
                  <p style="color:#806d68;border-top:1px solid #eee;padding-top:18px">Conserva este correo como comprobante de tu pedido. Gracias por elegir Monchi.</p>
                </div>`;
            const envioCorreo = await enviarCorreo({
                to: correoCliente,
                subject: `Factura ${numeroFactura} - Monchi Dough Coffee & Bakery`,
                html: facturaHTML,
                text: `Factura ${numeroFactura}. Total: RD$ ${totalCalculado.toFixed(2)}. Gracias por comprar en Monchi.`,
                attachments: [{ filename: 'monchi-logo.png', path: path.join(__dirname, '..', 'img', 'logo.png'), cid: 'monchi-logo' }]
            });
            correoFacturaEnviado = envioCorreo.enviado;
        } catch (errorCorreo) {
            console.error('[CORREO] No se pudo enviar la factura:', errorCorreo.message);
        }

        console.log(
            `[PEDIDOS] Pedido ${idPedido} registrado correctamente.`
        );

        return res.status(201).json({
            mensaje: 'Pedido registrado correctamente.',
            id_pedido: idPedido,
            numeroPedido: `MNC-${String(idPedido).padStart(6, '0')}`,
            subtotal: Number(subtotalCalculado.toFixed(2)),
            costoEnvio: Number(costoEnvio.toFixed(2)),
            total: Number(totalCalculado.toFixed(2)),
            estado: 'Recibido',
            estadoPago: 'Pendiente',
            correoFacturaEnviado
        });

    } catch (error) {
        if (db && transaccionIniciada) {
            try {
                await db.rollback();
            } catch (rollbackError) {
                console.error('Error al revertir transacción:', rollbackError);
            }
        }

        return responderError(res, error, 'Error al registrar pedido');

    } finally {
        if (db) {
            db.release();
        }
    }
});


// Gestión de repartidores: solo el administrador puede consultar y registrar.

// El cliente puede cancelar su pedido mientras aún no haya comenzado la preparación.
app.put('/api/pedidos/:id/cancelar', async (req, res) => {
    let db;
    let iniciada = false;
    try {
        const id = Number(req.params.id);
        const correo = texto(req.body.correo).toLowerCase();
        if (!Number.isInteger(id) || id <= 0 || !correo) {
            return res.status(400).json({ error: 'Indica un pedido y el correo utilizado al comprar.' });
        }
        db = await conexion.getConnection();
        await db.beginTransaction();
        iniciada = true;
        const [rows] = await db.query(`
            SELECT p.id_pedido, ep.nombre AS estado
            FROM pedidos p
            INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
            INNER JOIN estados_pedidos ep ON ep.id_estado = p.id_estado
            WHERE p.id_pedido = ? AND LOWER(u.correo) = ?
            FOR UPDATE
        `, [id, correo]);
        if (!rows.length) throw new Error('No encontramos ese pedido con el correo indicado.');
        if (!['Recibido', 'Confirmado'].includes(rows[0].estado)) {
            throw new Error('Este pedido ya está en preparación o en una etapa posterior y no se puede cancelar desde la tienda.');
        }
        const [estado] = await db.query("SELECT id_estado FROM estados_pedidos WHERE nombre = 'Cancelado' LIMIT 1");
        if (!estado.length) throw new Error('No existe el estado Cancelado.');
        await db.query('UPDATE pedidos SET id_estado = ? WHERE id_pedido = ?', [estado[0].id_estado, id]);
        await db.commit();
        iniciada = false;
        res.json({ mensaje: 'Tu pedido fue cancelado.' });
    } catch (error) {
        if (db && iniciada) await db.rollback();
        res.status(400).json({ error: error.message || 'No se pudo cancelar el pedido.' });
    } finally {
        if (db) db.release();
    }
});

app.get('/api/admin/repartidores', verificarSesion, async (req, res) => {
    try {
        if (!['administrador', 'empleado'].includes(String(req.sesion.rol).toLowerCase())) {
            return res.status(403).json({ error: 'No tienes permiso para consultar repartidores.' });
        }
        const [rows] = await conexion.query(`
            SELECT r.id_repartidor, r.id_usuario, r.estado,
                   u.usuario, u.nombre, u.apellido, u.correo, u.telefono
            FROM repartidores r
            INNER JOIN usuarios u ON u.id_usuario = r.id_usuario
            ORDER BY u.nombre, u.apellido
        `);
        res.json(rows);
    } catch (error) {
        responderError(res, error, 'No se pudieron consultar los repartidores');
    }
});

app.post('/api/admin/repartidores', verificarSesion, async (req, res) => {
    let db;
    try {
        if (String(req.sesion.rol).toLowerCase() !== 'administrador') {
            return res.status(403).json({ error: 'Solo el administrador puede registrar repartidores.' });
        }
        const { usuario, nombre, apellido, correo, telefono, contrasena } = req.body || {};
        const datos = {
            usuario: texto(usuario),
            nombre: texto(nombre),
            apellido: texto(apellido),
            correo: texto(correo).toLowerCase(),
            telefono: texto(telefono),
            contrasena: typeof contrasena === 'string' ? contrasena : ''
        };
        if (!datos.usuario || !datos.nombre || !datos.correo || datos.contrasena.length < 8) {
            return res.status(400).json({ error: 'Completa usuario, nombre, correo y una contraseña de al menos 8 caracteres.' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correo)) {
            return res.status(400).json({ error: 'El correo no tiene un formato válido.' });
        }

        db = await conexion.getConnection();
        await db.beginTransaction();
        const [roles] = await db.query("SELECT id_rol FROM roles WHERE nombre = 'Repartidor' LIMIT 1");
        if (!roles.length) throw new Error("No existe el rol 'Repartidor'. Ejecuta la configuración de la base de datos.");
        const [usuarioResult] = await db.query(`
            INSERT INTO usuarios
                (id_rol, usuario, nombre, apellido, correo, telefono, contrasena, estado)
            VALUES (?, ?, ?, ?, ?, ?, SHA2(CONCAT('monchi_sal_', ?), 256), 'Activo')
        `, [roles[0].id_rol, datos.usuario, datos.nombre, datos.apellido || null,
            datos.correo, datos.telefono || null, datos.contrasena]);
        await db.query(
            "INSERT INTO repartidores (id_usuario, estado) VALUES (?, 'Activo')",
            [usuarioResult.insertId]
        );
        await db.commit();
        res.status(201).json({ mensaje: 'Repartidor registrado correctamente.', id_usuario: usuarioResult.insertId });
    } catch (error) {
        if (db) { try { await db.rollback(); } catch (_) {} }
        responderError(res, error, 'No se pudo registrar el repartidor');
    } finally {
        if (db) db.release();
    }
});

// Pedidos asignados al repartidor autenticado (sin acceso a otros módulos).
app.get('/api/repartidor/pedidos', verificarRepartidor, async (req, res) => {
    try {
        const [rows] = await conexion.query(`
            SELECT p.id_pedido, p.fecha_pedido, p.total, p.observaciones,
                   p.tipo_entrega, ep.nombre AS estado_pedido,
                   u.nombre, u.apellido, u.telefono,
                   d.provincia, d.municipio, d.sector, d.calle, d.referencia
            FROM pedidos p
            INNER JOIN repartidores r ON r.id_usuario = ?
            INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
            INNER JOIN estados_pedidos ep ON ep.id_estado = p.id_estado
            LEFT JOIN direcciones d ON d.id_direccion = p.id_direccion
            WHERE p.id_repartidor = r.id_repartidor
            ORDER BY p.fecha_pedido DESC
        `, [req.sesion.id_usuario]);
        res.json(rows);
    } catch (error) { responderError(res, error, 'No se pudieron cargar tus pedidos'); }
});

// El administrador/empleado puede asignar o retirar la asignación de un pedido.

// El repartidor solo puede marcar como entregados los pedidos asignados a su cuenta.
// Factura de un pedido asignado: el repartidor solo puede consultar sus propios pedidos.
app.get('/api/repartidor/pedidos/:id/factura', verificarRepartidor, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Pedido inválido.' });

        const [pedidos] = await conexion.query(`
            SELECT p.id_pedido, p.fecha_pedido, p.tipo_entrega, p.subtotal, p.costo_envio,
                   p.total, p.observaciones, ep.nombre AS estado_pedido,
                   u.nombre, u.apellido, u.correo, u.telefono,
                   d.provincia, d.municipio, d.sector, d.calle, d.referencia,
                   pa.estado AS estado_pago, pa.referencia AS referencia_pago,
                   mp.nombre AS metodo_pago
            FROM pedidos p
            INNER JOIN repartidores r ON r.id_usuario = ?
            INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
            INNER JOIN estados_pedidos ep ON ep.id_estado = p.id_estado
            LEFT JOIN direcciones d ON d.id_direccion = p.id_direccion
            LEFT JOIN (
                SELECT id_pedido, MAX(id_pago) AS id_pago
                FROM pagos GROUP BY id_pedido
            ) ultimo_pago ON ultimo_pago.id_pedido = p.id_pedido
            LEFT JOIN pagos pa ON pa.id_pago = ultimo_pago.id_pago
            LEFT JOIN metodos_pago mp ON mp.id_metodo = pa.id_metodo
            WHERE p.id_pedido = ? AND p.id_repartidor = r.id_repartidor
            LIMIT 1
        `, [req.sesion.id_usuario, id]);

        if (!pedidos.length) return res.status(404).json({ error: 'No tienes permiso para consultar la factura de este pedido.' });

        const [detalles] = await conexion.query(`
            SELECT dp.cantidad, dp.precio_unitario, dp.subtotal, dp.sabor,
                   dp.personalizacion, dp.nota, dp.costo_personalizacion,
                   pr.nombre AS nombre_producto
            FROM detalle_pedidos dp
            LEFT JOIN productos pr ON pr.id_producto = dp.id_producto
            WHERE dp.id_pedido = ?
            ORDER BY dp.id_detalle ASC
        `, [id]);

        res.json({ pedido: pedidos[0], detalles });
    } catch (error) {
        responderError(res, error, 'No se pudo consultar la factura del pedido');
    }
});

app.put('/api/repartidor/pedidos/:id/entregado', verificarRepartidor, async (req, res) => {
    let db;
    let iniciada = false;
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Pedido inválido.' });
        await asegurarTablasNuevas();
        db = await conexion.getConnection();
        await db.beginTransaction();
        iniciada = true;
        const [rows] = await db.query(`
            SELECT p.id_pedido, p.tipo_entrega, ep.nombre AS estado
            FROM pedidos p
            INNER JOIN repartidores r ON r.id_usuario = ?
            INNER JOIN estados_pedidos ep ON ep.id_estado = p.id_estado
            WHERE p.id_pedido = ? AND p.id_repartidor = r.id_repartidor
            FOR UPDATE
        `, [req.sesion.id_usuario, id]);
        if (!rows.length) throw new Error('Este pedido no está asignado a tu cuenta.');
        const pedido = rows[0];
        if (pedido.tipo_entrega !== 'Domicilio') throw new Error('Solo puedes confirmar entregas a domicilio.');
        if (['Cancelado', 'Entregado'].includes(pedido.estado)) throw new Error('Este pedido ya no se puede actualizar.');
        const [estado] = await db.query("SELECT id_estado FROM estados_pedidos WHERE nombre = 'Entregado' LIMIT 1");
        if (!estado.length) throw new Error('No existe el estado Entregado.');
        await db.query('UPDATE pedidos SET id_estado = ? WHERE id_pedido = ?', [estado[0].id_estado, id]);
        await db.query(`
            INSERT INTO entregas (id_pedido, estado, fecha_salida, fecha_entrega)
            VALUES (?, 'Entregada', NOW(), NOW())
            ON DUPLICATE KEY UPDATE estado = 'Entregada', fecha_entrega = NOW()
        `, [id]);
        const [clienteRows] = await db.query(`SELECT p.id_usuario, u.correo, u.nombre FROM pedidos p INNER JOIN usuarios u ON u.id_usuario=p.id_usuario WHERE p.id_pedido=?`, [id]);
        if (clienteRows.length) {
            const cliente = clienteRows[0];
            await db.query(`INSERT INTO notificaciones (id_usuario,id_pedido,titulo,mensaje,tipo) VALUES (?,?, '¡Tu pedido ha llegado!', ?, 'entrega')`, [cliente.id_usuario, id, `Tu pedido MNC-${String(id).padStart(6,'0')} fue entregado. ¡Gracias por comprar en Monchi Dough!`]);
            try { await enviarCorreo({ to: cliente.correo, subject: `Tu pedido MNC-${String(id).padStart(6,'0')} ha sido entregado`, text: `Hola ${cliente.nombre || ''}, tu pedido ya fue entregado. ¡Gracias por comprar en Monchi Dough!`, html: `<p>Hola ${escaparHTML(cliente.nombre || '')},</p><h2>¡Tu pedido ha llegado!</h2><p>Tu pedido MNC-${String(id).padStart(6,'0')} fue entregado. ¡Gracias por comprar en Monchi Dough!</p>` }); }
            catch (mailError) { console.error('[CORREO] No se pudo enviar aviso de entrega:', mailError.message); }
        }
        await db.commit();
        iniciada = false;
        res.json({ mensaje: 'Pedido marcado como entregado.' });
    } catch (error) {
        if (db && iniciada) await db.rollback();
        res.status(400).json({ error: error.message || 'No se pudo confirmar la entrega.' });
    } finally {
        if (db) db.release();
    }
});

app.put('/api/admin/pedidos/:id/repartidor', verificarSesion, async (req, res) => {
    try {
        if (String(req.sesion.rol).toLowerCase() === 'repartidor') return res.status(403).json({ error: 'Sin permiso.' });
        const idPedido = Number(req.params.id);
        const idRepartidor = req.body.id_repartidor == null ? null : Number(req.body.id_repartidor);
        if (!Number.isInteger(idPedido) || idPedido <= 0 || (idRepartidor !== null && (!Number.isInteger(idRepartidor) || idRepartidor <= 0)))
            return res.status(400).json({ error: 'Datos de asignación inválidos.' });
        if (idRepartidor !== null) {
            const [r] = await conexion.query("SELECT id_repartidor FROM repartidores WHERE id_repartidor = ? AND estado = 'Activo'", [idRepartidor]);
            if (!r.length) return res.status(404).json({ error: 'Repartidor no encontrado o inactivo.' });
        }
        const [result] = await conexion.query('UPDATE pedidos SET id_repartidor = ? WHERE id_pedido = ?', [idRepartidor, idPedido]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Pedido no encontrado.' });
        res.json({ mensaje: 'Asignación actualizada.' });
    } catch (error) { responderError(res, error, 'No se pudo asignar el pedido'); }
});

// ==========================================
// 8. PEDIDOS PARA EL PANEL
// ==========================================

app.get('/api/admin/pedidos', verificarSesion, async (req, res) => {
    try {
        const [pedidos] = await conexion.query(`
            SELECT
                p.id_pedido,
                p.id_usuario,
                p.id_direccion,
                p.id_repartidor,
                p.id_estado,
                p.tipo_entrega,
                p.fecha_pedido,
                p.subtotal,
                p.costo_envio,
                p.total,
                p.observaciones,
                u.nombre,
                u.apellido,
                u.correo,
                u.telefono,
                ep.nombre AS estado_pedido,
                d.provincia,
                d.municipio,
                d.sector,
                d.calle,
                d.referencia,
                pa.id_pago,
                pa.monto AS monto_pago,
                pa.referencia AS referencia_pago,
                pa.comprobante,
                pa.estado AS estado_pago,
                mp.nombre AS metodo_pago,
                en.id_entrega,
                en.repartidor,
                en.fecha_salida,
                en.fecha_entrega,
                en.estado AS estado_entrega
            FROM pedidos p
            INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
            INNER JOIN estados_pedidos ep ON p.id_estado = ep.id_estado
            LEFT JOIN direcciones d ON p.id_direccion = d.id_direccion
            LEFT JOIN (
                SELECT id_pedido, MAX(id_pago) AS id_pago
                FROM pagos
                GROUP BY id_pedido
            ) ultimo_pago ON p.id_pedido = ultimo_pago.id_pedido
            LEFT JOIN pagos pa ON ultimo_pago.id_pago = pa.id_pago
            LEFT JOIN metodos_pago mp ON pa.id_metodo = mp.id_metodo
            LEFT JOIN entregas en ON p.id_pedido = en.id_pedido
            ORDER BY p.fecha_pedido DESC
        `);

        const [detalles] = await conexion.query(`
            SELECT
                dp.id_detalle,
                dp.id_pedido,
                dp.id_producto,
                dp.cantidad,
                dp.precio_unitario,
                dp.subtotal,
                dp.sabor,
                dp.personalizacion,
                dp.nota,
                dp.costo_personalizacion,
                pr.nombre AS nombre_producto
            FROM detalle_pedidos dp
            LEFT JOIN productos pr ON dp.id_producto = pr.id_producto
            ORDER BY dp.id_detalle ASC
        `);

        const resultado = pedidos.map(p => {
            const itemsPedido = detalles
                .filter(d => Number(d.id_pedido) === Number(p.id_pedido))
                .map(d => ({
                    id: d.id_producto,
                    name: d.nombre_producto || 'Producto',
                    qty: Number(d.cantidad),
                    price: Number(d.precio_unitario),
                    subtotal: Number(d.subtotal),
                    flavor: d.sabor || '',
                    customization: d.personalizacion || '',
                    note: d.nota || '',
                    customizationPrice: Number(d.costo_personalizacion || 0)
                }));

            const direccion = [
                p.calle,
                p.sector,
                p.municipio,
                p.provincia,
                p.referencia
            ].filter(Boolean).join(', ');

            return {
                id: String(p.id_pedido),
                numeroPedido: `MNC-${String(p.id_pedido).padStart(6, '0')}`,
                id_usuario: p.id_usuario,
                id_estado: p.id_estado,
                name: `${p.nombre || ''} ${p.apellido || ''}`.trim(),
                phone: p.telefono || '',
                email: p.correo || '',
                date: p.fecha_pedido,
                total: Number(p.total),
                subtotal: Number(p.subtotal),
                shipping: Number(p.costo_envio),
                status: p.estado_pedido,
                payment: p.metodo_pago || 'No registrado',
                paymentStatus: p.estado_pago || 'Sin pago',
                deliveryType: p.tipo_entrega === 'Domicilio' ? 'domicilio' : 'recogida',
                address: direccion || 'No aplica',
                observations: p.observaciones || '',
                items: itemsPedido,
                paymentId: p.id_pago || null,
                paymentAmount: Number(p.monto_pago || 0),
                paymentReference: p.referencia_pago || '',
                paymentReceipt: p.comprobante || '',
                deliveryId: p.id_entrega || null,
                id_repartidor: p.id_repartidor || null,
                deliveryStatus: p.estado_entrega || 'Pendiente',
                deliveryPerson: p.repartidor || '',
                departureDate: p.fecha_salida || null,
                deliveryDate: p.fecha_entrega || null
            };
        });

        res.json(resultado);

    } catch (error) {
        responderError(res, error, 'Error al consultar pedidos');
    }
});

// ==========================================
// 9. PAGOS PARA EL PANEL
// ==========================================

app.get('/api/admin/pagos', verificarSesion, async (req, res) => {
    try {
        const [pagos] = await conexion.query(`
            SELECT
                pa.id_pago,
                pa.id_pedido,
                pa.id_metodo,
                pa.monto,
                pa.referencia,
                pa.comprobante,
                pa.fecha_pago,
                pa.estado,
                mp.nombre AS metodo_pago,
                u.nombre,
                u.apellido,
                u.telefono
            FROM pagos pa
            INNER JOIN pedidos p ON pa.id_pedido = p.id_pedido
            INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
            LEFT JOIN metodos_pago mp ON pa.id_metodo = mp.id_metodo
            ORDER BY pa.fecha_pago DESC
        `);

        res.json(pagos);
    } catch (error) {
        responderError(res, error, 'Error al consultar pagos');
    }
});

// ==========================================
// 10. ACTUALIZAR PAGO
// ==========================================

app.put('/api/admin/pagos/:id/estado', verificarSesion, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { estado } = req.body;

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                error: 'ID de pago inválido.'
            });
        }

        if (!['Pendiente', 'Verificado', 'Rechazado'].includes(estado)) {
            return res.status(400).json({
                error: 'Estado de pago inválido.'
            });
        }

        const [resultado] = await conexion.query(
            'UPDATE pagos SET estado = ? WHERE id_pago = ?',
            [estado, id]
        );

        if (!resultado.affectedRows) {
            return res.status(404).json({
                error: 'Pago no encontrado.'
            });
        }

        res.json({
            mensaje: 'Estado de pago actualizado.',
            id_pago: id,
            estado
        });

    } catch (error) {
        responderError(res, error, 'Error al actualizar pago');
    }
});

// ==========================================
// 11. ENTREGAS PARA EL PANEL
// ==========================================

app.get('/api/admin/entregas', verificarSesion, async (req, res) => {
    try {
        const [entregas] = await conexion.query(`
            SELECT
                p.id_pedido,
                p.fecha_pedido,
                p.total,
                p.id_estado,
                ep.nombre AS estado_pedido,
                u.nombre,
                u.apellido,
                u.telefono,
                d.provincia,
                d.municipio,
                d.sector,
                d.calle,
                d.referencia,
                en.id_entrega,
                en.repartidor,
                en.fecha_salida,
                en.fecha_entrega,
                en.costo,
                en.estado AS estado_entrega
            FROM pedidos p
            INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
            INNER JOIN estados_pedidos ep ON p.id_estado = ep.id_estado
            LEFT JOIN direcciones d ON p.id_direccion = d.id_direccion
            LEFT JOIN entregas en ON p.id_pedido = en.id_pedido
            WHERE p.tipo_entrega = 'Domicilio'
            ORDER BY p.fecha_pedido DESC
        `);

        res.json(entregas.map(e => ({
            id: e.id_entrega || null,
            orderId: e.id_pedido,
            customer: `${e.nombre || ''} ${e.apellido || ''}`.trim(),
            phone: e.telefono || '',
            address: [
                e.calle,
                e.sector,
                e.municipio,
                e.provincia,
                e.referencia
            ].filter(Boolean).join(', ') || 'Dirección no registrada',
            date: e.fecha_pedido,
            total: Number(e.total),
            orderStatus: e.estado_pedido,
            status: e.estado_entrega || 'Pendiente',
            deliveryPerson: e.repartidor || '',
            departureDate: e.fecha_salida || null,
            deliveryDate: e.fecha_entrega || null,
            cost: Number(e.costo || 0)
        })));

    } catch (error) {
        responderError(res, error, 'Error al consultar entregas');
    }
});

// ==========================================
// 12. ACTUALIZAR ESTADO DE PEDIDO
// ==========================================

app.put('/api/admin/pedidos/:id/estado', verificarSesion, async (req, res) => {
    let db;
    let iniciada = false;

    try {
        const id = Number(req.params.id);
        const { estado } = req.body;

        const permitidos = [
            'Recibido',
            'Confirmado',
            'En preparación',
            'Listo para entregar',
            'En camino',
            'Entregado',
            'Cancelado'
        ];

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                error: 'ID de pedido inválido.'
            });
        }

        if (!permitidos.includes(estado)) {
            return res.status(400).json({
                error: 'Estado de pedido inválido.'
            });
        }

        db = await conexion.getConnection();
        await db.beginTransaction();
        iniciada = true;

        const [pedidos] = await db.query(`
            SELECT
                p.id_pedido,
                p.tipo_entrega,
                ep.nombre AS estado_actual
            FROM pedidos p
            INNER JOIN estados_pedidos ep ON p.id_estado = ep.id_estado
            WHERE p.id_pedido = ?
            FOR UPDATE
        `, [id]);

        if (!pedidos.length) {
            throw new Error('Pedido no encontrado.');
        }

        const pedido = pedidos[0];

        if (pedido.estado_actual === 'Cancelado' && estado !== 'Cancelado') {
            throw new Error('No se puede reactivar un pedido cancelado.');
        }

        if (pedido.estado_actual === 'Entregado' && estado !== 'Entregado') {
            throw new Error('Un pedido entregado no puede retroceder.');
        }

        const [estados] = await db.query(
            'SELECT id_estado FROM estados_pedidos WHERE nombre = ? LIMIT 1',
            [estado]
        );

        if (!estados.length) {
            throw new Error('No existe ese estado en la base de datos.');
        }

        await db.query(
            'UPDATE pedidos SET id_estado = ? WHERE id_pedido = ?',
            [estados[0].id_estado, id]
        );

        if (pedido.tipo_entrega === 'Domicilio') {
            if (estado === 'En camino') {
                await db.query(`
                    INSERT INTO entregas (id_pedido, estado, fecha_salida)
                    VALUES (?, 'En camino', NOW())
                    ON DUPLICATE KEY UPDATE
                        estado = 'En camino',
                        fecha_salida = COALESCE(fecha_salida, NOW())
                `, [id]);
            }

            if (estado === 'Entregado') {
                await db.query(`
                    INSERT INTO entregas (
                        id_pedido, estado, fecha_salida, fecha_entrega
                    )
                    VALUES (?, 'Entregada', NOW(), NOW())
                    ON DUPLICATE KEY UPDATE
                        estado = 'Entregada',
                        fecha_salida = COALESCE(fecha_salida, NOW()),
                        fecha_entrega = COALESCE(fecha_entrega, NOW())
                `, [id]);
            }
        }

        await db.commit();
        iniciada = false;

        res.json({
            mensaje: 'Estado del pedido actualizado.',
            id_pedido: id,
            estado
        });

    } catch (error) {
        if (db && iniciada) {
            await db.rollback();
        }

        const codigo = error.message === 'Pedido no encontrado.' ? 404 : 400;

        res.status(codigo).json({
            error: error.message || 'No se pudo actualizar el pedido.'
        });

    } finally {
        if (db) db.release();
    }
});

// ==========================================
// 13. ACTUALIZAR ESTADO DE ENTREGA
// ==========================================

app.put('/api/admin/entregas/:idPedido/estado', verificarSesion, async (req, res) => {
    let db;
    let iniciada = false;

    try {
        const id = Number(req.params.idPedido);
        const { estado } = req.body;

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                error: 'ID de pedido inválido.'
            });
        }

        if (!['Pendiente', 'En camino', 'Entregada'].includes(estado)) {
            return res.status(400).json({
                error: 'Estado de entrega inválido.'
            });
        }

        db = await conexion.getConnection();
        await db.beginTransaction();
        iniciada = true;

        const [pedidos] = await db.query(`
            SELECT
                p.id_pedido,
                p.tipo_entrega,
                ep.nombre AS estado_pedido
            FROM pedidos p
            INNER JOIN estados_pedidos ep ON p.id_estado = ep.id_estado
            WHERE p.id_pedido = ?
            FOR UPDATE
        `, [id]);

        if (!pedidos.length) {
            throw new Error('Pedido no encontrado.');
        }

        const pedido = pedidos[0];

        if (pedido.tipo_entrega !== 'Domicilio') {
            throw new Error('Este pedido no es de entrega a domicilio.');
        }

        if (pedido.estado_pedido === 'Cancelado') {
            throw new Error('No se puede actualizar una entrega cancelada.');
        }

        if (pedido.estado_pedido === 'Entregado' && estado !== 'Entregada') {
            throw new Error('La entrega ya fue completada.');
        }

        if (estado === 'Pendiente') {
            await db.query(`
                INSERT INTO entregas (id_pedido, estado)
                VALUES (?, 'Pendiente')
                ON DUPLICATE KEY UPDATE estado = 'Pendiente'
            `, [id]);
        }

        if (estado === 'En camino') {
            await db.query(`
                INSERT INTO entregas (id_pedido, estado, fecha_salida)
                VALUES (?, 'En camino', NOW())
                ON DUPLICATE KEY UPDATE
                    estado = 'En camino',
                    fecha_salida = COALESCE(fecha_salida, NOW())
            `, [id]);

            const [estados] = await db.query(
                'SELECT id_estado FROM estados_pedidos WHERE nombre = ? LIMIT 1',
                ['En camino']
            );

            if (!estados.length) {
                throw new Error('No existe el estado En camino.');
            }

            await db.query(
                'UPDATE pedidos SET id_estado = ? WHERE id_pedido = ?',
                [estados[0].id_estado, id]
            );
        }

        if (estado === 'Entregada') {
            await db.query(`
                INSERT INTO entregas (
                    id_pedido, estado, fecha_salida, fecha_entrega
                )
                VALUES (?, 'Entregada', NOW(), NOW())
                ON DUPLICATE KEY UPDATE
                    estado = 'Entregada',
                    fecha_salida = COALESCE(fecha_salida, NOW()),
                    fecha_entrega = COALESCE(fecha_entrega, NOW())
            `, [id]);

            const [estados] = await db.query(
                'SELECT id_estado FROM estados_pedidos WHERE nombre = ? LIMIT 1',
                ['Entregado']
            );

            if (!estados.length) {
                throw new Error('No existe el estado Entregado.');
            }

            await db.query(
                'UPDATE pedidos SET id_estado = ? WHERE id_pedido = ?',
                [estados[0].id_estado, id]
            );
        }

        await db.commit();
        iniciada = false;

        res.json({
            mensaje: 'Estado de entrega actualizado.',
            id_pedido: id,
            estado
        });

    } catch (error) {
        if (db && iniciada) {
            await db.rollback();
        }

        res.status(400).json({
            error: error.message || 'No se pudo actualizar la entrega.'
        });

    } finally {
        if (db) db.release();
    }
});



// ==========================================
// MENSAJES DE CONTACTO (MYSQL)
// ==========================================

app.post('/api/mensajes', async (req, res) => {
    try {
        const nombre = texto(req.body.nombre);
        const correo = texto(req.body.correo).toLowerCase();
        const comentario = texto(req.body.comentario);
        if (!nombre || nombre.length > 150) {
            return res.status(400).json({ error: 'Escribe tu nombre.' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 190) {
            return res.status(400).json({ error: 'El correo electrónico no es válido.' });
        }
        if (!comentario || comentario.length > 5000) {
            return res.status(400).json({ error: 'Escribe un comentario de hasta 5,000 caracteres.' });
        }
        await asegurarTablaMensajes();
        const [resultado] = await conexion.execute(
            'INSERT INTO mensajes_contacto (nombre, correo, comentario) VALUES (?, ?, ?)',
            [nombre, correo, comentario]
        );
        res.status(201).json({ mensaje: 'Mensaje recibido correctamente.', id: resultado.insertId });
    } catch (error) {
        responderError(res, error, 'Error al guardar mensaje de contacto');
    }
});

app.get('/api/admin/mensajes', verificarSesion, async (req, res) => {
    try {
        await asegurarTablaMensajes();
        const [mensajes] = await conexion.query(`
            SELECT id_mensaje AS id, nombre AS name, correo AS email,
                   comentario AS comment, fecha AS date
            FROM mensajes_contacto ORDER BY fecha DESC, id_mensaje DESC
        `);
        res.json(mensajes);
    } catch (error) {
        responderError(res, error, 'Error al consultar mensajes');
    }
});

app.delete('/api/admin/mensajes/:id', verificarSesion, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ error: 'Identificador de mensaje inválido.' });
        }
        await asegurarTablaMensajes();
        const [resultado] = await conexion.execute(
            'DELETE FROM mensajes_contacto WHERE id_mensaje = ?', [id]
        );
        if (!resultado.affectedRows) {
            return res.status(404).json({ error: 'El mensaje ya no existe.' });
        }
        res.json({ mensaje: 'Mensaje eliminado.' });
    } catch (error) {
        responderError(res, error, 'Error al eliminar mensaje');
    }
});

// ==========================================
// 13. RESPONDER MENSAJES Y ENVIAR CORREOS
// ==========================================

app.post('/api/admin/mensajes/responder', verificarSesion, async (req, res) => {
    try {
        const idMensaje = Number(req.body.id_mensaje);
        const asunto = texto(req.body.asunto) || 'Respuesta de Monchi Dough Coffee & Bakery';
        const mensaje = texto(req.body.mensaje);

        if (!Number.isInteger(idMensaje) || idMensaje < 1) {
            return res.status(400).json({ error: 'No se identificó el mensaje original.' });
        }
        if (!mensaje) {
            return res.status(400).json({ error: 'Escribe el mensaje que deseas enviar.' });
        }

        await asegurarTablaMensajes();
        const [mensajesOriginales] = await conexion.execute(
            'SELECT nombre, correo, comentario, fecha FROM mensajes_contacto WHERE id_mensaje = ? LIMIT 1',
            [idMensaje]
        );
        if (!mensajesOriginales.length) {
            return res.status(404).json({ error: 'El mensaje original ya no existe.' });
        }
        const original = mensajesOriginales[0];
        const destinatario = texto(original.correo).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinatario)) {
            return res.status(400).json({ error: 'El correo del cliente no es válido.' });
        }

        const fechaOriginal = original.fecha ? new Date(original.fecha).toLocaleString('es-DO') : 'No disponible';
        const textoCorreo = `Hola ${original.nombre},\n\nRecibimos tu mensaje del ${fechaOriginal}:\n\n${original.comentario}\n\nRespuesta de Monchi Dough Coffee & Bakery:\n\n${mensaje}\n\nGracias por comunicarte con nosotros.\nMonchi Dough Coffee & Bakery`;
        const resultadoCorreo = await enviarCorreo({
            to: destinatario,
            subject: asunto,
            text: textoCorreo,
            html: `<div style="font-family:Arial,sans-serif;color:#302326;line-height:1.65;max-width:640px">
                <h2 style="color:#6d1724">Monchi Dough Coffee &amp; Bakery</h2>
                <p>Hola ${escaparHTML(original.nombre)},</p>
                <p>Recibimos tu mensaje y queremos darte seguimiento:</p>
                <div style="background:#f8f3f2;border-left:4px solid #a20b0b;padding:14px 18px;margin:18px 0">
                    <strong>Tu mensaje original</strong><br>
                    <small style="color:#786b70">${escaparHTML(fechaOriginal)}</small>
                    <p style="margin-bottom:0">${escaparHTML(original.comentario).replace(/\n/g, '<br>')}</p>
                </div>
                <div style="padding:4px 18px 12px;margin:18px 0">
                    <strong style="color:#6d1724">Respuesta de Monchi Dough Coffee &amp; Bakery</strong>
                    <p>${escaparHTML(mensaje).replace(/\n/g, '<br>')}</p>
                </div>
                <hr style="border:0;border-top:1px solid #ddd">
                <small>Gracias por comunicarte con Monchi Dough Coffee &amp; Bakery.</small>
            </div>`
        });

        if (!resultadoCorreo.enviado) {
            return res.status(503).json({
                error: 'El correo no se envió porque falta configurar SMTP. Configura Gmail en backend/.env y reinicia el servidor.'
            });
        }

        res.json({ mensaje: 'Correo enviado correctamente al cliente.', enviado: true });
    } catch (error) {
        console.error('[CORREO] Error al responder mensaje:', error);
        res.status(503).json({
            error: 'No se pudo enviar el correo. Verifica la configuración SMTP del servidor.'
        });
    }
});

// ==========================================
// 13.5 NOTIFICACIONES, FOTOS DE PERFIL Y ADMINISTRACIÓN DE USUARIOS
// ==========================================
app.get('/api/usuarios/:id/notificaciones', async (req, res) => {
    try {
        const idUsuario = Number(req.params.id);
        const correo = texto(req.query.correo).toLowerCase();
        if (!Number.isInteger(idUsuario) || idUsuario <= 0 || !correo) return res.status(400).json({ error: 'Indica el usuario y el correo asociado.' });
        await asegurarTablasNuevas();
        const [validacion] = await conexion.query('SELECT id_usuario FROM usuarios WHERE id_usuario=? AND correo=? LIMIT 1', [idUsuario, correo]);
        if (!validacion.length) return res.status(403).json({ error: 'No se pudo verificar la cuenta.' });
        const [rows] = await conexion.query('SELECT id_notificacion,id_pedido,titulo,mensaje,tipo,leida,fecha FROM notificaciones WHERE id_usuario=? ORDER BY fecha DESC LIMIT 50', [idUsuario]);
        res.json(rows);
    } catch (error) { responderError(res, error, 'No se pudieron consultar las notificaciones'); }
});

app.put('/api/usuarios/:id/notificaciones/:idNotificacion/leida', async (req, res) => {
    try {
        const idUsuario = Number(req.params.id), idNotificacion = Number(req.params.idNotificacion);
        const correo = texto(req.body.correo).toLowerCase();
        await asegurarTablasNuevas();
        const [ok] = await conexion.query('SELECT id_usuario FROM usuarios WHERE id_usuario=? AND correo=? LIMIT 1', [idUsuario, correo]);
        if (!ok.length) return res.status(403).json({ error: 'No se pudo verificar la cuenta.' });
        await conexion.query('UPDATE notificaciones SET leida=1 WHERE id_notificacion=? AND id_usuario=?', [idNotificacion,idUsuario]);
        res.json({ mensaje: 'Notificación marcada como leída.' });
    } catch (error) { responderError(res, error, 'No se pudo actualizar la notificación'); }
});

app.put('/api/mi-perfil/foto', verificarSesionPanel, async (req, res) => {
    try {
        await asegurarTablasNuevas();
        const foto = texto(req.body.foto);
        if (foto && (!/^data:image\/(png|jpeg|webp);base64,/.test(foto) || foto.length > 2_800_000)) return res.status(400).json({ error: 'La foto debe ser PNG, JPG o WEBP y no superar 2 MB.' });
        await conexion.query('UPDATE usuarios SET foto_perfil=? WHERE id_usuario=?', [foto || null, req.sesion.id_usuario]);
        res.json({ mensaje: 'Foto de perfil actualizada.', foto: foto || null });
    } catch (error) { responderError(res, error, 'No se pudo actualizar la foto de perfil'); }
});

app.get('/api/admin/roles', verificarAdministrador, async (req, res) => {
    try { const [rows] = await conexion.query('SELECT id_rol,nombre FROM roles ORDER BY id_rol'); res.json(rows); }
    catch (error) { responderError(res, error, 'No se pudieron consultar los roles'); }
});

app.get('/api/admin/usuarios', verificarAdministrador, async (req, res) => {
    try {
        await asegurarTablasNuevas();
        const [rows] = await conexion.query(`SELECT u.id_usuario,u.usuario,u.nombre,u.apellido,u.correo,u.telefono,u.estado,u.id_rol,r.nombre AS rol,u.foto_perfil,u.ultimo_acceso FROM usuarios u INNER JOIN roles r ON r.id_rol=u.id_rol ORDER BY u.id_usuario DESC`);
        res.json(rows);
    } catch (error) { responderError(res, error, 'No se pudieron consultar los usuarios'); }
});

app.put('/api/admin/usuarios/:id', verificarAdministrador, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { estado, id_rol, nombre, apellido, correo } = req.body || {};
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Usuario inválido.' });
        if (![ 'Activo','Inactivo' ].includes(estado)) return res.status(400).json({ error: 'Estado de cuenta inválido.' });
        const rolId = Number(id_rol);
        const [rol] = await conexion.query('SELECT id_rol,nombre FROM roles WHERE id_rol=? LIMIT 1', [rolId]);
        if (!rol.length) return res.status(400).json({ error: 'El rol seleccionado no existe.' });
        if (id === req.sesion.id_usuario && (estado !== 'Activo' || String(rol[0]?.nombre).toLowerCase() !== 'administrador')) return res.status(400).json({ error: 'No puedes desactivar ni quitarte el rol de administrador desde tu propia sesión.' });
        await conexion.query('UPDATE usuarios SET estado=?,id_rol=?,nombre=?,apellido=?,correo=? WHERE id_usuario=?', [estado,rolId,texto(nombre),texto(apellido),texto(correo).toLowerCase(),id]);
        res.json({ mensaje: 'Usuario actualizado correctamente.' });
    } catch (error) { responderError(res, error, 'No se pudo actualizar el usuario'); }
});

app.put('/api/admin/usuarios/:id/foto', verificarAdministrador, async (req, res) => {
    try {
        await asegurarTablasNuevas();
        const id = Number(req.params.id), foto = texto(req.body.foto);
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Usuario inválido.' });
        if (!/^data:image\/(png|jpeg|webp);base64,/.test(foto) || foto.length > 2_800_000) return res.status(400).json({ error: 'La foto debe ser PNG, JPG o WEBP y no superar 2 MB.' });
        const [result] = await conexion.query('UPDATE usuarios SET foto_perfil=? WHERE id_usuario=?', [foto,id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Usuario no encontrado.' });
        res.json({ mensaje: 'Foto del usuario actualizada.' });
    } catch (error) { responderError(res, error, 'No se pudo actualizar la foto del usuario'); }
});

app.delete('/api/admin/usuarios/:id', verificarAdministrador, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Usuario inválido.' });
        if (id === req.sesion.id_usuario) return res.status(400).json({ error: 'No puedes eliminar tu propia cuenta.' });
        const [admin] = await conexion.query('SELECT id_rol FROM usuarios WHERE id_usuario=?', [id]);
        if (!admin.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
        await conexion.query("UPDATE usuarios SET estado='Inactivo' WHERE id_usuario=?", [id]);
        res.json({ mensaje: 'Cuenta desactivada. Se conserva el historial de pedidos y pagos.' });
    } catch (error) { responderError(res, error, 'No se pudo desactivar el usuario'); }
});

// ==========================================
// 14. INICIAR SERVIDOR
// ==========================================

app.listen(PORT, () => {
    console.log('======================================');
    console.log('MONCHI - SERVIDOR INICIADO');
    console.log(`Dirección: http://localhost:${PORT}`);
    console.log(`Archivo: ${__filename}`);
    console.log('======================================');
});
