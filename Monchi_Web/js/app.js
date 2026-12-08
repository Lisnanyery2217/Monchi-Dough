
/* Monchi - TIENDA (index.html).
   Usa los datos compartidos de js/data.js y registra las compras en MySQL. */

const API_URL = 'http://localhost:3000/api';

let cart = load('molchi_cart', []);

cart = cart.map(l => l.choices ? l : {
  ...l,
  choices: {
    ...(l.icing ? { Glaseado: l.icing } : {}),
    ...(l.sprinkles ? { Chispas: l.sprinkles } : {})
  }
});

let currentFilter = 'Todos';
let pendingCheckout = false;
let sendingOrder = false;

bindModalClose();

$('#year').textContent = new Date().getFullYear();

$('#footerAccount').onclick = e => {
  e.preventDefault();
  $('#accountButton').click();
};

$('#menuToggle').addEventListener('click', () => {
  $('#mainNav').classList.toggle('open');
});

$$('#mainNav a').forEach(a => {
  a.addEventListener('click', () => $('#mainNav').classList.remove('open'));
});

// ==========================================
// NAVEGACIÓN ENTRE PÁGINAS
// ==========================================

function showClientPage(page) {
  const valid = ['inicio', 'productos', 'nosotros', 'contacto'];

  if (!valid.includes(page)) page = 'inicio';

  $('#clientApp').querySelectorAll('[data-page]').forEach(section => {
    section.classList.toggle('page-hidden', section.dataset.page !== page);
  });

  $('#clientApp').querySelectorAll('.hero').forEach(section => {
    section.classList.toggle('page-hidden', page !== 'inicio');
  });

  $$('#mainNav a').forEach(link => {
    const target = link.getAttribute('href').replace('#', '');
    const active = (page === 'productos' && target === 'catalogo') || target === page;

    link.classList.toggle('active', active);

    if (active) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function pageFromHash() {
  const hash = location.hash.replace('#', '') || 'inicio';
  const page = hash === 'catalogo' ? 'productos' : hash;
  showClientPage(page);
}

window.addEventListener('hashchange', pageFromHash);

// ==========================================
// CATEGORÍAS
// ==========================================

function renderCategories() {
  const visible = categoriesForDisplay();

  $('#categoryGrid').innerHTML = visible.map(c => `
    <button class="category-card ${currentFilter === c.name ? 'selected' : ''}"
      data-category="${escapeHTML(c.name)}">

      <span class="category-art">
        <img
          loading="lazy"
          src="${escapeHTML(categoryImage(c) || categoryFallback(c))}"
          alt="${escapeHTML(c.name)}"
          data-fb="${escapeHTML(categoryFallback(c))}"
          onerror="${imgFail}">
      </span>

      <strong>${escapeHTML(c.name)}</strong>
      <small>${escapeHTML(c.description || 'Hecho con cariño')}</small>
    </button>
  `).join('');

  $('#categoryGrid').querySelectorAll('button').forEach(b => {
    b.onclick = () => {
      currentFilter = b.dataset.category;
      renderCategories();
      renderFilters();
      renderProducts();
      location.hash = 'catalogo';
    };
  });
}

// ==========================================
// FILTROS
// ==========================================

function renderFilters() {
  const names = ['Todos', ...categoriesForDisplay().map(c => c.name)];

  $('#filterRow').innerHTML = names.map(n => `
    <button class="filter-chip ${currentFilter === n ? 'active' : ''}"
      data-filter="${escapeHTML(n)}">
      ${escapeHTML(n)}
    </button>
  `).join('');

  $('#filterRow').querySelectorAll('button').forEach(b => {
    b.onclick = () => {
      currentFilter = b.dataset.filter;
      renderFilters();
      renderCategories();
      renderProducts();
    };
  });
}

// ==========================================
// PRODUCTOS
// ==========================================

function renderProducts() {
  const q = $('#searchInput').value.trim().toLowerCase();
  const sort = $('#sortSelect').value;

  let list = products.filter(p =>
    p.active &&
    (currentFilter === 'Todos' || p.category === currentFilter) &&
    (`${p.name} ${p.category} ${p.description}`).toLowerCase().includes(q)
  );

  if (sort === 'low') {
    list.sort((a, b) => a.price - b.price);
  } else if (sort === 'high') {
    list.sort((a, b) => b.price - a.price);
  } else if (sort === 'name') {
    list.sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === 'featured') {
    list.sort((a, b) => a.featured - b.featured);
  }

  $('#productGrid').innerHTML = list.map(p => `
    <article class="product-card">
      <div class="product-image">
        <img
          class="${/\.png$/i.test(p.image || '') ? 'cutout' : ''}"
          loading="lazy"
          src="${escapeHTML(p.image || productFallback(p))}"
          alt="${escapeHTML(p.name)}"
          data-fb="${escapeHTML(productFallback(p))}"
          onerror="${imgFail}">

        <span class="product-tag">
          ${p.stock <= 0 ? 'Agotado' : escapeHTML(p.tag || 'De la casa')}
        </span>
      </div>

      <div class="product-body">
        <span class="product-category">${escapeHTML(p.category)}</span>
        <h3>${escapeHTML(p.name)}</h3>
        <p>${escapeHTML(p.description)}</p>

        <small>
          ${p.stock > 0 ? `Disponible · ${p.stock} unidades` : 'Producto agotado'}
        </small>

        <div class="product-bottom">
          <span class="product-price">${money(p.price)}</span>

          <button
            class="add-button"
            data-add="${p.id}"
            ${p.stock <= 0 ? 'disabled' : ''}
            aria-label="Agregar ${escapeHTML(p.name)} al carrito"
            title="Agregar al carrito">
            +
          </button>
        </div>

        <button
          class="customize-button"
          data-customize="${p.id}"
          ${p.stock <= 0 ? 'disabled' : ''}>
          Personalizar pedido
        </button>
      </div>
    </article>
  `).join('');

  $('#emptyProducts').classList.toggle('hidden', list.length > 0);

  $$('[data-add]').forEach(b => {
    b.onclick = () => quickAddToCart(Number(b.dataset.add));
  });

  $$('[data-customize]').forEach(b => {
    b.onclick = () => openProductOptions(Number(b.dataset.customize));
  });
}

// ==========================================
// AGREGAR PRODUCTO SIN PERSONALIZACIÓN
// ==========================================

function quickAddToCart(id) {
  const p = products.find(x => x.id === id);

  if (!p || !p.active || p.stock <= 0) {
    return toast('Este producto está agotado.');
  }

  const inCart = cart
    .filter(x => x.id === id)
    .reduce((s, x) => s + x.qty, 0);

  if (inCart + 1 > p.stock) {
    return toast('No hay más existencias disponibles.');
  }

  const key = [id, '', '', '', ''].join('::');
  const line = cart.find(x => x.key === key);

  if (line) {
    line.qty += 1;
  } else {
    cart.push({
      key,
      id,
      qty: 1,
      flavor: '',
      choices: {},
      addons: [],
      note: '',
      customizationPrice: 0
    });
  }

  save('molchi_cart', cart);
  renderCartCount();
  toast(`${p.name} se agregó al carrito.`);
}

// ==========================================
// PERSONALIZAR PRODUCTO
// ==========================================

function openProductOptions(id) {
  const p = products.find(x => x.id === id);

  if (!p || !p.active || p.stock <= 0) {
    return toast('Este producto está agotado.');
  }

  $('#productOptionsTitle').textContent = `Personaliza: ${p.name}`;

  const flavors = defaultFlavors(p);
  const addons = defaultAddons(p);
  const groups = defaultGroups(p);

  const availableFlavors = flavors.filter(f => variantStock(p, f) > 0);

  const flavorHTML = flavors.length ? `
    <label>
      ${escapeHTML(flavorLabelOf(p))}
      <select name="flavor" id="optionFlavor" required>
        ${availableFlavors.map(x => `
          <option value="${escapeHTML(x)}">
            ${escapeHTML(x)} · ${variantStock(p, x)} disponibles
          </option>
        `).join('')}
      </select>
    </label>
  ` : '';

  const groupsHTML = groups
    .filter(g => g.name && g.choices?.length)
    .map((g, i) => `
      <label>
        ${escapeHTML(g.name)}
        <select name="group_${i}" data-group="${escapeHTML(g.name)}">
          ${g.choices.map(c => `
            <option value="${escapeHTML(c)}">
              ${escapeHTML(c)}${p.choicePrices?.[c] ? ` · +${money(p.choicePrices[c])}` : ''}
            </option>
          `).join('')}
        </select>
      </label>
    `).join('');

  const addonsHTML = addons.length ? `
    <fieldset>
      <legend>Extras adicionales (cada uno suma ${money(CUSTOM_ADDON_FEE)})</legend>

      ${addons.map(x => `
        <label class="choice">
          <input type="checkbox" name="addons" value="${escapeHTML(x)}">
          <span>${escapeHTML(x)} <small>+${money(CUSTOM_ADDON_FEE)}</small></span>
        </label>
      `).join('')}
    </fieldset>
  ` : '';

  const noteHTML = `
    <label>
      ${escapeHTML(noteLabelOf(p))}
      <textarea name="note" rows="2" maxlength="120"
        placeholder="Ej. sin nueces, para regalo, que venga bien doradito..."></textarea>
    </label>
  `;

  $('#productOptionFields').innerHTML = `
    ${flavorHTML}
    ${groupsHTML}
    ${addonsHTML}
    ${noteHTML}

    <label>
      Cantidad
      <input
        name="qty"
        id="optionQty"
        type="number"
        min="1"
        max="${flavors.length ? (availableFlavors.length ? variantStock(p, availableFlavors[0]) : 0) : p.stock}"
        value="1"
        required>
    </label>

    <p class="form-hint" id="variantAvailability">
      ${flavors.length
        ? `Disponibles para ${availableFlavors[0] || 'esta variedad'}: ${availableFlavors.length ? variantStock(p, availableFlavors[0]) : 0}`
        : `Disponibles: ${p.stock}`} unidades.
    </p>
  `;

  if (flavors.length && availableFlavors.length) {
    $('#optionFlavor').addEventListener('change', () => {
      const stock = variantStock(p, $('#optionFlavor').value);

      $('#optionQty').max = stock;
      $('#optionQty').value = 1;

      $('#variantAvailability').textContent = stock > 0
        ? `Disponibles de ${$('#optionFlavor').value}: ${stock} unidades.`
        : 'Este sabor está agotado.';
    });
  }

  openModal('productOptionsModal');

  $('#productOptionsForm').onsubmit = e => {
    e.preventDefault();

    const fd = new FormData(e.currentTarget);
    const flavor = fd.get('flavor') || '';
    const qty = Number(fd.get('qty'));
    const available = flavors.length ? variantStock(p, flavor) : p.stock;

    if (!available || qty < 1 || qty > available) {
      return toast(`Solo hay ${available} unidades disponibles de esa variedad.`);
    }

    const addonsSel = fd.getAll('addons');
    const note = (fd.get('note') || '').trim();
    const choices = {};

    $$('#productOptionFields select[data-group]').forEach(sel => {
      choices[sel.dataset.group] = sel.value;
    });

    const key = [
      id,
      flavor,
      Object.entries(choices).map(([k, v]) => k + '=' + v).join('|'),
      addonsSel.slice().sort().join('|'),
      note
    ].join('::');

    const line = cart.find(x => x.key === key);

    if (line) {
      if (line.qty + qty > available) {
        return toast('No hay suficientes unidades de esa variedad.');
      }

      line.qty += qty;
    } else {
      cart.push({
        key,
        id,
        qty,
        flavor,
        choices,
        addons: addonsSel,
        note,
        customizationPrice:
          addonsSel.length * CUSTOM_ADDON_FEE + choiceExtra(p, choices)
      });
    }

    save('molchi_cart', cart);
    renderCartCount();
    closeModal('productOptionsModal');

    toast(`${p.name}${flavor ? ` (${flavor})` : ''} se agregó al carrito.`);
  };
}

// ==========================================
// CARRITO
// ==========================================

function renderCartCount() {
  $('#cartCount').textContent = cart.reduce((s, x) => s + x.qty, 0);
}

function getCartLines() {
  return cart
    .map(line => ({
      ...line,
      product: products.find(p => p.id === line.id)
    }))
    .filter(x => x.product);
}

function totals() {
  const subtotal = getCartLines().reduce(
    (s, x) => s + lineUnitPrice(x) * x.qty,
    0
  );

  const type = $('input[name="deliveryType"]:checked')?.value || 'domicilio';

  const delivery = type === 'recogida' || subtotal === 0
    ? 0
    : deliveryFee();

  return {
    subtotal,
    delivery,
    total: subtotal + delivery
  };
}

function renderCart() {
  const lines = getCartLines();

  $('#cartItems').innerHTML = lines.length
    ? lines.map(x => `
      <div class="cart-row">
        <img src="${escapeHTML(x.product.image || productFallback(x.product))}" alt="">

        <div>
          <h4>${escapeHTML(x.product.name)}</h4>

          <small>
            ${money(lineUnitPrice(x))} c/u
            ${lineDetails(x) ? ` · ${lineDetails(x)}` : ''}
          </small>

          <div class="qty-controls">
            <button data-qty="${escapeHTML(x.key || String(x.id))}" data-delta="-1">−</button>
            <span>${x.qty}</span>
            <button data-qty="${escapeHTML(x.key || String(x.id))}" data-delta="1">+</button>
          </div>
        </div>

        <div class="cart-row-price">
          ${money(lineUnitPrice(x) * x.qty)}
          <br>
          <button class="remove-item" data-remove="${escapeHTML(x.key || String(x.id))}">
            Eliminar
          </button>
        </div>
      </div>
    `).join('')
    : '<div class="empty-box">Tu carrito está esperando algo delicioso.</div>';

  const t = totals();

  $('#cartSubtotal').textContent = money(t.subtotal);
  $('#cartDelivery').textContent = money(t.delivery);
  $('#cartTotal').textContent = money(t.total);

  $$('[data-qty]').forEach(b => {
    b.onclick = () => changeQty(
      b.dataset.qty,
      Number(b.dataset.delta)
    );
  });

  $$('[data-remove]').forEach(b => {
    b.onclick = () => {
      cart = cart.filter(x =>
        (x.key || String(x.id)) !== b.dataset.remove
      );

      save('molchi_cart', cart);
      renderCart();
      renderCartCount();
    };
  });

  $('#goCheckout').disabled = !lines.length;
  $('#goCheckout').style.opacity = lines.length ? 1 : .5;
}

function changeQty(key, delta) {
  const line = cart.find(x => (x.key || String(x.id)) === key);
  const p = line && products.find(x => x.id === line.id);

  if (!line || !p) return;

  if (delta > 0 && line.qty >= p.stock) {
    return toast('No hay más existencias disponibles.');
  }

  line.qty += delta;

  if (line.qty <= 0) {
    cart = cart.filter(x => (x.key || String(x.id)) !== key);
  }

  save('molchi_cart', cart);
  renderCart();
  renderCartCount();
}

$('#cartButton').onclick = () => {
  renderCart();
  openModal('cartModal');
};

// ==========================================
// CUENTAS DE CLIENTES
// ==========================================

let users = load('molchi_users', []);

const getSession = () => {
  const s = load('molchi_session', null);
  return s && users.find(u => u.email === s.email) || null;
};

async function hashPassword(pw, salt) {
  const data = new TextEncoder().encode(salt + ':' + pw);

  if (window.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);

    return [...new Uint8Array(buf)]
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;

  for (const b of data) {
    h1 = Math.imul(h1 ^ b, 2654435761);
    h2 = Math.imul(h2 ^ b, 1597334677);
  }

  return 'f' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
}

const newSalt = () => [
  ...crypto.getRandomValues(new Uint8Array(8))
].map(b => b.toString(16).padStart(2, '0')).join('');

function setAuthTab(tab) {
  $$('[data-auth-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.authTab === tab);
  });

  $('#registerForm').classList.toggle('hidden', tab !== 'register');
  $('#loginForm').classList.toggle('hidden', tab !== 'login');

  $('#authTitle').textContent = tab === 'register'
    ? 'Crea tu cuenta'
    : 'Inicia sesión';

  $('#authIntro').textContent = tab === 'register'
    ? 'Para confirmar tu pedido necesitamos algunos datos. Solo te toma un minuto y tu carrito se queda tal cual.'
    : 'Entra con tu correo y contraseña para continuar.';

  $('#authError').textContent = '';
}

function openAuth(tab = 'register', fromCheckout = false) {
  pendingCheckout = fromCheckout;
  $('#authFromCart').classList.toggle('hidden', !fromCheckout);
  setAuthTab(tab);
  openModal('authModal');
}

function updateAccountButton() {
  const u = getSession();

  $('#accountButton').innerHTML = u
    ? `♙ <span>${escapeHTML(u.name.split(' ')[0])}</span>`
    : '♙ <span>Mi cuenta</span>';
}

function startCheckout() {
  const u = getSession();
  const f = $('#checkoutForm');

  renderCheckout();

  if (u) {
    if (!f.name.value) f.name.value = u.name;
    if (!f.phone.value) f.phone.value = u.phone;
    if (!f.email.value) f.email.value = u.email;
  }

  openModal('checkoutModal');
}

function finishAuth(user, msg) {
  save('molchi_session', { email: user.email });
  updateAccountButton();
  closeModal('authModal');
  toast(msg);

  if (pendingCheckout) {
    pendingCheckout = false;
    startCheckout();
  }
}

$$('[data-auth-tab]').forEach(b => {
  b.addEventListener('click', () => setAuthTab(b.dataset.authTab));
});

$$('[data-toggle-pw]').forEach(b => {
  b.addEventListener('click', () => {
    const i = b.previousElementSibling;
    const show = i.type === 'password';

    i.type = show ? 'text' : 'password';
    b.textContent = show ? 'Ocultar' : 'Ver';
  });
});

// ==========================================
// REGISTRAR CUENTA LOCAL DEL CLIENTE
// ==========================================

$('#registerForm').addEventListener('submit', async e => {
  e.preventDefault();

  const form = e.currentTarget;
  const fd = new FormData(form);
  const err = $('#authError');

  const name = fd.get('name').trim();
  const phone = fd.get('phone').trim();
  const email = fd.get('email').trim().toLowerCase();
  const pw = fd.get('password');
  const pw2 = fd.get('password2');

  if (name.split(/\s+/).length < 2) {
    return err.textContent = 'Escribe tu nombre y apellido.';
  }

  if (phone.replace(/\D/g, '').length < 10) {
    return err.textContent = 'Escribe un teléfono válido de 10 dígitos.';
  }

  if (pw.length < 6) {
    return err.textContent = 'La contraseña debe tener al menos 6 caracteres.';
  }

  if (pw !== pw2) {
    return err.textContent = 'Las contraseñas no coinciden.';
  }

  if (users.some(u => u.email === email)) {
    return err.textContent = 'Ya existe una cuenta con ese correo. Inicia sesión.';
  }

  const salt = newSalt();

  const user = {
    id: 'U' + Date.now(),
    name,
    phone,
    email,
    salt,
    hash: await hashPassword(pw, salt),
    created: new Date().toISOString()
  };

  users.push(user);
  save('molchi_users', users);

  if (!customers.some(c => c.email === email)) {
    customers.push({ name, phone, email });
    save('molchi_customers', customers);
  }

  form.reset();

  finishAuth(
    user,
    `¡Bienvenido/a a Monchi Dough Coffee & Bakery, ${name.split(' ')[0]}!`
  );
});

// ==========================================
// INICIAR SESIÓN LOCAL DEL CLIENTE
// ==========================================

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();

  const form = e.currentTarget;
  const fd = new FormData(form);
  const err = $('#authError');

  const email = fd.get('email').trim().toLowerCase();
  const user = users.find(u => u.email === email);

  if (
    !user ||
    user.hash !== await hashPassword(fd.get('password'), user.salt)
  ) {
    return err.textContent = 'Correo o contraseña incorrectos.';
  }

  form.reset();
  finishAuth(user, `Hola de nuevo, ${user.name.split(' ')[0]}.`);
});

