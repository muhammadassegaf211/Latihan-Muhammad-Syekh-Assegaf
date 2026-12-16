import {client, owner} from '../latihan-12/cloud.js';
import {validate, media} from '../latihan-12/media.js';

const form = document.querySelector('form');
const submit = form.querySelector('button');
const status = document.querySelector('#status');
const tbody = document.querySelector('tbody');
const records = () => client.from('assets');
const bucket = client?.storage.from('mj01-media');
function notify(message, error = false) {
  status.style.color = error ? 'red' : 'green';
  status.textContent = message;
}
function report(error) {
  notify(error instanceof TypeError ? 'Periksa koneksi dan coba lagi.' : error.message, true);
}
async function discard(path) {
  try {
    const {data,error} = await bucket.remove([path]);
    return !error && data?.length === 1;
  } catch { return false; }
}
async function show(row, index) {
  const tr = tbody.insertRow();
  tr.insertCell().textContent = index + 1;
  const preview = tr.insertCell();
  tr.insertCell().textContent = row.title;
  tr.insertCell().textContent = row.file_type.toUpperCase();
  tr.insertCell().textContent = (row.file_size / 1024).toFixed(2) + ' KB';
  const actions = tr.insertCell();
  const del = document.createElement('a');
  del.href = '#hapus';
  del.textContent = 'Hapus';
  del.onclick = async event => {
    event.preventDefault();
    if (del.ariaDisabled === 'true' || !confirm('Hapus aset ini?')) return;
    del.ariaDisabled = 'true';
    try {
      const {error} = await records().delete().eq('id',row.id)
        .eq('owner_id',await owner()).eq('file_name',row.file_name).select('id').single();
      if (error) throw Error('Data gagal dihapus. Muat ulang daftar.');
      const ok = await discard(row.file_name);
      notify(ok ? 'Aset berhasil dihapus.' : 'Data dihapus. File di Storage belum terhapus.', !ok);
      await refresh();
    } catch (e) { report(e); del.ariaDisabled = 'false'; }
  };
  actions.append(del);
  try {
    const {data,error} = await bucket.createSignedUrl(row.file_name,3600);
    if (error) throw error;
    const node = media(row.file_type,data.signedUrl,row.title);
    if (node.tagName === 'AUDIO') node.style.width = '150px';
    preview.append(node);
    const open = document.createElement('a');
    open.href = data.signedUrl;
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    open.textContent = 'Buka File';
    actions.prepend(open,document.createElement('br'));
  } catch { preview.textContent = 'Muat ulang untuk melihat file.'; }
}
async function refresh() {
  const {data,error} = await records().select('*').eq('owner_id',await owner())
    .order('upload_date',{ascending:false});
  if (error) throw Error('Daftar aset gagal dimuat. Periksa konfigurasi database.');
  tbody.replaceChildren();
  if (!data.length) {
    const cell = tbody.insertRow().insertCell();
    cell.colSpan = 6;
    cell.style.textAlign = 'center';
    cell.textContent = 'Belum ada aset yang diunggah.';
  }
  await Promise.all(data.map(show));
}
form.onsubmit = async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const title = form.elements.title.value.trim();
    if (!title) throw Error('Judul wajib diisi.');
    const file = form.elements.media_file.files[0];
    const {ext,mime} = await validate(file,true);
    const uid = await owner();
    const {error,count} = await records().select('id',{head:true,count:'exact'}).eq('owner_id',uid);
    if (error) throw Error('Gagal memeriksa kuota.');
    if (count >= 20) throw Error('Hapus satu aset sebelum menambah aset baru. Batas 20 aset.');
    const path = uid + '/' + crypto.randomUUID() + '.' + ext;
    notify('Mengunggah…');
    const result = await bucket.upload(path,file,{contentType:mime,upsert:false});
    if (result.error) throw Error('Unggahan gagal. Periksa koneksi, format, dan izin Storage.');
    try {
      const saved = await records().insert({title,file_name:path,file_type:ext,file_size:file.size})
        .select('id').single();
      if (saved.error) throw saved.error;
    } catch {
      if (!await discard(path)) throw Error('Status file belum pasti. Muat ulang daftar sebelum mengulang.');
      throw Error('Data aset gagal disimpan.');
    }
    form.reset();
    notify('Aset multimedia berhasil diunggah!');
    await refresh();
  } catch (e) { report(e); }
  finally { submit.disabled = false; }
};
refresh().catch(report).finally(() => { submit.disabled = false; });
