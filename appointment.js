/* Glamporium: Get an Appointment (WhatsApp request flow). No dependencies. */
(function () {
  'use strict';

  var WA_NUMBER = '917667395763';
  var WA_DISPLAY = '+91 76673 95763';
  var MAX_URL = 3800; // keep wa.me links comfortably within browser/app limits

  var SERVICES = {
    'Hair Studio': ['Haircut & Styling', 'Hair Spa', 'Hair Colour', 'Hair Highlights', 'Keratin Treatment', 'Other Hair Service'],
    'Skin Studio': ['Facial', 'Skin Care', 'Body Polishing', 'Other Skin Service'],
    'Makeup': ['Party Makeup', 'Engagement Makeup', 'Occasion Makeup', 'Other Makeup Service'],
    'Nails & Grooming': ['Manicure', 'Pedicure', 'Nail Care', 'Other Grooming Service'],
    'Bridal Experience': ['Bridal Makeup', 'Bridal Hairstyling', 'Pre-Wedding Beauty', 'Bridal Consultation'],
    'Other / Not Sure Yet': []
  };
  // Friendly aliases for ?service= links (all compared in lower case)
  var ALIASES = {
    'hair': 'Hair Studio', 'hair studio': 'Hair Studio',
    'skin': 'Skin Studio', 'skin studio': 'Skin Studio',
    'makeup': 'Makeup', 'make-up': 'Makeup',
    'nails': 'Nails & Grooming', 'nails & grooming': 'Nails & Grooming', 'nails and grooming': 'Nails & Grooming', 'grooming': 'Nails & Grooming',
    'bridal': 'Bridal Experience', 'bridal experience': 'Bridal Experience',
    'other': 'Other / Not Sure Yet', 'other / not sure yet': 'Other / Not Sure Yet', 'not sure': 'Other / Not Sure Yet'
  };
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* ---------- shared header behaviour (same as homepage) ---------- */
  (function nav() {
    var btn = $('.menu-toggle'), panel = $('#primary-nav');
    if (btn && panel) {
      var set = function (open) {
        btn.setAttribute('aria-expanded', String(open));
        btn.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
        panel.classList.toggle('is-open', open);
      };
      var isOpen = function () { return panel.classList.contains('is-open'); };
      btn.addEventListener('click', function () { set(!isOpen()); });
      document.addEventListener('click', function (e) { if (isOpen() && !panel.contains(e.target) && !btn.contains(e.target)) set(false); });
      var wide = matchMedia('(min-width:1024px)'), reset = function () { if (wide.matches) set(false); };
      if (wide.addEventListener) wide.addEventListener('change', reset); else wide.addListener(reset);
      $$('a', panel).forEach(function (a) { a.addEventListener('click', function () { set(false); }); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen()) { set(false); btn.focus(); } });
    }
    var y = $('#year'); if (y) y.textContent = String(new Date().getFullYear());
    var hd = $('.site-header');
    if (hd) {
      var sc = function () { hd.classList.toggle('is-scrolled', window.scrollY > 40); };
      addEventListener('scroll', sc, { passive: true }); sc();
    }
  })();

  /* ---------- form ---------- */
  var form = $('#appt-form');
  if (!form) return;

  var el = {
    name: $('#f-name'), phone: $('#f-phone'), email: $('#f-email'),
    date: $('#f-date'), message: $('#f-message'), sub: $('#f-sub'),
    subWrap: $('#sub-wrap'), otherNote: $('#other-note'),
    preview: $('#date-preview'), counter: $('#c-message'),
    summary: $('#form-summary'), status: $('#appt-status'),
    btn: $('#submit-btn'), label: $('.btn-label', form)
  };
  var BTN_TEXT = el.label.textContent;
  var busy = false, busyTimer = null, touched = {};

  /* date helpers (all local time, no timezone surprises) */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3], dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }
  function prettyDate(v) {
    var d = parseISO(v); if (!d) return '';
    return WEEKDAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }
  function refreshMin() { el.date.min = todayISO(); }
  refreshMin();

  /* text helpers */
  function clean(s) { return String(s || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim(); }
  function oneLine(s) { return clean(s).replace(/\s+/g, ' '); }
  function normalisePhone(raw) {
    var s = String(raw || '').replace(/[\s\-().]/g, '');
    if (/^0091\d{10}$/.test(s)) s = s.slice(4);
    else if (/^\+91\d{10}$/.test(s)) s = s.slice(3);
    else if (/^91\d{10}$/.test(s)) s = s.slice(2);
    else if (/^0\d{10}$/.test(s)) s = s.slice(1);
    return s;
  }
  var HAS_LETTER; try { HAS_LETTER = new RegExp('\\p{L}', 'u'); } catch (e) { HAS_LETTER = /[A-Za-z\u0900-\u097F]/; }

  /* field state */
  function fieldOf(key) { return $('[data-field="' + key + '"]', form); }
  function setError(key, msg) {
    var f = fieldOf(key), p = $('#e-' + key);
    if (!f || !p) return;
    p.textContent = msg || '';
    f.classList.toggle('has-error', !!msg);
    var ctl = f.querySelector('input:not([type=radio]),textarea,select');
    if (ctl && f.tagName !== 'FIELDSET') { if (msg) ctl.setAttribute('aria-invalid', 'true'); else ctl.removeAttribute('aria-invalid'); }
    if (f.tagName === 'FIELDSET') $$('input[type=radio]', f).forEach(function (r) { if (msg) r.setAttribute('aria-invalid', 'true'); else r.removeAttribute('aria-invalid'); });
  }
  function checked(name) { var r = form.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ''; }

  /* validators return an error string or '' */
  var V = {
    name: function () {
      var v = oneLine(el.name.value);
      if (!v) return 'Please enter your full name.';
      if (v.length > 80) return 'Please keep your name within 80 characters.';
      if (!HAS_LETTER.test(v)) return 'Please enter a valid name.';
      return '';
    },
    phone: function () {
      var raw = String(el.phone.value || '').trim();
      if (!raw) return 'Please enter your mobile number.';
      if (/[^\d\s\-+().]/.test(raw)) return 'Please use digits only, for example 9876543210.';
      var n = normalisePhone(raw);
      if (!/^\d{10}$/.test(n)) return 'Please enter a 10-digit mobile number.';
      if (!/^[6-9]/.test(n)) return 'Indian mobile numbers start with 6, 7, 8 or 9.';
      return '';
    },
    email: function () {
      var v = clean(el.email.value);
      if (!v) return '';
      if (v.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Please enter a valid email address, or leave it blank.';
      return '';
    },
    category: function () { return checked('category') ? '' : 'Please choose a service so we know how to help.'; },
    date: function () {
      var v = el.date.value;
      if (!v) return 'Please choose your preferred date.';
      var d = parseISO(v);
      if (!d) return 'Please enter a valid date.';
      if (v < todayISO()) return 'That date has passed. Please choose today or a later date.';
      if (d.getFullYear() > new Date().getFullYear() + 5) return 'Please choose a date within the next few years.';
      return '';
    },
    time: function () { return checked('time') ? '' : 'Please choose a time that suits you.'; },
    message: function () { return String(el.message.value || '').length > 500 ? 'Please keep this within 500 characters.' : ''; }
  };
  var ORDER = ['name', 'phone', 'email', 'category', 'date', 'time', 'message'];

  function validateOne(key) { var m = V[key](); setError(key, m); return !m; }
  function firstControl(key) {
    var f = fieldOf(key);
    return f.tagName === 'FIELDSET' ? (f.querySelector('input:checked') || f.querySelector('input')) : f.querySelector('input,textarea,select');
  }

  /* live feedback: validate after first interaction, then as the user fixes it */
  ['name', 'phone', 'email', 'date', 'message'].forEach(function (k) {
    var c = el[k];
    c.addEventListener('blur', function () { touched[k] = true; if (c.value || k === 'name' || k === 'phone' || k === 'date') { if (k === 'phone') normalisePhoneField(); validateOne(k); } });
    c.addEventListener('input', function () { if (touched[k] || fieldOf(k).classList.contains('has-error')) validateOne(k); });
  });
  function normalisePhoneField() { var n = normalisePhone(el.phone.value); if (/^\d{10}$/.test(n)) el.phone.value = n; }

  /* service category -> sub-services */
  function renderSub(cat, preselect) {
    var list = SERVICES[cat] || [];
    el.sub.innerHTML = '';
    var first = document.createElement('option');
    first.value = ''; first.textContent = 'Not sure yet';
    el.sub.appendChild(first);
    list.forEach(function (s) { var o = document.createElement('option'); o.value = s; o.textContent = s; el.sub.appendChild(o); });
    var want = String(preselect || '').toLowerCase();
    var match = list.filter(function (s) { return s.toLowerCase() === want; })[0];
    el.sub.value = match || '';
    var has = list.length > 0;
    el.subWrap.hidden = !has;
    el.otherNote.hidden = !(cat === 'Other / Not Sure Yet');
    if (has) { el.subWrap.classList.remove('is-in'); void el.subWrap.offsetWidth; el.subWrap.classList.add('is-in'); }
  }
  $$('input[name="category"]', form).forEach(function (r) {
    r.addEventListener('change', function () { renderSub(r.value); setError('category', ''); });
  });
  $$('input[name="time"]', form).forEach(function (r) { r.addEventListener('change', function () { setError('time', ''); }); });

  /* date preview */
  el.date.addEventListener('focus', refreshMin);
  el.date.addEventListener('change', function () { el.preview.textContent = parseISO(el.date.value) ? 'Selected: ' + prettyDate(el.date.value) : ''; });
  el.date.addEventListener('input', function () { el.preview.textContent = parseISO(el.date.value) ? 'Selected: ' + prettyDate(el.date.value) : ''; });

  /* counter */
  function count() { el.counter.textContent = String(el.message.value.length) + ' / 500'; }
  el.message.addEventListener('input', count); count();

  /* preselect from ?service= (safe: matched against a fixed list, never inserted as HTML) */
  (function preselect() {
    var qs; try { qs = new URLSearchParams(location.search); } catch (e) { return; }
    var raw = clean(qs.get('service') || '').slice(0, 60).toLowerCase();
    if (!raw) return;
    var cat = null;
    Object.keys(SERVICES).forEach(function (k) { if (k.toLowerCase() === raw) cat = k; });
    if (!cat && ALIASES.hasOwnProperty(raw)) cat = ALIASES[raw];
    if (!cat) return;
    var radio = $$('input[name="category"]', form).filter(function (r) { return r.value === cat; })[0];
    if (!radio) return;
    radio.checked = true;
    var sub = clean(qs.get('sub') || '').slice(0, 60);
    renderSub(cat, sub);
  })();

  /* ---------- message ---------- */
  function collect() {
    var phone = normalisePhone(el.phone.value);
    var email = clean(el.email.value);
    var extra = clean(el.message.value).replace(/\n{3,}/g, '\n\n');
    return {
      name: oneLine(el.name.value),
      phone: '+91 ' + phone,
      email: email || 'Not provided',
      category: checked('category'),
      sub: el.sub.value || 'To be confirmed with the salon',
      date: prettyDate(el.date.value),
      time: checked('time'),
      extra: extra || 'None'
    };
  }
  function buildMessage(d) {
    return [
      'Hello Glamporium! I would like to request an appointment.',
      '',
      'CUSTOMER DETAILS',
      '',
      'Name: ' + d.name,
      'Mobile: ' + d.phone,
      'Email: ' + d.email,
      '',
      'APPOINTMENT DETAILS',
      '',
      'Service Category: ' + d.category,
      'Specific Service: ' + d.sub,
      'Preferred Date: ' + d.date,
      'Preferred Time: ' + d.time,
      '',
      'Additional Information: ' + d.extra,
      '',
      'Please let me know whether my preferred date and time are available.',
      '',
      'Thank you!'
    ].join('\n');
  }
  function waUrl(msg) { return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(msg); }

  /* ---------- submit ---------- */
  function setBusy(on) {
    busy = on;
    el.btn.disabled = on;
    el.btn.setAttribute('aria-busy', on ? 'true' : 'false');
    el.label.textContent = on ? 'OPENING WHATSAPP…' : BTN_TEXT;
  }
  function showSummary(n) {
    el.summary.textContent = n === 1 ? 'Please check the highlighted field to continue.' : 'Please check the ' + n + ' highlighted fields to continue.';
    el.summary.hidden = false;
  }
  function node(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }

  function showStatus(opened, url, msg) {
    var s = el.status; s.innerHTML = '';
    var NOTICE = 'Your appointment request is not confirmed yet. Our team will check availability and contact you through WhatsApp.';
    if (opened) {
      s.appendChild(node('h3', '', 'Almost there. Press Send in WhatsApp.'));
      s.appendChild(node('p', '', 'We have prepared your request in WhatsApp. It is only delivered to our team once you press Send there.'));
      s.appendChild(node('p', 'status-strong', NOTICE));
      var p = node('p'); p.appendChild(document.createTextNode('WhatsApp did not open? '));
      var a = node('a', 'status-link', 'Open WhatsApp again ↗'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.appendChild(a);
      s.appendChild(p);
    } else {
      s.appendChild(node('h3', '', 'We could not open WhatsApp automatically.'));
      s.appendChild(node('p', '', 'Your browser blocked the new window. Your details are safe in the form. Use the button below, or send the message to ' + WA_DISPLAY + ' yourself.'));
      s.appendChild(node('p', 'status-strong', NOTICE));
      var row = node('div', 'status-actions');
      var open = node('a', 'button button-gold', 'Open WhatsApp ↗'); open.href = url; open.target = '_blank'; open.rel = 'noopener noreferrer'; row.appendChild(open);
      var copy = node('button', 'link-btn', 'Copy my message'); copy.type = 'button'; row.appendChild(copy);
      s.appendChild(row);
      var ta = node('textarea'); ta.readOnly = true; ta.value = msg; ta.setAttribute('aria-label', 'Your appointment request message'); ta.hidden = true; s.appendChild(ta);
      copy.addEventListener('click', function () {
        function reveal() { ta.hidden = false; ta.focus(); ta.select(); }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(msg).then(function () { copy.textContent = 'Message copied'; }, reveal);
        } else reveal();
      });
    }
    s.hidden = false;
    s.focus({ preventScroll: true });
    s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    refreshMin();
    el.status.hidden = true;

    var bad = [];
    ORDER.forEach(function (k) { if (!validateOne(k)) bad.push(k); });
    if (bad.length) {
      showSummary(bad.length);
      var c = firstControl(bad[0]);
      if (c) { c.focus({ preventScroll: true }); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      return;
    }
    el.summary.hidden = true;

    var data = collect(), msg = buildMessage(data), url = waUrl(msg);
    if (url.length > MAX_URL) {
      setError('message', 'Your note is too long to send on WhatsApp. Please shorten it a little.');
      showSummary(1); el.message.focus(); return;
    }

    setBusy(true);
    var w = null;
    // Not passing 'noopener' here: it makes window.open return null even on success,
    // so blocked popups could not be detected. The opener is cut on the next line instead.
    try { w = window.open(url, '_blank'); } catch (err) { w = null; }
    if (w) { try { w.opener = null; } catch (err2) { /* ignore */ } }
    showStatus(!!w, url, msg);
    clearTimeout(busyTimer);
    busyTimer = setTimeout(function () { setBusy(false); }, 2000);
  });

  function release() { if (busy) { clearTimeout(busyTimer); setBusy(false); } }
  form.addEventListener('input', release);
  form.addEventListener('change', release);

  // Any edit after a submission hides the old status so it never describes stale details.
  form.addEventListener('input', function (e) { if (!el.status.hidden && e.target.closest('.field')) el.status.hidden = true; });
  form.addEventListener('change', function (e) { if (!el.status.hidden && e.target.closest('.field')) el.status.hidden = true; });
})();
