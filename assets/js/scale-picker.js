// Keys and notes are numbered by how many fifths they are above C, which
// gives each one its proper sharp or flat: G is 1, F is -1, B♭ is -2.
const HARPS = { C: 0, 'D♭': -5, D: 2, 'E♭': -3, E: 4, F: -1, 'F♯': 6, G: 1, 'A♭': -4, A: 3, 'B♭': -2, B: 5 };
// The same numbering for each half step above the home note.
const STEPS = [0, -5, 2, -3, 4, -1, -6, 1, -4, 3, -2, 5, 0];
const PLAIN = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

function noteName(fifths) {
  const letter = 'FCGDAEB'[(((fifths + 1) % 7) + 7) % 7];
  const sharps = Math.floor((fifths + 1) / 7);
  const name = letter + ({ '-1': '♭', 1: '♯' }[sharps] ?? '');
  // Use the everyday name instead of E♯, C♭, double flats and so on.
  const awkward = Math.abs(sharps) > 1 || ['E♯', 'B♯', 'C♭', 'F♭'].includes(name);
  return awkward ? PLAIN[(((fifths * 7) % 12) + 12) % 12] : name;
}

const form = document.querySelector('.scale-picker');
const { harp } = form.elements;
// Each position is a fifth above the one before it.
const home = (pos) => HARPS[harp.value] + Number(pos) - 1;

function update() {
  for (const el of document.querySelectorAll('.scale-key')) {
    el.textContent = noteName(home(el.dataset.position));
  }
  for (const el of document.querySelectorAll('.scale [data-step]')) {
    el.textContent = noteName(home(el.closest('.scale').dataset.position) + STEPS[el.dataset.step]);
  }
}

// Remember the harp between pages. Storage can be unavailable, such as in private browsing.
const store = {
  get: () => { try { return localStorage.getItem('harp'); } catch { return null; } },
  set: (value) => { try { localStorage.setItem('harp', value); } catch {} },
};

for (const key of Object.keys(HARPS)) harp.add(new Option(key));
if (store.get() in HARPS) harp.value = store.get();
form.addEventListener('change', () => {
  store.set(harp.value);
  update();
});
update();
form.hidden = false;
