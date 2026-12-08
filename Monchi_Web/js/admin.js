
/* Monchi - PANEL DE ADMINISTRACIÓN (admin.html).
   Usa MySQL para pedidos, pagos y entregas.
   Conserva localStorage para productos, categorías y configuración.
*/

let editingId = null;
let editingType = null;
let currentView = 'dashboard';
let renderRequestId = 0;

const isEmployee = () => {
    // La sesión autenticada es la fuente principal; evita conservar un rol global antiguo.
    const role = String(
        sessionStorage.getItem('monchi_admin_role') ||
        window.adminRole ||
        ''
    ).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

    return role === 'employee' || role === 'empleado';
};

const EMPLOYEE_BLOCKED = [
    'products',
    'categories',
    'reports',
    'settings',
    'users'
];

function denyEmployee(msg = 'No tienes permiso para realizar esta acción.') {
    if (isEmployee()) {
        toast(msg);
        return true;
    }

    return false;
}

bindModalClose();

// ==========================================
// CONEXIÓN CON MYSQL
// ==========================================

let payments = [];
let adminMessages = [];
let selectedCustomerId = null;
let expandedCustomerOrderId = null;

async function adminAPI(ruta, opciones = {}) {
    const token = sessionStorage.getItem('monchi_admin_session');

    if (!token) {
        throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
    }

    let respuesta;

    try {
        respuesta = await fetch(`/api/admin/${ruta}`, {
            ...opciones,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
                ...(opciones.headers || {})
            }
        });
    } catch (error) {
        console.error('Error de conexión con el servidor:', error);
        throw new Error('No se pudo conectar con el servidor de Monchi.');
    }

    const textoRespuesta = await respuesta.text();

    let datos = {};

    if (textoRespuesta) {
        try {
            datos = JSON.parse(textoRespuesta);
        } catch {
            throw new Error(
                'El servidor devolvió una respuesta que no es JSON válido.'
            );
        }
    }

    if (!respuesta.ok) {
        if (respuesta.status === 401) {
            sessionStorage.removeItem('monchi_admin_session');
            throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
        }

        throw new Error(
            datos.error ||
            datos.mensaje ||
            `Error del servidor (${respuesta.status}).`
        );
    }

    return datos;
}

// ==========================================
// CARGAR DATOS DESDE MYSQL
// ==========================================

async function cargarDatosMySQL() {
    const [pedidosDB, pagosDB, mensajesDB] = await Promise.all([
        adminAPI('pedidos'),
        adminAPI('pagos'),
        adminAPI('mensajes')
    ]);

    if (!Array.isArray(pedidosDB)) {
        throw new Error('El servidor no devolvió una lista válida de pedidos.');
    }

    if (!Array.isArray(pagosDB)) {
        throw new Error('El servidor no devolvió una lista válida de pagos.');
    }
    if (!Array.isArray(mensajesDB)) {
        throw new Error('El servidor no devolvió una lista válida de mensajes.');
    }

    adminMessages = mensajesDB;
    orders = pedidosDB.map(o => ({
        ...o,

        id: String(o.id ?? o.id_pedido ?? ''),
        total: Number(o.total || 0),
        subtotal: Number(o.subtotal || 0),
        shipping: Number(o.shipping || 0),

        name: o.name || 'Cliente',
        phone: o.phone || '',
        email: o.email || '',

        status: o.status || o.estado_pedido || 'Recibido',

        payment: o.payment || o.metodo_pago || 'No registrado',
        paymentStatus: o.paymentStatus || o.estado_pago || 'Sin pago',

        paymentId: o.paymentId
            ? String(o.paymentId)
            : o.paymentId === 0
                ? '0'
                : null,

        paymentReference: o.paymentReference || '',
        paymentReceipt: o.paymentReceipt || '',

        deliveryType: String(o.deliveryType || '').toLowerCase(),
        deliveryStatus: o.deliveryStatus || 'Pendiente',

        address: o.address || '',

        items: Array.isArray(o.items)
            ? o.items.map(i => ({
                ...i,
                qty: Number(i.qty || 0),
                price: Number(i.price || 0),
                subtotal: Number(i.subtotal || 0)
            }))
            : []
    }));

    payments = pagosDB;

    // Crear clientes únicos a partir de los pedidos.
    const clientesUnicos = new Map();

    orders.forEach(o => {
        const clave = String(o.id_usuario || o.phone || o.email || o.name || o.id)
            .trim().toLowerCase();

        if (!clientesUnicos.has(clave)) {
            clientesUnicos.set(clave, {
                id: clave,
                userId: o.id_usuario || null,
                name: o.name || 'Cliente',
                phone: o.phone || '',
                email: o.email || ''
            });
        }
    });

    customers = [...clientesUnicos.values()];
}

// ==========================================
// FUNCIONES GENERALES
// ==========================================

function updateMsgBadge() {
    const n = adminMessages.length;
    const b = $('#adminNav [data-view="messages"] span');
    if (b) b.textContent = n ? `Mensajes (${n})` : 'Mensajes';
}

function pageHeading(title, desc, action = '') {
    return `
        <div class="admin-page-heading">
            <div>
                <h2>${title}</h2>
                <p>${desc}</p>
            </div>
            ${action}
        </div>
    `;
}

function stat(label, value, icon, foot, target = '', filter = '') {
    return `
        <button type="button" class="stat-card stat-card-clickable" data-stat-goto="${target}" ${filter ? `data-stat-filter="${filter}"` : ''} aria-label="Abrir ${label}">
            <div class="stat-top">
                <span>${label}</span>
                <span class="stat-icon">${icon}</span>
            </div>
            <strong>${value}</strong>
            <small>${foot}</small>
        </button>
    `;
}

function statusSelect(order) {
    const statuses = [
        'Recibido',
        'Confirmado',
        'En preparación',
        'Listo para entregar',
        'En camino',
        'Entregado',
        'Cancelado'
    ];

    const estado = order.status || 'Recibido';

    return `
        <select class="status-select"
            data-order-status="${escapeHTML(String(order.id))}"
            data-previous-value="${escapeHTML(estado)}">
            ${statuses.map(s => `
                <option value="${s}" ${s === estado ? 'selected' : ''}>
                    ${s}
                </option>
            `).join('')}
        </select>
    `;
}

// ==========================================
// RENDERIZAR EL PANEL
// ==========================================

