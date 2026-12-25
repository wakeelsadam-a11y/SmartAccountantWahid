  const CUR_NAMES = { SAR: 'الريال السعودي (SAR)', YER: 'الريال اليمني (YER)', USD: 'الدولار الأمريكي (USD)' };
  let state = JSON.parse(localStorage.getItem('smart_acc_wahid_v1') || 'null') || {
    currency: 'SAR',
    hindiNums: false,
    theme: 'royal',
    lockedDays: [],
    notes: '',
    txs: [
      { id: 1, date: new Date().toISOString().slice(0,10), currency: 'SAR', type: 'in', cat: 'وارد/مبيعات', desc: 'رصيد افتتاحي', amount: 2538, ref: 'OP-001', partial: false }
    ]
  };
  let lastDeleted = null;

  function saveState() {
    localStorage.setItem('smart_acc_wahid_v1', JSON.stringify(state));
  }

  function fmt(num) {
    let n = Number(num || 0);
    let s = Number.isInteger(n) ? n.toString() : n.toFixed(2).replace(/\.?0+$/, '');
    if (state.hindiNums) {
      const map = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
      s = s.replace(/\d/g, d => map[d]);
    }
    return s;
  }

  function showToast(msg, canUndo = false) {
    document.getElementById('toastMsg').textContent = msg;
    document.getElementById('undoBtn').classList.toggle('hidden', !canUndo);
    const t = document.getElementById('toast');
    t.classList.remove('hidden');
    clearTimeout(window._tTimer);
    window._tTimer = setTimeout(() => t.classList.add('hidden'), 4000);
  }

  function unlockApp() {
    const val = document.getElementById('pinInput').value;
    if (val === (state.pin || '1234')) {
      document.getElementById('pinScreen').classList.add('hidden');
      document.getElementById('appContainer').classList.remove('hidden');
      renderAll();
    } else {
      document.getElementById('pinError').classList.remove('hidden');
    }
  }

  function toggleMenu() {
    document.getElementById('moreMenu').classList.toggle('hidden');
  }

  function toggleNumerals() {
    state.hindiNums = !state.hindiNums;
    document.getElementById('numBtn').textContent = state.hindiNums ? '123' : '١٢٣';
    saveState(); renderAll();
  }

  function cycleTheme() {
    const order = ['royal', 'dark', 'light'];
    state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
    document.body.className = 'p-3 sm:p-5 ' + (state.theme === 'dark' ? 'theme-dark' : state.theme === 'light' ? 'theme-light' : '');
    saveState();
  }

  function switchCurrency(cur) {
    state.currency = cur;
    saveState(); renderAll();
  }

  function calcBalances() {
    const res = { SAR: {in:0,out:0}, YER: {in:0,out:0}, USD: {in:0,out:0} };
    state.txs.forEach(t => {
      if (!res[t.currency]) return;
      if (t.type === 'in') res[t.currency].in += Number(t.amount);
      else res[t.currency].out += Number(t.amount);
    });
    return res;
  }

  function renderAll() {
    const b = calcBalances();
    ['SAR','YER','USD'].forEach(c => {
      const net = b[c].in - b[c].out;
      document.getElementById('bal-' + c).textContent = fmt(net) + ' ' + c;
      document.getElementById('card-' + c).classList.toggle('border-2', state.currency === c);
      document.getElementById('card-' + c).classList.toggle('border-yellow-400', state.currency === c);
    });
    document.getElementById('activeLedgerTitle').textContent = 'دفتر ' + CUR_NAMES[state.currency];
    const curB = b[state.currency];
    document.getElementById('sumIn').textContent = fmt(curB.in);
    document.getElementById('sumOut').textContent = fmt(curB.out);
    document.getElementById('sumNet').textContent = fmt(curB.in - curB.out);
    document.getElementById('sumCount').textContent = fmt(state.txs.filter(t => t.currency === state.currency).length);
    renderTable();
  }

  function renderTable() {
    const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
    const cat = document.getElementById('filterCat').value;
    const rows = state.txs.filter(t => {
      if (t.currency !== state.currency) return false;
      if (cat !== 'all' && t.cat !== cat) return false;
      if (q && !(t.desc.toLowerCase().includes(q) || (t.ref||'').toLowerCase().includes(q))) return false;
      return true;
    }).sort((a,b) => b.id - a.id);

    const tbody = document.getElementById('txTableBody');
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-400">لا توجد عمليات مسجلة في هذا الدفتر</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map(t => {
      const locked = state.lockedDays.includes(t.date);
      return `<tr>
        <td class="p-2.5 whitespace-nowrap">${t.date} ${locked ? '🔒' : ''}</td>
        <td class="p-2.5"><div class="font-semibold">${t.desc} ${t.partial ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-600/40 text-amber-300">جزئي</span>' : ''}</div><div class="text-[10px] text-slate-400">${t.cat}${t.ref ? ' • ' + t.ref : ''}</div></td>
        <td class="p-2.5">${t.type === 'in' ? '<span class="text-emerald-400">وارد</span>' : '<span class="text-rose-400">خرج</span>'}</td>
        <td class="p-2.5 font-bold whitespace-nowrap ${t.type === 'in' ? 'text-emerald-400' : 'text-rose-400'}">${fmt(t.amount)} ${t.currency}</td>
        <td class="p-2.5 no-print whitespace-nowrap space-x-1 space-x-reverse">
          ${t.img ? `<button onclick="viewImg(${t.id})" class="px-1.5 py-0.5 rounded bg-sky-800 text-[10px]">صورة</button>` : ''}
          <button onclick="showReceipt(${t.id})" class="px-1.5 py-0.5 rounded bg-yellow-600/80 text-black text-[10px]">سند</button>
          ${!locked ? `<button onclick="deleteTx(${t.id})" class="px-1.5 py-0.5 rounded bg-rose-800 text-[10px]">حذف</button>` : ''}
        </td>
      </tr>`;
    }).join('');
  }

  function openEntryModal() {
    document.getElementById('modalCur').textContent = state.currency;
    document.getElementById('txDate').value = new Date().toISOString().slice(0,10);
    document.getElementById('entryModal').classList.remove('hidden');
  }
  function closeModal(id) { document.getElementById(id).classList.add('hidden'); }
  function applyTemplate(desc, cat, type) {
    document.getElementById('txDesc').value = desc;
    document.getElementById('txCat').value = cat;
    document.getElementById('txType').value = type;
  }

  function compressImage(file, cb) {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const max = 800;
        let w = img.width, h = img.height;
        if (w > max) { h = h * (max / w); w = max; }
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        cb(canvas.toDataURL('image/jpeg', 0.65));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function saveTransaction() {
    let amt = parseFloat(document.getElementById('txAmount').value);
    const tax = parseFloat(document.getElementById('txTax').value || 0);
    const desc = document.getElementById('txDesc').value.trim();
    const date = document.getElementById('txDate').value || new Date().toISOString().slice(0,10);
    if (!amt || !desc) return showToast('أدخل المبلغ والبيان');
    if (state.lockedDays.includes(date)) return showToast('هذا اليوم مُقفل ولا يمكن التعديل عليه');
    if (tax > 0) amt = amt + (amt * tax / 100);

    const finalize = (imgData) => {
      state.txs.push({
        id: Date.now(), date, currency: state.currency,
        type: document.getElementById('txType').value,
        cat: document.getElementById('txCat').value,
        desc, amount: amt,
        ref: document.getElementById('txRef').value.trim(),
        partial: document.getElementById('txPartial').checked,
        img: imgData || null
      });
      saveState(); renderAll(); closeModal('entryModal');
      document.getElementById('txAmount').value = '';
      document.getElementById('txDesc').value = '';
      document.getElementById('txRef').value = '';
      document.getElementById('txTax').value = '';
      document.getElementById('txImg').value = '';
      showToast('تم حفظ العملية بنجاح');
    };

    const file = document.getElementById('txImg').files[0];
    if (file) compressImage(file, finalize); else finalize(null);
  }

  function deleteTx(id) {
    const idx = state.txs.findIndex(t => t.id === id);
    if (idx === -1) return;
    lastDeleted = state.txs[idx];
    state.txs.splice(idx, 1);
    saveState(); renderAll();
    showToast('تم حذف العملية', true);
  }
  function undoDelete() {
    if (!lastDeleted) return;
    state.txs.push(lastDeleted);
    lastDeleted = null;
    saveState(); renderAll();
    showToast('تم التراجع عن الحذف');
  }

  function viewImg(id) {
    const t = state.txs.find(x => x.id === id);
    if (!t || !t.img) return;
    document.getElementById('infoModalTitle').textContent = 'صورة الفاتورة';
    document.getElementById('infoModalBody').innerHTML = `<img src="${t.img}" class="w-full rounded-xl" />`;
    document.getElementById('infoModal').classList.remove('hidden');
  }

  function showReceipt(id) {
    const t = state.txs.find(x => x.id === id);
    if (!t) return;
    const title = t.type === 'in' ? 'سند قبض رسمي' : 'سند صرف رسمي';
    const waText = encodeURIComponent(`${title}%0Aالتاريخ: ${t.date}%0Aالبيان: ${t.desc}%0Aالمبلغ: ${t.amount} ${t.currency}%0Aالمرجع: ${t.ref || '-'}`);
    document.getElementById('infoModalTitle').textContent = title;
    document.getElementById('infoModalBody').innerHTML = `
      <div class="border border-yellow-500/50 rounded-xl p-3 space-y-1.5 text-xs">
        <div class="font-bold text-yellow-400 text-sm text-center">المحاسب الذكي - وحيد العليمي</div>
        <div>التاريخ: ${t.date}</div>
        <div>البيان: ${t.desc}</div>
        <div>التصنيف: ${t.cat}</div>
        <div class="font-bold text-base">المبلغ: ${fmt(t.amount)} ${t.currency}</div>
        <div>المرجع: ${t.ref || '—'}</div>
      </div>
      <div class="flex gap-2 mt-3">
        <button onclick="window.print()" class="flex-1 btn-gold py-2 rounded-lg text-xs">طباعة السند</button>
        <a href="https://wa.me/?text=${waText}" target="_blank" class="flex-1 bg-emerald-700 text-white text-center py-2 rounded-lg text-xs">مشاركة واتساب</a>
      </div>`;
    document.getElementById('infoModal').classList.remove('hidden');
  }

  function openExchangeModal() { document.getElementById('exchangeModal').classList.remove('hidden'); }
  function doExchange() {
    const from = document.getElementById('exFrom').value;
    const to = document.getElementById('exTo').value;
    const amt = parseFloat(document.getElementById('exAmount').value);
    const rate = parseFloat(document.getElementById('exRate').value);
    if (from === to || !amt || !rate) return showToast('تأكد من البيانات');
    const date = new Date().toISOString().slice(0,10);
    const id = Date.now();
    state.txs.push({ id, date, currency: from, type: 'out', cat: 'صرف عملات', desc: `تحويل إلى ${to} (سعر ${rate})`, amount: amt, ref: 'EX-'+id });
    state.txs.push({ id: id+1, date, currency: to, type: 'in', cat: 'صرف عملات', desc: `تحويل من ${from} (سعر ${rate})`, amount: amt*rate, ref: 'EX-'+id });
    saveState(); renderAll(); closeModal('exchangeModal');
    showToast('تم تنفيذ التحويل بقيد مزدوج');
  }

  function openStatsModal() {
    const b = calcBalances()[state.currency];
    document.getElementById('infoModalTitle').textContent = 'إحصائيات دفتر ' + state.currency;
    document.getElementById('infoModalBody').innerHTML = `<canvas id="statChart" height="220"></canvas>`;
    document.getElementById('infoModal').classList.remove('hidden');
    setTimeout(() => {
      new Chart(document.getElementById('statChart'), {
        type: 'bar',
        data: { labels: ['الوارد', 'الخرج', 'الصافي'], datasets: [{ label: state.currency, data: [b.in, b.out, b.in - b.out], backgroundColor: ['#10b981', '#f43f5e', '#d4af37'] }] },
        options: { responsive: true, plugins: { legend: { display: false } } }
      });
    }, 100);
  }

  function openZakatModal() {
    const b = calcBalances()[state.currency];
    const net = Math.max(0, b.in - b.out);
    document.getElementById('infoModalTitle').textContent = 'حاسبة الزكاة (2.5%)';
    document.getElementById('infoModalBody').innerHTML = `
      <p>صافي رصيد دفتر <b>${state.currency}</b>: ${fmt(net)}</p>
      <p class="mt-2 text-lg font-bold text-yellow-400">مقدار الزكاة التقديري: ${fmt(net * 0.025)} ${state.currency}</p>`;
    document.getElementById('infoModal').classList.remove('hidden');
  }

  function openAgeingModal() {
    const partials = state.txs.filter(t => t.partial);
    document.getElementById('infoModalTitle').textContent = 'تقرير الديون والسداد الجزئي';
    document.getElementById('infoModalBody').innerHTML = partials.length
      ? partials.map(p => `<div class="border-b border-slate-700 py-2 flex justify-between"><span>${p.desc} (${p.date})</span><b class="text-amber-400">${fmt(p.amount)} ${p.currency}</b></div>`).join('')
      : '<p class="text-slate-400">لا توجد ديون أو سدادات جزئية حالياً.</p>';
    document.getElementById('infoModal').classList.remove('hidden');
  }

  function openCashCounter() {
    document.getElementById('infoModalTitle').textContent = 'جرد الصندوق اليومي';
    document.getElementById('infoModalBody').innerHTML = `
      <div class="space-y-2 text-xs">
        <div class="flex justify-between items-center"><span>فئة 1000</span><input id="c1000" type="number" oninput="calcCash()" class="w-24 p-1 bg-slate-900 border border-slate-700 rounded" /></div>
        <div class="flex justify-between items-center"><span>فئة 500</span><input id="c500" type="number" oninput="calcCash()" class="w-24 p-1 bg-slate-900 border border-slate-700 rounded" /></div>
        <div class="flex justify-between items-center"><span>فئة 100</span><input id="c100" type="number" oninput="calcCash()" class="w-24 p-1 bg-slate-900 border border-slate-700 rounded" /></div>
        <div class="pt-2 font-bold text-yellow-400 text-sm" id="cashTotal">الإجمالي: 0</div>
      </div>`;
    document.getElementById('infoModal').classList.remove('hidden');
  }
  function calcCash() {
    const t = (+document.getElementById('c1000').value||0)*1000 + (+document.getElementById('c500').value||0)*500 + (+document.getElementById('c100').value||0)*100;
    document.getElementById('cashTotal').textContent = 'الإجمالي الفعلي: ' + fmt(t);
  }

  function openNotesModal() {
    document.getElementById('infoModalTitle').textContent = 'مفكرة المحاسب اليومية';
    document.getElementById('infoModalBody').innerHTML = `
      <textarea id="noteBox" rows="6" class="w-full p-2 bg-slate-900 border border-slate-700 rounded-lg text-sm">${state.notes || ''}</textarea>
      <button onclick="state.notes=document.getElementById('noteBox').value;saveState();closeModal('infoModal');showToast('تم حفظ الملاحظات')" class="btn-gold w-full py-2 rounded-lg mt-2">حفظ</button>`;
    document.getElementById('infoModal').classList.remove('hidden');
  }

  function toggleDayLock() {
    const today = new Date().toISOString().slice(0,10);
    if (state.lockedDays.includes(today)) {
      state.lockedDays = state.lockedDays.filter(d => d !== today);
      showToast('تم فتح اليوم ' + today);
    } else {
      state.lockedDays.push(today);
      showToast('تم إقفال اليوم ' + today);
    }
    saveState(); renderAll();
  }

  function startVoiceInput() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return showToast('الإدخال الصوتي غير مدعوم هنا');
    const r = new SR(); r.lang = 'ar-YE';
    r.onresult = e => { document.getElementById('txDesc').value = e.results[0][0].transcript; };
    r.start();
  }

  function exportXLSX() {
    const wb = XLSX.utils.book_new();
    ['SAR','YER','USD'].forEach(c => {
      const data = state.txs.filter(t => t.currency === c).map(t => ({ التاريخ: t.date, البيان: t.desc, التصنيف: t.cat, النوع: t.type==='in'?'وارد':'خرج', المبلغ: t.amount, المرجع: t.ref||'' }));
      const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ ملاحظة: 'لا توجد بيانات' }]);
      XLSX.utils.book_append_sheet(wb, ws, c);
    });
    XLSX.writeFile(wb, 'SmartAccountant_Wahid.xlsx');
  }

  function exportCSV() {
    let csv = '\uFEFFالتاريخ,العملة,التصنيف,البيان,النوع,المبلغ,المرجع\n';

    state.txs.forEach(t => {
      csv += `${t.date},${t.currency},${t.cat},"${t.desc}",${t.type},${t.amount},${t.ref || ''}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = 'SmartAccountant_Wahid.csv';
    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function backupJSON() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
    a.download = 'SmartAccountant_Backup.json'; a.click();
  }

  function restoreJSON(ev) {
    const f = ev.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = e => {
      try { state = JSON.parse(e.target.result); saveState(); renderAll(); showToast('تمت الاستعادة بنجاح'); }
      catch { showToast('ملف غير صالح'); }
    };
    r.readAsText(f);
  }
