// Adds the "Photo" and "3D model" buttons and switches between the two views.
// Pages open on the model. onShow(true or false) runs when the model appears or hides.
function addModelView({ photo, model, onShow }) {
  const photoParts = [photo, photo.nextElementSibling];   // the photo and its zoom controls
  const picker = document.createElement('div');
  picker.className = 'controls picker';
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Choose a view');
  const tabs = ['Photo', '3D model'].map((text, i) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.textContent = text;
    tab.onclick = () => show(i === 1);
    return tab;
  });
  picker.append(...tabs);
  photo.before(picker);
  photoParts[1].after(...model);
  function show(on) {
    for (const part of photoParts) part.hidden = on;
    for (const part of model) part.hidden = !on;
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String((i === 1) === on)));
    if (!on) dispatchEvent(new Event('resize'));   // the window may have changed size meanwhile
    onShow(on);
  }
  return show;
}
