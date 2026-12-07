/* ===== إضافات لوحة التحكم =====
   1) نسخة احتياطية واسترجاع المنتجات
   2) معاينة كزبون
   3) تغيير الرقم السري من جوه اللوحة
   كلها جوه اللوحة بس، ومش بتغيّر شكل الموقع للزبون. */
(function () {
  'use strict';

  try {
    var admin = document.getElementById('admin');
    var adminContent = document.getElementById('adminContent');
    var topRow = document.querySelector('.admin-top > div');
    var modeBtn = document.getElementById('modeBtn');
    if (!admin || !adminContent || !topRow || typeof api !== 'function') return;

    /* ---------- ستايل ---------- */
    var css = document.createElement('style');
    css.textContent = [
      '.extras-row{display:flex;gap:8px;flex-wrap:wrap}',
      '.xbtn{background:rgba(20,160,95,.14);border:1px solid rgba(46,213,115,.45);color:#9BE7C0;border-radius:11px;padding:11px 12px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;transition:background .2s}',
      '.xbtn:hover{background:rgba(20,160,95,.26)}',
      '.xbtn[disabled]{opacity:.55;cursor:default}',
      '.xbtn.warn{background:#B3261E;border:1px solid #B3261E;color:#fff}',
      '.xbtn.warn:hover{background:#98200F}',
      '.xconfirm{display:none;gap:8px;flex-wrap:wrap;margin-top:10px}',
      '.xconfirm.on{display:flex}',
      '.xline{margin:10px 0 0;font-size:11.5px;line-height:1.7;color:rgba(232,241,236,.62)}',
      '.xline.on{color:#9BE7C0}',
      '.preview-bar{position:fixed;inset-inline:10px;bottom:10px;z-index:9997;display:none;align-items:center;justify-content:space-between;gap:10px;background:#0B1F17;border:1px solid rgba(46,213,115,.5);border-radius:14px;padding:9px 12px;color:#E8F1EC;font-size:12px;font-weight:700;box-shadow:0 18px 40px -18px rgba(0,0,0,.85)}',
      '.preview-bar.on{display:flex}',
      '.preview-bar button{background:#16B36A;color:#fff;border:0;border-radius:10px;padding:9px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;white-space:nowrap}',
      'body.preview-mode #admin{display:none!important}',
      'body.preview-mode .admin-actions{display:none!important}',
      'body.preview-mode .product.is-hidden{display:none!important}'
    ].join('\n');
    document.head.appendChild(css);

    /* ---------- زرار المعاينة في الشريط العلوي ---------- */
    var previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = 'toggle';
    previewBtn.id = 'previewBtn';
    previewBtn.textContent = '👁 معاينة كزبون';
    topRow.insertBefore(previewBtn, modeBtn || null);

    /* ---------- شريط المعاينة ---------- */
    var bar = document.createElement('div');
    bar.className = 'preview-bar';
    bar.id = 'previewBar';
    bar.innerHTML = '<span>👁 دي الصفحة زي ما الزبون بيشوفها</span><button type="button" id="exitPreview">رجوع للوحة</button>';
    document.body.appendChild(bar);

    /* ---------- بانل النسخة الاحتياطية ---------- */
    var backupPanel = document.createElement('div');
    backupPanel.className = 'panel';
    backupPanel.innerHTML =
      '<h3><span>🗄</span> <b>نسخة احتياطية</b></h3>' +
      '<div class="extras-row">' +
      '<button class="xbtn" type="button" id="backupBtn">⬇ نزّل نسخة من المنتجات</button>' +
      '<button class="xbtn" type="button" id="restoreBtn">⬆ استرجاع من ملف</button>' +
      '</div>' +
      '<input type="file" id="restoreFile" accept="application/json,.json" hidden>' +
      '<p class="xline" id="restoreLine">النسخة بتشمل الأسماء والأسعار والوصف والصور، والمنتجات المخفية كمان. الاسترجاع بيرجّع كل حاجة زي ما كانت.</p>' +
      '<div class="xconfirm" id="restoreConfirm">' +
      '<button class="xbtn warn" type="button" id="restoreGo">✓ استرجع دلوقتي</button>' +
      '<button class="xbtn" type="button" id="restoreCancel">إلغاء</button>' +
      '</div>';
    adminContent.appendChild(backupPanel);

    /* ---------- بانل الرقم السري ---------- */
    var pwPanel = document.createElement('div');
    pwPanel.className = 'panel';
    pwPanel.innerHTML =
      '<h3><span>🔑</span> <b>الرقم السري للوحة</b></h3>' +
      '<form id="pwForm" class="fields">' +
      '<div class="field"><label for="pwCur">الرقم السري الحالي</label>' +
      '<input id="pwCur" type="password" autocomplete="current-password" required></div>' +
      '<div class="field"><label for="pwNew">الرقم السري الجديد</label>' +
      '<input id="pwNew" type="password" autocomplete="new-password" minlength="6" maxlength="100" required></div>' +
      '<div class="field"><label for="pwNew2">تأكيد الرقم الجديد</label>' +
      '<input id="pwNew2" type="password" autocomplete="new-password" minlength="6" maxlength="100" required></div>' +
      '<button class="primary" type="submit" id="pwSave">✓ حفظ الرقم السري الجديد</button>' +
      '</form>' +
      '<p class="xline">6 حروف أو أرقام على الأقل. أي جهاز تاني داخل باللوحة هيتسجّل خروجه بعد التغيير.</p>';
    adminContent.appendChild(pwPanel);

    var $ = function (id) { return document.getElementById(id); };

    /* ================= 1) النسخة الاحتياطية ================= */
    function stamp() {
      var d = new Date();
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
    }

    $('backupBtn').addEventListener('click', function () {
      try {
        var file = {
          type: 'nile-sport-backup',
          version: 1,
          exportedAt: new Date().toISOString(),
          phone: typeof phone !== 'undefined' ? phone : '',
          products: Array.isArray(products) ? products : []
        };
        var text = JSON.stringify(file, null, 2);
        var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        var a = document.createElement('a');
        a.href = url;
        a.download = 'nile-sport-backup-' + stamp() + '.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        showToast('تم تنزيل نسخة فيها ' + file.products.length + ' منتج. احتفظ بالملف');
      } catch (err) {
        showToast('تعذر تنزيل النسخة', { error: true });
      }
    });

    var pendingRestore = null;

    function clearRestore() {
      pendingRestore = null;
      $('restoreFile').value = '';
      $('restoreConfirm').classList.remove('on');
      $('restoreLine').classList.remove('on');
      $('restoreLine').textContent = 'النسخة بتشمل الأسماء والأسعار والوصف والصور، والمنتجات المخفية كمان. الاسترجاع بيرجّع كل حاجة زي ما كانت.';
    }

    $('restoreBtn').addEventListener('click', function () { $('restoreFile').click(); });
    $('restoreCancel').addEventListener('click', function () { clearRestore(); });

    $('restoreFile').addEventListener('change', function () {
      var input = $('restoreFile');
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(String(reader.result || ''));
          var list = Array.isArray(data) ? data : (data && Array.isArray(data.products) ? data.products : null);
          if (!list) throw new Error('الملف ده مش نسخة من نايل سبورت');
          var clean = [];
          for (var i = 0; i < list.length; i++) {
            var p = list[i] || {};
            var name = String(p.name || '').replace(/\s+/g, ' ').trim().slice(0, 70);
            var price = Number(p.price);
            if (!name || !isFinite(price) || price < 0) throw new Error('فيه منتج في الملف ناقصه اسم أو سعر');
            clean.push({
              id: p.id ? String(p.id) : '',
              name: name,
              price: String(price),
              desc: String(p.desc || '').replace(/\s+/g, ' ').trim().slice(0, 200),
              image: (typeof p.image === 'string' && /^https:\/\//.test(p.image)) ? p.image : '',
              hidden: !!p.hidden
            });
          }
          pendingRestore = clean;
          $('restoreLine').textContent = 'الملف فيه ' + clean.length + ' منتج. الاسترجاع هيمسح المنتجات الحالية (' + (products || []).length + ') ويحط مكانها اللي في الملف.';
          $('restoreLine').classList.add('on');
          $('restoreConfirm').classList.add('on');
        } catch (err) {
          pendingRestore = null;
          $('restoreConfirm').classList.remove('on');
          showToast(err.message || 'الملف غير صالح', { error: true });
        }
        input.value = '';
      };
      reader.onerror = function () {
        showToast('تعذر قراءة الملف', { error: true });
        input.value = '';
      };
      reader.readAsText(file);
    });

    $('restoreGo').addEventListener('click', async function () {
      if (!pendingRestore) return;
      var btn = $('restoreGo');
      var count = pendingRestore.length;
      btn.disabled = true;
      btn.textContent = 'جاري الاسترجاع...';
      try {
        var r = await api('restoreAll', { products: pendingRestore });
        products = r.data.products;
        render();
        clearRestore();
        showToast('تم استرجاع ' + count + ' منتج من الملف');
      } catch (err) {
        showToast(err.message || 'تعذر الاسترجاع', { error: true });
      } finally {
        btn.disabled = false;
        btn.textContent = '✓ استرجع دلوقتي';
      }
    });

    /* ================= 2) معاينة كزبون ================= */
    function inPreview() { return document.body.classList.contains('preview-mode'); }

    function enterPreview() {
      if (typeof adminMode !== 'undefined' && !adminMode) {
        showToast('سجّل الدخول الأول', { error: true });
        return;
      }
      document.body.classList.add('preview-mode');
      document.body.classList.remove('admin-mode');
      bar.classList.add('on');
      previewBtn.textContent = '👁 إنت في المعاينة';
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
    }

    function exitPreview() {
      document.body.classList.remove('preview-mode');
      if (typeof adminMode !== 'undefined' && adminMode) document.body.classList.add('admin-mode');
      bar.classList.remove('on');
      previewBtn.textContent = '👁 معاينة كزبون';
      try { admin.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }

    previewBtn.addEventListener('click', function () {
      if (inPreview()) exitPreview(); else enterPreview();
    });
    $('exitPreview').addEventListener('click', exitPreview);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && inPreview()) exitPreview();
    });

    /* ================= 3) تغيير الرقم السري ================= */
    $('pwForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var cur = $('pwCur').value;
      var next = $('pwNew').value;
      var again = $('pwNew2').value;
      if (next.length < 6) { showToast('الرقم السري الجديد 6 حروف على الأقل', { error: true }); return; }
      if (next !== again) { showToast('الجديد والتأكيد مش زي بعض', { error: true }); return; }
      var btn = $('pwSave');
      btn.disabled = true;
      btn.textContent = 'جاري الحفظ...';
      try {
        var r = await api('changePassword', { current: cur, next: next });
        if (r && r.token) {
          token = r.token;
          try { sessionStorage.setItem('nileToken', token); } catch (err) {}
        }
        $('pwForm').reset();
        showToast('تم تغيير الرقم السري. استخدم الجديد المرة الجاية');
      } catch (err) {
        showToast(err.message || 'تعذر تغيير الرقم السري', { error: true });
      } finally {
        btn.disabled = false;
        btn.textContent = '✓ حفظ الرقم السري الجديد';
      }
    });

    /* لو خرج من اللوحة وهو في المعاينة، نرجّع الوضع العادي */
    if (modeBtn) {
      modeBtn.addEventListener('click', function () {
        if (inPreview()) exitPreview();
      });
    }
  } catch (err) {
    /* أي مشكلة هنا متوقفش الموقع */
    if (window.console && console.warn) console.warn('admin extras', err);
  }
})();
