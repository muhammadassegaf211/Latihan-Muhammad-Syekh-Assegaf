/* ==========================================================
   TERRA: skrip halaman masuk dan daftar (login.html, register.html)
   Semua hanya simulasi. Tidak ada permintaan jaringan, dan tidak
   ada kata sandi yang ditulis ke localStorage, sessionStorage, atau cookie.
   ========================================================== */
const $ = (selector) => document.querySelector(selector);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Menandai kolom bermasalah dan membaca ulang pesannya untuk pembaca layar
function setError(fieldId, message) {
  const field = $("#" + fieldId), input = field.querySelector("input"), error = field.querySelector(".field-error");
  field.classList.toggle("invalid", !!message);
  input.setAttribute("aria-invalid", message ? "true" : "false");
  error.textContent = message || "";
  return !message;
}

// Tampilkan atau sembunyikan kata sandi
const reveal = $("#reveal");
if (reveal) {
  reveal.addEventListener("click", () => {
    const input = $("#password"), show = input.type === "password";
    input.type = show ? "text" : "password";
    reveal.textContent = show ? "Sembunyikan" : "Tampilkan";
    reveal.setAttribute("aria-pressed", String(show));
  });
}

const status = $("#form-status");
const say = (text, ok = false) => { status.textContent = text; status.classList.toggle("ok", ok); };

/* ----- Masuk ----- */
const loginForm = $("#login-form");
if (loginForm) {
  // Pesan setelah mendaftar (dibaca dari alamat halaman, tanpa penyimpanan apa pun)
  if (new URLSearchParams(location.search).get("daftar") === "1") $("#register-banner").hidden = false;

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const okEmail = setError("f-email", emailPattern.test($("#email").value.trim()) ? "" : "Masukkan alamat email yang valid.");
    const okPass = setError("f-pass", $("#password").value ? "" : "Kata sandi tidak boleh kosong.");
    if (!okEmail || !okPass) { say("Periksa kembali isian di bawah."); (okEmail ? $("#password") : $("#email")).focus(); return; }
    say("Mode demo: masuk sebagai pengguna demo…", true);
    $("#password").value = "";                       // tidak disimpan dan tidak dikirim
    setTimeout(() => { location.href = "index.html"; }, 600);
  });
}

/* ----- Daftar ----- */
const registerForm = $("#register-form");
if (registerForm) {
  registerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const password = $("#password").value;
    const results = [
      setError("f-name", $("#name").value.trim().length >= 2 ? "" : "Isi nama lengkap (minimal 2 huruf)."),
      setError("f-email", emailPattern.test($("#email").value.trim()) ? "" : "Masukkan alamat email yang valid."),
      setError("f-pass", password.length >= 8 ? "" : "Kata sandi minimal 8 karakter."),
      setError("f-confirm", $("#confirm").value === password && password ? "" : "Kata sandi tidak sama.")
    ];
    if (results.includes(false)) { say("Periksa kembali isian yang ditandai."); registerForm.querySelector(".invalid input").focus(); return; }
    say("Mode demo: tidak ada akun yang dibuat. Mengarahkan ke halaman masuk…", true);
    $("#password").value = ""; $("#confirm").value = "";
    setTimeout(() => { location.href = "login.html?daftar=1"; }, 900);
  });
}
