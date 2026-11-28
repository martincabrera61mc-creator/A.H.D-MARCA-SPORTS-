(function () {
  'use strict';

  /* ================= CONFIGURACIÓN ================= */
  const SUPABASE_URL = 'https://eibqivsmhulzfrwrtweu.supabase.co';
  // Clave PÚBLICA (anon). Es seguro que esté en la página: los datos los protege RLS.
  const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVpYnFpdnNtaHVsemZyd3J0d2V1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1NjYzMDgsImV4cCI6MjExMTE0MjMwOH0.aNRQNS1kic47LT4xIAWNJMPI-dg6AKnY0Qj2t_8XCJo';
  // IMPORTANTE: cambiar por un correo REAL que controle la Asociación (Gmail/Outlook).
  // Cada afiliado se crea internamente como  usuario+CEDULA@dominio  (todos llegan a ese buzón).
  const AUTH_EMAIL_BASE = 'CAMBIAR@gmail.com';

  const $ = function (id) { return document.getElementById(id); };
  const esc = function (s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  const INPUT = 'w-full px-3.5 py-2.5 rounded-xl border border-orange-200 focus:border-orange-600 outline-none text-sm';
  const LBL = 'block text-xs font-bold text-stone-700 mb-1';
  let sb = null;
  let me = null; // fila del afiliado con sesión iniciada

  /* ================= SONIDO, MENÚ, MAPA, PESTAÑAS ================= */
  let soundOn = true, audioCtx = null;
  function tone(f, d) {
    if (!soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'triangle'; o.frequency.value = f || 540; g.gain.value = 0.07;
      o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + (d || 0.08));
    } catch (_) {}
  }
  const soundBtn = $('toggle-sound-btn');
  if (soundBtn) soundBtn.addEventListener('click', function () {
    soundOn = !soundOn;
    soundBtn.setAttribute('aria-pressed', String(soundOn));
    soundBtn.textContent = soundOn ? '🔊 Sonido ON' : '🔇 Sonido OFF';
  });

  const menuBtn = $('mobile-menu-btn'), mobileMenu = $('mobile-menu');
  if (menuBtn && mobileMenu) {
    const toggle = function (open) {
      menuBtn.setAttribute('aria-expanded', String(open));
      mobileMenu.classList.toggle('hidden', !open);
      $('menu-icon-open').classList.toggle('hidden', open);
      $('menu-icon-close').classList.toggle('hidden', !open);
    };
    menuBtn.addEventListener('click', function () { toggle(menuBtn.getAttribute('aria-expanded') !== 'true'); });
    document.querySelectorAll('.mobile-nav-link').forEach(function (l) { l.addEventListener('click', function () { toggle(false); }); });
  }

  document.querySelectorAll('.hispanic-region').forEach(function (el) {
    el.addEventListener('click', function () {
      $('region-title').textContent = el.getAttribute('data-region') || '';
      $('region-desc').textContent = el.getAttribute('data-info') || '';
    });
  });

  const TAB_ON = 'eco-tab-btn px-4 sm:px-5 py-3 rounded-xl text-xs sm:text-sm font-bold bg-ahd-warmDark text-white shadow-md cursor-pointer';
  const TAB_OFF = 'eco-tab-btn px-4 sm:px-5 py-3 rounded-xl text-xs sm:text-sm font-bold bg-orange-50 text-stone-700 hover:bg-orange-100 cursor-pointer';
  document.querySelectorAll('.eco-tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.eco-tab-btn').forEach(function (b) { b.setAttribute('aria-selected', 'false'); b.className = TAB_OFF; });
      btn.setAttribute('aria-selected', 'true'); btn.className = TAB_ON;
      document.querySelectorAll('.eco-panel').forEach(function (p) { p.classList.toggle('hidden', p.id !== 'eco-panel-' + btn.getAttribute('data-eco-tab')); });
    });
  });

  const F_ON = 'role-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-orange-600 text-white cursor-pointer';
  const F_OFF = 'role-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-stone-700 border border-orange-200 cursor-pointer';
  document.querySelectorAll('.role-filter-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const f = btn.getAttribute('data-role-filter');
      document.querySelectorAll('.role-filter-btn').forEach(function (b) { b.className = F_OFF; });
      btn.className = F_ON;
      document.querySelectorAll('.role-card').forEach(function (c) { c.classList.toggle('hidden', f !== 'todos' && c.getAttribute('data-area') !== f); });
    });
  });

  // Contador de sesión (solo en memoria; es una simulación, no genera dinero real)
  let clicks = 0;
  document.addEventListener('click', function (e) {
    if (!e.target.closest('button')) return;
    clicks += 1; tone(560, 0.05);
    if ($('session-clicks')) $('session-clicks').textContent = String(clicks);
    if ($('session-sim-cop')) $('session-sim-cop').textContent = '$' + (clicks * 50).toLocaleString('es-CO') + ' COP';
  });

  /* ================= AJUSTES DE FORMULARIOS (contraseña, autorización, YouTube) ================= */
  function html(tag, cls, inner) { const d = document.createElement(tag); if (cls) d.className = cls; d.innerHTML = inner; return d; }

  const loginForm = $('cedula-login-form');
  if (loginForm) {
    loginForm.insertBefore(html('div', '', '<label for="login-pass" class="' + LBL + '">Contraseña</label><input id="login-pass" type="password" required autocomplete="current-password" class="' + INPUT + '" />'), loginForm.querySelector('button[type=submit]'));
  }
  const regForm = $('full-affiliate-form');
  if (regForm) {
    const claseWrap = $('reg-clase') && $('reg-clase').parentElement;
    if (claseWrap) claseWrap.classList.add('hidden'); // la clase la asigna la Asociación (Adherente por defecto)
    const extra = html('div', 'space-y-3',
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
      '<div><label for="reg-pass" class="' + LBL + '">Crea tu contraseña (mín. 10 caracteres)</label><input id="reg-pass" type="password" minlength="10" required autocomplete="new-password" class="' + INPUT + '" /></div>' +
      '<div><label for="reg-pass2" class="' + LBL + '">Repite la contraseña</label><input id="reg-pass2" type="password" minlength="10" required autocomplete="new-password" class="' + INPUT + '" /></div></div>' +
      '<label class="flex items-start gap-2 text-xs text-stone-700"><input id="reg-consent" type="checkbox" required class="mt-0.5" />' +
      '<span>Autorizo a A.H.D MARCA SPORTS el tratamiento de mis datos personales (cédula, contacto, fotografía y hoja de vida) para la gestión de mi afiliación, conforme a la Ley 1581 de 2012.</span></label>');
    regForm.insertBefore(extra, $('reg-feedback'));
  }
  const vidForm = $('video-upload-form');
  if (vidForm && $('vid-archivo')) {
    const lab = vidForm.querySelector('label[for="vid-archivo"]');
    if (lab) lab.textContent = 'Enlace de YouTube del video';
    const url = html('input', INPUT + ' bg-white', '');
    url.id = 'vid-url'; url.type = 'url'; url.required = true; url.placeholder = 'https://www.youtube.com/watch?v=...';
    $('vid-archivo').replaceWith(url);
    const b = vidForm.querySelector('button[type=submit]'); if (b) b.textContent = 'Enviar video para aprobación';
  }

  /* ================= UTILIDADES ================= */
  function say(el, msg, kind) {
    if (!el) return;
    el.classList.remove('hidden');
    el.className = 'p-3.5 rounded-xl text-xs sm:text-sm font-semibold ' + (kind === 'err'
      ? 'bg-red-50 border border-red-300 text-red-900' : 'bg-amber-50 border border-amber-300 text-amber-950');
    el.textContent = msg;
  }
  const normCedula = function (c) { return String(c || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  const validCedula = function (c) { return /^[a-z0-9]{5,20}$/.test(c); };
  function authEmail(c) {
    const at = AUTH_EMAIL_BASE.indexOf('@');
    return AUTH_EMAIL_BASE.slice(0, at) + '+' + c + AUTH_EMAIL_BASE.slice(at);
  }
  const ext = function (f) { return (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, ''); };

  /* ================= SESIÓN / TARJETA DEL AFILIADO ================= */
  async function loadMe() {
    const s = await sb.auth.getSession();
    if (!s.data.session) { me = null; return null; }
    const r = await sb.from('afiliados').select('*, tipos_afiliacion(nombre)').eq('user_id', s.data.session.user.id).maybeSingle();
    me = r.data || null;
    return me;
  }
  async function showMember() {
    const card = $('active-member-card');
    if (!card) return;
    if (!me) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    $('active-member-name').textContent = me.nombre_completo;
    const estado = { pendiente: 'EN REVISIÓN', activo: 'ACTIVO', inactivo: 'INACTIVO', suspendido: 'SUSPENDIDO' }[me.estado] || me.estado;
    $('active-member-role').textContent = (me.tipos_afiliacion ? me.tipos_afiliacion.nombre : '') + ' (' + me.clase_asociado + ') — ' + estado;
    $('active-member-meta').textContent = 'Cédula: ' + me.cedula + ' | ' + me.ciudad + ', ' + me.pais + ' | Correo: ' + (me.correo || '') +
      (me.estado === 'pendiente' ? ' | Tu afiliación será revisada y aprobada por la Asociación.' : '');
    if (me.foto_storage_path) {
      const u = await sb.storage.from('fotos-afiliados').createSignedUrl(me.foto_storage_path, 3600);
      if (u.data) $('active-member-photo').src = u.data.signedUrl;
    }
    if (!$('logout-btn')) {
      const b = html('button', 'px-3 py-2 rounded-xl bg-white border border-orange-300 text-xs font-bold text-ahd-warmDark cursor-pointer', 'Cerrar sesión');
      b.id = 'logout-btn'; b.type = 'button';
      b.addEventListener('click', async function () { await sb.auth.signOut(); me = null; card.classList.add('hidden'); say($('login-feedback'), 'Sesión cerrada.'); });
      card.appendChild(b);
    }
  }

  /* ================= INGRESO ================= */
  if (loginForm) loginForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const fb = $('login-feedback');
    if (!sb) return say(fb, 'Conectando con el servidor… intenta de nuevo en unos segundos.', 'err');
    const ced = normCedula($('login-cedula').value);
    if (!validCedula(ced)) return say(fb, 'Escribe una cédula válida (5 a 20 caracteres, sin puntos).', 'err');
    say(fb, 'Verificando…');
    const r = await sb.auth.signInWithPassword({ email: authEmail(ced), password: $('login-pass').value });
    if (r.error) { tone(290, 0.14); return say(fb, 'Cédula o contraseña incorrectos. Si aún no estás registrado, completa el formulario de afiliación.', 'err'); }
    await loadMe();
    if (!me) return say(fb, 'Ingresaste, pero tu registro está incompleto. Completa el formulario de afiliación con la misma cédula.', 'err');
    tone(760, 0.12);
    say(fb, 'Bienvenido(a), ' + me.nombre_completo + '.');
    $('login-pass').value = '';
    showMember();
  });

  /* ================= REGISTRO ================= */
  if (regForm) regForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const fb = $('reg-feedback');
    if (!sb) return say(fb, 'Conectando con el servidor… intenta de nuevo en unos segundos.', 'err');
    if (AUTH_EMAIL_BASE.indexOf('CAMBIAR') === 0) return say(fb, 'Configuración pendiente: falta definir el correo institucional en app.js.', 'err');
    const ced = normCedula($('reg-cedula').value);
    const pass = $('reg-pass').value;
    const foto = $('reg-foto').files[0], cv = $('reg-cv').files[0];
    if (!validCedula(ced)) return say(fb, 'Cédula inválida (5 a 20 caracteres, sin puntos ni espacios).', 'err');
    if (pass.length < 10) return say(fb, 'La contraseña debe tener mínimo 10 caracteres.', 'err');
    if (pass !== $('reg-pass2').value) return say(fb, 'Las contraseñas no coinciden.', 'err');
    if (!$('reg-consent').checked) return say(fb, 'Debes autorizar el tratamiento de datos personales.', 'err');
    if (!foto || !cv) return say(fb, 'Adjunta la fotografía y la hoja de vida.', 'err');
    if (foto.size > 2 * 1024 * 1024) return say(fb, 'La fotografía supera 2 MB.', 'err');
    if (cv.size > 5 * 1024 * 1024) return say(fb, 'La hoja de vida supera 5 MB.', 'err');
    const btn = regForm.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      say(fb, 'Creando tu cuenta…');
      let r = await sb.auth.signUp({ email: authEmail(ced), password: pass });
      if (r.error && /registered|exists/i.test(r.error.message)) {
        r = await sb.auth.signInWithPassword({ email: authEmail(ced), password: pass }); // reintento de un registro incompleto
        if (r.error) throw new Error('Esa cédula ya está registrada. Usa "Ingreso de Afiliados".');
      } else if (r.error) { throw new Error('No se pudo crear la cuenta: ' + r.error.message); }
      if (!r.data.session) throw new Error('La cuenta se creó pero no se inició sesión. Revisa que "Confirm email" esté desactivado en Supabase.');
      const uid = r.data.session.user.id;

      say(fb, 'Subiendo fotografía y hoja de vida…');
      const fp = uid + '/foto.' + ext(foto), cp = uid + '/hoja-de-vida.' + ext(cv);
      const u1 = await sb.storage.from('fotos-afiliados').upload(fp, foto, { upsert: true, contentType: foto.type });
      if (u1.error) throw new Error('No se pudo subir la fotografía (JPG, PNG o WebP de máx. 2 MB).');
      const u2 = await sb.storage.from('hojas-de-vida').upload(cp, cv, { upsert: true, contentType: cv.type });
      if (u2.error) throw new Error('No se pudo subir la hoja de vida (PDF, DOC o DOCX de máx. 5 MB).');

      const tipos = await sb.from('tipos_afiliacion').select('id,nombre');
      const sel = $('reg-tipo').value;
      const tipo = (tipos.data || []).find(function (t) { return t.nombre === sel || t.nombre.indexOf(sel) === 0; });
      if (!tipo) throw new Error('No se encontró el tipo de afiliación.');
      const parts = $('reg-ubicacion').value.split(/\s*[—,\-–]\s*/);
      const ins = await sb.from('afiliados').insert({
        user_id: uid, cedula: ced, nombre_completo: $('reg-nombre').value.trim(), tipo_afiliacion_id: tipo.id,
        clase_asociado: 'Adherente', telefono: $('reg-telefono').value.trim(), correo: $('reg-correo').value.trim(),
        pais: (parts[0] || 'Colombia').trim(), ciudad: (parts.slice(1).join(' ') || parts[0] || '').trim(),
        foto_storage_path: fp, foto_nombre_archivo: foto.name, cv_storage_path: cp, cv_nombre_archivo: cv.name,
        acepta_tratamiento_datos: true
      });
      if (ins.error) throw new Error(ins.error.code === '23505' ? 'Esa cédula ya tiene un registro.' : 'No se pudo guardar el registro: ' + ins.error.message);

      tone(820, 0.14);
      say(fb, '¡Registro recibido! Tu afiliación quedó EN REVISIÓN y será aprobada por la Asociación. Ya puedes ingresar con tu cédula y contraseña.');
      regForm.reset();
      await loadMe(); showMember();
    } catch (err) { tone(290, 0.14); say(fb, err.message, 'err'); }
    btn.disabled = false;
  });

  /* ================= DIRECTORIO PÚBLICO ================= */
  const grid = $('affiliates-directory-grid'), typeSel = $('filter-affiliates-type');
  const PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#ffedd5"/><circle cx="48" cy="36" r="16" fill="#ea580c"/><path d="M20 82c4-15 16-23 28-23s24 8 28 23" fill="#7c2d12"/></svg>');
  async function renderDirectory() {
    if (!grid || !sb) return;
    const r = await sb.rpc('directorio_publico');
    if (r.error) { grid.innerHTML = '<p class="text-sm text-stone-600 col-span-full">No se pudo cargar el directorio.</p>'; return; }
    const f = typeSel ? typeSel.value : 'TODOS';
    const list = (r.data || []).filter(function (a) { return f === 'TODOS' || a.tipo_afiliacion.indexOf(f) === 0; });
    if (!list.length) { grid.innerHTML = '<p class="text-sm text-stone-600 col-span-full">Aún no hay afiliados aprobados para este tipo.</p>'; return; }
    const paths = list.map(function (a) { return a.foto_storage_path; }).filter(Boolean);
    const urls = {};
    if (paths.length) {
      const s = await sb.storage.from('fotos-afiliados').createSignedUrls(paths, 3600);
      (s.data || []).forEach(function (o) { if (o.signedUrl) urls[o.path] = o.signedUrl; });
    }
    grid.innerHTML = list.map(function (a) {
      return '<article class="rounded-2xl bg-ahd-cream border border-orange-200 p-4 flex items-start gap-3.5">' +
        '<img src="' + esc(urls[a.foto_storage_path] || PLACEHOLDER) + '" alt="Foto de ' + esc(a.nombre_completo) + '" class="w-16 h-16 rounded-xl object-cover border border-orange-300 bg-white shrink-0" />' +
        '<div class="min-w-0 text-xs space-y-1"><span class="inline-block px-2 py-0.5 rounded-md bg-orange-600 text-white font-bold">' + esc(a.tipo_afiliacion) + '</span>' +
        '<h4 class="font-extrabold text-ahd-warmDark text-sm truncate">' + esc(a.nombre_completo) + '</h4>' +
        '<p class="text-stone-600 truncate">' + esc(a.ciudad) + ', ' + esc(a.pais) + ' • ' + esc(a.clase_asociado) + '</p></div></article>';
    }).join('');
  }
  if (typeSel) typeSel.addEventListener('change', renderDirectory);

  /* ================= VIDEOS (YouTube, con aprobación) ================= */
  const vGrid = $('videos-gallery-grid'), vFb = $('video-feedback');
  const ytId = function (u) { const m = String(u).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/); return m ? m[1] : null; };
  async function renderVideos() {
    if (!vGrid || !sb) return;
    const r = await sb.from('videos_eventos').select('titulo,autor_nombre,url_externa').eq('publicado', true).order('created_at', { ascending: false });
    if (r.error || !r.data || !r.data.length) { vGrid.innerHTML = '<p class="text-sm text-stone-600 col-span-full">Aún no hay videos publicados.</p>'; return; }
    vGrid.innerHTML = r.data.map(function (v) {
      const id = ytId(v.url_externa); if (!id) return '';
      return '<article class="rounded-2xl bg-ahd-cream border border-orange-200 p-4"><div class="aspect-video mb-3"><iframe class="w-full h-full rounded-xl" src="https://www.youtube-nocookie.com/embed/' + id + '" title="' + esc(v.titulo) + '" loading="lazy" allowfullscreen></iframe></div>' +
        '<h4 class="font-extrabold text-ahd-warmDark text-sm">' + esc(v.titulo) + '</h4><p class="text-xs text-stone-600 mt-1">Ponente/Afiliado: ' + esc(v.autor_nombre) + '</p></article>';
    }).join('');
  }
  if (vidForm) vidForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!sb || !me) return say(vFb, 'Ingresa con tu cédula y contraseña para enviar un video.', 'err');
    if (me.estado !== 'activo') return say(vFb, 'Tu afiliación debe estar aprobada para enviar videos.', 'err');
    const url = $('vid-url').value.trim();
    if (!ytId(url)) return say(vFb, 'Pega un enlace válido de YouTube.', 'err');
    const r = await sb.from('videos_eventos').insert({ afiliado_id: me.id, titulo: $('vid-titulo').value.trim(), autor_nombre: $('vid-autor').value.trim(), url_externa: url, publicado: false });
    if (r.error) return say(vFb, 'No se pudo enviar el video: ' + r.error.message, 'err');
    say(vFb, 'Video enviado. Se publicará cuando la Asociación lo apruebe.');
    vidForm.reset();
  });

  /* ================= ARRANQUE ================= */
  function loadSdk() {
    return new Promise(function (res, rej) {
      if (window.supabase) return res();
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
      s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  loadSdk().then(async function () {
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    await loadMe(); showMember();
    renderDirectory(); renderVideos();
  }).catch(function () {
    if (grid) grid.innerHTML = '<p class="text-sm text-stone-600 col-span-full">No se pudo conectar con el servidor. Revisa tu conexión.</p>';
  });
})();
