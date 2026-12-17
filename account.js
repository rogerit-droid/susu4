window.__accountReady = (async () => {
  const box = document.createElement('details');
  box.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:999;max-width:300px;max-height:80vh;overflow:auto;padding:10px 14px;border-radius:12px;background:#17151f;color:#fff;border:1px solid #555;font-size:14px';
  box.innerHTML = '<summary>👤 Tài khoản</summary><div></div>';
  document.body.append(box);
  const view = box.lastChild;
  const el = (tag, props) => { const n = Object.assign(document.createElement(tag), props); n.style.cssText = 'display:block;margin:6px 0;max-width:100%';
    if (/^(input|select|button)$/.test(tag)) n.style.cssText += ';box-sizing:border-box;width:100%;padding:8px 10px;border-radius:8px;border:1px solid #777;background:' + (tag === 'button' ? '#3a3550' : '#fff') + ';color:' + (tag === 'button' ? '#fff' : '#111') + (tag === 'button' ? ';cursor:pointer' : ''); view.append(n); return n; };
  const say = text => el('p', { textContent: text });
  const nativeFetch = window.fetch.bind(window);
  const { config } = await (await nativeFetch('/api/account')).json().catch(() => ({}));
  if (!config?.url || !window.supabase) return say('Chức năng tài khoản chưa được cấu hình.');
  const sb = window.supabase.createClient(config.url, config.anonKey);
  let tier = 'free';
  // Gắn token và lựa chọn model vào các lệnh gọi API sẵn có của app.
  window.fetch = async (url, opts = {}) => {
    if (typeof url === 'string' && /^\/api\/(account|music|video|jobs)/.test(url)) {
      const { data } = await sb.auth.getSession();
      if (data.session) opts = { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${data.session.access_token}` } };
      if (url === '/api/music/generate') opts.body = JSON.stringify({ ...JSON.parse(opts.body), tier });
    }
    return nativeFetch(url, opts);
  };
  async function render(recovery) {
    view.replaceChildren();
    const { data } = await sb.auth.getSession();
    if (recovery) {
      const pw = el('input', { type: 'password', placeholder: 'Mật khẩu mới' });
      el('button', { textContent: 'Lưu mật khẩu', onclick: async () => { const { error } = await sb.auth.updateUser({ password: pw.value }); error ? say(error.message) : render(); } });
      box.open = true; return;
    }
    if (!data.session) {
      tier = 'free';
      const email = el('input', { type: 'email', placeholder: 'Email' });
      const pw = el('input', { type: 'password', placeholder: 'Mật khẩu' });
      const msg = el('p', {});
      // need: các ô bắt buộc phải điền trước khi gửi yêu cầu.
      const act = (label, fn, ok, need = []) => el('button', { textContent: label, onclick: async () => {
        view.append(msg);
        if (need.some(i => !i.value.trim())) { msg.textContent = need.length > 1 ? 'Hãy nhập email và mật khẩu.' : 'Hãy nhập email.'; return; }
        msg.textContent = 'Đang xử lý...';
        const { error } = await fn();
        msg.textContent = error ? error.message : ok;
      } });
      const cred = () => ({ email: email.value, password: pw.value });
      act('Đăng nhập với Google', () => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } }), 'Đang chuyển tới Google...');
      act('Đăng nhập', () => sb.auth.signInWithPassword(cred()), '', [email, pw]);
      act('Đăng ký', () => sb.auth.signUp({ ...cred(), options: { emailRedirectTo: location.origin } }), 'Hãy kiểm tra email để xác nhận.', [email, pw]);
      act('Quên mật khẩu', () => sb.auth.resetPasswordForEmail(email.value, { redirectTo: location.origin }), 'Đã gửi email khôi phục.', [email]);
      return;
    }
    const accountResponse = await window.fetch('/api/account');
    const me = await accountResponse.json().catch(() => ({}));
    if (!accountResponse.ok) {
      const reference = me.requestId ? ` (Mã hỗ trợ: ${me.requestId})` : '';
      return say((me.error || 'Không tải được tài khoản.') + reference);
    }
    if (!me.plan) return say(me.error || 'Không tải được tài khoản.');
    say(me.email);
    say({ free: 'Gói Free', trial: 'Dùng thử Premium', premium: 'Premium' }[me.plan.tier] + (me.plan.until ? ` đến ${new Date(me.plan.until).toLocaleDateString('vi-VN')}` : ''));
    const sel = el('select', {});
    sel.append(new Option('ACE-Step Turbo (Free)', 'free'));
    if (me.plan.tier !== 'free') sel.append(new Option('Model Premium', 'premium'));
    else tier = 'free';
    sel.value = tier; sel.onchange = () => { tier = sel.value; };
    say(`Số dư Credits: ${Number(me.wallet || 0).toLocaleString('vi-VN')}`);
    (me.plans || []).forEach(p => el('button', { textContent: `${p.name}: ${p.amount.toLocaleString('vi-VN')}đ · ${p.credits.toLocaleString('vi-VN')} Credits / 30 ngày`, onclick: async () => {
      const o = await (await window.fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planCode: p.code }) })).json();
      if (o.error) return say(o.error);
      el('img', { src: o.qr, alt: 'QR thanh toán', width: 260 });
      say(`Gói: ${o.plan} · ${o.amount.toLocaleString('vi-VN')}đ · ${o.credits.toLocaleString('vi-VN')} Credits`);
      say(`Nội dung chuyển khoản: ${o.code}`);
      el('button', { textContent: 'Tôi đã chuyển, kiểm tra lại', onclick: () => render() });
    } }));
    me.orders.forEach(o => say(`${new Date(o.created_at).toLocaleDateString('vi-VN')} · ${o.plan_code || 'Premium'} · ${o.amount.toLocaleString('vi-VN')}đ · ${Number(o.credits || 0).toLocaleString('vi-VN')} Credits · ${o.code}`));
    el('button', { textContent: 'Đăng xuất', onclick: () => sb.auth.signOut() });
  }
  sb.auth.onAuthStateChange(event => setTimeout(() => event !== 'TOKEN_REFRESHED' && render(event === 'PASSWORD_RECOVERY')));
})();
