# Habit assignment and plan matrix on mobile

The local Chromium test opened **Content Library → Habits** at 390 and 1440 pixels wide. It used the portal’s JavaScript and CSS with an in-memory staff account, 15 habits and five plan or program columns. All requests stayed local. The [TEST results](README.md) cover the database separately.

| At 390 pixels | Verified behavior |
| --- | --- |
| [Select four habits](selected-390.png) | The toolbar shows the number selected. Space toggles a focused checkbox. |
| [Add four habits](assign-390.png) | An empty plan accepts defaults in one request, with no current recipients. |
| [Edit the matrix](edited-390.png) | The four defaults appear checked. A fifth selection changes the column action to **Save & sync**. |
| [Check the saved column](saved-390.png) | **Sync members** sends the reviewed set again. The five defaults survive reopening. |

All eight [controller](../../../tests/habit-library.cjs) and [browser](../../../tests/habit-plans-browser.cjs) tests passed. The checks include scoped staff assignments, paginated lists, permission changes, stale saves, repeat submissions and sign-out. Chromium also verified keyboard focus restoration and access to the checkboxes with a long plan name at 320 × 600.

Run from the repository root with the project dependencies and Playwright installed. Set `RVA_CHROMIUM_EXECUTABLE` for a system browser and `RVA_HABIT_PROOF` for a local screenshot directory.

```sh
node --test tests/habit-library.cjs tests/habit-plans-browser.cjs
```
