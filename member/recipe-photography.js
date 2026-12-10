(() => {
  "use strict";

  // Originals from the Academy's Living Diet Main Dishes cookbook. Each
  // filename includes the prefix of the exact embedded photograph's SHA-256.
  const reviewedPhotos = new Map([
    ["almost raw chili", "living-diet-main-dishes-p12-a38507f3a5b7.jpg"],
    ["butternut squash soup", "living-diet-main-dishes-p03-39155d81a575.jpg"],
    ["cabbage lentil soup", "living-diet-main-dishes-p06-e614ff6dd281.jpg"],
    ["mung bean soup", "living-diet-main-dishes-p04-43906d1fc57d.jpg"],
    ["raw tomato soup", "living-diet-main-dishes-p05-7aa26e920a5e.jpg"],
    ["veggie broth", "living-diet-main-dishes-p09-5dc4e1347c1e.jpg"],
    ["brown onion soup", "living-diet-main-dishes-p15-f4fb467fffb9.jpg"],
    ["chicken pear pot pie", "living-diet-main-dishes-p21-3a43ad5eac71.jpg"],
    ["ginger potato soup", "living-diet-main-dishes-p07-8da52b4c1c7e.jpg"],
    ["homemade pizza", "living-diet-main-dishes-p19-a3ad4b201404.jpg"],
    ["pineapple chicken", "living-diet-main-dishes-p14-3e16afe425f4.jpg"],
    ["raw mushroom soup", "living-diet-main-dishes-p08-e3c7e35d9fcb.jpg"],
    ["ultimate chili", "living-diet-main-dishes-p13-0aef395fd0ed.jpg"],
  ]);
  const reviewedPath = "/assets/images/recipes/";
  const generatedPhotoTag = "photo-source:generated";

  function createImage(recipe, title, className) {
    if (typeof title !== "string" || typeof recipe?.image_url !== "string" || !recipe.image_url.trim()) return null;
    const name = title.trim().toLowerCase();
    const cookbookFile = reviewedPhotos.get(name);
    const generated = Array.isArray(recipe.tags) && recipe.tags.includes(generatedPhotoTag);
    const slug = name.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const file = cookbookFile || (generated && slug ? "generated-review/" + slug + ".jpg" : null);
    if (!file) return null;
    let url;
    try {
      url = new URL(recipe.image_url, location.origin);
    } catch {
      return null;
    }
    if (url.origin !== location.origin || url.pathname !== reviewedPath + file ||
        url.username || url.password || url.search || url.hash) return null;

    const image = document.createElement("img");
    if (className) image.className = className;
    const alt = typeof recipe.image_alt === "string" ? recipe.image_alt.trim() : "";
    image.alt = generated && !cookbookFile ? "Generated illustration of " + (alt || title) : alt;
    image.decoding = "async";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => image.remove(), { once: true });
    image.src = url.href;
    return image;
  }

  window.RVARecipePhotography = Object.freeze({ createImage });
})();
