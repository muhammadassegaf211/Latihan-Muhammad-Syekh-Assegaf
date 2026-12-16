import {projectUrl, publishableKey, turnstileSiteKey} from './config.js';

export const configured = Boolean(projectUrl && publishableKey);
export const client = configured && window.supabase?.createClient(projectUrl, publishableKey);
const bucket = client && client.storage.from('mj12-media');
const records = () => client.from('multimedia');

function unwrap({data,error}, message) {
  if (error) throw Error(message);
  return data;
}
async function challenge() {
  if (!turnstileSiteKey) {
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;
    throw Error('Site Key Turnstile belum diisi. Hubungi pengelola website.');
  }
  const slot = document.createElement('div');
  document.querySelector('#status').after(slot);
  slot.scrollIntoView({block:'center'});
  const failed = new Error('Verifikasi gagal. Muat ulang dan coba lagi.');
  let timer, widget;
  try {
    return await new Promise((resolve,reject) => {
      const render = () => {
        try {
          widget = window.turnstile.render(slot, {
            sitekey:turnstileSiteKey, size:'flexible', callback:resolve,
            'error-callback':()=>reject(failed), 'expired-callback':()=>reject(failed)
          });
        } catch {reject(failed);}
      };
      timer = setTimeout(()=>reject(failed),120000);
      if (window.turnstile) return render();
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onload = render;
      script.onerror = () => reject(failed);
      document.head.append(script);
    });
  } finally {
    clearTimeout(timer);
    if (widget != null) window.turnstile.remove(widget);
    slot.remove();
  }
}

let session;
async function connect() {
  if (!configured) throw Error('Supabase belum dikonfigurasi. Pratinjau lokal tersedia, tetapi file belum dapat disimpan.');
  if (!client) throw Error('Pustaka Supabase gagal dimuat. Muat ulang halaman.');
  const existing = unwrap(await client.auth.getSession(), 'Sesi tidak tersedia.');
  if (existing.session) return existing.session.user.id;
  const captchaToken = await challenge();
  return unwrap(await client.auth.signInAnonymously({options:{captchaToken}}),
    'Sesi gagal dimulai. Periksa CAPTCHA, batas permintaan, dan akses anonim Supabase.').user.id;
}
export function owner() {
  session ??= (navigator.locks ? navigator.locks.request('mj-anon-login', connect) : connect()).catch(error => { session = null; throw error; });
  return session;
}
export async function list() {
  const uid = await owner();
  return unwrap(await records().select('*').eq('owner_id',uid).order('uploaded_at',{ascending:false}),
    'Daftar gagal dimuat. Periksa koneksi dan izin akses.');
}
export async function find(id) {
  if (!/^[1-9]\d*$/.test(id)) throw Error('ID file tidak valid.');
  const uid = await owner();
  return unwrap(await records().select('*').eq('owner_id',uid).eq('id',id).single(),
    'File tidak ditemukan atau Anda tidak memiliki akses.');
}
export async function link(row) {
  const signed = unwrap(await bucket.createSignedUrl(row.file_path,3600,
    row.file_type==='pdf' ? {download:true} : {}), 'Pratinjau tidak tersedia. Muat ulang untuk mencoba lagi.');
  return signed.signedUrl;
}
async function discard(path) {
  try {
    const result = await bucket.remove([path]);
    return !result.error && Boolean(result.data?.length);
  } catch { return false; }
}

export async function save(fields, previous, upload) {
  const uid = await owner();
  if (!previous) {
    const {error,count} = await records().select('id',{count:'exact',head:true}).eq('owner_id',uid);
    if (error) throw Error('Jumlah file gagal diperiksa. Coba lagi.');
    if (count >= 20) throw Error('Koleksi sudah berisi 20 file. Hapus satu sebelum menambah file.');
  }
  let fresh;
  if (upload) {
    const {file,ext,mime} = upload;
    fresh = uid + '/' + crypto.randomUUID() + '.' + ext;
    unwrap(await bucket.upload(fresh,file,{contentType:mime,upsert:false}),
      'Unggahan gagal. Periksa format, koneksi, izin, dan batas penyimpanan.');
    fields = {...fields,file_type:ext,file_path:fresh};
  }
  try {
    const query = previous
      ? records().update(fields).eq('id',previous.id).eq('file_path',previous.file_path).eq('owner_id',uid)
      : records().insert(fields);
    unwrap(await query.select('id').single(), 'Data gagal disimpan. Periksa izin atau muat ulang daftar.');
  } catch (error) {
    // The delete policy protects referenced objects if the write succeeded but its response was lost.
    if (fresh && !await discard(fresh)) {
      throw Error('Status penyimpanan belum pasti. Periksa daftar sebelum mengulang. Objek tanpa data mungkin perlu dibersihkan.');
    }
    throw error;
  }
  if (fresh && previous && !await discard(previous.file_path)) return 'cleanup';
  return previous ? 'edited' : 'uploaded';
}
export async function remove(row) {
  const uid = await owner();
  unwrap(await records().delete().eq('owner_id',uid).eq('id',row.id)
    .eq('file_path',row.file_path).select('id').single(), 'Data gagal dihapus. Muat ulang daftar.');
  return await discard(row.file_path);
}
