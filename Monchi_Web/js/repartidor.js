/* Panel restringido de repartidor: únicamente pedidos asignados. */
(() => {
  const token = sessionStorage.getItem('monchi_admin_session');
  const user = JSON.parse(sessionStorage.getItem('monchi_admin_user') || '{}');
  const nav = document.getElementById('adminNav');
  if (nav) nav.innerHTML = '<button class="active" aria-current="page">☷ <span>Mis pedidos</span></button>';
  const title = document.getElementById('adminPageTitle');
  if (title) title.textContent = 'Mis pedidos asignados';
  const brand = document.querySelector('.admin-user');
  if (brand) brand.innerHTML = `<div class="user-avatar" style="${user.foto_perfil ? `background-image:url('${user.foto_perfil}');background-size:cover;background-position:center;color:transparent` : ''}">${user.foto_perfil ? '' : 'R'}</div><div><strong>${(user.nombre || 'Repartidor')} ${(user.apellido || '')}</strong><small>Panel de repartidor · doble clic en el avatar para cambiar la foto</small></div>`;
  const avatar = brand && brand.querySelector('.user-avatar');
  const photoInput = document.getElementById('profilePhotoInput');
  if (avatar && photoInput) {
    avatar.style.cursor = 'pointer'; avatar.title = 'Doble clic para cambiar foto';
    avatar.addEventListener('dblclick', () => photoInput.click());
    photoInput.addEventListener('change', () => { const file=photoInput.files && photoInput.files[0]; if(!file) return; if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024){alert('Usa PNG, JPG o WEBP de máximo 2 MB.');return;} const reader=new FileReader(); reader.onload=async()=>{try{const r=await fetch('/api/mi-perfil/foto',{method:'PUT',headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},body:JSON.stringify({foto:reader.result})});const d=await r.json();if(!r.ok)throw new Error(d.error||'No se pudo guardar');user.foto_perfil=reader.result;sessionStorage.setItem('monchi_admin_user',JSON.stringify(user));avatar.style.backgroundImage=`url('${reader.result}')`;avatar.textContent='';}catch(e){alert(e.message);}};reader.readAsDataURL(file); });
  }
  const back = document.getElementById('backToStore'); if (back) back.hidden = true;
  const content = document.getElementById('adminContent');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = value => `RD$ ${Number(value || 0).toFixed(2)}`;
  const fecha = value => value ? new Date(value).toLocaleString('es-DO') : '—';
  function imprimirFactura(data) {
    const p = data.pedido || {};
    const items = (data.detalles || []).map(d => {
      const extras = [
        d.sabor ? `Sabor: ${d.sabor}` : '',
        d.personalizacion ? `Personalización: ${d.personalizacion}` : '',
        d.nota ? `Nota: ${d.nota}` : ''
      ].filter(Boolean).join(' · ');
      const costoExtra = Number(d.costo_personalizacion || 0);
      const cantidad = Number(d.cantidad || 0);
      const subtotal = Number(d.subtotal || (Number(d.precio_unitario || 0) + costoExtra) * cantidad);
      return `<tr>
        <td><strong>${esc(d.nombre_producto || 'Producto')}</strong>${extras ? `<br><small>${esc(extras)}</small>` : ''}</td>
        <td>${cantidad}</td>
        <td>${money(Number(d.precio_unitario || 0) + costoExtra)}</td>
        <td>${money(subtotal)}</td>
      </tr>`;
    }).join('');
    const numero = `MNC-${String(p.id_pedido || '').padStart(6, '0')}`;
    const fechaCompra = p.fecha_pedido ? new Date(p.fecha_pedido).toLocaleString('es-DO') : '—';
    const tipoEntrega = String(p.tipo_entrega || '').toLowerCase().includes('recog')
      ? 'RECOGER EN TIENDA' : 'ENTREGA A DOMICILIO';
    const direccion = [p.calle, p.sector, p.municipio, p.provincia, p.referencia]
      .filter(Boolean).map(esc).join(', ');
    const pago = [p.metodo_pago || 'No especificado', p.estado_pago || ''].filter(Boolean).map(esc).join(' · ');
    const facturaHTML = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recibo ${numero}</title>
      <style>
        *{box-sizing:border-box}
        body{font-family:Arial,sans-serif;color:#302326;background:#f5f1ef;margin:0;padding:26px}
        .sheet{max-width:930px;min-height:720px;margin:0 auto;background:#fff;padding:40px 44px}
        .head{display:flex;align-items:center;justify-content:space-between;border-bottom:2px dashed #e7dddd;padding-bottom:22px;gap:20px}
        .brand{display:flex;align-items:center;gap:16px}.logo{width:100px;height:100px;object-fit:contain}
        h1{font-size:25px;margin:0 0 8px;color:#251b1e}.muted{color:#786b70;line-height:1.65}
        .tag{font-size:12px;letter-spacing:2px;color:#b17b21;font-weight:bold}.number{text-align:right}
        .meta{display:grid;grid-template-columns:1.15fr 1fr 1fr;gap:24px;margin:26px 0 30px}
        .meta h3{font-size:12px;letter-spacing:2px;color:#b17b21;margin:0 0 10px}
        table{width:100%;border-collapse:collapse;margin-top:12px}
        th{text-align:left;padding:12px 10px;color:#666;border-bottom:1px solid #ddd;font-size:12px}
        td{padding:14px 10px;border-bottom:1px solid #eee;vertical-align:top}td small{color:#887a7c;line-height:1.6}
        .totals{width:310px;margin:24px 0 0 auto}.line{display:flex;justify-content:space-between;padding:8px 0}
        .grand{border-top:1px solid #ddd;padding-top:14px;font-size:22px;font-weight:bold}
        .thanks{text-align:center;border-top:2px dashed #e7dddd;margin-top:38px;padding-top:24px;color:#806d68;line-height:1.8}
        @media(max-width:650px){body{padding:8px}.sheet{padding:22px 16px}.head{align-items:flex-start}.logo{width:65px;height:65px}.head h1{font-size:19px}.meta{grid-template-columns:1fr;gap:16px}.number h1{font-size:19px}td,th{padding:9px 5px;font-size:12px}.totals{max-width:100%}}
        @media print{body{background:#fff;padding:0}.sheet{max-width:none;min-height:0;margin:0;padding:12mm}.no-print{display:none!important}}
      </style></head><body><main class="sheet">
        <header class="head">
          <div class="brand"><img class="logo" src="/img/logo.png" alt="Monchi Dough"><div><h1>Monchi Dough</h1><div class="muted">Coffee &amp; Bakery</div></div></div>
          <div class="number"><div class="tag">RECIBO DE COMPRA</div><h1>${numero}</h1><div class="muted">${fechaCompra}</div></div>
        </header>
        <section class="meta">
          <div><h3>CLIENTE</h3><strong>${esc(`${p.nombre || ''} ${p.apellido || ''}`.trim() || 'Cliente')}</strong><div class="muted">${esc(p.telefono || '')}<br>${esc(p.correo || '')}</div></div>
          <div><h3>${tipoEntrega}</h3><div class="muted">${direccion || (tipoEntrega === 'RECOGER EN TIENDA' ? 'No aplica' : 'Dirección no registrada')}</div></div>
          <div><h3>PAGO</h3><div class="muted">${pago}<br>Estado del pedido: <strong>${esc(p.estado_pedido || 'Recibido')}</strong></div></div>
        </section>
        <table><thead><tr><th>PRODUCTO</th><th>CANT.</th><th>PRECIO</th><th>IMPORTE</th></tr></thead><tbody>${items || '<tr><td colspan="4">No hay productos registrados.</td></tr>'}</tbody></table>
        <section class="totals">
          <div class="line"><span>Subtotal</span><strong>${money(p.subtotal)}</strong></div>
          <div class="line"><span>Envío</span><strong>${money(p.costo_envio)}</strong></div>
          <div class="line grand"><span>Total</span><strong>${money(p.total)}</strong></div>
        </section>
        <footer class="thanks">Gracias por elegir Monchi Dough Coffee &amp; Bakery.<br>Conserva este recibo como comprobante de tu pedido.</footer>
      </main></body></html>`;
    document.getElementById('courierInvoiceModal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'courierInvoiceModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(20,10,12,.78);padding:14px;display:flex;flex-direction:column;overflow:hidden';
    modal.innerHTML = `<div style="display:flex;justify-content:flex-end;gap:10px;margin:0 auto 10px;width:min(980px,100%);flex-shrink:0"><button type="button" id="closeCourierInvoice" class="button button-outline">Cerrar factura</button><button type="button" id="printCourierInvoice" class="button">Imprimir / Guardar PDF</button></div><iframe title="Recibo de compra" style="border:0;background:#f5f1ef;width:min(980px,100%);flex:1;min-height:0;margin:0 auto;border-radius:4px"></iframe>`;
    document.body.appendChild(modal);
    modal.querySelector('iframe').srcdoc = facturaHTML;
    modal.querySelector('#closeCourierInvoice').onclick = () => modal.remove();
    modal.querySelector('#printCourierInvoice').onclick = () => modal.querySelector('iframe').contentWindow.print();
    modal.addEventListener('click', event => { if (event.target === modal) modal.remove(); });
  }
  async function load() {
    content.innerHTML = '<p>Cargando tus pedidos…</p>';
    try {
      const res = await fetch('/api/repartidor/pedidos', {headers:{Authorization:`Bearer ${token}`}});
      const data = await res.json(); if (!res.ok) throw new Error(data.error || 'No se pudieron cargar los pedidos');
      if (!data.length) { content.innerHTML='<section class="admin-card"><h2>No tienes pedidos asignados</h2><p>Cuando te asignen un pedido, aparecerá aquí.</p></section>'; return; }
      content.innerHTML = `<section class="admin-card"><h2>Pedidos asignados</h2><div class="table-wrap"><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Teléfono</th><th>Dirección</th><th>Estado</th><th>Total</th><th>Factura</th><th>Acción</th></tr></thead><tbody>${data.map(p=>`<tr><td>MNC-${String(p.id_pedido).padStart(6,'0')}</td><td>${esc(p.nombre)} ${esc(p.apellido)}</td><td>${esc(p.telefono)}</td><td>${esc([p.calle,p.sector,p.municipio,p.provincia,p.referencia].filter(Boolean).join(', '))}</td><td>${esc(p.estado_pedido)}</td><td>${money(p.total)}</td><td><button type="button" class="button button-outline" data-invoice="${p.id_pedido}">Ver factura</button></td><td>${p.tipo_entrega === 'Domicilio' && !['Entregado','Cancelado'].includes(p.estado_pedido) ? `<button type="button" class="button" data-delivered="${p.id_pedido}">Marcar entregado</button>` : '—'}</td></tr>`).join('')}</tbody></table></div></section>`;
      content.querySelectorAll('[data-invoice]').forEach(button => {
        button.addEventListener('click', async () => {
          button.disabled = true;
          try {
            const response = await fetch(`/api/repartidor/pedidos/${button.dataset.invoice}/factura`, { headers: { Authorization: `Bearer ${token}` } });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'No se pudo cargar la factura.');
            imprimirFactura(result);
          } catch (error) {
            alert(error.message);
          } finally { button.disabled = false; }
        });
      });
      content.querySelectorAll('[data-delivered]').forEach(button => {
        button.addEventListener('click', async () => {
          if (!confirm('¿Confirmas que este pedido fue entregado al cliente?')) return;
          button.disabled = true;
          try {
            const response = await fetch(`/api/repartidor/pedidos/${button.dataset.delivered}/entregado`, {
              method: 'PUT',
              headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({})
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'No se pudo actualizar el pedido.');
            await load();
          } catch (error) {
            alert(error.message);
            button.disabled = false;
          }
        });
      });
    } catch(e) { content.innerHTML=`<p role="alert">${esc(e.message)}</p>`; }
  }
  load();
})();
