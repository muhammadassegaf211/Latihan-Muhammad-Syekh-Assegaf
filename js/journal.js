import { $, element, screenshot, sourceUrl, read } from './exercises.js';

export function setupJournal(items) {
  const book = $('#journal');
  const gallery = $('#gallery');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let current, opener, closing = false;
  const hashOf = item => '#latihan-' + item.num;
  function showPhoto(num) {
    $('img', gallery).src = screenshot(num);
    $('img', gallery).alt = current.title + ' — ' + current.gallery[num];
    $('#galleryTitle').textContent = 'Pratinjau · ' + current.title;
    for (const button of gallery.querySelectorAll('.choices button')) {
      button.setAttribute('aria-pressed', button.dataset.num === num);
    }
  }
  function preview() {
    const choices = $('.choices');
    choices.replaceChildren();
    if (Object.keys(current.gallery).length > 1) {
      for (const [num, label] of Object.entries(current.gallery)) {
        const btn = element('button', label);
        btn.dataset.num = num;
        btn.onclick = () => showPhoto(num);
        choices.append(btn);
      }
    }
    showPhoto(current.num);
    gallery.showModal();
  }
  function launch(label, href, secondary = false) {
    const link = element('a', label, secondary ? 'secondary' : 'action');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.append(element('span','↗'));
    $('#results').append(link);
  }
  function actions(item) {
    const results = $('#results');
    results.replaceChildren();
    if (item.runtime === 'static') {
      const pages = Object.entries(item.pages);
      pages.forEach(([label, file], i) => {
        launch(i === 0 ? 'Lihat Hasil Latihan' : label,
          'exercises/latihan-' + item.num + '/' + (file === 'index.html' ? '' : encodeURIComponent(file)), i > 0);
      });
    } else {
      if (item.online) launch('Lihat Hasil Latihan',item.online.path);
      else results.append(element('strong', 'Memerlukan Server PHP' + (item.runtime === 'mysql' ? ' & MySQL' : '')));
      const previewButton = item.online ? element('button','Pratinjau PHP','secondary') : element('button','Lihat Pratinjau','action');
      previewButton.onclick = preview;
      results.append(previewButton);
      if (!item.online && item.deployedUrl && new URL(item.deployedUrl).protocol === 'https:') {
        launch('Lihat Hasil Latihan',item.deployedUrl,true);
      }
    }
  }
  function display(item, from) {
    current = item;
    $('#number').textContent = 'Latihan ' + item.num;
    $('#title').textContent = item.title;
    $('#description').textContent = item.description;
    $('#tech').textContent = item.technologies;
    $('#note').textContent = item.note;
    $('#cover').src = screenshot(item.num);
    $('#cover').alt = 'Tampilan ' + item.title;
    $('#position').textContent = item.num + ' / ' + items.length;
    $('#source').href = 'viewer.html?id=' + item.num;
    const file = item.files[0];
    $('.snippet b').textContent = file;
    $('.snippet code').textContent = '';
    $('.snippet pre').scrollLeft = 0;
    read(sourceUrl(item,file)).then(text => {
      if (current !== item) return;
      const lines = text.split(/\r?\n/).slice(item.previewLine-1,item.previewLine+5);
      const offset = Math.min(...lines.filter(s=>s.trim()).map(s=>s.search(/\S/)));
      $('.snippet code').textContent = lines.map(s=>s.slice(offset)).join('\n');
    }).catch(()=>$('.snippet code').textContent = 'Pratinjau tidak tersedia.');
    actions(item);
    if (!book.open) {
      opener = from;
      book.showModal();
    }
    book.scrollTop = 0;
    if (!reduced.matches) {
      $('.spread').animate([{opacity:0,transform:'translateY(15px) scale(.97)'},{opacity:1,transform:'none'}],
        {duration:320,delay:from ? 145 : 0,fill:'backwards',easing:'ease-out'});
      if (from) {
        const start = from.getBoundingClientRect();
        const end = $('.print').getBoundingClientRect();
        const copy = from.querySelector('img').cloneNode();
        copy.className = 'flying';
        book.append(copy);
        const key = rect => ({left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
        const fly = copy.animate([{...key(start),transform:getComputedStyle(from).transform},
          {...key(end),offset:.8,opacity:1},{...key(end),opacity:0}],
          {duration:440,easing:'cubic-bezier(.2,.75,.25,1)'});
        fly.onfinish = () => copy.remove();
      }
    }
  }
  function turn(delta) {
    const next = items[(current.id-1+delta+items.length)%items.length];
    history.replaceState(history.state,'',hashOf(next));
    display(next);
  }
  async function closeBook() {
    if (closing || !book.open) return;
    closing = true;
    if (!reduced.matches) await $('.desk').animate([{opacity:1},{opacity:0,transform:'translateY(12px)'}],180).finished;
    book.close();
    closing = false;
    if (opener) opener.focus({preventScroll:true});
    else $('#koleksi').scrollIntoView({behavior:'instant'});
  }
  function dismiss() {
    const previous = history.state?.origin || '#koleksi';
    history.replaceState(null,'',previous);
    closeBook();
  }
  function route() {
    const item = items.find(i => hashOf(i) === location.hash);
    if (item) display(item);
    else closeBook();
  }
  for (const btn of document.querySelectorAll('.photo')) btn.onclick = () => {
    const item = items.find(i=>i.num===btn.dataset.id);
    history.pushState({origin:btn.closest('.board') ? '#koleksi' : '#beranda'},'',hashOf(item));
    display(item,btn);
  };
  $('#prev').onclick = () => turn(-1);
  $('#next').onclick = () => turn(1);
  $('.print').onclick = preview;
  $('.close',book).onclick = dismiss;
  $('.close',gallery).onclick = () => gallery.close();
  for (const dialog of [book,gallery]) dialog.onclick = e => {
    if (e.target === dialog) dialog === book ? dismiss() : gallery.close();
  };
  book.oncancel = e => {e.preventDefault();dismiss()};
  book.onkeydown = e => {
    if (e.key === 'ArrowRight') turn(1);
    if (e.key === 'ArrowLeft') turn(-1);
  };
  addEventListener('popstate',route);
  route();
}
