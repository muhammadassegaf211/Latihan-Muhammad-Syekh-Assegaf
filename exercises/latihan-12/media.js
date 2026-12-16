const types = {
  jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp',
  gif:'image/gif', mp4:'video/mp4', webm:'video/webm', mp3:'audio/mpeg',
  ogg:'audio/ogg', wav:'audio/wav', pdf:'application/pdf'
};

export async function validate(file, assets = false) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!Object.hasOwn(types,ext) || (assets ? !/^(jpg|jpeg|png|gif|webp|mp3|wav|ogg)$/.test(ext) : ext === 'ogg'))
    throw Error('Format file tidak didukung.');
  const mime = types[ext];
  if (!file.size || file.size > 5242880) throw Error('Pilih file berukuran 1 byte hingga 5 MB.');
  const type = file.type.replace('audio/x-wav','audio/wav');
  if (type && type !== mime && !(ext==='ogg' && ['application/ogg','video/ogg'].includes(type))) throw Error('Format file tidak didukung atau ekstensi tidak sesuai.');
  const bytes = new Uint8Array(await file.slice(0,16).arrayBuffer());
  const starts = (...values) => values.every((value,i) => value === bytes[i]);
  const head = String.fromCharCode(...bytes);
  const valid = {
    'image/jpeg': starts(255,216,255), 'image/png': starts(137,80,78,71,13,10,26,10),
    'image/gif': /^GIF8[79]a/.test(head), 'image/webp': /^RIFF[\s\S]{4}WEBP/.test(head),
    'video/mp4':head.slice(4,8)==='ftyp', 'video/webm':starts(26,69,223,163),
    'audio/mpeg':head.startsWith('ID3') || (bytes[0]===255 && (bytes[1]&224)===224),
    'audio/ogg':head.startsWith('OggS'), 'audio/wav':/^RIFF[\s\S]{4}WAVE/.test(head), 'application/pdf':head.startsWith('%PDF-')
  };
  if (!valid[mime]) throw Error('Isi file tidak sesuai dengan format yang dipilih.');
  if (mime.startsWith('image/')) {
    try { (await createImageBitmap(file)).close(); }
    catch { throw Error('Gambar rusak atau tidak bisa dibaca.'); }
  }
  return { ext, mime };
}

export function media(ext, url, label) {
  const tag = { image:'img', audio:'audio', video:'video' }[types[ext]?.split('/')[0]] || 'a';
  const node = document.createElement(tag);
  if (tag === 'a') {
    node.href = url;
    node.textContent = 'Download File';
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
  } else {
    node.className = 'preview';
    if (tag === 'img') node.alt = label;
    else { node.controls = true; node.preload = 'metadata'; }
    node.src = url;
  }
  return node;
}
