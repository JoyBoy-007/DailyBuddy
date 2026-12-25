(() => {
  const art = document.querySelector("#cover-art");
  document.querySelectorAll('.cover-options input').forEach(option => {
    option.addEventListener("change", () => {
      art.setAttribute("href", "#art-" + option.value);
      if (art.animate && matchMedia("(prefers-reduced-motion: no-preference)").matches) {
        art.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
      }
    });
  });
  const name = document.querySelector("#id_display_name");
  const title = document.querySelector("#profile-preview");
  const initial = document.querySelector("#profile-initial");
  const photo = document.querySelector("#id_photo");
  const remove = document.querySelector("#id_remove");
  const image = document.querySelector("#profile-image");
  const saved = image.getAttribute("src");
  const undo = document.querySelector("#undo-photo");
  const status = document.querySelector("#photo-status");
  const canResize = typeof DataTransfer === "function" && typeof image.decode === "function";
  const hint = canResize ? "JPG, PNG or WebP · Up to 20 MB · Resized on your device" : status.textContent;
  const save = photo.form.querySelector(".profile-save");
  let preview;
  let selection = 0;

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

  // Prepare the same square crop for preview and submission. A full camera
  // image can exceed the server's pixel limit even when it fits in 5 MB.
  async function prepare(file) {
    const source = new Image();
    const url = URL.createObjectURL(file);
    try {
      source.src = url;
      await source.decode();
      const w = source.naturalWidth, h = source.naturalHeight;
      const side = Math.min(w, h);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = Math.min(side, 512);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side,
        0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.94));
      if (!blob) throw new Error("Photo conversion failed");
      return new File([blob], "profile.jpg", { type: blob.type });
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function resetPhoto() {
    selection++;
    save.disabled = false;
    photo.value = "";
    updatePhoto();
  }

  photo.onchange = async () => {
    const current = ++selection;
    const file = photo.files[0];
    if (!file) return resetPhoto();
    if (remove) remove.checked = false;
    const limit = canResize ? 20 : 5;
    if (file.size > limit * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
      resetPhoto();
      status.textContent = "Choose a JPG, PNG or WebP photo up to " + limit + " MB.";
      return;
    }
    if (!canResize) return updatePhoto();
    save.disabled = true;
    undo.hidden = false;
    status.textContent = "Preparing photo…";
    try {
      const prepared = await prepare(file);
      if (current !== selection) return;
      const transfer = new DataTransfer();
      transfer.items.add(prepared);
      photo.files = transfer.files;
      updatePhoto();
    } catch {
      if (current !== selection) return;
      resetPhoto();
      status.textContent = "Couldn’t read this photo. Try another JPG, PNG or WebP.";
    } finally {
      if (current === selection) save.disabled = false;
    }
  };
  photo.form.addEventListener("submit", event => {
    if (save.disabled) event.preventDefault();
  });
  if (remove) remove.onchange = resetPhoto;
  undo.onclick = () => {
    if (remove) remove.checked = false;
    resetPhoto();
    photo.focus();
  };
  name.addEventListener("input", updateName);
  updateName();
  if (photo.files.length) photo.onchange();
  else updatePhoto();
})();
