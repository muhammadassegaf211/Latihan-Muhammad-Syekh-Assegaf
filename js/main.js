import { $, catalog, element, screenshot } from './exercises.js';
import { setupJournal } from './journal.js';

function photo(item, hero, ornament) {
  const button = element('button', '', 'photo ' + ornament);
  button.dataset.id = item.num;
  button.setAttribute('aria-label', 'Latihan ' + item.num + ' — ' + item.title);
  button.setAttribute('aria-haspopup', 'dialog');
  const mat = element('span', '', 'mat');
  const image = new Image();
  image.alt = '';
  image.loading = hero ? 'eager' : 'lazy';
  image.src = screenshot(item.num);
  mat.append(image);
  button.append(mat);
  if (!hero) button.append(element('span', 'Latihan ' + item.num, 'serial'));
  button.append(element('span', hero ? item.caption : item.title, 'caption'));
  return button;
}
const reveal = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) {
    e.target.classList.add('visible');
    reveal.unobserve(e.target);
  }
});
const ornament = ['pin','tape','clip','pin','clip','pin','tape','pin','tape','pin','clip','tape'];
catalog.then(items => {
  [10,6,7].forEach((id,i) => {
    $('.album').append(photo(items[id-1], true, ['tape','clip','tape'][i]));
  });
  items.forEach((item,i) => {
    const node = photo(item, false, ornament[i]);
    $('.board').append(node);
    reveal.observe(node);
  });
  setupJournal(items);
  if (['#koleksi','#tentang'].includes(location.hash)) $(location.hash).scrollIntoView({behavior:'instant'});
}).catch(error => {
  console.error(error);
  $('.board').textContent = 'Koleksi belum termuat. Buka situs melalui server HTTP, lalu muat ulang.';
});
