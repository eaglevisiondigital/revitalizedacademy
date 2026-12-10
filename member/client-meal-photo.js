(() => {
  "use strict";

  function mount({ root, canUse, onSave, meals }) {
    root.innerHTML = `
      <h4>Meal-photo logging</h4>
      <p class="rvan-source-state">USDA FoodData Central cannot identify foods or portions from a photo.
        Search for each food to see its nutrition values, or save the meal name without nutrient values.</p>
      <form class="rvan-photo-review" data-photo="review">
        <label>Meal name <input data-photo="label" type="text" maxlength="120" required></label>
        <label>Meal <select data-photo="slot">${meals.map(([slot, label]) => `<option value="${slot}">${label}</option>`).join("")}</select></label>
        <button type="submit">Save meal name to diary</button>
      </form>`;
    const field = name => root.querySelector(`[data-photo="${name}"]`);
    const form = field("review");

    function lock() {
      for (const control of form.elements) control.disabled = !canUse();
    }
    function clear() {
      form.reset();
      lock();
    }
    form.addEventListener("submit", event => {
      event.preventDefault();
      const label = field("label").value.trim();
      if (!canUse() || !label) return;
      onSave(label, field("slot").value);
    });
    lock();
    return { clear, lock };
  }
  window.RVAClientMealPhoto = { mount };
})();