// ==========================================
// CERRAR SESIÓN
// ==========================================

$('#logoutButton').addEventListener('click', () => {
  localStorage.removeItem('molchi_session');
  updateAccountButton();
  closeModal('accountModal');
  toast('Sesión cerrada.');
});

// ==========================================
// PASAR DEL CARRITO AL CHECKOUT
// ==========================================

$('#goCheckout').onclick = () => {
  if (!cart.length) return;

  closeModal('cartModal');

  if (getSession()) {
    startCheckout();
  } else {
    openAuth('register', true);
  }
};

// ==========================================
// RESUMEN DEL CHECKOUT
// ==========================================

function renderCheckout() {
  const lines = getCartLines();

  $('#checkoutItems').innerHTML = lines.map(x => `
    <div class="summary-item">
      <span>
        ${escapeHTML(x.product.name)}
        ${lineDetails(x) ? ` <small>(${lineDetails(x)})</small>` : ''}
        × ${x.qty}
      </span>

      <strong>${money(lineUnitPrice(x) * x.qty)}</strong>
    </div>
  `).join('');

  const t = totals();

  $('#checkoutSubtotal').textContent = money(t.subtotal);
  $('#checkoutDelivery').textContent = money(t.delivery);
  $('#checkoutTotal').textContent = money(t.total);
}

