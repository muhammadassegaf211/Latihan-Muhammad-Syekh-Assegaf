export const $ = (selector, root = document) => root.querySelector(selector);
export const screenshot = num => 'assets/screenshots/' + num + '.webp';
export const sourceUrl = (item, file) => 'source-preview/latihan-' + item.num + '/' + encodeURIComponent(file) + '.txt';
export async function read(url, json = false) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Berkas tidak tersedia.');
  return json ? response.json() : response.text();
}
export const catalog = read('data/exercises.json', true);
export function element(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}
