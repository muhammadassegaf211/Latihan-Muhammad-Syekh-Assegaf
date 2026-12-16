import { $, catalog, element, sourceUrl, read } from './exercises.js';

const params = new URLSearchParams(location.search);
const kinds = {html:'xml',css:'css',js:'javascript',php:'php',sql:'sql'};
const toggle = $('#expand');
toggle.onclick = () => toggle.setAttribute('aria-expanded', toggle.getAttribute('aria-expanded') !== 'true');
let raw = '', active = '', timer;
async function init() {
  const item = (await catalog).find(entry => entry.num === params.get('id'));
  if (!item) throw new Error('Latihan tidak ditemukan');
  document.title = item.title + ' — Detail Coding';
  $('#return').href = './#latihan-' + item.num;
  $('.label').textContent = 'Latihan ' + item.num + '  /  Detail Coding';
  $('h1').textContent = item.title;
  $('#summary').textContent = item.note;
  const online = item.online && params.get('versi') === 'online';
  if (item.online) {
    const versions = element('div','','versions');
    const originalLink = element('a','Kode Asli PHP & MySQL');
    const onlineLink = element('a','Versi Online JavaScript & Supabase');
    originalLink.href = 'viewer.html?id='+item.num;
    onlineLink.href = originalLink.href+'&versi=online';
    (online ? onlineLink : originalLink).setAttribute('aria-current','page');
    versions.append(originalLink,onlineLink);
    $('.workspace').before(versions);
    $('#summary').textContent = online ? item.online.note : item.id === 1 ? 'PHP menyimpan aset di folder uploads dan mencatat judul, nama, tipe, serta ukuran file di MySQL.' : 'PHP menyimpan berkas di folder uploads dan mencatat judul, deskripsi, lokasi, jenis, serta waktu unggah di MySQL. Kode koneksi dan isi tabel tidak ditampilkan.';
  }
  const files = online ? item.online.files : item.files;
  files.forEach((file,i) => {
    const btn = element('button',file);
    const tab = element('button',file);
    tab.setAttribute('role','tab');
    tab.id = 'file-'+i;
    tab.setAttribute('aria-controls','panel');
    tab.onclick = btn.onclick = () => select(file).catch(()=>{ $('#count').textContent = 'Berkas tidak tersedia'; });
    tab.onkeydown = e => {
      const next = {ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:files.length-1}[e.key];
      if (next === undefined) return;
      e.preventDefault();
      const target = $('#tabs').children[(next+files.length)%files.length];
      target.focus();
      target.click();
    };
    $('#files').append(btn);
    $('#tabs').append(tab);
  });
  async function select(file) {
    active = file;
    toggle.setAttribute('aria-expanded','false');
    $('#copy').disabled = true;
    clearTimeout(timer);
    $('#copy').textContent = 'Salin';
    history.replaceState(null,'','#'+encodeURIComponent(file));
    const index = files.indexOf(file);
    for (let i=0;i<files.length;i++) {
      $('#files').children[i].setAttribute('aria-pressed',i===index);
      const tab = $('#tabs').children[i];
      tab.setAttribute('aria-selected',i===index);
      tab.tabIndex = i===index ? 0 : -1;
    }
    $('#panel').setAttribute('aria-labelledby','file-'+index);
    const tabs = $('#tabs');
    tabs.scrollLeft = tabs.children[index].offsetLeft;
    const ext = file.split('.').pop();
    const text = await read(online ? item.online.path+encodeURIComponent(file) : sourceUrl(item,file));
    if (active !== file) return;
    raw = text;
    const count = text.split(/\r?\n/).length;
    $('code').textContent = text;
    // Only Highlight.js output is HTML. The original source is always passed as text.
    if (window.hljs?.getLanguage(kinds[ext])) {
      $('code').innerHTML = window.hljs.highlight(text,{language:kinds[ext],ignoreIllegals:true}).value;
    }
    $('#lines').textContent = Array.from({length:count},(_,i)=>i+1).join('\n');
    $('#language').textContent = (ext==='js' ? 'JavaScript' : ext.toUpperCase()) + '  ·  ' + file;
    $('#count').textContent = count+' baris';
    $('#panel').scrollTo(0,0);
    $('#copy').disabled = false;
  }
  const initial = files.find(f => '#'+encodeURIComponent(f)===location.hash) || files[0];
  await select(initial);
}
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(raw);
    $('#copy').textContent = 'Tersalin';
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('code'));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    $('#copy').textContent = document.execCommand('copy') ? 'Tersalin' : 'Pilih Salin';
  }
  clearTimeout(timer);
  timer = setTimeout(()=>$('#copy').textContent = 'Salin',1800);
};
init().catch(e=>{
  $('h1').textContent = e.message;
  $('.workspace').hidden = true;
});
