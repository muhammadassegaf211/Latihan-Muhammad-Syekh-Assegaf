import {configured, list, find, link, save, remove} from './cloud.js';
import {validate, media} from './media.js';

const $ = selector => document.querySelector(selector);
const form = $('form');
const params = new URLSearchParams(location.search);
const status = $('#status');
function notify(message, error = false) {
  status.textContent = message;
  status.style.color = error ? 'var(--danger)' : 'var(--primary-dark)';
}
function report(error) {
  notify(error instanceof TypeError ? 'Koneksi gagal. Periksa jaringan dan coba lagi.' : error.message,true);
}
function node(tag,text,cls='') {
  const item = document.createElement(tag);
  item.className = cls;
  item.textContent = text;
  return item;
}

async function setupForm() {
  const submit = $('button[type=submit]');
  const input = form.elements.file;
  const editing = Boolean(form.elements.id);
  let original, localUrl;
  function clearPreview() {
    if (localUrl) URL.revokeObjectURL(localUrl);
    $('#preview').replaceChildren();
  }
  function ready() {
    notify(configured ? '' : 'Supabase belum dikonfigurasi. Anda bisa mencoba pratinjau file. Penyimpanan belum aktif.',!configured);
    submit.disabled = !configured || (editing && !original);
  }
  input.addEventListener('change',async () => {
    clearPreview();
    const file = input.files[0];
    ready();
    if (!file) return;
    submit.disabled = true;
    try {
      const {ext} = await validate(file);
      if (input.files[0] !== file) return;
      localUrl = URL.createObjectURL(file);
      $('#preview').append(media(ext,localUrl,file.name));
      ready();
    } catch (e) {
      if (input.files[0] === file) { input.value=''; report(e); }
    }
  });
  if (editing) {
    input.disabled = true;
    original = await find(params.get('id'));
    form.elements.id.value = original.id;
    form.elements.title.value = original.title;
    form.elements.description.value = original.description ?? '';
    $('.file-note a').textContent = original.file_path;
    $('.file-note a').href = await link(original);
    input.disabled = false;
  }
  ready();
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const title = form.elements.title.value.trim();
    if (!title) {notify('Judul wajib diisi.',true);form.elements.title.focus();return;}
    const description = form.elements.description.value;
    const file = input.files[0];
    const label = submit.textContent;
    submit.disabled = input.disabled = true;
    submit.textContent = file ? 'Mengunggah…' : 'Menyimpan…';
    notify('Mohon tunggu hingga proses selesai.');
    try {
      const upload = file ? {file,...await validate(file)} : null;
      const result = await save({title,description},original,upload);
      location.replace('list.html?hasil='+result);
    } catch (error) {
      report(error);
      submit.disabled = input.disabled = false;
      submit.textContent = label;
    }
  });
}

function card(row) {
  const article = node('article','','media-card');
  const description = node('p',row.description ?? '');
  description.style.whiteSpace = 'pre-line';
  const meta = node('p','','metadata');
  const date = new Date(row.uploaded_at).toLocaleString('sv-SE');
  meta.append(node('strong','Tipe: '),row.file_type,node('br'),node('strong','Upload: '),date);
  const preview = node('div','Memuat file…');
  link(row).then(url=>preview.replaceChildren(media(row.file_type,url,row.title)))
    .catch(()=>preview.textContent='File tidak tersedia saat ini.');
  const actions = node('div','','card-actions');
  const edit = node('a','Edit');
  edit.href = 'edit.html?id='+row.id;
  const del = node('a','Hapus');
  del.href = '#hapus';
  del.onclick = async event => {
    event.preventDefault();
    if (del.ariaDisabled==='true' || !confirm('Yakin ingin menghapus file ini?')) return;
    del.ariaDisabled = 'true';
    del.textContent = 'Menghapus…';
    try {
      const cleaned = await remove(row);
      article.remove();
      $('.empty-state').hidden = Boolean($('.media-card'));
      notify(cleaned ? 'File berhasil dihapus.' : 'Data dihapus. Objek di penyimpanan belum terhapus.', !cleaned);
    } catch (e) {report(e);del.ariaDisabled='false';del.textContent='Hapus';}
  };
  actions.append(edit,del);
  article.append(node('h3',row.title),description,meta,preview,actions);
  return article;
}

async function setupList() {
  notify('Memuat daftar…');
  const rows = await list();
  $('.media-grid').replaceChildren(...rows.map(card));
  $('.empty-state').hidden = rows.length > 0;
  const result = params.get('hasil');
  const messages = {uploaded:'File berhasil diupload.',edited:'Data berhasil diperbarui.',
    cleanup:'Data disimpan. File lama belum terhapus dari penyimpanan.'};
  notify(Object.hasOwn(messages,result) ? messages[result] : '',result==='cleanup');
  if (result) history.replaceState(null,'','list.html');
}
(form ? setupForm() : setupList()).catch(report);

