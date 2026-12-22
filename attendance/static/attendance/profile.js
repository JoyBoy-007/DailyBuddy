(() => {
  const name = document.querySelector("#id_display_name");
  const title = document.querySelector("#profile-preview");
  const initial = document.querySelector("#profile-initial");
  const photo = document.querySelector("#id_photo");
  const remove = document.querySelector("#id_remove");
  const image = document.querySelector("#profile-image");
  const saved = image.getAttribute("src");
  const undo = document.querySelector("#undo-photo");
  const status = document.querySelector("#photo-status");
  const hint = status.textContent;
  let preview;

  function updateName() {
    title.textContent = name.value.trim() || title.dataset.username;
    initial.textContent = Array.from(title.textContent)[0].toUpperCase();
  }

  function updatePhoto() {
    if (preview) URL.revokeObjectURL(preview);
    const file = photo.files[0];
    preview = file && URL.createObjectURL(file);
    const source = remove?.checked ? null : preview || saved;
    if (source) image.src = source;
    else image.removeAttribute("src");
    image.hidden = !source;
    initial.hidden = !!source;
    undo.hidden = !file && !remove?.checked;
    status.textContent = file ? "Preview only. Save your profile to update the photo." :
      remove?.checked ? "Your photo will be removed when you save." : hint;
  }

  photo.onchange = () => {
    const file = photo.files[0];
    if (file && (file.size > 5242880 || !["image/jpeg","image/png","image/webp"].includes(file.type))) {
      photo.value = "";
      updatePhoto();
      status.textContent = "Choose a JPG, PNG or WebP photo up to 5 MB.";
      return;
    }
    if (remove) remove.checked = false;
    updatePhoto();
  };
  if (remove) remove.onchange = () => { photo.value = ""; updatePhoto(); };
  undo.onclick = () => {
    photo.value = "";
    if (remove) remove.checked = false;
    updatePhoto();
    photo.focus();
  };
  name.addEventListener("input", updateName);
  updateName();
  updatePhoto();
})();