async function renderAdmin(view) {
    if (isEmployee() && EMPLOYEE_BLOCKED.includes(view)) {
        toast('Esta sección está restringida al administrador.');
        view = 'dashboard';
    }

    currentView = view;

    const requestId = ++renderRequestId;

    // Productos y categorías siguen usando datos locales.
    refreshData();

    // Pedidos y pagos proceden de MySQL.
    try {
        await cargarDatosMySQL();
    } catch (error) {
        console.error('Error cargando datos de MySQL:', error);

        if (requestId === renderRequestId) {
            toast(error.message || 'No se pudieron cargar los datos de MySQL.');
        }

        return;
    }

    // Evita que una consulta anterior sobrescriba la sección actual.
    if (requestId !== renderRequestId || currentView !== view) {
        return;
    }

    updateMsgBadge();

    const titles = {
        dashboard: 'Resumen general',
        products: 'Gestión de productos',
        categories: 'Gestión de categorías',
        orders: 'Gestión de pedidos',
        payments: 'Gestión de pagos',
        deliveries: 'Gestión de entregas',
        customers: 'Clientes',
        reports: 'Reportes y estadísticas',
        settings: 'Configuración',
        users: 'Usuarios y permisos',
        messages: 'Mensajes de contacto'
    };

    $('#adminPageTitle').textContent = titles[view] || 'Panel de gestión';

    const content = $('#adminContent');

    // ======================================
    // RESUMEN GENERAL
    // ======================================

    if (view === 'dashboard') {
        const pending = orders.filter(o =>
            !['Entregado', 'Cancelado'].includes(o.status)
        ).length;

        const prep = orders.filter(o =>
            o.status === 'En preparación'
        ).length;

        const month = orders.filter(o =>
            new Date(o.date).getMonth() === new Date().getMonth() &&
            new Date(o.date).getFullYear() === new Date().getFullYear() &&
            o.status !== 'Cancelado'
        ).reduce((s, o) => s + Number(o.total || 0), 0);

        const low = products.filter(p =>
            p.active && Number(p.stock) < 10
        ).length;

        content.innerHTML = `
            <div class="stat-grid">
                ${stat('Pedidos activos', pending, '☷', 'Pedidos por completar', 'orders')}
                ${stat('En preparación', prep, '♨', 'En proceso ahora', 'orders', 'En preparación')}
                ${
                    isEmployee()
                    ? stat('Pedidos registrados', orders.length, '☷', 'Pedidos disponibles para gestión', 'orders')
                    : stat('Ventas registradas', money(month), '＄', 'Pedidos no cancelados este mes', 'reports')
                }
                ${stat('Existencias bajas', low, '⚑', 'Productos con menos de 10 unidades', 'products')}
            </div>

            <div class="admin-columns">
                <section class="admin-panel">
                    <div class="admin-panel-header">
                        <h3>Pedidos recientes</h3>
                        <a href="#" data-goto="orders">Ver todos →</a>
                    </div>

                    ${
                        orders.length
                        ? `
                            <div class="table-wrap">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Pedido</th>
                                            <th>Cliente</th>
                                            ${isEmployee() ? '' : '<th>Total</th>'}
                                            <th>Estado</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${orders.slice(0, 6).map(o => `
                                            <tr>
                                                <td><strong>${escapeHTML(o.numeroPedido || o.id)}</strong></td>
                                                <td>${escapeHTML(o.name || 'Cliente')}</td>
                                                ${isEmployee() ? '' : `<td>${money(o.total)}</td>`}
                                                <td>${statusSelect(o)}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        `
                        : '<div class="empty-box">Los pedidos nuevos aparecerán aquí.</div>'
                    }
                </section>

                <section class="admin-panel">
                    <div class="admin-panel-header">
                        <h3>Inventario por revisar</h3>
                        <a href="#" data-goto="products">Ver productos →</a>
                    </div>

                    ${products.filter(p => p.active)
                        .sort((a, b) => a.stock - b.stock)
                        .slice(0, 6)
                        .map(p => `
                            <div class="summary-item">
                                <span>
                                    ${escapeHTML(p.name)}
                                    <br>
                                    <small>${escapeHTML(p.category)}</small>
                                </span>
                                <strong class="${p.stock < 10 ? 'stock-low' : ''}">
                                    ${p.stock} uds.
                                </strong>
                            </div>
                        `).join('')
                    }
                </section>
            </div>

            <section class="admin-panel">
                <div class="admin-panel-header">
                    <h3>Actividad de pedidos</h3>
                    <span class="muted">Pedidos registrados por estado</span>
                </div>

                <div class="bar-chart">
                    ${['Recibido', 'Confirmado', 'En preparación', 'En camino', 'Entregado']
                        .map(s => {
                            const n = orders.filter(o => o.status === s).length;

                            return `
                                <div class="bar-item">
                                    <strong>${n}</strong>
                                    <div class="bar" style="height:${Math.max(8, n * 22)}px"></div>
                                    <small>${s}</small>
                                </div>
                            `;
                        }).join('')
                    }
                </div>
            </section>
        `;

        if (!isEmployee()) {
            const salesCard = content.querySelectorAll('.stat-card')[2];
            if (salesCard) {
                salesCard.classList.add('stat-card-clickable');
                salesCard.setAttribute('role', 'button');
                salesCard.setAttribute('tabindex', '0');
                salesCard.setAttribute('aria-label', 'Abrir dashboard de ventas registradas');
                salesCard.title = 'Abrir dashboard de ventas';
                salesCard.onclick = () => goView('reports');
                salesCard.onkeydown = event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        goView('reports');
                    }
                };
            }
        }
    }

    // ======================================
    // PRODUCTOS
    // ======================================

    if (view === 'products') {
        content.innerHTML =
            pageHeading(
                'Productos',
                'Crea, actualiza y controla las existencias de tu catálogo.',
                '<button class="admin-primary" id="newProduct">＋ Nuevo producto</button>'
            ) +
            `
                <div class="admin-panel">
                    <div class="admin-toolbar">
                        <input class="admin-search" id="adminProductSearch"
                            placeholder="Buscar producto...">

                        <select class="admin-search" id="adminCategoryFilter">
                            <option value="">Todas las categorías</option>
                            ${categories.map(c => `
                                <option>${escapeHTML(c.name)}</option>
                            `).join('')}
                        </select>
                    </div>

                    <div id="productTable"></div>
                </div>
            `;

        renderProductTable();

        $('#newProduct').onclick = () => openProductForm();
        $('#adminProductSearch').oninput = renderProductTable;
        $('#adminCategoryFilter').onchange = renderProductTable;
    }

    // ======================================
    // CATEGORÍAS
    // ======================================

    if (view === 'categories') {
        content.innerHTML =
            pageHeading(
                'Categorías',
                'Organiza el catálogo por tipo de producto.',
                '<button class="admin-primary" id="newCategory">＋ Nueva categoría</button>'
            ) +
            `
                <div class="admin-panel">
                    <div class="table-wrap">
                        <table>
                            <thead>
                                <tr>
                                    <th>Categoría</th>
                                    <th>Descripción</th>
                                    <th>Productos</th>
                                    <th>Estado</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>

                            <tbody>
                                ${categories.map(c => `
                                    <tr>
                                        <td>
                                            <strong>
                                                ${escapeHTML(c.emoji || '🥖')}
                                                ${escapeHTML(c.name)}
                                            </strong>
                                        </td>
                                        <td>${escapeHTML(c.description || '—')}</td>
                                        <td>${products.filter(p => p.category === c.name).length}</td>
                                        <td>${c.active ? 'Activa' : 'Inactiva'}</td>
                                        <td>
                                            <button class="table-action"
                                                data-edit-category="${escapeHTML(c.name)}">
                                                Editar
                                            </button>

                                            <button class="table-action"
                                                data-toggle-category="${escapeHTML(c.name)}">
                                                ${c.active ? 'Desactivar' : 'Activar'}
                                            </button>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;

        $('#newCategory').onclick = () => openCategoryForm();

        $$('[data-edit-category]').forEach(b => {
            b.onclick = () => openCategoryForm(b.dataset.editCategory);
        });

        $$('[data-toggle-category]').forEach(b => {
            b.onclick = () => {
                if (denyEmployee()) return;

                refreshData();

                const c = categories.find(x =>
                    x.name === b.dataset.toggleCategory
                );

                if (!c) return;

                c.active = !c.active;

                save('molchi_categories', categories);
                renderAdmin('categories');
                toast('Categoría actualizada.');
            };
        });
    }

    // ======================================
    // PEDIDOS
    // ======================================

    if (view === 'orders') {
        content.innerHTML =
            pageHeading(
                'Todos los pedidos',
                'Actualiza el estado del pedido según el avance real.'
            ) +
            `
                <div class="admin-panel">
                    <div class="admin-toolbar">
                        <input class="admin-search" id="orderSearch"
                            placeholder="Buscar por número o cliente...">

                        <select class="admin-search" id="orderFilter">
                            <option value="">Todos los estados</option>
                            ${[
                                'Recibido',
                                'Confirmado',
                                'En preparación',
                                'Listo para entregar',
                                'En camino',
                                'Entregado',
                                'Cancelado'
                            ].map(s => `<option>${s}</option>`).join('')}
                        </select>
                    </div>

                    <div id="ordersTable"></div>
                </div>
            `;

        renderOrdersTable();

        $('#orderSearch').oninput = renderOrdersTable;
        $('#orderFilter').onchange = renderOrdersTable;
    }

    // ======================================
    // PAGOS
    // ======================================

    if (view === 'payments') {
        content.innerHTML =
            pageHeading(
                'Pagos',
                'Consulta y actualiza el estado de los pagos registrados.'
            ) +
            `
                <div class="admin-panel">
                    <div class="table-wrap">
                        <table>
                            <thead>
                                <tr>
                                    <th>Pedido</th>
                                    <th>Cliente</th>
                                    <th>Método</th>
                                    ${isEmployee() ? '' : '<th>Total</th>'}
                                    <th>Estado de pago</th>
                                </tr>
                            </thead>

                            <tbody>
                                ${
                                    orders.length
                                    ? orders.map(o => `
                                        <tr>
                                            <td><strong>${escapeHTML(o.numeroPedido || o.id)}</strong></td>
                                            <td>${escapeHTML(o.name || 'Cliente')}</td>
                                            <td>${escapeHTML(o.payment || 'No registrado')}</td>

                                            ${isEmployee() ? '' : `<td>${money(o.total)}</td>`}


                                            <td>
                                                ${
                                                    o.paymentId
                                                    ? `
                                                        <select class="status-select"
                                                            data-payment-status="${escapeHTML(String(o.paymentId))}"
                                                            data-previous-value="${escapeHTML(o.paymentStatus || 'Pendiente')}">
                                                            ${['Pendiente', 'Verificado', 'Rechazado']
                                                                .map(s => `
                                                                    <option value="${s}"
                                                                        ${s === o.paymentStatus ? 'selected' : ''}>
                                                                        ${s}
                                                                    </option>
                                                                `).join('')
                                                            }
                                                        </select>
                                                    `
                                                    : '<span class="status-pill">Sin pago</span>'
                                                }
                                            </td>
                                        </tr>
                                    `).join('')
                                    : '<tr><td colspan="6">Todavía no hay pedidos registrados.</td></tr>'
                                }
                            </tbody>
                        </table>
                    </div>

                    <p class="form-hint">
                        Los pagos con tarjeta son demostrativos.
                        Para validar cobros reales necesitas una pasarela de pago.
                    </p>
                </div>
            `;
    }

    // ======================================
    // ENTREGAS
    // ======================================

    if (view === 'deliveries') {
        const deliverable = orders.filter(o => o.deliveryType === 'domicilio');

        content.innerHTML =
            pageHeading(
                'Entregas a domicilio',
                'Registra repartidores y asigna cada pedido a la persona responsable.'
            ) +
            `
                <section class="admin-panel courier-register-panel">
                    <h3>Registrar repartidor</h3>
                    <form id="courierRegisterForm" class="courier-register-form">
                        <label>Nombre<input name="nombre" required maxlength="100"></label>
                        <label>Apellido<input name="apellido" maxlength="100"></label>
                        <label>Usuario<input name="usuario" required maxlength="50" autocomplete="off"></label>
                        <label>Correo<input name="correo" type="email" required maxlength="120"></label>
                        <label>Teléfono<input name="telefono" maxlength="20"></label>
                        <label>Contraseña<input name="contrasena" type="password" required minlength="8" autocomplete="new-password"></label>
                        <button class="button button-dark" type="submit">Registrar repartidor</button>
                    </form>
                    <p class="form-hint">La cuenta se crea con el rol Repartidor y solo tendrá acceso a sus pedidos asignados.</p>
                </section>
                <div class="admin-panel">
                    <div class="admin-panel-header"><h3>Pedidos a domicilio</h3><span>${deliverable.length} pedidos</span></div>
                    <div class="table-wrap">
                        <table>
                            <thead><tr>
                                <th>Pedido</th><th>Cliente / teléfono</th><th>Dirección</th>
                                <th>Estado</th><th>Repartidor asignado</th>
                            </tr></thead>
                            <tbody id="deliveryAssignmentsBody">
                                ${deliverable.length ? deliverable.map(o => `
                                    <tr>
                                        <td><strong>${escapeHTML(o.numeroPedido || o.id)}</strong></td>
                                        <td>${escapeHTML(o.name || 'Cliente')}<br>${escapeHTML(o.phone || 'Sin teléfono')}</td>
                                        <td>${escapeHTML(o.address || 'Dirección no registrada')}</td>
                                        <td>${escapeHTML(o.status || 'Pendiente')}</td>
                                        <td><select class="status-select" data-assign-repartidor="${escapeHTML(String(o.id))}" data-previous-value="${escapeHTML(String(o.id_repartidor || ''))}">
                                            <option value="">Sin asignar</option>
                                            <option value="__loading" disabled>Cargando repartidores…</option>
                                        </select></td>
                                    </tr>
                                `).join('') : '<tr><td colspan="5">No hay pedidos a domicilio.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>
                <section class="admin-panel">
                    <h3>Repartidores registrados</h3>
                    <div id="couriersList" class="table-wrap"><p>Cargando repartidores…</p></div>
                </section>
            `;

        (async () => {
            try {
                const repartidores = await adminAPI('repartidores');
                const selects = content.querySelectorAll('[data-assign-repartidor]');
                selects.forEach(select => {
                    const selected = select.dataset.previousValue;
                    select.innerHTML = '<option value="">Sin asignar</option>' +
                        repartidores.filter(r => r.estado === 'Activo').map(r =>
                            `<option value="${r.id_repartidor}" ${String(r.id_repartidor) === selected ? 'selected' : ''}>${escapeHTML(`${r.nombre} ${r.apellido || ''}`.trim())}</option>`
                        ).join('');
                });
                const list = content.querySelector('#couriersList');
                list.innerHTML = repartidores.length ? `
                    <table><thead><tr><th>Nombre</th><th>Usuario</th><th>Correo</th><th>Estado</th></tr></thead>
                    <tbody>${repartidores.map(r => `<tr><td>${escapeHTML(`${r.nombre} ${r.apellido || ''}`.trim())}</td><td>${escapeHTML(r.usuario)}</td><td>${escapeHTML(r.correo)}</td><td>${escapeHTML(r.estado)}</td></tr>`).join('')}</tbody></table>
                ` : '<p>Aún no hay repartidores registrados.</p>';
            } catch (error) {
                const list = content.querySelector('#couriersList');
                if (list) list.innerHTML = `<p>${escapeHTML(error.message)}</p>`;
            }
        })();

        if (isEmployee()) {
            content.querySelector('.courier-register-panel')?.remove();
        }
        const courierForm = content.querySelector('#courierRegisterForm');
        if (courierForm) courierForm.addEventListener('submit', async event => {
            event.preventDefault();
            const button = courierForm.querySelector('button[type="submit"]');
            button.disabled = true;
            const formData = new FormData(courierForm);
            const body = Object.fromEntries(formData.entries());
            try {
                const result = await adminAPI('repartidores', {
                    method: 'POST',
                    body: JSON.stringify(body)
                });
                toast(result.mensaje || 'Repartidor registrado.');
                await renderAdmin('deliveries');
            } catch (error) {
                toast(error.message || 'No se pudo registrar el repartidor.');
                button.disabled = false;
            }
        });
    }

    // ======================================
    // CLIENTES
    // ======================================

    if (view === 'customers') {
        content.innerHTML =
            pageHeading(
                'Clientes',
                'Datos de contacto disponibles a partir de los pedidos realizados.'
            ) +
            `
                <div class="admin-panel">
                    <div class="admin-toolbar">
                        <input class="admin-search" id="customerSearch"
                            placeholder="Buscar nombre, correo o teléfono...">
                    </div>

                    <div id="customersTable"></div>
                </div>
            `;

        renderCustomersTable();

        $('#customerSearch').oninput = renderCustomersTable;
    }

    // ======================================
    // REPORTES
    // ======================================

    if (view === 'reports') {
        const validOrders = orders.filter(o => o.status !== 'Cancelado');
        const years = [...new Set([
            new Date().getFullYear(),
            ...validOrders.map(o => {
                const d = new Date(o.date);
                return Number.isNaN(d.getTime()) ? null : d.getFullYear();
            }).filter(Boolean)
        ])].sort((a, b) => b - a);
        const monthNames = [
            'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
            'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
        ];
        let activeReportTab = 'sales';
        let selectedDay = null;
        let selectedDate = '';

        content.innerHTML = `
            <div class="reports-shell">
                <header class="reports-brand">
                    <img src="img/logo.png" alt="Logo de Monchi Dough Coffee &amp; Bakery">
                    <div><span>MONCHI DOUGH</span><strong>Coffee &amp; Bakery</strong><small>Panel de reportes</small></div>
                </header>
                ${pageHeading(
                    'Reportes y estadísticas',
                    'Conoce el rendimiento de Monchi Dough y consulta el detalle de cada período.'
                )}
                <section class="admin-panel sales-report-filters">
                <div class="reports-filter-heading">
                    <div><strong>Período de consulta</strong><small>Los indicadores y tablas se actualizan con estos filtros.</small></div>
                    <button class="button button-outline" id="clearSalesFilters" type="button">Restablecer</button>
                </div>
                <div class="sales-filter-fields">
                    <label>Mes
                        <select id="salesMonth">
                            <option value="all">Todos los meses</option>
                            ${monthNames.map((m, i) => `<option value="${i}">${m}</option>`).join('')}
                        </select>
                    </label>
                    <label>Año
                        <select id="salesYear">
                            ${years.map(y => `<option value="${y}">${y}</option>`).join('')}
                        </select>
                    </label>
                    <label>Día específico
                        <input id="salesDate" type="date" aria-label="Consultar reportes de un día específico">
                    </label>
                </div>
            </section>
                <div id="salesReportContent" aria-live="polite"></div>
            </div>
        `;

        const monthSelect = $('#salesMonth');
        const yearSelect = $('#salesYear');
        const dateInput = $('#salesDate');
        const reportContent = $('#salesReportContent');

        const dateOf = o => {
            const d = new Date(o.date);
            return Number.isNaN(d.getTime()) ? null : d;
        };
        const groupOrders = (list, getter) => {
            const groups = new Map();
            list.forEach(o => {
                const key = getter(o) || 'No especificado';
                const current = groups.get(key) || { label: key, count: 0, total: 0 };
                current.count += 1;
                current.total += Number(o.total || 0);
                groups.set(key, current);
            });
            return [...groups.values()].sort((a, b) => b.total - a.total);
        };

        function renderFilteredSales() {
            const selectedMonth = monthSelect.value;
            const selectedYear = Number(yearSelect.value);
            const periodOrders = validOrders.filter(o => {
                const d = dateOf(o);
                if (!d) return false;
                if (selectedDate) {
                    const orderDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                    return orderDate === selectedDate;
                }
                return d.getFullYear() === selectedYear &&
                    (selectedMonth === 'all' || d.getMonth() === Number(selectedMonth));
            });
            const filteredOrders = selectedDay === null ? periodOrders : periodOrders.filter(o => {
                const d = dateOf(o);
                return d && d.getDate() === selectedDay;
            });
            const totalSales = periodOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
            const average = periodOrders.length ? totalSales / periodOrders.length : 0;
            const delivered = periodOrders.filter(o => o.status === 'Entregado').length;
            const monthTotals = monthNames.map((label, monthIndex) => ({
                label: label.slice(0, 3), monthIndex,
                amount: validOrders.filter(o => {
                    const d = dateOf(o);
                    return d && d.getFullYear() === selectedYear && d.getMonth() === monthIndex;
                }).reduce((sum, o) => sum + Number(o.total || 0), 0)
            }));
            const selectedMonthTotal = selectedMonth === 'all' ? null : monthTotals[Number(selectedMonth)];
            const dailyTotals = selectedMonth === 'all' ? [] :
                Array.from({ length: new Date(selectedYear, Number(selectedMonth) + 1, 0).getDate() }, (_, i) => {
                    const day = i + 1;
                    return {
                        label: String(day),
                        amount: periodOrders.filter(o => {
                            const d = dateOf(o);
                            return d && d.getDate() === day;
                        }).reduce((sum, o) => sum + Number(o.total || 0), 0)
                    };
                });
            const productMap = new Map();
            periodOrders.forEach(o => (o.items || []).forEach(item => {
                const name = item.name || 'Producto';
                const row = productMap.get(name) || { name, qty: 0, total: 0 };
                row.qty += Number(item.qty || 0);
                row.total += Number(item.subtotal || (Number(item.price || 0) * Number(item.qty || 0)));
                productMap.set(name, row);
            }));
            const productRows = [...productMap.values()].sort((a, b) => b.qty - a.qty);
            const customerMap = new Map();
            periodOrders.forEach(o => {
                const key = String(o.id_usuario || o.email || o.phone || o.name || 'cliente').toLowerCase();
                const row = customerMap.get(key) || { name: o.name || 'Cliente', email: o.email || '', phone: o.phone || '', orders: 0, total: 0 };
                row.orders += 1;
                row.total += Number(o.total || 0);
                customerMap.set(key, row);
            });
            const customerRows = [...customerMap.values()].sort((a, b) => b.total - a.total);
            const paymentRows = groupOrders(periodOrders, o => o.payment || 'No registrado');
            const statusRows = groupOrders(periodOrders, o => o.status || 'Recibido');
            const maxMonth = Math.max(1, ...monthTotals.map(m => m.amount));
            const maxDaily = Math.max(1, ...dailyTotals.map(d => d.amount));
            const moneyLabel = v => money(v);

            const tabs = [
                ['sales', '▥', 'Ventas'],
                ['orders', '☷', 'Pedidos'],
                ['products', '♨', 'Productos'],
                ['customers', '♙', 'Clientes'],
                ['payments', '＄', 'Pagos'],
                ['billing', '▤', 'Facturación']
            ];

            const salesTable = rows => rows.length ? `
                <div class="table-wrap"><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Fecha</th><th>Estado</th><th>Pago</th><th>Total</th></tr></thead>
                <tbody>${rows.slice().sort((a,b) => new Date(b.date) - new Date(a.date)).map(o => `
                    <tr><td><strong>${escapeHTML(o.numeroPedido || o.id)}</strong></td>
                    <td>${escapeHTML(o.name || 'Cliente')}</td>
                    <td>${dateOf(o) ? dateOf(o).toLocaleDateString('es-DO') : '—'}</td>
                    <td><span class="report-status">${escapeHTML(o.status || 'Recibido')}</span></td>
                    <td>${escapeHTML(o.payment || 'No registrado')}</td><td><strong>${money(o.total)}</strong></td></tr>
                `).join('')}</tbody></table></div>` : '<div class="empty-box">No hay registros para este período.</div>';

            let detailHTML = '';
            if (activeReportTab === 'sales') {
                const chartItems = selectedDate
                    ? [{ label: String(Number(selectedDate.slice(8, 10))), amount: totalSales }]
                    : (selectedMonth === 'all' ? monthTotals : dailyTotals);
                const chartMax = selectedDate ? Math.max(1, totalSales) : (selectedMonth === 'all' ? maxMonth : maxDaily);
                detailHTML = `
                    <div class="reports-grid reports-main-grid">
                        <section class="admin-panel report-chart-panel">
                            <div class="admin-panel-header"><div><h3>${selectedDate ? `Ventas del día · ${new Date(`${selectedDate}T12:00:00`).toLocaleDateString('es-DO')}` : (selectedMonth === 'all' ? 'Ventas por mes' : `Ventas por día · ${monthNames[Number(selectedMonth)]}`)}${selectedDate ? '' : ` · ${selectedYear}`}</h3><small class="muted">Selecciona una barra para consultar su detalle</small></div><span class="muted">RD$</span></div>
                            <div class="report-chart-bars ${selectedMonth === 'all' ? '' : 'daily-chart'}">
                                ${chartItems.map((m, i) => `
                                    <button type="button" class="report-chart-column ${selectedMonth !== 'all' && selectedDay === Number(m.label) ? 'is-selected' : ''}" data-chart-month="${selectedMonth === 'all' ? m.monthIndex : ''}" data-chart-day="${selectedMonth === 'all' ? '' : m.label}" title="${escapeHTML(m.label)}: ${moneyLabel(m.amount)}">
                                        <span class="report-chart-value">${moneyLabel(m.amount)}</span>
                                        <span class="report-chart-track"><span class="report-chart-fill" style="height:${Math.max(2, m.amount / chartMax * 100)}%"></span></span>
                                        <span class="report-chart-label">${escapeHTML(m.label)}</span>
                                    </button>
                                `).join('')}
                            </div>
                            ${selectedMonth !== 'all' ? `<button type="button" class="report-text-button" id="clearSelectedDay">← Ver todo el mes</button>` : ''}
                        </section>
                        <section class="admin-panel report-payment-panel">
                            <div class="admin-panel-header"><h3>Métodos de pago</h3><span class="muted">Por monto</span></div>
                            ${paymentRows.length ? `<div class="report-ranking">${paymentRows.map(p => {
                                const pct = totalSales ? Math.round(p.total / totalSales * 100) : 0;
                                return `<div class="report-ranking-row"><div><strong>${escapeHTML(p.label)}</strong><span>${money(p.total)} · ${pct}%</span></div><div class="report-progress"><i style="width:${pct}%"></i></div></div>`;
                            }).join('')}</div>` : '<div class="empty-box">Sin pagos registrados.</div>'}
                        </section>
                    </div>
                    <div class="reports-grid">
                        <section class="admin-panel"><div class="admin-panel-header"><h3>Productos más vendidos</h3><button class="report-text-button" data-report-tab="products">Ver todos →</button></div>
                            ${productRows.length ? `<div class="report-product-list">${productRows.slice(0,5).map((p,i) => `<div class="report-product-row"><b>${i+1}</b><span>${escapeHTML(p.name)}</span><strong>${p.qty} uds.</strong></div>`).join('')}</div>` : '<div class="empty-box">No hay productos vendidos.</div>'}
                        </section>
                        <section class="admin-panel"><div class="admin-panel-header"><h3>Últimos pedidos</h3><button class="report-text-button" data-report-tab="orders">Ver todos →</button></div>
                            ${salesTable(periodOrders.slice().sort((a,b) => new Date(b.date)-new Date(a.date)).slice(0,5))}
                        </section>
                    </div>`;
            } else if (activeReportTab === 'orders') {
                detailHTML = `<div class="report-summary-grid">${statusRows.map(r => `<div class="report-mini-card"><small>${escapeHTML(r.label)}</small><strong>${r.count}</strong><span>${money(r.total)}</span></div>`).join('')}</div>
                    <section class="admin-panel report-detail-section"><div class="admin-panel-header"><div><h3>Pedidos del período</h3><small class="muted">${filteredOrders.length} pedidos encontrados</small></div></div>${salesTable(filteredOrders)}</section>`;
            } else if (activeReportTab === 'products') {
                detailHTML = `<section class="admin-panel report-detail-section"><div class="admin-panel-header"><div><h3>Rendimiento por producto</h3><small class="muted">Unidades e ingresos estimados a partir del detalle de los pedidos</small></div></div>
                    ${productRows.length ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>Producto</th><th>Unidades</th><th>Importe</th></tr></thead><tbody>${productRows.map((p,i)=>`<tr><td>${i+1}</td><td><strong>${escapeHTML(p.name)}</strong></td><td>${p.qty}</td><td>${money(p.total)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-box">No hay productos vendidos en este período.</div>'}</section>`;
            } else if (activeReportTab === 'customers') {
                detailHTML = `<section class="admin-panel report-detail-section"><div class="admin-panel-header"><div><h3>Clientes por compras</h3><small class="muted">${customerRows.length} clientes con pedidos en este período</small></div></div>
                    ${customerRows.length ? `<div class="table-wrap"><table><thead><tr><th>Cliente</th><th>Correo</th><th>Teléfono</th><th>Pedidos</th><th>Total comprado</th></tr></thead><tbody>${customerRows.map(c=>`<tr><td><strong>${escapeHTML(c.name)}</strong></td><td>${escapeHTML(c.email || '—')}</td><td>${escapeHTML(c.phone || '—')}</td><td>${c.orders}</td><td>${money(c.total)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-box">No hay clientes con compras en este período.</div>'}</section>`;
            } else if (activeReportTab === 'payments') {
                detailHTML = `<section class="admin-panel report-detail-section"><div class="admin-panel-header"><div><h3>Resumen de pagos</h3><small class="muted">Agrupado por método de pago indicado en los pedidos</small></div></div>
                    ${paymentRows.length ? `<div class="table-wrap"><table><thead><tr><th>Método de pago</th><th>Pedidos</th><th>Monto</th><th>Participación</th></tr></thead><tbody>${paymentRows.map(p=>`<tr><td><strong>${escapeHTML(p.label)}</strong></td><td>${p.count}</td><td>${money(p.total)}</td><td>${totalSales ? Math.round(p.total/totalSales*100) : 0}%</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-box">No hay pagos registrados.</div>'}</section>`;
            } else {
                detailHTML = `<section class="admin-panel report-detail-section"><div class="admin-panel-header"><div><h3>Ventas y comprobantes registrados</h3><small class="muted">Resumen de pedidos con número de referencia y monto. No sustituye una factura fiscal.</small></div></div>${salesTable(filteredOrders)}</section>`;
            }

            reportContent.innerHTML = `
                <div class="report-cards report-kpi-grid">
                    <button type="button" class="report-card report-kpi-button" data-report-tab="sales"><span class="report-kpi-icon">＄</span><span class="report-kpi-label">Ventas del período</span><strong>${money(totalSales)}</strong><small>Pedidos no cancelados</small></button>
                    <button type="button" class="report-card report-kpi-button" data-report-tab="orders"><span class="report-kpi-icon">▤</span><span class="report-kpi-label">Pedidos recibidos</span><strong>${periodOrders.length}</strong><small>${delivered} entregados</small></button>
                    <button type="button" class="report-card report-kpi-button" data-report-tab="sales"><span class="report-kpi-icon">◉</span><span class="report-kpi-label">Ticket promedio</span><strong>${money(average)}</strong><small>Por pedido no cancelado</small></button>
                    <button type="button" class="report-card report-kpi-button" data-report-tab="customers"><span class="report-kpi-icon">♙</span><span class="report-kpi-label">Clientes del período</span><strong>${customerRows.length}</strong><small>Con al menos una compra</small></button>
                </div>
                <nav class="report-tabs" aria-label="Categorías de reportes">
                    ${tabs.map(([key,icon,label]) => `<button type="button" class="${activeReportTab === key ? 'active' : ''}" data-report-tab="${key}"><span>${icon}</span>${label}</button>`).join('')}
                </nav>
                <div class="report-detail-heading"><div><h3>${tabs.find(t=>t[0]===activeReportTab)[2]}</h3><small>Período: ${selectedDate ? new Date(`${selectedDate}T12:00:00`).toLocaleDateString('es-DO') : `${selectedMonth === 'all' ? 'Todo el año' : monthNames[Number(selectedMonth)]} ${selectedYear}${selectedDay ? ` · Día ${selectedDay}` : ''}`}</small></div>
                    <div class="sales-export-actions"><button type="button" class="button button-dark" id="exportSalesCsv">Descargar CSV</button><button type="button" class="button button-outline" id="printSalesPdf">Imprimir / Guardar PDF</button></div>
                </div>
                ${detailHTML}
                <footer class="reports-footer"><img src="img/logo.png" alt="Monchi Dough"><span><strong>Monchi Dough Coffee &amp; Bakery</strong><small>Reporte generado el ${new Date().toLocaleString('es-DO')}</small></span><span>Documento de uso interno · Gracias por elegir Monchi</span></footer>
            `;

            reportContent.querySelectorAll('[data-report-tab]').forEach(button => {
                button.addEventListener('click', () => {
                    activeReportTab = button.dataset.reportTab;
                    renderFilteredSales();
                });
            });
            reportContent.querySelectorAll('[data-chart-month]').forEach(button => {
                button.addEventListener('click', () => {
                    if (button.dataset.chartMonth !== '') {
                        monthSelect.value = button.dataset.chartMonth;
                        selectedDay = null;
                    } else if (button.dataset.chartDay !== '') {
                        selectedDay = Number(button.dataset.chartDay);
                        activeReportTab = 'orders';
                    }
                    renderFilteredSales();
                });
            });
            const clearDay = $('#clearSelectedDay');
            if (clearDay) clearDay.onclick = () => { selectedDay = null; renderFilteredSales(); };

            $('#exportSalesCsv').onclick = () => {
                const rows = [
                    ['MONCHI DOUGH COFFEE & BAKERY'], ['REPORTE', tabs.find(t=>t[0]===activeReportTab)[2]],
                    ['Período', selectedDate ? new Date(`${selectedDate}T12:00:00`).toLocaleDateString('es-DO') : `${selectedMonth === 'all' ? 'Todos los meses' : monthNames[Number(selectedMonth)]} ${selectedYear}`],
                    ['Generado', new Date().toLocaleString('es-DO')], [],
                    ['Pedido', 'Cliente', 'Fecha', 'Estado', 'Método de pago', 'Subtotal', 'Envío', 'Total'],
                    ...filteredOrders.map(o => [o.numeroPedido || o.id, o.name || '', dateOf(o)?.toLocaleString('es-DO') || '', o.status || '', o.payment || '', Number(o.subtotal || 0), Number(o.shipping || 0), Number(o.total || 0)])
                ];
                const csv = '\ufeff' + rows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `monchi-reporte-${activeReportTab}-${selectedDate || `${selectedYear}-${selectedMonth === 'all' ? 'todos' : String(Number(selectedMonth)+1).padStart(2,'0')}`}.csv`;
                link.click();
                URL.revokeObjectURL(url);
            };
            $('#printSalesPdf').onclick = () => {
                const printWin = window.open('', '_blank', 'width=1100,height=800');
                if (!printWin) return toast('Permite las ventanas emergentes para imprimir el reporte.');
                const title = tabs.find(t=>t[0]===activeReportTab)[2];
                const rows = filteredOrders.map(o => `<tr><td>${escapeHTML(o.numeroPedido || o.id)}</td><td>${escapeHTML(o.name || 'Cliente')}</td><td>${dateOf(o)?.toLocaleDateString('es-DO') || '—'}</td><td>${escapeHTML(o.status || '')}</td><td>${escapeHTML(o.payment || '')}</td><td>${money(o.total)}</td></tr>`).join('');
                printWin.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${title} - Monchi Dough</title><style>body{font:13px Arial;color:#302326;padding:28px}.brand{display:flex;align-items:center;gap:15px;border-bottom:2px solid #eadbd4;padding-bottom:15px;margin-bottom:20px}.brand img{width:76px;height:76px;object-fit:contain}.brand h1{color:#5a1718;margin:0 0 5px}.brand p{margin:0;color:#766}h2{color:#4b2925}table{width:100%;border-collapse:collapse;margin-top:20px}th{background:#5a1718;color:white;text-align:left;padding:10px}td{padding:9px;border-bottom:1px solid #e7dddd}.summary{padding:15px;background:#faf3ef;margin:18px 0}.muted{color:#766}@media print{body{padding:10mm}}</style></head><body><header class="brand"><img src="/img/logo.png" alt="Logo Monchi Dough"><div><h1>Monchi Dough</h1><p>Coffee &amp; Bakery</p></div></header><h2>${title}</h2><p class="muted">Período: ${selectedDate ? new Date(`${selectedDate}T12:00:00`).toLocaleDateString('es-DO') : `${selectedMonth === 'all' ? 'Todos los meses' : monthNames[Number(selectedMonth)]} ${selectedYear}`} · Generado: ${new Date().toLocaleString('es-DO')}</p><div class="summary">Pedidos: <b>${filteredOrders.length}</b> · Ventas: <b>${money(filteredOrders.reduce((sum,o)=>sum+Number(o.total||0),0))}</b></div><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Fecha</th><th>Estado</th><th>Pago</th><th>Total</th></tr></thead><tbody>${rows || '<tr><td colspan="6">Sin registros para este período.</td></tr>'}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
                printWin.document.close();
            };
        }

        monthSelect.onchange = () => { selectedDay = null; selectedDate = ''; dateInput.value = ''; renderFilteredSales(); };
        yearSelect.onchange = () => { selectedDay = null; selectedDate = ''; dateInput.value = ''; renderFilteredSales(); };
        dateInput.onchange = () => {
            selectedDate = dateInput.value;
            selectedDay = null;
            if (selectedDate) {
                const chosen = new Date(`${selectedDate}T12:00:00`);
                yearSelect.value = String(chosen.getFullYear());
                monthSelect.value = String(chosen.getMonth());
            }
            renderFilteredSales();
        };
        $('#clearSalesFilters').onclick = () => {
            monthSelect.value = 'all';
            yearSelect.value = String(new Date().getFullYear());
            dateInput.value = '';
            selectedDate = '';
            selectedDay = null;
            activeReportTab = 'sales';
            renderFilteredSales();
        };
        renderFilteredSales();
    }

    // ======================================
    // USUARIOS Y PERMISOS (SOLO ADMINISTRADOR)
    // ======================================
    if (view === 'users') {
        if (!['admin','administrador'].includes(String(sessionStorage.getItem('monchi_admin_role') || '').toLowerCase())) {
            content.innerHTML = '<section class="admin-panel"><h2>Acceso restringido</h2><p>Solo el administrador puede gestionar las cuentas.</p></section>';
            return;
        }
        content.innerHTML = '<section class="admin-panel"><h2>Usuarios registrados</h2><p class="muted">Administra el estado de las cuentas, sus datos y sus roles. Las cuentas se desactivan para conservar el historial de pedidos.</p><div id="usersManagement">Cargando usuarios…</div></section>';
        const host = $('#usersManagement');
        try {
            const token = sessionStorage.getItem('monchi_admin_session');
            const headers = { Authorization: `Bearer ${token}` };
            const [ur, rr] = await Promise.all([fetch('/api/admin/usuarios', { headers }), fetch('/api/admin/roles', { headers })]);
            const usuarios = await ur.json(), roles = await rr.json();
            if (!ur.ok) throw new Error(usuarios.error || 'No se pudieron cargar los usuarios.');
            if (!rr.ok) throw new Error(roles.error || 'No se pudieron cargar los roles.');
            host.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>${usuarios.map(u => `<tr data-user-row="${u.id_usuario}"><td><div class="user-cell">${u.foto_perfil ? `<img class="user-photo-small" src="${u.foto_perfil}" alt="">` : `<span class="user-photo-fallback">${escapeHTML((u.nombre||u.usuario||'U').slice(0,1).toUpperCase())}</span>`}<span><input class="user-name-input" value="${escapeHTML(u.nombre||'')}" aria-label="Nombre"><input class="user-lastname-input" value="${escapeHTML(u.apellido||'')}" aria-label="Apellido"><small>@${escapeHTML(u.usuario)}</small></span></div></td><td><input class="user-email-input" type="email" value="${escapeHTML(u.correo||'')}" aria-label="Correo"></td><td><select class="user-role-select" aria-label="Rol de ${escapeHTML(u.usuario)}">${roles.map(r=>`<option value="${r.id_rol}" ${Number(r.id_rol)===Number(u.id_rol)?'selected':''}>${escapeHTML(r.nombre)}</option>`).join('')}</select></td><td><select class="user-state-select"><option ${u.estado==='Activo'?'selected':''}>Activo</option><option ${u.estado==='Inactivo'?'selected':''}>Inactivo</option></select></td><td><button class="button button-outline user-photo-action" data-id="${u.id_usuario}">Foto</button> <input type="file" class="user-photo-input" data-id="${u.id_usuario}" accept="image/png,image/jpeg,image/webp" hidden> <button class="button button-dark user-save" data-id="${u.id_usuario}">Guardar</button> <button class="button button-outline user-disable" data-id="${u.id_usuario}">Desactivar</button></td></tr>`).join('')}</tbody></table></div>`;
            host.querySelectorAll('.user-photo-action').forEach(btn => btn.onclick = () => host.querySelector(`.user-photo-input[data-id="${btn.dataset.id}"]`).click());
            host.querySelectorAll('.user-photo-input').forEach(input => input.onchange = () => {
                const file=input.files && input.files[0]; if(!file) return;
                if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024){toast('Usa una imagen PNG, JPG o WEBP de máximo 2 MB.');return;}
                const reader=new FileReader(); reader.onload=async()=>{try{const response=await fetch(`/api/admin/usuarios/${input.dataset.id}/foto`,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({foto:reader.result})});const result=await response.json();if(!response.ok)throw new Error(result.error||'No se pudo guardar la foto');toast(result.mensaje||'Foto actualizada');await renderAdmin('users');}catch(error){toast(error.message);}};reader.readAsDataURL(file);
            });
            host.querySelectorAll('.user-save').forEach(btn => btn.onclick = async () => {
                const u = usuarios.find(x => Number(x.id_usuario) === Number(btn.dataset.id)); const row = btn.closest('tr'); btn.disabled = true;
                try { const response = await fetch(`/api/admin/usuarios/${u.id_usuario}`, { method:'PUT', headers:{...headers,'Content-Type':'application/json'}, body:JSON.stringify({ estado:row.querySelector('.user-state-select').value, id_rol:Number(row.querySelector('.user-role-select').value), nombre:row.querySelector('.user-name-input').value.trim(), apellido:row.querySelector('.user-lastname-input').value.trim(), correo:row.querySelector('.user-email-input').value.trim() }) }); const result=await response.json(); if(!response.ok) throw new Error(result.error||'No se pudo guardar'); toast(result.mensaje||'Usuario actualizado'); await renderAdmin('users'); } catch(err) { toast(err.message); btn.disabled=false; }
            });
            host.querySelectorAll('.user-disable').forEach(btn => btn.onclick = async () => { if(!confirm('¿Desactivar esta cuenta? Se conservarán sus pedidos y pagos.')) return; btn.disabled=true; try { const response=await fetch(`/api/admin/usuarios/${btn.dataset.id}`,{method:'DELETE',headers}); const result=await response.json(); if(!response.ok) throw new Error(result.error||'No se pudo desactivar'); toast(result.mensaje||'Cuenta desactivada'); await renderAdmin('users'); } catch(err){toast(err.message);btn.disabled=false;} });
        } catch(error) { host.innerHTML = `<p role="alert">${escapeHTML(error.message)}</p>`; }
        return;
    }

    // ======================================
    // CONFIGURACIÓN
    // ======================================

    if (view === 'settings') {
        const st = getSettings();

        content.innerHTML =
            pageHeading(
                'Configuración',
                'Estos datos se usan en la tienda: teléfono de WhatsApp, costo de entrega y horario.'
            ) +
            `
                <div class="settings-grid">
                    <section class="admin-panel">
                        <h3>Información de la panadería</h3>

                        <form id="settingsForm" class="stack-form">
                            <label>
                                Nombre comercial
                                <input name="name" value="${escapeHTML(st.name)}" required>
                            </label>

                            <label>
                                Teléfono / WhatsApp (se usa en los enlaces de la tienda)
                                <input name="phone" value="${escapeHTML(st.phone)}" required>
                            </label>

                            <label>
                                Correo electrónico
                                <input name="email" type="email" value="${escapeHTML(st.email)}">
                            </label>

                            <label>
                                Dirección
                                <input name="address" value="${escapeHTML(st.address)}">
                            </label>

                            <label>
                                Horario de atención (se muestra en el pie de la tienda)
                                <input name="hours" value="${escapeHTML(st.hours)}">
                            </label>

                            <label>
                                Costo de entrega a domicilio (RD$)
                                <input name="deliveryFee" type="number" min="0" step="1"
                                    value="${escapeHTML(String(deliveryFee()))}" required>
                            </label>

                            <button class="admin-primary" type="submit">
                                Guardar cambios
                            </button>
                        </form>
                    </section>

                    <section class="admin-panel">
                        <h3>Políticas y métodos</h3>

                        <p class="muted">Métodos mostrados en la tienda:</p>

                        <div class="summary-item">
                            <span>Efectivo contra entrega</span>
                            <span class="status-pill">Disponible</span>
                        </div>

                        <div class="summary-item">
                            <span>Tarjeta bancaria</span>
                            <span class="status-pill">Demostración</span>
                        </div>

                        <div class="summary-item">
                            <span>Entrega a domicilio</span>
                            <strong>${money(deliveryFee())}</strong>
                        </div>

                        <div class="summary-item">
                            <span>Recogida en tienda</span>
                            <strong>Gratis</strong>
                        </div>

                        <p class="form-hint">
                            El costo de entrega aplica a los pedidos nuevos de la tienda.
                            Para habilitar pagos reales necesitas un servidor y una pasarela de pago.
                        </p>
                    </section>
                </div>
            `;

        $('#settingsForm').onsubmit = e => {
            e.preventDefault();

            const o = Object.fromEntries(new FormData(e.currentTarget));

            o.deliveryFee = Math.max(0, Number(o.deliveryFee) || 0);

            save('molchi_settings', {
                ...getSettings(),
                ...o
            });

            renderAdmin('settings');
            toast('Configuración guardada. La tienda ya usa estos datos.');
        };
    }

    // ======================================
    // MENSAJES
    // ======================================

    if (view === 'messages') {
        const msgs = adminMessages;

        content.innerHTML =
            pageHeading(
                'Mensajes de contacto',
                'Comentarios enviados desde el formulario de la tienda.'
            ) +
            `
                <div class="admin-panel">
                    ${
                        msgs.length
                        ? `
                            <div class="table-wrap">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Fecha</th>
                                            <th>Nombre</th>
                                            <th>Correo</th>
                                            <th>Comentario</th>
                                            <th>Acciones</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        ${msgs.map((m, i) => `
                                            <tr>
                                                <td>${new Date(m.date).toLocaleString('es-DO')}</td>
                                                <td><strong>${escapeHTML(m.name)}</strong></td>
                                                <td>${escapeHTML(m.email)}</td>

                                                <td style="white-space:normal;min-width:240px">
                                                    ${escapeHTML(m.comment)}
                                                </td>

                                                <td>
                                                    <button type="button" class="table-action"
                                                        data-reply-msg="${i}">Responder</button>
                                                    <div class="message-reply hidden" id="reply-box-${i}">
                                                        <form data-reply-form="${i}" class="stack-form">
                                                            <input name="subject" value="Respuesta de Monchi Dough Coffee & Bakery" aria-label="Asunto">
                                                            <textarea name="message" rows="4" required placeholder="Escribe tu respuesta al cliente..."></textarea>
                                                            <button class="button button-dark" type="submit">Enviar correo</button>
                                                        </form>
                                                    </div>

                                                    <button class="table-action danger"
                                                        data-del-msg="${i}">
                                                        Eliminar
                                                    </button>
                                                </td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        `
                        : '<div class="empty-box">Todavía no hay mensajes. Los comentarios del formulario de contacto aparecerán aquí.</div>'
                    }
                </div>
            `;

        $$('[data-reply-msg]').forEach(button => {
            button.onclick = () => {
                const box = $(`#reply-box-${button.dataset.replyMsg}`);
                if (box) box.classList.toggle('hidden');
            };
        });

        $$('[data-reply-form]').forEach(form => {
            form.onsubmit = async event => {
                event.preventDefault();
                const index = Number(form.dataset.replyForm);
                const message = adminMessages[index];
                if (!message?.email) return toast('Este mensaje no tiene un correo válido.');
                const submit = form.querySelector('button[type="submit"]');
                submit.disabled = true;
                submit.textContent = 'Enviando...';
                try {
                    const data = new FormData(form);
                    const resultado = await adminAPI('mensajes/responder', {
                        method: 'POST',
                        body: JSON.stringify({
                            id_mensaje: message.id,
                            asunto: data.get('subject'),
                            mensaje: data.get('message')
                        })
                    });
                    if (!resultado.enviado) throw new Error('El servidor no confirmó el envío del correo.');
                    toast(`Respuesta enviada correctamente a ${message.email}.`);
                    form.reset();
                    $(`#reply-box-${index}`)?.classList.add('hidden');
                } catch (error) {
                    toast(error.message || 'No se pudo enviar el correo.');
                } finally {
                    submit.disabled = false;
                    submit.textContent = 'Enviar correo';
                }
            };
        });

        $$('[data-del-msg]').forEach(b => {
            b.onclick = async () => {
                const message = adminMessages[Number(b.dataset.delMsg)];
                if (!message?.id) return toast('No se encontró el mensaje.');
                b.disabled = true;
                try {
                    await adminAPI(`mensajes/${encodeURIComponent(message.id)}`, { method: 'DELETE' });
                    await renderAdmin('messages');
                    toast('Mensaje eliminado.');
                } catch (error) {
                    toast(error.message || 'No se pudo eliminar el mensaje.');
                    b.disabled = false;
                }
            };
        });
    }

    // ======================================
    // NAVEGACIÓN INTERNA
    // ======================================

    $$('[data-stat-goto]').forEach(card => {
        card.addEventListener('click', () => {
            const target = card.dataset.statGoto;
            const filter = card.dataset.statFilter || '';
            $$('#adminNav button').forEach(b => b.classList.toggle('active', b.dataset.view === target));
            renderAdmin(target).then(() => {
                if (filter && target === 'orders') {
                    const select = $('#orderFilter');
                    if (select) {
                        select.value = filter;
                        renderOrdersTable();
                    }
                }
            });
        });
    });

    $$('[data-goto]').forEach(a => {
        a.onclick = e => {
            e.preventDefault();

            const v = a.dataset.goto;

            if (isEmployee() && EMPLOYEE_BLOCKED.includes(v)) {
                toast('Esta sección está restringida al administrador.');
                return;
            }

            $$('#adminNav button').forEach(b => {
                b.classList.toggle('active', b.dataset.view === v);
            });

            renderAdmin(v);
        };
    });
}

// ==========================================
// TABLA DE PRODUCTOS
// ==========================================

function renderProductTable() {
    const q = ($('#adminProductSearch')?.value || '').toLowerCase();
    const cat = $('#adminCategoryFilter')?.value || '';

    const list = products.filter(p =>
        (`${p.name} ${p.category}`).toLowerCase().includes(q) &&
        (!cat || p.category === cat)
    );

    $('#productTable').innerHTML = `
        <div class="table-wrap">
            <table>
                <thead>
                    <tr>
                        <th>Producto</th>
                        <th>Categoría</th>
                        <th>Precio</th>
                        <th>Existencias</th>
                        <th>Estado</th>
                        <th>Acciones</th>
                    </tr>
                </thead>

                <tbody>
                    ${
                        list.map(p => `
                            <tr>
                                <td>
                                    <div class="mini-product">
                                        <img src="${escapeHTML(p.image || productFallback(p))}"
                                            alt=""
                                            data-fb="${escapeHTML(productFallback(p))}"
                                            onerror="${imgFail}">
                                        <strong>${escapeHTML(p.name)}</strong>
                                    </div>
                                </td>

                                <td>${escapeHTML(p.category)}</td>
                                <td>${money(p.price)}</td>

                                <td class="${p.stock < 10 ? 'stock-low' : ''}">
                                    ${p.stock}
                                </td>

                                <td>
                                    ${p.stock > 0 ? 'Disponible' : 'Agotado'}
                                    ·
                                    ${p.active ? 'Activo' : 'Inactivo'}
                                </td>

                                <td>
                                    <button class="table-action" data-edit-product="${p.id}">
                                        Editar
                                    </button>

                                    <button class="table-action" data-toggle-product="${p.id}">
                                        ${p.active ? 'Desactivar' : 'Activar'}
                                    </button>

                                    <button class="table-action" data-stock-product="${p.id}">
                                        ${p.stock > 0 ? 'Marcar agotado' : 'Marcar disponible'}
                                    </button>
                                </td>
                            </tr>
                        `).join('') ||
                        '<tr><td colspan="6">No hay productos que coincidan.</td></tr>'
                    }
                </tbody>
            </table>
        </div>
    `;

    $$('[data-edit-product]').forEach(b => {
        b.onclick = () => openProductForm(Number(b.dataset.editProduct));
    });

    $$('[data-toggle-product]').forEach(b => {
        b.onclick = () => {
            if (denyEmployee()) return;

            refreshData();

            const p = products.find(x =>
                x.id === Number(b.dataset.toggleProduct)
            );

            if (!p) return;

            p.active = !p.active;

            save('molchi_products', products);
            renderProductTable();
            toast('Producto actualizado.');
        };
    });

    $$('[data-stock-product]').forEach(b => {
        b.onclick = () => {
            if (denyEmployee()) return;

            refreshData();

            const p = products.find(x =>
                x.id === Number(b.dataset.stockProduct)
            );

            if (!p) return;

            p.stock = p.stock > 0 ? 0 : 1;

            save('molchi_products', products);
            renderProductTable();

            toast(
                p.stock > 0
                ? 'Producto marcado disponible.'
                : 'Producto marcado como agotado.'
            );
        };
    });
}

// ==========================================
// FORMULARIO DE PRODUCTOS
// ==========================================

function openProductForm(id = null) {
    if (denyEmployee('No puedes registrar, editar ni cambiar el inventario de productos.')) {
        return;
    }

    editingId = id;
    editingType = 'product';

    const p = id
        ? products.find(x => x.id === id)
        : {
            name: '',
            category: categoriesForDisplay()[0]?.name || 'Panes',
            price: '',
            stock: 0,
            description: '',
            tag: 'De la casa',
            image: '',
            emoji: '🥖',
            active: true
        };

    if (!p) {
        toast('No se encontró el producto seleccionado.');
        return;
    }

    const flavors = id ? defaultFlavors(p) : profileFor(p).flavors;

    const flavorStockText = flavors.map(f =>
        `${f}: ${p.flavorStock?.[f] ?? p.stock ?? 0}`
    ).join('\n');

    const addons = id ? defaultAddons(p) : profileFor(p).addons;

    const groupsText = (id ? defaultGroups(p) : profileFor(p).groups)
        .map(g => `${g.name}: ${g.choices.join(', ')}`)
        .join('\n');

    $('#adminFormTitle').textContent = id
        ? 'Editar producto'
        : 'Registrar producto';

    $('#adminForm').innerHTML = `
        <label>
            Nombre del producto
            <input name="name" required value="${escapeHTML(p.name)}">
        </label>

        <label>
            Categoría
            <select name="category" required>
                ${categories.map(c => `
                    <option ${p.category === c.name ? 'selected' : ''}>
                        ${escapeHTML(c.name)}
                    </option>
                `).join('')}
            </select>
        </label>

        <div class="two-fields">
            <label>
                Precio (RD$)
                <input name="price" type="number" min="0.01"
                    step="0.01" required value="${p.price}">
            </label>

            <label>
                Existencias totales
                <input name="stock" type="number" min="0"
                    step="1" required value="${p.stock}">
            </label>
        </div>

        <label>
            Descripción
            <textarea name="description" rows="2" required>${escapeHTML(p.description)}</textarea>
        </label>

        <label>
            Sabores / variedades (separados por coma)
            <input name="flavorOptions"
                value="${escapeHTML(flavors.join(', '))}"
                placeholder="Vainilla, Chocolate, Red velvet, Fresa">
        </label>

        <label>
            Existencias por sabor (una variedad por línea: Sabor: cantidad)
            <textarea name="flavorStockText" rows="5"
                placeholder="Vainilla: 8&#10;Chocolate: 5&#10;Red velvet: 3">${escapeHTML(flavorStockText)}</textarea>
        </label>

        <p class="form-hint">
            Así puedes agotar, por ejemplo, solo la dona de vainilla
            sin desactivar las demás variedades. Las existencias totales
            deben cubrir las cantidades por sabor.
        </p>

        <label>
            Extras disponibles (separados por coma)
            <input name="addonOptions"
                value="${escapeHTML(addons.join(', '))}"
                placeholder="Relleno de crema, Azúcar, Trocitos de galleta">
        </label>

        <label>
            Nombre del campo de variedad
            <input name="flavorLabel"
                value="${escapeHTML(p.flavorLabel || profileFor(p).flavorLabel || 'Sabor')}"
                placeholder="Sabor, Tipo, Relleno...">
        </label>

        <label>
            Opciones para elegir (una por línea: Nombre: opción1, opción2)
            <textarea name="optionGroupsText" rows="4"
                placeholder="Glaseado: Con glaseado, Sin glaseado&#10;Azúcar: Normal, Poca azúcar, Sin azúcar">${escapeHTML(groupsText)}</textarea>
        </label>

        <label>
            URL de la fotografía
            <input name="image" type="text" value="${escapeHTML(p.image)}"
                placeholder="https://... o img/mi-foto.jpg">
        </label>

        <div class="two-fields">
            <label>
                Etiqueta
                <input name="tag" value="${escapeHTML(p.tag || '')}">
            </label>

            <label>
                Emoji alternativo
                <input name="emoji" value="${escapeHTML(p.emoji || '🥖')}">
            </label>
        </div>

        <label>
            <span>
                <input name="active" type="checkbox" ${p.active ? 'checked' : ''}>
                Producto activo y visible
            </span>
        </label>

        <div class="form-actions">
            <button class="admin-primary" type="submit">Guardar producto</button>
            <button class="form-secondary" type="button" data-cancel-form>
                Cancelar
            </button>
        </div>
    `;

    openModal('adminFormModal');

    $('#adminForm').onsubmit = e => {
        e.preventDefault();

        refreshData();

        const fd = new FormData(e.currentTarget);

        const flavorOptions = fd.get('flavorOptions')
            .split(',')
            .map(x => x.trim())
            .filter(Boolean);

        const flavorStock = {};

        fd.get('flavorStockText').split(/\r?\n/).forEach(line => {
            const m = line.match(/^\s*(.+?)\s*:\s*(\d+)\s*$/);

            if (m) {
                flavorStock[m[1].trim()] = Number(m[2]);
            }
        });

        const item = {
            id: id || Math.max(0, ...products.map(x => x.id)) + 1,
            name: fd.get('name').trim(),
            category: fd.get('category'),
            price: Number(fd.get('price')),
            stock: Number(fd.get('stock')),
            description: fd.get('description').trim(),
            flavorOptions,
            flavorStock,

            addonOptions: fd.get('addonOptions')
                .split(',')
                .map(x => x.trim())
                .filter(Boolean),

            flavorLabel: fd.get('flavorLabel').trim() || 'Sabor',
            noteLabel: p.noteLabel,
            choicePrices: p.choicePrices,

            optionGroups: fd.get('optionGroupsText')
                .split(/\r?\n/)
                .map(l => {
                    const m = l.match(/^\s*(.+?)\s*:\s*(.+)$/);

                    return m
                        ? {
                            name: m[1].trim(),
                            choices: m[2].split(',')
                                .map(x => x.trim())
                                .filter(Boolean)
                        }
                        : null;
                })
                .filter(g => g && g.choices.length),

            image: fd.get('image').trim(),
            tag: fd.get('tag').trim(),
            emoji: fd.get('emoji').trim() || '🥖',
            active: fd.has('active'),

            featured: id
                ? (p.featured || 99)
                : Math.max(0, ...products.map(x => x.featured || 0)) + 1
        };

        if (id) {
            products = products.map(x => x.id === id ? item : x);
        } else {
            products.push(item);
        }

        save('molchi_products', products);

        closeModal('adminFormModal');
        renderAdmin('products');

        toast(id ? 'Producto actualizado.' : 'Producto registrado.');
    };

    $('[data-cancel-form]').onclick = () => {
        closeModal('adminFormModal');
    };
}

// ==========================================
// FORMULARIO DE CATEGORÍAS
// ==========================================

function openCategoryForm(name = null) {
    if (denyEmployee('No puedes crear, editar ni eliminar categorías.')) {
        return;
    }

    editingId = name;
    editingType = 'category';

    const c = name
        ? categories.find(x => x.name === name)
        : {
            name: '',
            emoji: '🥖',
            description: '',
            active: true
        };

    if (!c) {
        toast('No se encontró la categoría seleccionada.');
        return;
    }

    $('#adminFormTitle').textContent = name
        ? 'Editar categoría'
        : 'Nueva categoría';

    $('#adminForm').innerHTML = `
        <label>
            Nombre
            <input name="name" required value="${escapeHTML(c.name)}">
        </label>

        <label>
            Descripción corta
            <input name="description" value="${escapeHTML(c.description || '')}">
        </label>

        <label>
            URL de la fotografía
            <input name="image" type="text"
                value="${escapeHTML(c.image || categoryImages[c.name] || '')}"
                placeholder="https://... o img/mi-foto.jpg">
        </label>

        <label>
            Emoji alternativo (si la foto no carga)
            <input name="emoji" value="${escapeHTML(c.emoji || '🥖')}">
        </label>

        <label>
            <span>
                <input name="active" type="checkbox" ${c.active ? 'checked' : ''}>
                Categoría activa
            </span>
        </label>

        <div class="form-actions">
            <button class="admin-primary" type="submit">Guardar categoría</button>
            <button class="form-secondary" type="button" data-cancel-form>
                Cancelar
            </button>
        </div>
    `;

    openModal('adminFormModal');

    $('#adminForm').onsubmit = e => {
        e.preventDefault();

        refreshData();

        const fd = new FormData(e.currentTarget);
        const newName = fd.get('name').trim();

        if (categories.some(x =>
            x.name.toLowerCase() === newName.toLowerCase() &&
            x.name !== name
        )) {
            return toast('Ya existe una categoría con ese nombre.');
        }

        const item = {
            name: newName,
            description: fd.get('description').trim(),
            emoji: fd.get('emoji').trim() || '🥖',
            image: fd.get('image').trim(),
            active: fd.has('active')
        };

        if (name) {
            categories = categories.map(x =>
                x.name === name ? item : x
            );

            products = products.map(p =>
                p.category === name
                    ? { ...p, category: newName }
                    : p
            );

            save('molchi_products', products);
        } else {
            categories.push(item);
        }

        save('molchi_categories', categories);

        closeModal('adminFormModal');
        renderAdmin('categories');

        toast('Categoría guardada.');
    };

    $('[data-cancel-form]').onclick = () => {
        closeModal('adminFormModal');
    };
}

// ==========================================
// TABLA DE PEDIDOS
// ==========================================

function renderOrdersTable() {
    const q = ($('#orderSearch')?.value || '').toLowerCase();
    const f = $('#orderFilter')?.value || '';

    const list = orders.filter(o =>
        (`${o.id} ${o.numeroPedido || ''} ${o.name} ${o.phone}`).toLowerCase().includes(q) &&
        (!f || o.status === f)
    );

    $('#ordersTable').innerHTML = `
        <div class="table-wrap">
            <table>
                <thead>
                    <tr>
                        <th>Pedido</th>
                        <th>Cliente</th>
                        <th>Fecha</th>
                        <th>Total</th>
                        <th>Pago</th>
                        <th>Estado del pedido</th>\n                        <th>Factura</th>
                    </tr>
                </thead>

                <tbody>
                    ${
                        list.map(o => `
                            <tr>
                                <td><strong>${escapeHTML(o.numeroPedido || o.id)}</strong></td>

                                <td>
                                    ${escapeHTML(o.name || 'Cliente')}
                                    <br>
                                    ${escapeHTML(o.phone || '')}
                                </td>

                                <td>
                                    ${o.date ? new Date(o.date).toLocaleDateString('es-DO') : '—'}
                                </td>

                                <td>${money(o.total)}</td>

                                <td>${escapeHTML(o.paymentStatus || 'Sin pago')}</td>

                                <td>${statusSelect(o)}</td>
                                <td><button type="button" class="table-action" data-print-order="${escapeHTML(o.id)}">Ver / imprimir</button></td>
                            </tr>
                        `).join('') ||
                        '<tr><td colspan="7">No hay pedidos para mostrar.</td></tr>'
                    }
                </tbody>
            </table>
        </div>
    `;
    $$('[data-print-order]').forEach(button => {
        button.onclick = () => {
            const order = orders.find(o => String(o.id) === button.dataset.printOrder);
            if (!order) return toast('No se encontró el pedido.');
            imprimirFacturaPanel(order);
        };
    });
}

function imprimirFacturaPanel(order) {
    const rows = (order.items || []).map(item => {
        let customization = item.customization || {};
        if (typeof customization === 'string') {
            try { customization = JSON.parse(customization || '{}'); } catch { customization = {}; }
        }
        const choices = customization.opciones || item.choices || {};
        const addons = customization.extras || item.addons || [];
        const choiceLines = choices && typeof choices === 'object'
            ? Object.entries(choices).filter(([, value]) => value).map(([key, value]) => `${key}: ${value}`)
            : [];
        const addonLines = Array.isArray(addons) ? addons.filter(Boolean).map(value => `Extra: ${typeof value === 'object' ? (value.nombre || value.name || JSON.stringify(value)) : value}`) : [];
        const noteLine = item.note ? [`Nota: ${item.note}`] : [];
        const extraUnitario = Number(item.customizationPrice || 0);
        const qty = Number(item.qty || 0);
        const detailLines = [
            item.flavor ? `Sabor: ${item.flavor}` : '',
            ...choiceLines,
            ...addonLines,
            ...noteLine
        ].filter(Boolean).map(value => `<br><small>${escapeHTML(value)}</small>`).join('');
        const chargeLine = extraUnitario > 0
            ? `<br><small><strong>Personalización: +${money(extraUnitario)} por unidad (${money(extraUnitario * qty)} en total)</strong></small>`
            : '';
        const unitPrice = Number(item.price || item.unitPrice || 0);
        return `<tr><td>${escapeHTML(item.name)}${detailLines}${chargeLine}</td><td>${qty}</td><td>${money(unitPrice)}</td><td>${money(item.subtotal || unitPrice * qty)}</td></tr>`;
    }).join('');
    const generatedAt = new Date().toLocaleString('es-DO');
    const deliveryType = order.deliveryType === 'recogida' || /recogida/i.test(order.address || '') ? 'Recoger en tienda' : 'Entrega a domicilio';
    const invoiceHTML = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Recibo ${escapeHTML(order.numeroPedido || order.id)}</title>
    <style>*{box-sizing:border-box}body{font:14px Arial;color:#302326;background:#f5f1ef;margin:0}.sheet{max-width:900px;margin:28px auto;background:#fff;padding:38px 42px}.head{display:flex;align-items:center;justify-content:space-between;border-bottom:2px dashed #e7dddd;padding-bottom:20px}.brand{display:flex;align-items:center;gap:15px}.logo{width:100px;height:100px;object-fit:contain}h1{font-size:25px;margin:0 0 7px}.muted{color:#786b6d;line-height:1.6}.tag{font-size:12px;letter-spacing:1.5px;color:#a77c2c;font-weight:bold}.number{text-align:right}.meta{display:grid;grid-template-columns:1.15fr 1fr 1fr;gap:22px;margin:26px 0}.meta h3{font-size:12px;text-transform:uppercase;letter-spacing:1.5px;color:#a77c2c;margin:0 0 10px}table{width:100%;border-collapse:collapse;margin-top:18px}th{text-align:left;padding:13px 10px;color:#666;border-bottom:1px solid #ddd;font-size:12px}td{padding:14px 10px;border-bottom:1px solid #eee}td small{color:#887a78}.totals{width:300px;margin:22px 0 0 auto}.line{display:flex;justify-content:space-between;padding:7px 0}.grand{border-top:1px solid #ddd;padding-top:14px;font-size:21px;font-weight:bold}.thanks{text-align:center;border-top:2px dashed #e7dddd;margin-top:35px;padding-top:22px;color:#806d68;line-height:1.7}button{display:block;margin:25px auto;padding:12px 24px;background:#8f1018;color:white;border:0;border-radius:7px}@media print{body{background:#fff}.sheet{margin:0;max-width:none;padding:12mm}button{display:none}}@media(max-width:650px){.meta{grid-template-columns:1fr}.logo{width:75px;height:75px}}</style></head>
    <body><main class="sheet"><header class="head"><div class="brand"><img class="logo" src="/img/logo.png" alt="Logo Monchi Dough"><div><h1>Monchi Dough</h1><div class="muted">Coffee &amp; Bakery</div></div></div><div class="number"><div class="tag">RECIBO DE COMPRA</div><h1>${escapeHTML(order.numeroPedido || order.id)}</h1><div class="muted">${order.date ? new Date(order.date).toLocaleString('es-DO') : generatedAt}</div></div></header>
    <section class="meta"><div><h3>Cliente</h3><strong>${escapeHTML(order.name || 'Cliente')}</strong><div class="muted">${escapeHTML(order.phone || '')}<br>${escapeHTML(order.email || '')}</div></div><div><h3>${deliveryType}</h3><div class="muted">${escapeHTML(order.address || 'Recogida en tienda')}</div></div><div><h3>Pago</h3><div class="muted">${escapeHTML(order.payment || 'No especificado')}<br>Estado del pedido: <strong>${escapeHTML(order.status || 'Recibido')}</strong></div></div></section>
    <table><thead><tr><th>PRODUCTO</th><th>CANT.</th><th>PRECIO</th><th>IMPORTE</th></tr></thead><tbody>${rows}</tbody></table>
    <section class="totals"><div class="line"><span>Subtotal</span><strong>${money(order.subtotal)}</strong></div><div class="line"><span>Envío</span><strong>${money(order.shipping || order.delivery || 0)}</strong></div><div class="line grand"><span>Total</span><strong>${money(order.total)}</strong></div></section>
    <footer class="thanks">Gracias por elegir Monchi Dough Coffee &amp; Bakery.<br>Conserva este recibo como comprobante de tu pedido.</footer></main></body></html>`;
    mostrarFacturaEnPanel(invoiceHTML);
}

function mostrarFacturaEnPanel(html) {
    document.getElementById('monchiInvoiceOverlay')?.remove();
    const parser = new DOMParser();
    const parsed = parser.parseFromString(html, 'text/html');
    const style = parsed.querySelector('style')?.textContent || '';
    const sheet = parsed.querySelector('.sheet');
    if (!sheet) return toast('No se pudo preparar la factura.');
    const overlay = document.createElement('div');
    overlay.id = 'monchiInvoiceOverlay';
    overlay.innerHTML = `<style>
      #monchiInvoiceOverlay{position:fixed;inset:0;z-index:10000;background:rgba(25,15,18,.72);overflow:auto;padding:24px}
      #monchiInvoiceOverlay .invoice-toolbar{max-width:900px;margin:0 auto 12px;display:flex;justify-content:flex-end;gap:10px}
      #monchiInvoiceOverlay .invoice-toolbar button{padding:11px 18px;border:0;border-radius:7px;cursor:pointer;font-weight:700}
      #monchiInvoiceOverlay .invoice-close{background:#fff;color:#302326}
      #monchiInvoiceOverlay .invoice-print{background:#8f1018;color:#fff}
      #monchiInvoiceOverlay .sheet{margin:0 auto;max-width:900px;background:#fff;padding:38px 42px}
      ${style}
      @media print{body>*:not(#monchiInvoiceOverlay){display:none!important}#monchiInvoiceOverlay{position:static!important;inset:auto!important;overflow:visible!important;background:#fff!important;padding:0!important}#monchiInvoiceOverlay .invoice-toolbar{display:none!important}#monchiInvoiceOverlay .sheet{margin:0!important;max-width:none!important;box-shadow:none!important}}
    </style><div class="invoice-toolbar"><button type="button" class="invoice-close">Cerrar</button><button type="button" class="invoice-print">Imprimir / Guardar PDF</button></div>`;
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
    overlay.querySelector('.invoice-close').onclick = () => overlay.remove();
    overlay.querySelector('.invoice-print').onclick = () => window.print();
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
}

// ==========================================
// TABLA DE CLIENTES
// ==========================================

function renderCustomersTable() {
    const host = $('#customersTable');
    if (!host) return;

    // El empleado puede consultar datos de contacto, nunca compras ni historial.
    if (isEmployee()) {
        const q = ($('#customerSearch')?.value || '').toLowerCase();
        const list = customers.filter(c => `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(q));
        host.innerHTML = `
            <section class="customer-directory-head"><div><span class="customer-eyebrow">DIRECTORIO DE CLIENTES</span><h3>Clientes</h3><p>Consulta los datos de contacto. El historial y las compras solo están disponibles para administración.</p></div><div class="customer-directory-summary"><strong>${customers.length}</strong><span>Clientes registrados</span></div></section>
            <div class="customer-directory-panel"><div class="customer-directory-panel-head"><div><strong>Clientes</strong><span>${list.length} resultados${q ? ' para tu búsqueda' : ''}</span></div><span class="customer-directory-tag">MONCHI DOUGH</span></div>
            <div class="table-wrap"><table class="customer-directory-table"><thead><tr><th>Cliente</th><th>Correo</th><th>Teléfono</th></tr></thead><tbody>
            ${list.map(c => `<tr><td><strong>${escapeHTML(c.name || 'Cliente')}</strong></td><td>${escapeHTML(c.email || 'Sin correo')}</td><td>${escapeHTML(c.phone || 'Sin teléfono')}</td></tr>`).join('') || '<tr><td colspan="3">No hay clientes para mostrar.</td></tr>'}
            </tbody></table></div></div>`;
        return;
    }

    const customer = isEmployee() ? null : customers.find(c => String(c.id) === String(selectedCustomerId));
    if (customer) {
        const os = orders.filter(o => customer.userId
            ? String(o.id_usuario) === String(customer.userId)
            : (customer.phone && o.phone === customer.phone) || (!customer.phone && customer.email && o.email === customer.email)
        ).sort((a, b) => new Date(b.date) - new Date(a.date));
        const total = os.filter(o => o.status !== 'Cancelado').reduce((sum, o) => sum + Number(o.total || 0), 0);
        const last = os[0]?.date ? new Date(os[0].date).toLocaleDateString('es-DO') : 'Sin compras';
        const initials = String(customer.name || 'Cliente').trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join('');

        host.innerHTML = `
            <div class="customer-history-toolbar">
                <button class="form-secondary customer-back-button" type="button" id="backToCustomers"><span aria-hidden="true">←</span> Volver a clientes</button>
                <span class="customer-section-label">PERFIL E HISTORIAL DE COMPRAS</span>
            </div>
            <section class="customer-profile-hero">
                <div class="customer-profile-identity">
                    <div class="customer-avatar">${escapeHTML(initials || 'C')}</div>
                    <div class="customer-profile-copy">
                        <span class="customer-eyebrow">PERFIL DEL CLIENTE</span>
                        <h2>${escapeHTML(customer.name || 'Cliente')}</h2>
                        <div class="customer-contact-list">
                            <span><span aria-hidden="true">✉</span> ${escapeHTML(customer.email || 'Sin correo registrado')}</span>
                            <span><span aria-hidden="true">☎</span> ${escapeHTML(customer.phone || 'Sin teléfono registrado')}</span>
                        </div>
                    </div>
                </div>
                <div class="customer-profile-note">Cliente Monchi Dough<br><strong>Resumen de actividad</strong></div>
            </section>
            <section class="customer-metrics-grid" aria-label="Resumen del cliente">
                <article class="customer-metric-card"><span class="customer-metric-icon">▤</span><div><small>Pedidos realizados</small><strong>${os.length}</strong><span>Compras registradas</span></div></article>
                <article class="customer-metric-card"><span class="customer-metric-icon">$</span><div><small>Total de compras</small><strong>${money(total)}</strong><span>Sin incluir pedidos cancelados</span></div></article>
                <article class="customer-metric-card"><span class="customer-metric-icon">◷</span><div><small>Última compra</small><strong class="customer-metric-date">${escapeHTML(last)}</strong><span>Actividad más reciente</span></div></article>
            </section>
            <section class="admin-panel customer-history-panel">
                <div class="customer-history-heading"><div><span class="customer-eyebrow">ACTIVIDAD DEL CLIENTE</span><h3>Historial de pedidos</h3><p>Consulta las compras, sus estados y los productos de cada pedido.</p></div><span class="customer-order-count">${os.length} ${os.length === 1 ? 'pedido' : 'pedidos'}</span></div>
                <div class="table-wrap customer-history-table-wrap"><table class="customer-history-table">
                    <thead><tr><th>Pedido</th><th>Fecha</th><th>Productos</th><th>Total</th><th>Estado</th><th>Detalles</th></tr></thead>
                    <tbody>${os.map(o => {
                        const status = String(o.status || 'Sin estado');
                        const statusClass = status.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
                        return `
                        <tr>
                            <td><strong class="customer-order-number">${escapeHTML(o.numeroPedido || `#${o.id}`)}</strong></td>
                            <td>${o.date ? new Date(o.date).toLocaleString('es-DO') : '—'}</td>
                            <td><span class="customer-product-count">${o.items.reduce((n, i) => n + Number(i.qty || 0), 0)} artículos</span></td>
                            <td><strong class="customer-order-total">${money(o.total)}</strong></td>
                            <td><span class="customer-status-pill status-${escapeHTML(statusClass)}">${escapeHTML(status)}</span></td>
                            <td><button class="table-action customer-detail-button" type="button" data-customer-order="${escapeHTML(o.id)}">${String(expandedCustomerOrderId) === String(o.id) ? 'Ocultar detalles' : 'Ver detalles'} <span aria-hidden="true">${String(expandedCustomerOrderId) === String(o.id) ? '↑' : '↓'}</span></button></td>
                        </tr>
                        ${String(expandedCustomerOrderId) === String(o.id) ? `
                            <tr class="customer-expanded-row"><td colspan="6"><div class="customer-order-details">
                                <div class="customer-order-details-title"><strong>Productos y personalizaciones</strong><span>Pedido ${escapeHTML(o.numeroPedido || `#${o.id}`)}</span></div>
                                ${o.items.map(i => `<div class="customer-order-item"><div><strong>${escapeHTML(i.name)}</strong><small>${escapeHTML([i.flavor && `Sabor: ${i.flavor}`, i.customization && `Personalización: ${i.customization}`, i.customizationPrice ? `Costo extra: ${money(i.customizationPrice)}` : '', i.note && `Nota: ${i.note}`].filter(Boolean).join(' · ') || 'Sin personalizaciones')}</small></div><span>× ${Number(i.qty)}</span><strong>${money(i.subtotal || (i.price * i.qty))}</strong></div>`).join('') || '<p class="muted">Este pedido no tiene productos detallados.</p>'}
                                <div class="customer-order-meta"><span><small>Pago</small><strong>${escapeHTML(o.payment || 'No registrado')} · ${escapeHTML(o.paymentStatus || 'Sin pago')}</strong></span><span><small>Entrega</small><strong>${escapeHTML(o.deliveryType || '—')} · ${escapeHTML(o.address || '—')}</strong></span></div>
                            </div></td></tr>` : ''}
                        `;
                    }).join('') || '<tr><td colspan="6"><div class="customer-empty-state"><strong>Este cliente todavía no tiene pedidos</strong><span>Cuando realice una compra, aparecerá aquí su historial.</span></div></td></tr>'}</tbody>
                </table></div>
            </section>`;

        $('#backToCustomers').onclick = () => { selectedCustomerId = null; expandedCustomerOrderId = null; renderCustomersTable(); };
        host.querySelectorAll('[data-customer-order]').forEach(btn => btn.onclick = () => {
            expandedCustomerOrderId = expandedCustomerOrderId === btn.dataset.customerOrder ? null : btn.dataset.customerOrder;
            renderCustomersTable();
        });
        return;
    }

    const q = ($('#customerSearch')?.value || '').toLowerCase();
    const list = customers.filter(c => `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(q));
    const totalCustomers = customers.length;
    const totalOrders = orders.length;
    host.innerHTML = `
        <section class="customer-directory-head"><div><span class="customer-eyebrow">RELACIONES CON CLIENTES</span><h3>Directorio de clientes</h3><p>Consulta la actividad y el historial de compras de cada cliente.</p></div><div class="customer-directory-summary"><strong>${totalCustomers}</strong><span>Clientes registrados</span><small>${totalOrders} pedidos en total</small></div></section>
        <div class="customer-directory-panel"><div class="customer-directory-panel-head"><div><strong>Clientes</strong><span>${list.length} resultados${q ? ' para tu búsqueda' : ''}</span></div><span class="customer-directory-tag">MONCHI DOUGH</span></div>
        <div class="table-wrap"><table class="customer-directory-table">
            <thead><tr><th>Cliente</th><th>Contacto</th><th>Pedidos</th><th>Total de compras</th><th>Historial</th></tr></thead>
            <tbody>${list.map(c => {
                const os = orders.filter(o => c.userId
                    ? String(o.id_usuario) === String(c.userId)
                    : (c.phone && o.phone === c.phone) || (!c.phone && c.email && o.email === c.email));
                const spent = os.filter(o => o.status !== 'Cancelado').reduce((sum, o) => sum + Number(o.total || 0), 0);
                const initials = String(c.name || 'Cliente').trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join('');
                return `<tr><td><div class="customer-table-person"><span class="customer-table-avatar">${escapeHTML(initials || 'C')}</span><strong>${escapeHTML(c.name || 'Cliente')}</strong></div></td><td><div class="customer-table-contact"><span>${escapeHTML(c.email || 'Sin correo')}</span><small>${escapeHTML(c.phone || 'Sin teléfono')}</small></div></td><td><span class="customer-product-count">${os.length} ${os.length === 1 ? 'pedido' : 'pedidos'}</span></td><td><strong class="customer-order-total">${money(spent)}</strong></td><td><button class="admin-primary customer-open-history" type="button" data-open-customer="${escapeHTML(c.id)}">Ver historial <span aria-hidden="true">→</span></button></td></tr>`;
            }).join('') || `<tr><td colspan="5"><div class="customer-empty-state"><strong>${q ? 'No encontramos clientes' : 'Aún no hay clientes registrados'}</strong><span>${q ? 'Prueba con otro nombre, correo o teléfono.' : 'Los clientes aparecerán aquí cuando realicen pedidos.'}</span></div></td></tr>`}</tbody>
        </table></div></div>`;
    host.querySelectorAll('[data-open-customer]').forEach(btn => btn.onclick = () => {
        selectedCustomerId = btn.dataset.openCustomer;
        expandedCustomerOrderId = null;
        renderCustomersTable();
    });
}

// ==========================================
// ACTUALIZAR ESTADOS EN MYSQL
// ==========================================

document.addEventListener('change', async e => {
    const pedidoSelect = e.target.closest('[data-order-status]');
    const pagoSelect = e.target.closest('[data-payment-status]');
    const entregaSelect = e.target.closest('[data-delivery-status]');
    const repartidorSelect = e.target.closest('[data-assign-repartidor]');

    if (!pedidoSelect && !pagoSelect && !entregaSelect && !repartidorSelect) {
        return;
    }

    const selector = pedidoSelect || pagoSelect || entregaSelect || repartidorSelect;
    const estadoAnterior = selector.dataset.previousValue || '';

    const nuevoEstado = selector.value;

    selector.disabled = true;

    try {
        if (pedidoSelect) {
            const id = pedidoSelect.dataset.orderStatus;

            await adminAPI(`pedidos/${encodeURIComponent(id)}/estado`, {
                method: 'PUT',
                body: JSON.stringify({
                    estado: nuevoEstado
                })
            });

            toast('Estado del pedido actualizado.');
        }

        if (pagoSelect) {
            const id = pagoSelect.dataset.paymentStatus;

            await adminAPI(`pagos/${encodeURIComponent(id)}/estado`, {
                method: 'PUT',
                body: JSON.stringify({
                    estado: nuevoEstado
                })
            });

            toast('Estado del pago actualizado.');
        }

        if (repartidorSelect) {
            const idPedido = repartidorSelect.dataset.assignRepartidor;
            await adminAPI(`pedidos/${encodeURIComponent(idPedido)}/repartidor`, {
                method: 'PUT',
                body: JSON.stringify({ id_repartidor: nuevoEstado || null })
            });
            repartidorSelect.dataset.previousValue = nuevoEstado;
            toast(nuevoEstado ? 'Repartidor asignado al pedido.' : 'Se retiró la asignación.');
        }

        if (entregaSelect) {
            const idPedido = entregaSelect.dataset.deliveryStatus;

            await adminAPI(`entregas/${encodeURIComponent(idPedido)}/estado`, {
                method: 'PUT',
                body: JSON.stringify({
                    estado: nuevoEstado
                })
            });

            toast('Estado de la entrega actualizado.');
        }

        await renderAdmin(currentView);

    } catch (error) {
        console.error('Error actualizando datos:', error);

        // Recuperar el valor anterior si MySQL rechaza la actualización.
        selector.value = estadoAnterior;
        selector.disabled = false;

        toast(error.message || 'No se pudo actualizar el estado.');
    }
});

// ==========================================
// NAVEGACIÓN DEL PANEL
// ==========================================

function goView(v) {
    $$('#adminNav button').forEach(x => {
        x.classList.toggle('active', x.dataset.view === v);
    });

    renderAdmin(v);

    $('.admin-sidebar').classList.remove('sidebar-open');
}

$('#adminDate').textContent = new Date().toLocaleDateString(
    'es-DO',
    {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    }
);

if (isEmployee()) {
    $$('#adminNav button').forEach(b => {
        if (EMPLOYEE_BLOCKED.includes(b.dataset.view)) {
            b.style.display = 'none';
        }
    });

    const badge = $('.admin-user small');

    if (badge) {
        badge.textContent = 'Empleado · permisos limitados';
    }
}

$('#adminMenuToggle').onclick = () => {
    $('.admin-sidebar').classList.toggle('sidebar-open');
};

$$('#adminNav button').forEach(b => {
    b.onclick = () => {
        if (isEmployee() && EMPLOYEE_BLOCKED.includes(b.dataset.view)) {
            toast('Esta sección está restringida al administrador.');
            return;
        }

        goView(b.dataset.view);
    };
});

// ==========================================
// ACTUALIZACIÓN CUANDO CAMBIA LA TIENDA
// ==========================================

const WATCHED = [
    'molchi_products',
    'molchi_categories',
    'molchi_orders',
    'molchi_customers',
    'molchi_messages',
    'molchi_settings'
];

window.addEventListener('storage', e => {
    if (e.key && !WATCHED.includes(e.key)) {
        return;
    }

    refreshData();
    updateMsgBadge();

    const modal = $('#adminFormModal');

    if (modal && !modal.classList.contains('hidden')) {
        return;
    }

    toast('Datos actualizados desde la tienda.');
});

// ==========================================
// INICIAR PANEL
// ==========================================

const profilePhotoInput = document.getElementById('profilePhotoInput');
if (profilePhotoInput) {
    const trigger = document.querySelector('.admin-avatar');
    if (trigger) trigger.title = 'Doble clic para cambiar la foto de perfil';
    try { const savedUser=JSON.parse(sessionStorage.getItem('monchi_admin_user')||'{}'); if(savedUser.foto_perfil && trigger){ trigger.style.backgroundImage=`url(\"${savedUser.foto_perfil}\")`; trigger.textContent=''; } } catch {}
    if (trigger) trigger.addEventListener('dblclick', () => profilePhotoInput.click());
    profilePhotoInput.addEventListener('change', async () => {
        const file = profilePhotoInput.files && profilePhotoInput.files[0]; if (!file) return;
        if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 2*1024*1024) { toast('Usa una imagen PNG, JPG o WEBP de máximo 2 MB.'); profilePhotoInput.value=''; return; }
        const reader = new FileReader(); reader.onload = async () => { try { const response=await fetch('/api/mi-perfil/foto',{method:'PUT',headers:{'Content-Type':'application/json','Authorization':`Bearer ${sessionStorage.getItem('monchi_admin_session')}`},body:JSON.stringify({foto:reader.result})}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'No se pudo guardar la foto'); const avatar=document.querySelector('.admin-avatar'); if(avatar) { avatar.style.backgroundImage=`url("${reader.result}")`; avatar.textContent=''; } toast('Foto de perfil actualizada.'); } catch(err){toast(err.message);} }; reader.readAsDataURL(file);
    });
}

renderAdmin('dashboard');
