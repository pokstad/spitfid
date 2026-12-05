const form = document.querySelector('.catalog-picker');
const { position, scale } = form.elements;
const items = [...document.querySelectorAll('.catalog-item')];
const empty = document.querySelector('.catalog-empty');

function update() {
  for (const item of items) {
    item.hidden =
      (position.value && item.dataset.position !== position.value) ||
      (scale.value && !JSON.parse(item.dataset.scales).includes(scale.value));
  }
  empty.hidden = items.some((item) => !item.hidden);
}

// Links can preset the filters, such as ?scale=Blues&position=2
const params = new URLSearchParams(location.search);
for (const select of [position, scale]) {
  const value = params.get(select.name);
  if ([...select.options].some((option) => option.value === value)) select.value = value;
}

form.addEventListener('change', update);
update();
form.hidden = false;