// ==========================================
// MÉTODOS DE PAGO
// ==========================================

$$('input[name="payment"]').forEach(r => {
  r.addEventListener('change', () => {
    const cardSelected = $('input[name="payment"]:checked')
      ?.value.startsWith('Tarjeta');

    $('#cardFields').classList.toggle('hidden', !cardSelected);

    $('#cardFields').querySelectorAll('input').forEach(i => {
      i.required = !!cardSelected;
    });
  });
});

// ==========================================
// TIPO DE ENTREGA
// ==========================================

$$('input[name="deliveryType"]').forEach(r => {
  r.addEventListener('change', () => {
    const pickup = $('input[name="deliveryType"]:checked').value === 'recogida';

    $('#addressInput').required = !pickup;
    $('#addressInput').disabled = pickup;

    $('#addressLabel').style.opacity = pickup ? .5 : 1;
    $('#referenceLabel').style.opacity = pickup ? .5 : 1;

    renderCheckout();
  });
});

// ==========================================
// CONFIRMAR COMPRA Y GUARDAR EN MYSQL
// ==========================================


let ultimaFacturaMonchi = null;

function imprimirFacturaMonchi(order) {
  const ventana = window.open('', '_blank', 'width=900,height=720');
  if (!ventana) {
    toast('Permite las ventanas emergentes para imprimir la factura.');
    return;
  }
  const fecha = new Date(order.date || Date.now()).toLocaleString('es-DO');
  const filas = (order.items || []).map(item => {
    const qty = Number(item.qty || 0);
    const extraUnitario = Number(item.customizationPrice || 0);
    const opciones = item.choices && typeof item.choices === 'object'
      ? Object.entries(item.choices).filter(([, value]) => value).map(([key, value]) => `${key}: ${value}`)
      : [];
    const extras = Array.isArray(item.addons) ? item.addons.filter(Boolean).map(String) : [];
    const personalizacion = [
      ...opciones,
      ...extras.map(extra => `Extra: ${extra}`),
      item.note ? `Nota: ${item.note}` : ''
    ].filter(Boolean);
    const detalles = [
      item.flavor ? `<small>Sabor: ${escapeHTML(item.flavor)}</small>` : '',
      ...personalizacion.map(value => `<small>${escapeHTML(value)}</small>`),
      extraUnitario > 0 ? `<small><strong>Personalización: +${money(extraUnitario)} por unidad (${money(extraUnitario * qty)} en total)</strong></small>` : ''
    ].join('');
    const precioFinal = Number(item.unitPrice || item.price || 0);
    return `<tr>
      <td>${escapeHTML(item.name)}${detalles}</td>
      <td>${qty}</td>
      <td>${money(precioFinal)}</td>
      <td>${money(item.subtotal || (precioFinal * qty))}</td>
    </tr>`;
  }).join('');
  const tipoEntrega = order.deliveryType === 'recogida' || /recogida/i.test(order.address || '')
    ? 'Recoger en tienda' : 'Entrega a domicilio';
  ventana.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Factura ${escapeHTML(order.id)}</title>
  <style>
    *{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#302326;margin:0;background:#f5f1ef}
    .sheet{max-width:900px;margin:28px auto;background:#fff;padding:38px 42px;box-shadow:0 8px 35px #30151a18}
    .head{display:flex;align-items:center;justify-content:space-between;gap:24px;border-bottom:2px dashed #e7dddd;padding-bottom:22px}
    .brand{display:flex;align-items:center;gap:16px}.logo{width:105px;height:105px;object-fit:contain}
    h1{font:700 25px Arial,sans-serif;color:#302326;margin:0 0 7px}.muted{color:#786b6d;line-height:1.6}
    .tag{font-size:12px;letter-spacing:2px;color:#94766d;font-weight:bold}.number{text-align:right}
    .meta{display:grid;grid-template-columns:1.15fr 1fr 1fr;gap:22px;margin:26px 0}
    .meta h3{font-size:12px;text-transform:uppercase;letter-spacing:1.5px;color:#a77c2c;margin:0 0 10px}
    table{width:100%;border-collapse:collapse;margin-top:18px}th{text-align:left;padding:13px 10px;font-size:12px;color:#6d6968;border-bottom:1px solid #ddd}
    td{padding:15px 10px;border-bottom:1px solid #eee5e2}td small{display:block;color:#887a78;margin-top:4px}
    .totals{width:300px;margin:22px 0 0 auto}.line{display:flex;justify-content:space-between;padding:7px 0}
    .grand{border-top:1px solid #ddd;margin-top:8px;padding-top:14px;font-size:21px;font-weight:bold;color:#302326}
    .thanks{text-align:center;border-top:2px dashed #e7dddd;margin-top:35px;padding-top:22px;color:#806d68;line-height:1.7}
    .print{display:block;margin:22px auto;padding:12px 25px;background:#8f1018;color:white;border:0;border-radius:8px;font-weight:bold;cursor:pointer}
    @media(max-width:650px){.sheet{margin:0;padding:22px}.meta{grid-template-columns:1fr}.head{align-items:flex-start}.logo{width:75px;height:75px}}
    @media print{body{background:#fff}.sheet{margin:0;max-width:none;box-shadow:none;padding:12mm}.print{display:none}}
  </style></head><body><main class="sheet">
    <header class="head">
      <div class="brand"><img class="logo" src="/img/logo.png" alt="Logo de Monchi Dough"><div><h1>Monchi Dough</h1><div class="muted">Coffee &amp; Bakery</div></div></div>
      <div class="number"><div class="tag">RECIBO DE COMPRA</div><h1>${escapeHTML(order.numeroPedido || order.id)}</h1><div class="muted">${fecha}</div></div>
    </header>
    <section class="meta">
      <div><h3>Cliente</h3><strong>${escapeHTML(order.name || 'Cliente')}</strong><div class="muted">${escapeHTML(order.phone || '')}<br>${escapeHTML(order.email || '')}</div></div>
      <div><h3>${tipoEntrega}</h3><div class="muted">${escapeHTML(order.address || 'Recogida en tienda')}<br>${escapeHTML(order.deliveryDate || '')}</div></div>
      <div><h3>Pago</h3><div class="muted">${escapeHTML(order.payment || 'No especificado')}<br>Estado del pedido: <strong>${escapeHTML(order.status || 'Recibido')}</strong></div></div>
    </section>
    <table><thead><tr><th>PRODUCTO</th><th>CANT.</th><th>PRECIO</th><th>IMPORTE</th></tr></thead><tbody>${filas}</tbody></table>
    <section class="totals"><div class="line"><span>Subtotal</span><strong>${money(order.subtotal)}</strong></div><div class="line"><span>Envío</span><strong>${money(order.delivery || 0)}</strong></div><div class="line grand"><span>Total</span><strong>${money(order.total)}</strong></div></section>
    <footer class="thanks">Gracias por elegir Monchi Dough Coffee &amp; Bakery.<br>Conserva este recibo como comprobante de tu pedido.</footer>
    <button class="print" onclick="window.print()">Imprimir / Guardar PDF</button>
  </main></body></html>`);
  ventana.document.close();
  ventana.focus();
}

$('#checkoutForm').addEventListener('submit', async e => {
  e.preventDefault();

  if (sendingOrder) return;

  if (!cart.length) {
    return toast('Tu carrito está vacío.');
  }

  const form = e.currentTarget;
  const boton = form.querySelector('button[type="submit"]');
  const textoOriginal = boton.textContent;

  sendingOrder = true;

  try {
    boton.disabled = true;
    boton.textContent = 'Registrando pedido...';

    refreshData();

    const fd = new FormData(form);
    const type = fd.get('deliveryType');
    const payment = fd.get('payment');
    const lines = getCartLines();

    if (!lines.length) {
      throw new Error('No hay productos válidos en el carrito.');
    }

    if (!['domicilio', 'recogida'].includes(type)) {
      throw new Error('Selecciona un tipo de entrega válido.');
    }

    const grouped = lines.reduce((acc, x) => {
      acc[x.id] = (acc[x.id] || 0) + x.qty;
      return acc;
    }, {});

    const variantTotals = {};

    lines.forEach(x => {
      const key = `${x.id}::${x.flavor || ''}`;
      variantTotals[key] = (variantTotals[key] || 0) + x.qty;
    });

    const unavailable = lines.find(x =>
      !x.product.active ||
      x.product.stock < grouped[x.id] ||
      variantStock(x.product, x.flavor) <
        variantTotals[`${x.id}::${x.flavor || ''}`]
    );

    if (unavailable) {
      throw new Error(
        `${unavailable.product.name} no tiene existencias suficientes. Revisa tu carrito.`
      );
    }

    const nombre = (fd.get('name') || '').trim();
    const telefono = (fd.get('phone') || '').trim();
    const correo = (
      fd.get('email') ||
      getSession()?.email ||
      ''
    ).trim().toLowerCase();

    const direccion = (fd.get('address') || '').trim();
    const referencia = (fd.get('reference') || '').trim();

    if (!nombre || !telefono || !correo) {
      throw new Error('Completa los datos del cliente.');
    }

    if (!payment) {
      throw new Error('Selecciona un método de pago.');
    }

    if (type === 'domicilio' && !direccion) {
      throw new Error('Debes indicar la dirección de entrega.');
    }

    const t = totals();

    const itemsServidor = lines.map(x => ({
      id: x.id,
      qty: x.qty,
      flavor: x.flavor || '',
      choices: x.choices || {},
      addons: x.addons || [],
      note: x.note || '',
      customizationPrice: Math.max(
        0,
        lineUnitPrice(x) - Number(x.product.price)
      )
    }));

    const respuesta = await fetch(`${API_URL}/pedidos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        nombre,
        telefono,
        correo,
        tipoEntrega: type,
        direccion: type === 'recogida' ? '' : direccion,
        referencia,
        metodoPago: payment,
        costoEnvio: t.delivery,
        observaciones: referencia,
        items: itemsServidor
      })
    });

    let resultado;

    try {
      resultado = await respuesta.json();
    } catch {
      throw new Error('El servidor no devolvió una respuesta válida.');
    }

    if (!respuesta.ok) {
      throw new Error(
        resultado.error || 'No se pudo registrar el pedido en MySQL.'
      );
    }

    if (!resultado.id_pedido) {
      throw new Error('El servidor no confirmó el número del pedido.');
    }

    const id = resultado.numeroPedido ||
      `MNC-${String(resultado.id_pedido).padStart(6, '0')}`;

    const order = {
      id,
      databaseId: resultado.id_pedido,
      userEmail: correo,
      date: new Date().toISOString(),
      name: nombre,
      phone: telefono,
      email: correo,

      address: type === 'recogida'
        ? 'Recogida en la panadería'
        : direccion,

      // CORRECCIÓN 1:
      // La variable declarada arriba se llama "referencia".
      reference: referencia,

      deliveryType: type,
      payment,
      status: resultado.estado || 'Recibido',
      paymentStatus: resultado.estadoPago || 'Pendiente',

      items: lines.map(x => ({
        id: x.id,
        name: x.product.name,
        price: x.product.price,
        unitPrice: lineUnitPrice(x),
        customizationPrice: lineUnitPrice(x) - x.product.price,
        qty: x.qty,
        flavor: x.flavor || '',
        choices: lineChoices(x),
        note: x.note || '',
        addons: x.addons || []
      })),

      subtotal: Number(resultado.subtotal),
      delivery: Number(resultado.costoEnvio),
      total: Number(resultado.total)
    };

    orders.unshift(order);
    save('molchi_orders', orders);

    // CORRECCIÓN 2:
    // Guardar el stock de la variedad antes de descontar el stock general.
    lines.forEach(line => {
      const product = products.find(p => p.id === line.id);

      if (product) {
        const stockFlavorAnterior = line.flavor
          ? variantStock(product, line.flavor)
          : 0;

        product.stock = Math.max(
          0,
          Number(product.stock) - line.qty
        );

        if (line.flavor) {
          product.flavorStock = product.flavorStock || {};

          product.flavorStock[line.flavor] = Math.max(
            0,
            stockFlavorAnterior - line.qty
          );
        }
      }
    });

    save('molchi_products', products);

    if (!customers.some(c => c.email === correo)) {
      customers.push({
        name: nombre,
        phone: telefono,
        email: correo
      });

      save('molchi_customers', customers);
    }

    cart = [];
    save('molchi_cart', cart);
    renderCartCount();

    form.reset();

    $('#cardFields').classList.add('hidden');

    $('#cardFields').querySelectorAll('input').forEach(i => {
      i.required = false;
    });

    $('#addressInput').disabled = false;
    $('#addressInput').required = true;
    $('#addressLabel').style.opacity = 1;
    $('#referenceLabel').style.opacity = 1;

    closeModal('checkoutModal');

    $('#successText').textContent =
      'Tu pedido fue registrado correctamente y tu factura ya está disponible.';

    const estadoCorreo = resultado.correoFacturaEnviado
      ? 'La factura también fue enviada a tu correo.'
      : 'Puedes imprimir o guardar tu factura en PDF. El envío por correo estará disponible cuando se configure el correo del negocio.';

    $('#successDetail').innerHTML = `
      <strong>Número de factura:</strong> ${escapeHTML(id)}<br>
      <strong>Total:</strong> ${money(order.total)}<br>
      <strong>Pago:</strong> ${escapeHTML(order.paymentStatus)}<br>
      <strong>Entrega:</strong> ${escapeHTML(order.address)}<br>
      <small class="invoice-email-status">${escapeHTML(estadoCorreo)}</small>
    `;
    ultimaFacturaMonchi = order;
    let invoiceButton = $('#printInvoiceButton');
    if (!invoiceButton) {
      invoiceButton = document.createElement('button');
      invoiceButton.type = 'button';
      invoiceButton.id = 'printInvoiceButton';
      invoiceButton.className = 'button button-outline button-full';
      invoiceButton.textContent = 'Imprimir factura';
      $('#successDetail').after(invoiceButton);
    }
    invoiceButton.onclick = () => imprimirFacturaMonchi(ultimaFacturaMonchi);

    let cancelButton = $('#cancelOrderButton');
    if (!cancelButton) {
      cancelButton = document.createElement('button');
      cancelButton.type = 'button';
      cancelButton.id = 'cancelOrderButton';
      cancelButton.className = 'button button-outline button-full';
      cancelButton.textContent = 'Cancelar pedido';
      invoiceButton.after(cancelButton);
    }
    cancelButton.hidden = false;
    cancelButton.disabled = false;
    cancelButton.onclick = async () => {
      if (!confirm('¿Deseas cancelar este pedido? Solo se puede cancelar antes de que comience la preparación.')) return;
      cancelButton.disabled = true;
      try {
        const response = await fetch(`${API_URL}/pedidos/${resultado.id_pedido}/cancelar`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ correo })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'No se pudo cancelar el pedido.');
        cancelButton.hidden = true;
        $('#successText').textContent = 'Tu pedido fue cancelado correctamente.';
        toast('Pedido cancelado.');
      } catch (error) {
        toast(error.message);
        cancelButton.disabled = false;
      }
    };

    openModal('successModal');

    renderProducts();

  } catch (error) {
    console.error('Error al registrar la compra:', error);
    toast(error.message || 'Ocurrió un error al registrar el pedido.');

  } finally {
    sendingOrder = false;
    boton.disabled = false;
    boton.textContent = textoOriginal;
  }
});

// ==========================================
// MI CUENTA
// ==========================================

$('#accountButton').onclick = () => {
  if (!getSession()) {
    return openAuth('login', false);
  }

  renderOrders();
  openModal('accountModal');
};

function getProfile() {
  const su = getSession();

  if (su) {
    return {
      username: su.name,
      email: su.email
    };
  }

  const saved = load('molchi_profile', null) || {};
  const last = orders[0] || {};

  const emailGuess = saved.email || last.email || '';

  const userGuess = saved.username ||
    last.name ||
    (emailGuess ? emailGuess.split('@')[0] : '');

  return {
    username: userGuess,
    email: emailGuess
  };
}

// ==========================================
// HISTORIAL DE PEDIDOS
// ==========================================

function renderOrders() {
  const pr = getProfile();

  $('#profileUser').value = pr.username;
  $('#profileEmail').value = pr.email;
  $('#profileName').textContent = pr.username || 'Cliente Monchi';
  $('#profileMail').textContent = pr.email || 'Aún sin correo';

  $('#profileAvatar').textContent =
    (pr.username || 'M').trim().charAt(0).toUpperCase();

  const su = getSession();

  $('#profileEmail').readOnly = !!su;

  const mine = su
    ? orders.filter(o => o.userEmail === su.email)
    : orders;

  const el = $('#orderHistory');

  el.innerHTML = mine.length
    ? mine.slice(0, 20).map(o => `
      <div class="order-card">
        <div class="order-card-head">
          <strong>${escapeHTML(o.id)}</strong>
          <span class="status-pill">${escapeHTML(o.status)}</span>
        </div>

        <p>
          ${new Date(o.date).toLocaleString('es-DO')}<br>

          ${o.items.map(i => `
            ${escapeHTML(i.name)}
            ${lineDetails(i) ? ` (${lineDetails(i)})` : ''}
            × ${i.qty}
          `).join(', ')}<br>

          <strong>Total: ${money(o.total)}</strong><br>
          Pago: ${escapeHTML(o.paymentStatus)}
        </p>
      </div>
    `).join('')
    : '<div class="empty-box">Todavía no tienes pedidos registrados en este navegador.</div>';
}

// ==========================================
// GUARDAR PERFIL
// ==========================================

$('#profileForm').addEventListener('submit', e => {
  e.preventDefault();

  const fd = new FormData(e.currentTarget);
  const su = getSession();

  if (su) {
    su.name = fd.get('username').trim() || su.name;
    save('molchi_users', users);
    updateAccountButton();
  } else {
    save('molchi_profile', {
      username: fd.get('username').trim(),
      email: fd.get('email').trim()
    });
  }

  renderOrders();
  toast('Datos de tu cuenta guardados.');
});

// ==========================================
// CONSULTAR PEDIDO
// ==========================================

$('#trackForm').addEventListener('submit', e => {
  e.preventDefault();

  const id = new FormData(e.currentTarget)
    .get('orderId')
    .trim()
    .toUpperCase();

  const o = orders.find(x => x.id.toUpperCase() === id);

  $('#trackResult').innerHTML = o
    ? `
      <div class="order-card">
        <div class="order-card-head">
          <strong>${escapeHTML(o.id)}</strong>
          <span class="status-pill">${escapeHTML(o.status)}</span>
        </div>

        <p>
          Pago: ${escapeHTML(o.paymentStatus)}<br>
          Dirección: ${escapeHTML(o.address)}<br>
          Total: <strong>${money(o.total)}</strong>
        </p>
      </div>
    `
    : '<div class="empty-box">No encontramos ese número de pedido.</div>';
});

// ==========================================
// FORMULARIO DE CONTACTO
// ==========================================

$('#contactForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const originalText = button?.textContent || 'Enviar mensaje';
  const fd = new FormData(form);
  const payload = {
    nombre: String(fd.get('name') || '').trim(),
    correo: String(fd.get('email') || '').trim(),
    comentario: String(fd.get('comment') || '').trim()
  };
  if (button) { button.disabled = true; button.textContent = 'Enviando...'; }
  try {
    const response = await fetch(`${API_URL}/mensajes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'No se pudo enviar tu mensaje.');
    const messages = load('molchi_messages', []);
    messages.unshift({ ...payload, name: payload.nombre, email: payload.correo, comment: payload.comentario, date: new Date().toISOString(), id: result.id });
    save('molchi_messages', messages);
    form.reset();
    toast('¡Gracias! Tu mensaje fue recibido por Monchi.');
  } catch (error) {
    console.error('Error enviando mensaje de contacto:', error);
    toast(error.message || 'No se pudo enviar tu mensaje. Verifica que el servidor esté encendido.');
  } finally {
    if (button) { button.disabled = false; button.textContent = originalText; }
  }
});

// ==========================================
// CONFIGURACIÓN DE LA TIENDA
// ==========================================

function applySettings() {
  const s = getSettings();
  const wa = waLink(s.phone);
  const fee = deliveryFee();

  $$('a[href^="https://wa.me/"]').forEach(a => {
    a.href = wa;
  });

  const top = $('.announcement a');
  if (top) top.textContent = s.phone;

  const fp = $('.footer-phone');
  if (fp) fp.textContent = s.phone;

  const wc = $('.wa-contact');
  if (wc) wc.textContent = 'WhatsApp: ' + s.phone;

  const fd = $('#footDelivery');
  if (fd) {
    fd.textContent = 'Entrega a domicilio · ' +
      money(fee).replace(/\.00$/, '');
  }

  const fh = $('#footHours');
  if (fh) fh.textContent = 'Horario: ' + s.hours;
}

// ==========================================
// SINCRONIZACIÓN CON EL PANEL
// ==========================================

window.addEventListener('storage', e => {
  if (e.key && !e.key.startsWith('molchi_')) return;

  refreshData();

  if (
    e.key === 'molchi_products' ||
    e.key === 'molchi_categories'
  ) {
    if (
      currentFilter !== 'Todos' &&
      !categoriesForDisplay().some(c => c.name === currentFilter)
    ) {
      currentFilter = 'Todos';
    }

    renderCategories();
    renderFilters();
    renderProducts();

    if (!$('#cartModal').classList.contains('hidden')) {
      renderCart();
    }
  }

  if (e.key === 'molchi_settings') {
    applySettings();

    if (!$('#cartModal').classList.contains('hidden')) {
      renderCart();
    }
  }

  if (
    e.key === 'molchi_orders' &&
    !$('#accountModal').classList.contains('hidden')
  ) {
    renderOrders();
  }
});

// ==========================================
// BUSCADOR Y ORDENAMIENTO
// ==========================================

$('#searchInput').addEventListener('input', renderProducts);
$('#sortSelect').addEventListener('change', renderProducts);

// ==========================================
// INICIAR TIENDA
// ==========================================

function init() {
  updateAccountButton();
  applySettings();
  renderCategories();
  renderFilters();
  renderProducts();
  renderCartCount();
}

init();
pageFromHash();
