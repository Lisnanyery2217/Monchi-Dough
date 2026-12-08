
/* Monchi - acceso al PANEL ADMIN (admin.html).
   Autenticación conectada con MySQL mediante Node.js y Express.
*/

(function () {

    const KEY_SESSION = 'monchi_admin_session';
    const KEY_ROLE = 'monchi_admin_role';
    const KEY_USER = 'monchi_admin_user';

    const $q = selector => document.querySelector(selector);

    // ==========================================
    // OBTENER DATOS DE LA SESIÓN
    // ==========================================

    const getRole = () => sessionStorage.getItem(KEY_ROLE) || '';

    const getUser = () => {
        try {
            return JSON.parse(sessionStorage.getItem(KEY_USER)) || {};
        } catch {
            return {};
        }
    };

    const isLogged = () => {
        return !!sessionStorage.getItem(KEY_SESSION);
    };

    // ==========================================
    // CARGAR PANEL DE ADMINISTRACIÓN
    // ==========================================

    function startPanel() {

        $q('#loginScreen').style.display = 'none';
        $q('#adminScreen').style.display = '';

        window.adminRole = getRole();

        // Los empleados también pueden consultar el directorio de clientes;
        // el historial de compras se oculta y bloquea dentro de admin.js.

        addSessionButtons();

        // Cargar el panel solamente después de autenticar
        if (window.adminRole === 'delivery') {
            if (!window.deliveryScriptLoaded) {
                window.deliveryScriptLoaded = true;
                const ds = document.createElement('script'); ds.src = 'js/repartidor.js'; document.body.appendChild(ds);
            }
            return;
        }
        if (!window.adminScriptLoaded) {
            window.adminScriptLoaded = true;

            const script = document.createElement('script');
            script.src = 'js/admin.js';
            script.onerror = () => {
                window.adminScriptLoaded = false;
                alert('No se pudo cargar el panel de administración.');
            };

            document.body.appendChild(script);
        }
    }

    // ==========================================
    // MENÚ DEL USUARIO
    // ==========================================

    function addSessionButtons() {

        if ($q('#userMenu')) return;

        const menu = document.createElement('div');

        menu.id = 'userMenu';
        menu.className = 'user-menu';
        menu.hidden = true;
        menu.setAttribute('role', 'menu');

        menu.innerHTML =
            '<div class="user-menu-head">' +
                '<strong id="userMenuName"></strong>' +
                '<small id="userMenuRole"></small>' +
            '</div>' +
            '<button type="button" role="menuitem" id="changePassBtn">' +
                '🔑 Cambiar usuario y contraseña' +
            '</button>' +
            '<button type="button" role="menuitem" id="logoutBtn" class="danger">' +
                '⎋ Cerrar sesión' +
            '</button>';

        document.body.appendChild(menu);

        const refreshName = () => {

            const user = getUser();

            const nombre = user.usuario || 'Usuario';
            const rol = getRole();

            $q('#userMenuName').textContent = nombre;

            $q('#userMenuRole').textContent =
                rol === 'employee' ? 'Empleado' :
                rol === 'delivery' ? 'Repartidor' : 'Administrador';

            const usuario = $q('.admin-user strong');
            if (usuario) usuario.textContent = nombre;

            const avatar = $q('.admin-avatar');
            if (avatar) avatar.textContent = nombre.charAt(0).toUpperCase();

            const userAvatar = $q('.user-avatar');
            if (userAvatar) userAvatar.textContent = nombre.charAt(0).toUpperCase();
        };

        refreshName();

        window.__refreshAdminName = refreshName;

        const sidebarText = $q('.admin-user small');

        if (sidebarText) {
            sidebarText.textContent = 'Toca aquí para cerrar sesión';
        }

        let current = null;

        const close = () => {
            menu.hidden = true;
            current = null;
        };

        const open = trigger => {

            current = trigger;
            menu.hidden = false;

            const rect = trigger.getBoundingClientRect();
            const width = menu.offsetWidth;
            const height = menu.offsetHeight;

            const inSidebar = !!trigger.closest('.admin-sidebar');

            let left = inSidebar ? rect.left : rect.right - width;

            left = Math.max(8, Math.min(left, innerWidth - width - 8));

            let top = rect.bottom + 8;

            if (top + height > innerHeight - 8) {
                top = Math.max(8, rect.top - height - 8);
            }

            menu.style.left = left + 'px';
            menu.style.top = top + 'px';
        };

        const toggle = trigger => {
            if (!menu.hidden && current === trigger) {
                close();
            } else {
                open(trigger);
            }
        };

        document.querySelectorAll('.admin-user, .admin-avatar').forEach(trigger => {

            trigger.classList.add('menu-trigger');
            trigger.setAttribute('role', 'button');
            trigger.tabIndex = 0;
            trigger.setAttribute('aria-haspopup', 'menu');

            trigger.addEventListener('click', event => {
                event.stopPropagation();
                toggle(trigger);
            });

            trigger.addEventListener('keydown', event => {

                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    toggle(trigger);
                }

            });

        });

        document.addEventListener('click', event => {

            if (!menu.hidden && !menu.contains(event.target)) {
                close();
            }

        });

        document.addEventListener('keydown', event => {

            if (event.key === 'Escape') {
                close();
            }

        });

        window.addEventListener('resize', close);

        $q('#logoutBtn').onclick = () => {
            close();
            logout();
        };

        $q('#changePassBtn').onclick = () => {

            close();

            if (getRole() === 'employee' || getRole() === 'delivery') {
                alert('Esta cuenta no tiene permiso para cambiar credenciales desde este panel.');
                return;
            }

            alert(
                'La modificación de credenciales se conectará directamente ' +
                'con MySQL en una siguiente etapa.'
            );

        };

        if (getRole() === 'employee' || getRole() === 'delivery') {
            $q('#changePassBtn').style.display = 'none';
        }
    }

    // ==========================================
    // CERRAR SESIÓN
    // ==========================================

    function logout() {

        sessionStorage.removeItem(KEY_SESSION);
        sessionStorage.removeItem(KEY_ROLE);
        sessionStorage.removeItem(KEY_USER);

        location.reload();
    }

    // ==========================================
    // INICIAR SESIÓN CON NODE.JS Y MYSQL
    // ==========================================

    function bindLogin() {

        const form = $q('#loginForm');
        const msg = $q('#loginMsg');

        form.addEventListener('submit', async event => {

            event.preventDefault();

            const usuario = form.user.value.trim();
            const contrasena = form.pass.value;

            if (!usuario || !contrasena) {
                msg.textContent = 'Completa el usuario y la contraseña.';
                return;
            }

            const boton = form.querySelector('[type="submit"]');

            if (boton) boton.disabled = true;

            msg.textContent = 'Verificando credenciales...';

            try {

                const respuesta = await fetch('/api/auth/login', {

                    method: 'POST',

                    headers: {
                        'Content-Type': 'application/json'
                    },

                    body: JSON.stringify({
                        usuario: usuario,
                        contrasena: contrasena
                    })

                });

                const resultado = await respuesta.json();

                if (!respuesta.ok) {

                    msg.textContent = resultado.error ||
                        'Usuario o contraseña incorrectos.';

                    form.pass.value = '';
                    form.pass.focus();

                    return;
                }

                const usuarioDB = resultado.usuario;

                // Aceptar únicamente los roles autorizados para el panel
                let role = '';

                if (usuarioDB.rol === 'Administrador') {
                    role = 'admin';
                } else if (usuarioDB.rol === 'Empleado') {
                    role = 'employee';
                } else if (usuarioDB.rol === 'Repartidor') {
                    role = 'delivery';
                } else {
                    msg.textContent = 'Esta cuenta no tiene acceso al panel.';
                    return;
                }

                // Guardar los datos de la sesión
                sessionStorage.setItem(KEY_SESSION, resultado.token);
                sessionStorage.setItem(KEY_ROLE, role);

                sessionStorage.setItem(
                    KEY_USER,
                    JSON.stringify(usuarioDB)
                );

                msg.textContent = '';

                startPanel();

            } catch (error) {

                console.error('Error de inicio de sesión:', error);

                msg.textContent =
                    'No se pudo conectar con el servidor. Comprueba que esté funcionando.';

            } finally {

                if (boton) boton.disabled = false;

            }

        });

        const showPass = $q('#showPass');

        if (showPass) {
            showPass.addEventListener('change', event => {
                form.pass.type = event.target.checked ? 'text' : 'password';
            });
        }

        form.user.focus();
    }

    // ==========================================
    // INICIALIZAR AUTENTICACIÓN
    // ==========================================

    document.addEventListener('DOMContentLoaded', async () => {

        $q('#adminScreen').style.display = 'none';

        if (isLogged()) {
            try {
                const response = await fetch('/api/auth/session', {
                    headers: { Authorization: `Bearer ${sessionStorage.getItem(KEY_SESSION)}` }
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.error || 'La sesión ya no está activa.');

                // Sincronizar el rol actual por si el administrador cambió sus permisos.
                const role = String(result.rol || '').toLowerCase();
                sessionStorage.setItem(KEY_ROLE,
                    role === 'administrador' ? 'admin' :
                    role === 'empleado' ? 'employee' :
                    role === 'repartidor' ? 'delivery' : ''
                );
                if (!sessionStorage.getItem(KEY_ROLE)) throw new Error('Esta cuenta ya no tiene acceso al panel.');
                startPanel();
                return;
            } catch (error) {
                sessionStorage.removeItem(KEY_SESSION);
                sessionStorage.removeItem(KEY_ROLE);
                sessionStorage.removeItem(KEY_USER);
                $q('#loginMsg').textContent = error.message || 'Tu sesión expiró. Inicia sesión nuevamente.';
            }
        }

        $q('#loginScreen').style.display = 'flex';
        bindLogin();
    });

})();
